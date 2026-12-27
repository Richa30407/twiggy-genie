import { trackOrderForUser, trackOrderInputSchema } from "@twiggy/core";
import type { User } from "@twiggy/db";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorToolResult, okToolResult } from "../formatters.js";

export function registerTrackOrderTool(server: McpServer, user: User): void {
  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Track an order owned by the authenticated user (defaults to the most recent order if order_id is omitted). Advances the deterministic 5-stage lifecycle (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED) and returns full statusHistory and ETA breakdown.",
      inputSchema: {
        order_id: z.string().uuid().optional()
      },
      annotations: { readOnlyHint: true, idempotentHint: true }
    },
    async (args) => {
      try {
        const input = trackOrderInputSchema.parse(args ?? {});
        const order = await trackOrderForUser(user, input.order_id);
        return okToolResult(order);
      } catch (err) {
        return errorToolResult(err);
      }
    }
  );
}
