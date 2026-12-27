import type { OrderServiceOptions } from "@twiggy/core";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express, { type Request, type Response, Router } from "express";
import { mcpBearerAuth } from "./auth-middleware.js";
import { createMcpServerForUser } from "./mcp-factory.js";

export interface McpRouterOptions extends OrderServiceOptions {
  /** Set true if the parent Express app already applied express.json(). */
  bodyAlreadyParsed?: boolean;
}

/**
 * Stateless Streamable HTTP MCP router mounted at /mcp.
 * Instantiates a fresh McpServer + StreamableHTTPServerTransport per request,
 * scoped strictly to the SHA-256 Bearer-authenticated user — zero cross-user leakage.
 */
export function createMcpRouter(options: McpRouterOptions = {}): Router {
  const router = Router();

  if (!options.bodyAlreadyParsed) {
    router.use(express.json({ limit: "64kb" }));
  }

  router.use(mcpBearerAuth);

  router.post("/", async (req: Request, res: Response) => {
    const user = req.mcpUser!;
    const server = createMcpServerForUser(user, {
      confirmationTtlSeconds: options.confirmationTtlSeconds,
      requireOobWebConsent: options.requireOobWebConsent
    });
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true
    });

    res.on("close", () => {
      void transport.close();
      void server.close();
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (err) {
      console.error("MCP Streamable HTTP error:", err);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal MCP server error" },
          id: null
        });
      }
    }
  });

  // Stateless Streamable HTTP servers reject GET SSE streams and DELETE session requests.
  const methodNotAllowed = (_req: Request, res: Response): void => {
    res.status(405).json({
      jsonrpc: "2.0",
      error: {
        code: -32000,
        message: "Method not allowed. Use HTTP POST to /mcp (stateless Streamable HTTP)."
      },
      id: null
    });
  };
  router.get("/", methodNotAllowed);
  router.delete("/", methodNotAllowed);

  return router;
}
