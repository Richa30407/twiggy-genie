import { MAX_QTY_PER_ITEM, addToCartForUser, addToCartInputSchema } from "@twiggy/core";
import type { User } from "@twiggy/db";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { errorToolResult, okToolResult } from "../formatters.js";

export function registerAddToCartTool(server: McpServer, user: User): void {
  server.registerTool(
    "add_to_cart",
    {
      title: "Add Dish to Cart",
      description:
        "Add a dish (by dish_id and qty 1..20) to the user's cart. Strictly enforces restaurant open status (is_open=true), single-restaurant cart policy (returns DIFFERENT_RESTAURANT conflict instead of clearing), explicit VegType diet rules, allergens, and zero-fee budget cap.",
      inputSchema: {
        dish_id: z.string().trim().min(1).max(32),
        qty: z.number().int().min(1).max(MAX_QTY_PER_ITEM).default(1)
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false }
    },
    async (args) => {
      try {
        const input = addToCartInputSchema.parse(args);
        const cart = await addToCartForUser(
          user,
          { dishId: input.dish_id, qty: input.qty },
          "mcp"
        );
        return okToolResult(cart);
      } catch (err) {
        return errorToolResult(err);
      }
    }
  );
}
