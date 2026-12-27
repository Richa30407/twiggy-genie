import {
  type OrderServiceOptions,
  previewOrderForUser,
  previewOrderInputSchema
} from "@twiggy/core";
import type { User } from "@twiggy/db";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorToolResult, okToolResult } from "../formatters.js";

export function registerPreviewOrderTool(
  server: McpServer,
  user: User,
  orderOptions: OrderServiceOptions
): void {
  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Re-validate the entire cart (open status, diet, allergens, zero-fee budget), calculate Haversine Delivery ETA, and generate a short-lived one-time confirmationId bound to the exact cart hash. Always show this preview to the user and obtain explicit approval before calling place_order. Orders above ₹2,000 require extra high-value confirmation.",
      inputSchema: {
        delivery_address: z.string().trim().min(1).max(300).optional()
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false }
    },
    async (args) => {
      try {
        const input = previewOrderInputSchema.parse(args ?? {});
        const preview = await previewOrderForUser(
          user,
          {
            deliveryAddress: input.delivery_address,
            consentChannel: "mcp"
          },
          "mcp",
          orderOptions
        );
        return okToolResult(preview);
      } catch (err) {
        return errorToolResult(err);
      }
    }
  );
}
