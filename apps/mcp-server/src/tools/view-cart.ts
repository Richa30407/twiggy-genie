import { viewCartForUser } from "@twiggy/core";
import type { User } from "@twiggy/db";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { errorToolResult, okToolResult } from "../formatters.js";

export function registerViewCartTool(server: McpServer, user: User): void {
  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description:
        "View the authenticated user's current cart with authoritative zero-fee totals (taxes, delivery, and platform fees are ₹0), remaining budget, Delivery ETA breakdown, and any profile safety warnings.",
      annotations: { readOnlyHint: true, idempotentHint: true }
    },
    async () => {
      try {
        const cart = await viewCartForUser(user);
        return okToolResult(cart);
      } catch (err) {
        return errorToolResult(err);
      }
    }
  );
}
