import { cancelOrderForUser, cancelOrderInputSchema } from "@twiggy/core";
import type { User } from "@twiggy/db";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorToolResult, okToolResult } from "../formatters.js";

export function registerCancelOrderTool(server: McpServer, user: User): void {
  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order owned by the authenticated user. ONLY orders with status PLACED can be cancelled; ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, and already CANCELLED orders are rejected.",
      inputSchema: {
        order_id: z.string().uuid(),
        reason: z.string().trim().max(240).optional()
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false }
    },
    async (args) => {
      try {
        const input = cancelOrderInputSchema.parse(args);
        const cancelled = await cancelOrderForUser(
          user,
          {
            orderId: input.order_id,
            reason: input.reason
          },
          "mcp"
        );
        return okToolResult(cancelled);
      } catch (err) {
        return errorToolResult(err);
      }
    }
  );
}
