import { prisma } from "@twiggy/db";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getOrCreateServerMcpToken, requireServerWebSession } from "@/lib/server/auth";
import { runGenieChatTurn } from "@/lib/server/llm/orchestrator";
import { getLlmProviderStatus } from "@/lib/server/llm/shared";
import { connectUserMcp } from "@/lib/server/mcp-client";

const chatBodySchema = z.object({
  sessionId: z.string().uuid().optional(),
  message: z.string().trim().min(1).max(1500)
});

export async function GET() {
  return NextResponse.json(getLlmProviderStatus());
}

export async function POST(req: Request) {
  const session = await requireServerWebSession();
  if (!session) {
    return NextResponse.json(
      { error: "Please log in to chat with Genie.", code: "AUTH_REQUIRED" },
      { status: 401 }
    );
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = chatBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Please enter a valid message (1-1500 characters).", code: "VALIDATION_ERROR" },
      { status: 400 }
    );
  }

  const llmStatus = getLlmProviderStatus();
  if (!llmStatus.configured) {
    return NextResponse.json(
      {
        error: `Genie AI requires ${llmStatus.missingEnvVar} to be configured on the server for provider "${llmStatus.provider}". No fake AI responses are used.`,
        code: "LLM_NOT_CONFIGURED",
        provider: llmStatus.provider,
        missingEnvVar: llmStatus.missingEnvVar
      },
      { status: 503 }
    );
  }

  const { message } = parsed.data;

  // Load or create ChatSession strictly owned by session.user.id
  let chatSession = parsed.data.sessionId
    ? await prisma.chatSession.findFirst({
        where: { id: parsed.data.sessionId, userId: session.user.id }
      })
    : null;

  if (!chatSession) {
    chatSession = await prisma.chatSession.create({
      data: {
        userId: session.user.id,
        title: message.slice(0, 60)
      }
    });
  }

  await prisma.chatMessage.create({
    data: {
      sessionId: chatSession.id,
      role: "user",
      content: message
    }
  });

  const dbMessages = await prisma.chatMessage.findMany({
    where: { sessionId: chatSession.id, role: { in: ["user", "assistant"] } },
    orderBy: { createdAt: "asc" },
    take: 30
  });

  const history = dbMessages.map((m) => ({
    role: m.role === "assistant" ? ("assistant" as const) : ("user" as const),
    content: m.content
  }));

  const bearerToken = await getOrCreateServerMcpToken(session.user.id);
  const mcp = await connectUserMcp(bearerToken);

  try {
    const result = await runGenieChatTurn({
      user: session.user,
      history,
      mcp
    });

    await prisma.chatMessage.create({
      data: {
        sessionId: chatSession.id,
        role: "assistant",
        content: result.reply,
        toolCalls: result.toolTrace as never,
        previewConfirmationId: result.previewConfirmation?.confirmationId ?? null
      }
    });

    await prisma.chatSession.update({
      where: { id: chatSession.id },
      data: { updatedAt: new Date() }
    });

    return NextResponse.json({
      sessionId: chatSession.id,
      ...result
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to run Genie chat";
    const code =
      err instanceof Error && "code" in err
        ? String((err as { code?: unknown }).code)
        : "CHAT_ERROR";
    const status = code === "LLM_NOT_CONFIGURED" ? 503 : 500;
    console.error("Genie /api/chat error:", msg);
    return NextResponse.json({ error: msg, code }, { status });
  } finally {
    await mcp.close();
  }
}
