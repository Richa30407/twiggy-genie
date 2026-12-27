import { GoogleGenAI, Type, type Content, type Part } from "@google/genai";
import { prisma } from "@twiggy/db";
import OpenAI from "openai";
import type { OrderPreview, PublicUser } from "../../types";
import type { ConnectedMcpSession } from "../mcp-client";
import {
  type ChatTurnMessage,
  type ToolTraceEntry,
  buildGeminiFunctionDeclarations,
  buildGenieSystemPrompt,
  buildOpenAiTools,
  getLlmProviderStatus,
  isAutonomousToolBlocked
} from "./shared";

const MAX_TOOL_ROUNDS = 8;

export interface GenieChatRunResult {
  reply: string;
  provider: "gemini" | "openai";
  model: string;
  toolTrace: ToolTraceEntry[];
  previewConfirmation: OrderPreview | null;
  cartConflict: {
    currentRestaurant: { id: string; name: string };
    requestedRestaurant: { id: string; name: string };
    message: string;
  } | null;
}

interface ToolExecutionContext {
  mcp: ConnectedMcpSession;
  toolTrace: ToolTraceEntry[];
  previewRef: { value: OrderPreview | null };
  conflictRef: {
    value: GenieChatRunResult["cartConflict"];
  };
}

function summarizeToolResult(name: string, isError: boolean, parsed: unknown): string {
  if (isError) {
    const errObj = parsed as { code?: string; error?: string } | null;
    return errObj?.code ?? errObj?.error ?? "Blocked / error";
  }
  if (!parsed || typeof parsed !== "object") return "OK";
  const obj = parsed as Record<string, unknown>;
  if (name === "search_restaurants") return `${String(obj.count ?? 0)} restaurants`;
  if (name === "get_menu") return `${String(obj.dishCount ?? 0)} dishes`;
  if (name === "add_to_cart" || name === "view_cart") {
    return `Cart total ₹${String(obj.total ?? 0)}`;
  }
  if (name === "preview_order") return `Preview ready (₹${String(obj.total ?? 0)})`;
  if (name === "track_order") return `Status: ${String(obj.status ?? "unknown")}`;
  if (name === "cancel_order") return `Status: ${String(obj.status ?? "CANCELLED")}`;
  return "OK";
}

async function executeMcpToolSafely(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext
): Promise<Record<string, unknown>> {
  // Deterministic guard: autonomous place_order is ALWAYS blocked in Genie Web App.
  const block = isAutonomousToolBlocked(name);
  if (block.blocked) {
    ctx.toolTrace.push({
      name,
      args,
      isError: true,
      blockedByGuard: true,
      summary: "Blocked: explicit human confirmation required"
    });
    return {
      error: block.reason,
      code: "AUTONOMOUS_PLACEMENT_BLOCKED"
    };
  }

  const res = await ctx.mcp.callTool(name, args);
  const parsedObj =
    res.parsed && typeof res.parsed === "object"
      ? (res.parsed as Record<string, unknown>)
      : { result: res.text };

  ctx.toolTrace.push({
    name,
    args,
    isError: res.isError,
    summary: summarizeToolResult(name, res.isError, res.parsed)
  });

  if (!res.isError && name === "preview_order" && typeof parsedObj.confirmationId === "string") {
    // Upgrade confirmation to web_ui channel so it strictly requires an authenticated human click!
    await prisma.orderConfirmation.update({
      where: { id: parsedObj.confirmationId },
      data: { consentChannel: "web_ui" }
    });
    ctx.previewRef.value = {
      ...(parsedObj as unknown as OrderPreview),
      consentChannel: "web_ui"
    };
  }

  if (res.isError && name === "add_to_cart" && parsedObj.code === "DIFFERENT_RESTAURANT") {
    const details = parsedObj.details as
      | {
          currentRestaurant?: { id: string; name: string };
          requestedRestaurant?: { id: string; name: string };
        }
      | undefined;
    if (details?.currentRestaurant && details?.requestedRestaurant) {
      ctx.conflictRef.value = {
        currentRestaurant: details.currentRestaurant,
        requestedRestaurant: details.requestedRestaurant,
        message: String(parsedObj.error ?? "Cart contains items from another restaurant.")
      };
    }
  }

  return parsedObj;
}

function toGeminiType(t: unknown): Type {
  switch (t) {
    case "STRING":
      return Type.STRING;
    case "NUMBER":
      return Type.NUMBER;
    case "INTEGER":
      return Type.INTEGER;
    case "BOOLEAN":
      return Type.BOOLEAN;
    case "ARRAY":
      return Type.ARRAY;
    default:
      return Type.OBJECT;
  }
}

function coerceGeminiSchema(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { type: toGeminiType(raw.type) };
  if (typeof raw.description === "string") out.description = raw.description;
  if (Array.isArray(raw.enum)) out.enum = raw.enum;
  if (Array.isArray(raw.required)) out.required = raw.required;
  if (raw.properties && typeof raw.properties === "object") {
    const props: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(raw.properties as Record<string, unknown>)) {
      props[k] = coerceGeminiSchema(v as Record<string, unknown>);
    }
    out.properties = props;
  }
  if (raw.items && typeof raw.items === "object") {
    out.items = coerceGeminiSchema(raw.items as Record<string, unknown>);
  }
  return out;
}

async function runWithGemini(
  user: PublicUser,
  history: readonly ChatTurnMessage[],
  model: string,
  ctx: ToolExecutionContext
): Promise<string> {
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GOOGLE_GENERATIVE_AI_API_KEY is not configured");
  }

  const ai = new GoogleGenAI({ apiKey });
  const rawDeclarations = buildGeminiFunctionDeclarations(ctx.mcp.tools);
  const functionDeclarations = rawDeclarations.map((d) => ({
    name: d.name,
    description: d.description,
    parameters: coerceGeminiSchema(d.parameters)
  }));

  const contents: Content[] = history.map((m) => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }]
  }));

  const systemInstruction = buildGenieSystemPrompt(user);

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        temperature: 0.2,
        tools: [{ functionDeclarations: functionDeclarations as never }]
      }
    });

    const calls = response.functionCalls ?? [];
    if (calls.length === 0) {
      return response.text?.trim() || "I couldn't generate a response. Please try again.";
    }

    const modelParts = response.candidates?.[0]?.content?.parts ?? [];
    contents.push({ role: "model", parts: modelParts });

    const responseParts: Part[] = [];
    for (const call of calls) {
      const toolName = call.name ?? "";
      const args = (call.args ?? {}) as Record<string, unknown>;
      const resultObj = await executeMcpToolSafely(toolName, args, ctx);
      responseParts.push({
        functionResponse: {
          name: toolName,
          response: resultObj
        }
      });
    }
    contents.push({ role: "user", parts: responseParts });
  }

  return "I reached the maximum number of tool steps for this request. Please clarify your next step or review your cart.";
}

async function runWithOpenAi(
  user: PublicUser,
  history: readonly ChatTurnMessage[],
  model: string,
  ctx: ToolExecutionContext
): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  const client = new OpenAI({ apiKey });
  const tools = buildOpenAiTools(ctx.mcp.tools);
  const messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
    { role: "system", content: buildGenieSystemPrompt(user) },
    ...history.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content
    }))
  ];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
    const completion = await client.chat.completions.create({
      model,
      temperature: 0.2,
      messages,
      tools
    });

    const msg = completion.choices[0]?.message;
    if (!msg) break;
    messages.push(msg);

    const toolCalls = msg.tool_calls ?? [];
    if (toolCalls.length === 0) {
      return msg.content?.trim() || "I couldn't generate a response. Please try again.";
    }

    for (const tc of toolCalls) {
      if (tc.type !== "function") continue;
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.function.arguments || "{}") as Record<string, unknown>;
      } catch {
        args = {};
      }
      const resultObj = await executeMcpToolSafely(tc.function.name, args, ctx);
      messages.push({
        role: "tool",
        tool_call_id: tc.id,
        content: JSON.stringify(resultObj)
      });
    }
  }

  return "I reached the maximum number of tool steps for this request. Please clarify your next step or review your cart.";
}

/**
 * Orchestrates a multi-turn Genie AI chat request using live MCP tools loaded from /mcp.
 * NEVER uses fake or hardcoded responses.
 */
export async function runGenieChatTurn(input: {
  user: PublicUser;
  history: readonly ChatTurnMessage[];
  mcp: ConnectedMcpSession;
}): Promise<GenieChatRunResult> {
  const status = getLlmProviderStatus();
  if (!status.configured) {
    const err = new Error(
      `LLM provider "${status.provider}" is not configured. Set ${status.missingEnvVar} in server environment variables.`
    );
    (err as Error & { code?: string }).code = "LLM_NOT_CONFIGURED";
    throw err;
  }

  const ctx: ToolExecutionContext = {
    mcp: input.mcp,
    toolTrace: [],
    previewRef: { value: null },
    conflictRef: { value: null }
  };

  const reply =
    status.provider === "openai"
      ? await runWithOpenAi(input.user, input.history, status.model, ctx)
      : await runWithGemini(input.user, input.history, status.model, ctx);

  return {
    reply,
    provider: status.provider,
    model: status.model,
    toolTrace: ctx.toolTrace,
    previewConfirmation: ctx.previewRef.value,
    cartConflict: ctx.conflictRef.value
  };
}
