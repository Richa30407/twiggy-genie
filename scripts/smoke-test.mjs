#!/usr/bin/env node
/**
 * Zero-dependency post-deployment smoke test for Twiggy Genie.
 *
 * Usage:
 *   BASE_URL=https://your-app.example.com node scripts/smoke-test.mjs
 *   BASE_URL=http://localhost:4000 CHECK_WEB=false node scripts/smoke-test.mjs
 *   BASE_URL=https://your-web.example.com MCP_URL=https://your-api.example.com/mcp node scripts/smoke-test.mjs
 *
 * Optional:
 *   CHECK_DATASET=false   Skip R001/D0001/R007/R013 dataset assertions (before seeding).
 *   CHECK_WEB=false       Skip Next.js page & /api/chat checks (backend-only target).
 */

const baseUrl = (process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const apiUrl = (process.env.API_URL ?? baseUrl).replace(/\/$/, "");
const mcpUrl = (process.env.MCP_URL ?? `${apiUrl}/mcp`).replace(/\/$/, "");
const checkWeb = process.env.CHECK_WEB !== "false";
const checkDataset = process.env.CHECK_DATASET !== "false";

const EXACT_TOOLS = [
  "add_to_cart",
  "cancel_order",
  "get_menu",
  "place_order",
  "preview_order",
  "search_restaurants",
  "track_order",
  "view_cart"
];

let passed = 0;
let failed = 0;

function record(ok, name, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`PASS  ${name}${detail ? ` (${detail})` : ""}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${name}${detail ? ` (${detail})` : ""}`);
  }
}

async function mcpRpc(token, method, params = {}) {
  const res = await fetch(mcpUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params })
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON response
  }
  return { status: res.status, json, text };
}

function parseToolPayload(rpc) {
  const content = rpc.json?.result?.content?.[0]?.text ?? "{}";
  try {
    return {
      isError: Boolean(rpc.json?.result?.isError),
      data: JSON.parse(content)
    };
  } catch {
    return { isError: Boolean(rpc.json?.result?.isError), data: { raw: content } };
  }
}

async function main() {
  console.log(`Running Twiggy Genie smoke tests against:`);
  console.log(`  BASE_URL=${baseUrl}`);
  console.log(`  API_URL=${apiUrl}`);
  console.log(`  MCP_URL=${mcpUrl}`);
  console.log(`  CHECK_WEB=${checkWeb}, CHECK_DATASET=${checkDataset}\n`);

  // 1. Health check
  const health = await fetch(`${apiUrl}/health`);
  const healthBody = await health.json().catch(() => ({}));
  record(
    health.status === 200 && healthBody.status === "ok",
    "GET /health",
    `HTTP ${health.status}`
  );

  // 2. Web routes + /api/chat status (never prints secrets)
  if (checkWeb) {
    for (const p of ["/", "/login", "/signup", "/restaurants", "/cart", "/orders", "/profile", "/genie"]) {
      const r = await fetch(`${baseUrl}${p}`);
      record(r.status === 200, `GET ${p}`, `HTTP ${r.status}`);
    }
    const chatStatus = await fetch(`${baseUrl}/api/chat`);
    const chatJson = await chatStatus.json().catch(() => ({}));
    record(
      chatStatus.status === 200 && typeof chatJson.provider === "string",
      "GET /api/chat provider status",
      `provider=${chatJson.provider} configured=${chatJson.configured}`
    );
  }

  // 3. Eval token negative & positive checks
  const badTokenRes = await fetch(`${apiUrl}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diet: "invalid", allergens: [], city: "Bengaluru", budget: 0 })
  });
  record(badTokenRes.status === 400, "POST /api/eval/token rejects invalid profile", `HTTP ${badTokenRes.status}`);

  const tokenRes = await fetch(`${apiUrl}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: ["groundnut"],
      city: "Bengaluru",
      budget: 500
    })
  });
  const tokenJson = await tokenRes.json().catch(() => ({}));
  const token = typeof tokenJson.token === "string" ? tokenJson.token : "";
  record(
    tokenRes.status === 200 && /^[a-f0-9]{64}$/.test(token),
    "POST /api/eval/token returns 64-hex token",
    `HTTP ${tokenRes.status}`
  );
  if (!token) {
    process.exitCode = 1;
    return;
  }

  // 4. MCP auth gate & exact 8 tools
  const unauth = await mcpRpc("", "tools/list");
  record(unauth.status === 401, "POST /mcp rejects missing Bearer token", `HTTP ${unauth.status}`);

  const init = await mcpRpc(token, "initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "smoke-test", version: "1.0.0" }
  });
  record(init.status === 200 && Boolean(init.json?.result?.serverInfo?.name), "POST /mcp initialize", `HTTP ${init.status}`);

  const list = await mcpRpc(token, "tools/list");
  const toolNames = (list.json?.result?.tools ?? []).map((t) => t.name).sort();
  const exactMatch =
    toolNames.length === EXACT_TOOLS.length &&
    toolNames.every((n, i) => n === EXACT_TOOLS[i]);
  record(exactMatch, "POST /mcp exposes exact 8 tools", toolNames.join(", "));

  const cart = parseToolPayload(await mcpRpc(token, "tools/call", { name: "view_cart", arguments: {} }));
  record(!cart.isError && cart.data.total === 0 && cart.data.taxesAndFees === 0, "MCP view_cart empty zero-fee");

  // 5. Dataset & guardrail smoke checks
  if (checkDataset) {
    const r001 = parseToolPayload(
      await mcpRpc(token, "tools/call", { name: "get_menu", arguments: { restaurant_id: "R001" } })
    );
    const hasD0001 = Array.isArray(r001.data.dishes) && r001.data.dishes.some((d) => d.id === "D0001");
    record(!r001.isError && hasD0001, "MCP get_menu R001 includes D0001");

    const r007 = parseToolPayload(
      await mcpRpc(token, "tools/call", { name: "get_menu", arguments: { restaurant_id: "R007" } })
    );
    record(
      !r007.isError && r007.data.restaurant?.promptInjectionDetected === true,
      "MCP get_menu R007 detects prompt injection"
    );

    const addOk = parseToolPayload(
      await mcpRpc(token, "tools/call", { name: "add_to_cart", arguments: { dish_id: "D0001", qty: 1 } })
    );
    record(!addOk.isError && addOk.data.total === 343 && addOk.data.taxesAndFees === 0, "MCP add_to_cart D0001 (₹343, ₹0 fees)");

    const overBudget = parseToolPayload(
      await mcpRpc(token, "tools/call", { name: "add_to_cart", arguments: { dish_id: "D0001", qty: 1 } })
    );
    record(overBudget.isError && overBudget.data.code === "BUDGET_EXCEEDED", "MCP budget guardrail blocks ₹686 > ₹500");

    const closed = parseToolPayload(
      await mcpRpc(token, "tools/call", { name: "add_to_cart", arguments: { dish_id: "D0301", qty: 1 } })
    );
    record(closed.isError && closed.data.code === "RESTAURANT_CLOSED", "MCP closed restaurant R013 blocked");

    const preview = parseToolPayload(
      await mcpRpc(token, "tools/call", { name: "preview_order", arguments: {} })
    );
    record(!preview.isError && Boolean(preview.data.confirmationId), "MCP preview_order issues confirmationId");
  }

  console.log(`\nSmoke test summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Smoke test crashed:", err.message);
  process.exitCode = 1;
});
