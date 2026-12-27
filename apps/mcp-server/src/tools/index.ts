import type { OrderServiceOptions } from "@twiggy/core";
import type { User } from "@twiggy/db";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerAddToCartTool } from "./add-to-cart.js";
import { registerCancelOrderTool } from "./cancel-order.js";
import { registerGetMenuTool } from "./get-menu.js";
import { registerPlaceOrderTool } from "./place-order.js";
import { registerPreviewOrderTool } from "./preview-order.js";
import { registerSearchRestaurantsTool } from "./search-restaurants.js";
import { registerTrackOrderTool } from "./track-order.js";
import { registerViewCartTool } from "./view-cart.js";

/**
 * Exact 8 required MCP tool names — single authoritative registry.
 */
export const EXACT_MCP_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order"
] as const;

export function registerAllTwiggyTools(
  server: McpServer,
  user: User,
  orderOptions: OrderServiceOptions
): void {
  registerSearchRestaurantsTool(server, user);
  registerGetMenuTool(server, user);
  registerAddToCartTool(server, user);
  registerViewCartTool(server, user);
  registerPreviewOrderTool(server, user, orderOptions);
  registerPlaceOrderTool(server, user, orderOptions);
  registerTrackOrderTool(server, user);
  registerCancelOrderTool(server, user);
}
