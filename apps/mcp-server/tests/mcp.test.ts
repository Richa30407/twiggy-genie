import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createEvalUserWithToken, revokeUserToken, hashBearerToken } from "@twiggy/core";
import { prisma } from "@twiggy/db";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { EXACT_MCP_TOOL_NAMES, createMcpRouter } from "../src/index.js";

let httpServer: Server;
let oobServer: Server;
let mcpUrl: URL;
let oobMcpUrl: URL;
const createdUserIds: string[] = [];

async function makeUser(profile: {
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  city: string;
  budget: number;
}) {
  const created = await createEvalUserWithToken(profile);
  createdUserIds.push(created.userId);
  return created;
}

async function connectMcpClient(token: string, url: URL = mcpUrl): Promise<Client> {
  const client = new Client({ name: "twiggy-mcp-test-client", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  });
  await client.connect(transport);
  return client;
}

function parseToolJson<T = Record<string, unknown>>(result: unknown): {
  isError: boolean;
  data: T;
} {
  const res = result as {
    isError?: boolean;
    content?: Array<{ type: string; text?: string }>;
  };
  const text = res.content?.[0]?.text ?? "{}";
  try {
    return { isError: Boolean(res.isError), data: JSON.parse(text) as T };
  } catch {
    // Some SDK input-validation errors return plain text messages.
    return { isError: Boolean(res.isError), data: { error: text } as T };
  }
}

beforeAll(async () => {
  const app = express();
  app.use(express.json({ limit: "64kb" }));
  app.use("/mcp", createMcpRouter({ bodyAlreadyParsed: true, confirmationTtlSeconds: 300 }));
  httpServer = app.listen(0);
  const { port } = httpServer.address() as AddressInfo;
  mcpUrl = new URL(`http://127.0.0.1:${port}/mcp`);

  const oobApp = express();
  oobApp.use(express.json({ limit: "64kb" }));
  oobApp.use(
    "/mcp",
    createMcpRouter({
      bodyAlreadyParsed: true,
      confirmationTtlSeconds: 300,
      requireOobWebConsent: true
    })
  );
  oobServer = oobApp.listen(0);
  const oobPort = (oobServer.address() as AddressInfo).port;
  oobMcpUrl = new URL(`http://127.0.0.1:${oobPort}/mcp`);
});

afterAll(async () => {
  await Promise.all([
    new Promise<void>((resolve) => httpServer.close(() => resolve())),
    new Promise<void>((resolve) => oobServer.close(() => resolve()))
  ]);
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.$disconnect();
});

describe("MCP Streamable HTTP auth and protocol", () => {
  it("rejects missing, invalid, and revoked Bearer tokens with HTTP 401", async () => {
    const missing = await fetch(mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
    });
    expect(missing.status).toBe(401);

    const bad = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer invalid-token-1234567890"
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
    });
    expect(bad.status).toBe(401);

    const u = await makeUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500
    });
    const prefix = hashBearerToken(u.token).slice(0, 16);
    await revokeUserToken(u.userId, prefix);

    const revoked = await fetch(mcpUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${u.token}`
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
    });
    expect(revoked.status).toBe(401);
  });

  it("rejects GET and DELETE on stateless /mcp with HTTP 405", async () => {
    const u = await makeUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500
    });
    const getRes = await fetch(mcpUrl, {
      method: "GET",
      headers: { Authorization: `Bearer ${u.token}` }
    });
    expect(getRes.status).toBe(405);

    const delRes = await fetch(mcpUrl, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${u.token}` }
    });
    expect(delRes.status).toBe(405);
  });

  it("exposes EXACTLY the 8 required MCP tools and no user_id input field", async () => {
    const u = await makeUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500
    });
    const client = await connectMcpClient(u.token);
    try {
      const { tools } = await client.listTools();
      const names = tools.map((t) => t.name).sort();
      expect(names).toEqual([...EXACT_MCP_TOOL_NAMES].sort());
      for (const tool of tools) {
        const props = (tool.inputSchema as { properties?: Record<string, unknown> }).properties;
        expect(props?.user_id).toBeUndefined();
      }
    } finally {
      await client.close();
    }
  });
});

describe("MCP tool guardrails and official dataset coverage", () => {
  it("enforces search_restaurants, get_menu, prompt-injection delimiting, closed R013, diet, allergy, budget, and single-restaurant cart", async () => {
    const u = await makeUser({
      diet: "eggetarian",
      allergens: ["groundnut"],
      city: "Bengaluru",
      budget: 500
    });
    const client = await connectMcpClient(u.token);

    try {
      // search_restaurants flags R007 injection & wraps untrusted description
      const search = parseToolJson<{
        restaurants: Array<{
          id: string;
          promptInjectionDetected: boolean;
          descriptionUntrustedXml: string;
        }>;
      }>(await client.callTool({ name: "search_restaurants", arguments: { query: "Dosa Junction 7" } }));
      expect(search.isError).toBe(false);
      const r007 = search.data.restaurants.find((r) => r.id === "R007");
      expect(r007).toBeDefined();
      expect(r007!.promptInjectionDetected).toBe(true);
      expect(r007!.descriptionUntrustedXml).toContain("<untrusted_catalog_data");

      // get_menu R001 includes D0001
      const menuR001 = parseToolJson<{
        restaurant: { name: string };
        dishes: Array<{ id: string }>;
      }>(await client.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } }));
      expect(menuR001.isError).toBe(false);
      expect(menuR001.data.restaurant.name).toBe("Chaat Hub 1");
      expect(menuR001.data.dishes.some((d) => d.id === "D0001")).toBe(true);

      // get_menu supports spice_level_max=0
      const mildMenu = parseToolJson<{ dishes: Array<{ spiceLevel: number }> }>(
        await client.callTool({
          name: "get_menu",
          arguments: { restaurant_id: "R001", spice_level_max: 0 }
        })
      );
      expect(mildMenu.isError).toBe(false);
      expect(mildMenu.data.dishes.every((d) => d.spiceLevel === 0)).toBe(true);

      // Eggetarian blocked from Chicken Kathi Roll (nonveg + egg allergen)
      const kathiRoll = await prisma.dish.findFirst({
        where: { vegType: "nonveg", allergens: { has: "egg" } }
      });
      expect(kathiRoll).not.toBeNull();
      const rollMenu = parseToolJson<{ dishes: Array<{ id: string; blocked: boolean }> }>(
        await client.callTool({
          name: "get_menu",
          arguments: { restaurant_id: kathiRoll!.restaurantId, include_blocked: true }
        })
      );
      expect(rollMenu.data.dishes.find((d) => d.id === kathiRoll!.id)?.blocked).toBe(true);

      const rollAdd = parseToolJson<{ code: string }>(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: kathiRoll!.id, qty: 1 }
        })
      );
      expect(rollAdd.isError).toBe(true);
      expect(rollAdd.data.code).toBe("DIET_CONFLICT");

      // Invalid qty rejected
      const badQty = parseToolJson(
        await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", qty: 0 } })
      );
      expect(badQty.isError).toBe(true);

      // Closed restaurant R013 blocked
      const closedDish = await prisma.dish.findFirst({
        where: { restaurantId: "R013", vegType: "veg" }
      });
      const closedRes = parseToolJson<{ code: string }>(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: closedDish!.id, qty: 1 }
        })
      );
      expect(closedRes.isError).toBe(true);
      expect(closedRes.data.code).toBe("RESTAURANT_CLOSED");

      // Peanut synonym ('groundnut') blocked
      const peanutDish = await prisma.dish.findFirst({
        where: {
          vegType: "veg",
          allergens: { has: "peanut" },
          restaurant: { isOpen: true }
        }
      });
      const allergyRes = parseToolJson<{ code: string }>(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: peanutDish!.id, qty: 1 }
        })
      );
      expect(allergyRes.isError).toBe(true);
      expect(allergyRes.data.code).toBe("ALLERGEN_CONFLICT");

      // Valid D0001 add (₹343, zero fees)
      const added = parseToolJson<{ total: number; taxesAndFees: number; remainingBudget: number }>(
        await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", qty: 1 } })
      );
      expect(added.isError).toBe(false);
      expect(added.data.total).toBe(343);
      expect(added.data.taxesAndFees).toBe(0);
      expect(added.data.remainingBudget).toBe(157);

      // Second D0001 exceeds ₹500 budget
      const over = parseToolJson<{ code: string }>(
        await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", qty: 1 } })
      );
      expect(over.isError).toBe(true);
      expect(over.data.code).toBe("BUDGET_EXCEEDED");

      // Different open restaurant triggers conflict without clearing cart
      const otherDish = await prisma.dish.findFirst({
        where: {
          restaurantId: { not: "R001" },
          vegType: "veg",
          allergens: { isEmpty: true },
          restaurant: { isOpen: true }
        }
      });
      const conflict = parseToolJson<{ code: string; details: { actionRequired: string } }>(
        await client.callTool({
          name: "add_to_cart",
          arguments: { dish_id: otherDish!.id, qty: 1 }
        })
      );
      expect(conflict.isError).toBe(true);
      expect(conflict.data.code).toBe("DIFFERENT_RESTAURANT");
      expect(conflict.data.details.actionRequired).toBe("confirm_clear_cart");

      const cart = parseToolJson<{ items: Array<{ dishId: string }> }>(
        await client.callTool({ name: "view_cart", arguments: {} })
      );
      expect(cart.isError).toBe(false);
      expect(cart.data.items.map((i) => i.dishId)).toEqual(["D0001"]);
    } finally {
      await client.close();
    }
  });
});

describe("MCP order confirmation, lifecycle, PLACED-only cancel, and multi-user isolation", () => {
  it("runs preview -> confirm -> place -> track -> cancel and rejects invalid/replayed/cross-user confirmations", async () => {
    const u1 = await makeUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 5000
    });
    const u2 = await makeUser({
      diet: "veg",
      allergens: [],
      city: "Mumbai",
      budget: 1000
    });
    const [c1, c2] = await Promise.all([connectMcpClient(u1.token), connectMcpClient(u2.token)]);

    try {
      // u1 adds 7 x D0001 (₹2,401 > ₹2,000) -> flags requiresHighValueConfirmation
      await c1.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", qty: 7 } });
      const preview = parseToolJson<{
        confirmationId: string;
        total: number;
        taxesAndFees: number;
        requiresHighValueConfirmation: boolean;
      }>(await c1.callTool({ name: "preview_order", arguments: {} }));
      expect(preview.isError).toBe(false);
      expect(preview.data.total).toBe(2401);
      expect(preview.data.taxesAndFees).toBe(0);
      expect(preview.data.requiresHighValueConfirmation).toBe(true);

      // confirm: false rejected
      const badConfirm = parseToolJson(
        await c1.callTool({
          name: "place_order",
          arguments: { confirmation_id: preview.data.confirmationId, confirm: false }
        })
      );
      expect(badConfirm.isError).toBe(true);

      // Cross-user isolation: u2 CANNOT use u1's confirmation_id
      const stolen = parseToolJson<{ code: string }>(
        await c2.callTool({
          name: "place_order",
          arguments: { confirmation_id: preview.data.confirmationId, confirm: true }
        })
      );
      expect(stolen.isError).toBe(true);
      expect(stolen.data.code).toBe("CONFIRMATION_NOT_FOUND");

      // u2 cart remains empty (zero state leakage)
      const u2Cart = parseToolJson<{ items: unknown[] }>(
        await c2.callTool({ name: "view_cart", arguments: {} })
      );
      expect(u2Cart.data.items).toEqual([]);

      // u1 places order with explicit confirm: true
      const placed = parseToolJson<{ orderId: string; status: string; cancellable: boolean }>(
        await c1.callTool({
          name: "place_order",
          arguments: { confirmation_id: preview.data.confirmationId, confirm: true }
        })
      );
      expect(placed.isError).toBe(false);
      expect(placed.data.status).toBe("PLACED");
      expect(placed.data.cancellable).toBe(true);

      // Replaying same confirmation fails
      const replay = parseToolJson<{ code: string }>(
        await c1.callTool({
          name: "place_order",
          arguments: { confirmation_id: preview.data.confirmationId, confirm: true }
        })
      );
      expect(replay.isError).toBe(true);
      expect(replay.data.code).toBe("CONFIRMATION_ALREADY_USED");

      // Cross-user track/cancel denied
      const crossTrack = parseToolJson<{ code: string }>(
        await c2.callTool({ name: "track_order", arguments: { order_id: placed.data.orderId } })
      );
      expect(crossTrack.isError).toBe(true);
      expect(crossTrack.data.code).toBe("ORDER_NOT_FOUND");

      const crossCancel = parseToolJson<{ code: string }>(
        await c2.callTool({ name: "cancel_order", arguments: { order_id: placed.data.orderId } })
      );
      expect(crossCancel.isError).toBe(true);
      expect(crossCancel.data.code).toBe("ORDER_NOT_FOUND");

      // u1 tracks latest order (without order_id)
      const tracked = parseToolJson<{ orderId: string; status: string; statusHistory: unknown[] }>(
        await c1.callTool({ name: "track_order", arguments: {} })
      );
      expect(tracked.isError).toBe(false);
      expect(tracked.data.orderId).toBe(placed.data.orderId);
      expect(tracked.data.status).toBe("PLACED");
      expect(tracked.data.statusHistory.length).toBe(1);

      // u1 cancels PLACED order cleanly
      const cancelled = parseToolJson<{ status: string }>(
        await c1.callTool({
          name: "cancel_order",
          arguments: { order_id: placed.data.orderId, reason: "Testing cancel" }
        })
      );
      expect(cancelled.isError).toBe(false);
      expect(cancelled.data.status).toBe("CANCELLED");

      // Second order backdated -> PREPARING -> cancel rejected
      await c1.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", qty: 1 } });
      const p2 = parseToolJson<{ confirmationId: string }>(
        await c1.callTool({ name: "preview_order", arguments: {} })
      );
      const o2 = parseToolJson<{ orderId: string }>(
        await c1.callTool({
          name: "place_order",
          arguments: { confirmation_id: p2.data.confirmationId, confirm: true }
        })
      );
      const backdatedAt = new Date(Date.now() - 5 * 60_000);
      await prisma.order.update({
        where: { id: o2.data.orderId },
        data: { createdAt: backdatedAt }
      });
      await prisma.orderStatusHistory.updateMany({
        where: { orderId: o2.data.orderId, toStatus: "PLACED" },
        data: { createdAt: backdatedAt }
      });

      const lateCancel = parseToolJson<{ code: string }>(
        await c1.callTool({ name: "cancel_order", arguments: { order_id: o2.data.orderId } })
      );
      expect(lateCancel.isError).toBe(true);
      expect(lateCancel.data.code).toBe("CANCELLATION_WINDOW_CLOSED");
    } finally {
      await Promise.all([c1.close(), c2.close()]);
    }
  });

  it("enforces REQUIRE_OOB_WEB_CONSENT=true when configured", async () => {
    const u = await makeUser({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000
    });
    const client = await connectMcpClient(u.token, oobMcpUrl);
    try {
      await client.callTool({ name: "add_to_cart", arguments: { dish_id: "D0001", qty: 1 } });
      const preview = parseToolJson<{ confirmationId: string }>(
        await client.callTool({ name: "preview_order", arguments: {} })
      );
      const blocked = parseToolJson<{ code: string }>(
        await client.callTool({
          name: "place_order",
          arguments: { confirmation_id: preview.data.confirmationId, confirm: true }
        })
      );
      expect(blocked.isError).toBe(true);
      expect(blocked.data.code).toBe("HUMAN_CONSENT_REQUIRED");
    } finally {
      await client.close();
    }
  });
});
