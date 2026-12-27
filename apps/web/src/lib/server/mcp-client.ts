import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { getMcpServerUrl } from "./auth";

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ConnectedMcpSession {
  client: Client;
  tools: McpToolDefinition[];
  callTool: (
    name: string,
    args: Record<string, unknown>
  ) => Promise<{ isError: boolean; text: string; parsed: unknown }>;
  close: () => Promise<void>;
}

/**
 * Connects to the single authoritative /mcp Streamable HTTP server using the
 * authenticated user's Bearer token and dynamically loads tools via listTools().
 */
export async function connectUserMcp(
  bearerToken: string,
  overrideUrl?: string
): Promise<ConnectedMcpSession> {
  const url = new URL(overrideUrl ?? getMcpServerUrl());
  const client = new Client({ name: "twiggy-genie-web", version: "0.1.0" });
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${bearerToken}`
      }
    }
  });

  await client.connect(transport);
  const listed = await client.listTools();
  const tools: McpToolDefinition[] = listed.tools.map((t) => ({
    name: t.name,
    description: t.description ?? "",
    inputSchema: (t.inputSchema as Record<string, unknown>) ?? {
      type: "object",
      properties: {}
    }
  }));

  return {
    client,
    tools,
    async callTool(name: string, args: Record<string, unknown>) {
      const result = await client.callTool({ name, arguments: args });
      const content = (result as { content?: Array<{ type: string; text?: string }> }).content;
      const text = content?.[0]?.text ?? "{}";
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // Leave plain text intact when SDK returns a validation string
      }
      return {
        isError: Boolean((result as { isError?: boolean }).isError),
        text,
        parsed
      };
    },
    async close() {
      await client.close().catch(() => undefined);
    }
  };
}
