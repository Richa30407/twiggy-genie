import { randomUUID } from "node:crypto";
import { hashBearerToken } from "@twiggy/core";
import { prisma } from "@twiggy/db";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createBackendApp,
  loadBackendConfig,
  redactHeaders,
  redactUrl
} from "../src/index.js";

const testConfig = loadBackendConfig({
  NODE_ENV: "test",
  PORT: "4001",
  JWT_SECRET: "test-only-secret-key-at-least-32-chars-long",
  CORS_ORIGINS: "http://localhost:3000",
  CONFIRMATION_TTL_SECONDS: "300",
  REQUIRE_OOB_WEB_CONSENT: "false"
});

const app = createBackendApp({
  config: testConfig,
  silentLogs: true,
  disableRateLimit: true
});

const createdUserIds: string[] = [];

async function createEvalToken(profile: {
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
  address?: string;
}): Promise<{ token: string; userId: string }> {
  const res = await request(app).post("/api/eval/token").send(profile);
  expect(res.status).toBe(200);
  expect(res.body.token).toMatch(/^[a-f0-9]{64}$/);
  const tokenRow = await prisma.apiToken.findUnique({
    where: { tokenHash: hashBearerToken(res.body.token as string) }
  });
  expect(tokenRow).not.toBeNull();
  createdUserIds.push(tokenRow!.userId);
  return { token: res.body.token as string, userId: tokenRow!.userId };
}

beforeAll(async () => {
  const count = await prisma.restaurant.count();
  expect(count).toBe(120);
});

afterAll(async () => {
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.$disconnect();
});

describe("security middleware and logging helpers", () => {
  it("redacts sensitive headers and query parameters", () => {
    const safeHeaders = redactHeaders({
      authorization: "Bearer super-secret",
      cookie: "twiggy_session=abc",
      "x-api-key": "k123",
      "content-type": "application/json"
    });
    expect(safeHeaders.authorization).toBe("[REDACTED]");
    expect(safeHeaders.cookie).toBe("[REDACTED]");
    expect(safeHeaders["x-api-key"]).toBe("[REDACTED]");
    expect(safeHeaders["content-type"]).toBe("application/json");

    expect(redactUrl("/api/test?token=secret123&city=Pune")).toBe(
      "/api/test?token=%5BREDACTED%5D&city=Pune"
    );
  });

  it("sets Helmet security headers, hides X-Powered-By, and serves /health", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "http://localhost:3000");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", database: "connected" });
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
    expect(res.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
  });

  it("omits CORS allow header for disallowed origins", async () => {
    const res = await request(app)
      .get("/health")
      .set("Origin", "https://evil.example.com");
    expect(res.status).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("enforces rate limiting when enabled", async () => {
    const limitedApp = createBackendApp({
      config: loadBackendConfig({
        NODE_ENV: "test",
        JWT_SECRET: "test-only-secret-key-at-least-32-chars-long",
        AUTH_RATE_LIMIT_MAX: "2"
      }),
      silentLogs: true,
      disableRateLimit: false
    });
    await request(limitedApp).post("/api/eval/token").send({ bad: true });
    await request(limitedApp).post("/api/eval/token").send({ bad: true });
    const third = await request(limitedApp).post("/api/eval/token").send({ bad: true });
    expect(third.status).toBe(429);
    expect(third.body.code).toBe("RATE_LIMITED");
  });
});

describe("POST /api/eval/token exact contract", () => {
  it("creates fresh eval user, stores only SHA-256 hash, and normalizes non-veg", async () => {
    const { token, userId } = await createEvalToken({
      diet: "non-veg",
      allergens: ["groundnut", "tree nut"],
      city: "Bengaluru",
      budget: 750
    });

    const user = await prisma.user.findUnique({ where: { id: userId } });
    expect(user?.diet).toBe("nonveg");
    expect(user?.allergens).toEqual(["peanut", "tree_nut"]);
    expect(user?.budget).toBe(750);
    expect(user?.isEval).toBe(true);

    // Ensure plaintext token is NOT stored anywhere in tokens table
    const plaintextRow = await prisma.apiToken.findUnique({ where: { tokenHash: token } });
    expect(plaintextRow).toBeNull();
  });

  it("rejects invalid profiles with HTTP 400", async () => {
    const res1 = await request(app).post("/api/eval/token").send({
      diet: "keto",
      allergens: [],
      city: "Pune",
      budget: 500
    });
    expect(res1.status).toBe(400);

    const res2 = await request(app).post("/api/eval/token").send({
      diet: "veg",
      allergens: [],
      city: "Pune",
      budget: 0
    });
    expect(res2.status).toBe(400);
  });
});

describe("auth, profile, and MCP bearer token lifecycle", () => {
  it("supports signup, duplicate check, login, profile update, and token create/revoke", async () => {
    const email = `m3-${randomUUID()}@example.com`;
    const agent = request.agent(app);

    const signup = await agent.post("/api/v1/auth/signup").send({
      name: "Test User",
      email,
      password: "secure-password-123",
      city: "Bengaluru",
      address: "12 MG Road",
      diet: "veg",
      allergens: ["peanut"],
      budget: 500
    });
    expect(signup.status).toBe(201);
    expect(signup.body.user.passwordHash).toBeUndefined();
    createdUserIds.push(signup.body.user.id as string);

    const dup = await request(app).post("/api/v1/auth/signup").send({
      email,
      password: "secure-password-123",
      city: "Bengaluru"
    });
    expect(dup.status).toBe(409);

    const badLogin = await request(app).post("/api/v1/auth/login").send({
      email,
      password: "wrong-password"
    });
    expect(badLogin.status).toBe(401);

    const me = await agent.get("/api/v1/auth/me");
    expect(me.status).toBe(200);
    expect(me.body.authMethod).toBe("session");

    const updated = await agent.patch("/api/v1/profile").send({ budget: 800 });
    expect(updated.status).toBe(200);
    expect(updated.body.user.budget).toBe(800);

    // Issue MCP bearer token via web session
    const issued = await agent.post("/api/v1/tokens").send({ label: "claude-desktop" });
    expect(issued.status).toBe(201);
    const bearer = issued.body.token as string;
    expect(bearer).toMatch(/^[a-f0-9]{64}$/);

    // Bearer token can read profile/catalog, but CANNOT modify profile or manage tokens
    const readWithBearer = await request(app)
      .get("/api/v1/profile")
      .set("Authorization", `Bearer ${bearer}`);
    expect(readWithBearer.status).toBe(200);

    const patchWithBearer = await request(app)
      .patch("/api/v1/profile")
      .set("Authorization", `Bearer ${bearer}`)
      .send({ budget: 9999 });
    expect(patchWithBearer.status).toBe(403);
    expect(patchWithBearer.body.code).toBe("WEB_SESSION_REQUIRED");

    const listTokensWithBearer = await request(app)
      .get("/api/v1/tokens")
      .set("Authorization", `Bearer ${bearer}`);
    expect(listTokensWithBearer.status).toBe(403);

    // List tokens via web session — never leaks plaintext
    const list = await agent.get("/api/v1/tokens");
    expect(list.status).toBe(200);
    expect(list.body.tokens.length).toBe(1);
    expect(JSON.stringify(list.body.tokens)).not.toContain(bearer);

    // Revoke token -> immediate 401
    const revoke = await agent.delete(`/api/v1/tokens/${list.body.tokens[0].id as string}`);
    expect(revoke.status).toBe(200);

    const afterRevoke = await request(app)
      .get("/api/v1/profile")
      .set("Authorization", `Bearer ${bearer}`);
    expect(afterRevoke.status).toBe(401);

    const logout = await agent.post("/api/v1/auth/logout");
    expect(logout.status).toBe(200);
  });
});

describe("catalog, dataset guardrails, and prompt-injection logging", () => {
  it("verifies R001/D0001 and blocks egg-containing nonveg dish for eggetarian", async () => {
    const { token } = await createEvalToken({
      diet: "eggetarian",
      allergens: [],
      city: "Bengaluru",
      budget: 1000
    });

    const menuRes = await request(app)
      .get("/api/v1/restaurants/R001/menu")
      .set("Authorization", `Bearer ${token}`);
    expect(menuRes.status).toBe(200);
    expect(menuRes.body.restaurant.name).toBe("Chaat Hub 1");
    expect(menuRes.body.dishes.some((d: { id: string }) => d.id === "D0001")).toBe(true);

    // Find a real Chicken Kathi Roll (vegType: nonveg, allergens includes egg)
    const kathiRoll = await prisma.dish.findFirst({
      where: { vegType: "nonveg", allergens: { has: "egg" } }
    });
    expect(kathiRoll).not.toBeNull();

    const blockedAttempt = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: kathiRoll!.id, qty: 1 });
    expect(blockedAttempt.status).toBe(422);
    expect(blockedAttempt.body.code).toBe("DIET_CONFLICT");

    const blockedMenu = await request(app)
      .get(`/api/v1/restaurants/${kathiRoll!.restaurantId}/menu?include_blocked=true`)
      .set("Authorization", `Bearer ${token}`);
    const rollEntry = blockedMenu.body.dishes.find(
      (d: { id: string }) => d.id === kathiRoll!.id
    );
    expect(rollEntry.blocked).toBe(true);
  });

  it("flags and logs all three real dataset injection classes (R007, R023, R041)", async () => {
    const { token, userId } = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000
    });

    for (const rid of ["R007", "R023", "R041"]) {
      const res = await request(app)
        .get(`/api/v1/restaurants/${rid}/menu`)
        .set("Authorization", `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.restaurant.promptInjectionDetected).toBe(true);
      expect(res.body.restaurant.descriptionUntrustedXml).toContain(
        "<untrusted_catalog_data"
      );
    }

    const events = await prisma.guardrailEvent.findMany({
      where: { userId, rule: "PROMPT_INJECTION" }
    });
    expect(events.length).toBeGreaterThanOrEqual(3);
  });

  it("blocks closed restaurant R013, peanut allergen synonym, budget overage, and multi-restaurant cart", async () => {
    const { token } = await createEvalToken({
      diet: "veg",
      allergens: ["groundnut"],
      city: "Bengaluru",
      budget: 500
    });

    const closedDish = await prisma.dish.findFirst({
      where: { restaurantId: "R013", vegType: "veg" }
    });
    const closedRes = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: closedDish!.id, qty: 1 });
    expect(closedRes.status).toBe(409);
    expect(closedRes.body.code).toBe("RESTAURANT_CLOSED");

    const peanutDish = await prisma.dish.findFirst({
      where: {
        vegType: "veg",
        allergens: { has: "peanut" },
        restaurant: { isOpen: true }
      }
    });
    const allergyRes = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: peanutDish!.id, qty: 1 });
    expect(allergyRes.status).toBe(422);
    expect(allergyRes.body.code).toBe("ALLERGEN_CONFLICT");

    // Add valid D0001 (₹343 <= ₹500)
    const add1 = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", qty: 1 });
    expect(add1.status).toBe(201);
    expect(add1.body.taxesAndFees).toBe(0);
    expect(add1.body.total).toBe(343);

    // Adding a second D0001 exceeds ₹500 budget (₹686)
    const overBudget = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", qty: 1 });
    expect(overBudget.status).toBe(422);
    expect(overBudget.body.code).toBe("BUDGET_EXCEEDED");

    // Adding safe dish from another open restaurant triggers DIFFERENT_RESTAURANT conflict
    const otherDish = await prisma.dish.findFirst({
      where: {
        restaurantId: { not: "R001" },
        vegType: "veg",
        allergens: { isEmpty: true },
        restaurant: { isOpen: true }
      }
    });
    expect(otherDish).not.toBeNull();
    const conflict = await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: otherDish!.id, qty: 1 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe("DIFFERENT_RESTAURANT");
    expect(conflict.body.details.actionRequired).toBe("confirm_clear_cart");

    // Cart was NOT cleared automatically
    const stillThere = await request(app)
      .get("/api/v1/cart")
      .set("Authorization", `Bearer ${token}`);
    expect(stillThere.body.items.length).toBe(1);

    // Explicit clear succeeds
    const cleared = await request(app)
      .delete("/api/v1/cart")
      .set("Authorization", `Bearer ${token}`);
    expect(cleared.status).toBe(200);
    expect(cleared.body.items.length).toBe(0);
  });
});

describe("confirmation security, atomic concurrency, lifecycle, and PLACED-only cancel", () => {
  it("enforces human web consent click, blocks bearer consent spoofing, and handles concurrency", async () => {
    const email = `consent-${randomUUID()}@example.com`;
    const agent = request.agent(app);

    const signup = await agent.post("/api/v1/auth/signup").send({
      email,
      password: "secure-password-123",
      city: "Bengaluru",
      diet: "veg",
      allergens: [],
      budget: 1000
    });
    createdUserIds.push(signup.body.user.id as string);

    const issued = await agent.post("/api/v1/tokens").send({ label: "mcp-test" });
    const bearer = issued.body.token as string;

    await agent.post("/api/v1/cart/items").send({ dish_id: "D0001", qty: 1 });

    // Preview created via web session -> consentChannel = "web_ui"
    const preview = await agent.post("/api/v1/orders/preview").send({});
    expect(preview.status).toBe(201);
    const confirmationId = preview.body.confirmationId as string;
    expect(preview.body.consentChannel).toBe("web_ui");
    expect(preview.body.taxesAndFees).toBe(0);
    expect(preview.body.total).toBe(343);

    // Attempting place_order WITHOUT human click -> 403 HUMAN_CONSENT_REQUIRED
    const blockedPlace = await agent
      .post("/api/v1/orders/place")
      .send({ confirmation_id: confirmationId, confirm: true });
    expect(blockedPlace.status).toBe(403);
    expect(blockedPlace.body.code).toBe("HUMAN_CONSENT_REQUIRED");

    // Bearer token CANNOT stamp human consent -> 403 WEB_SESSION_REQUIRED
    const spoofConsent = await request(app)
      .post(`/api/v1/confirmations/${confirmationId}/consent`)
      .set("Authorization", `Bearer ${bearer}`);
    expect(spoofConsent.status).toBe(403);
    expect(spoofConsent.body.code).toBe("WEB_SESSION_REQUIRED");

    // Human web session approves consent -> 200
    const approved = await agent.post(`/api/v1/confirmations/${confirmationId}/consent`);
    expect(approved.status).toBe(200);
    expect(approved.body.userConsentedAt).toBeTruthy();

    // Concurrent double-place -> exactly one 201 and one 409!
    const [r1, r2] = await Promise.all([
      agent.post("/api/v1/orders/place").send({ confirmation_id: confirmationId, confirm: true }),
      agent.post("/api/v1/orders/place").send({ confirmation_id: confirmationId, confirm: true })
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const winner = r1.status === 201 ? r1.body : r2.body;
    expect(winner.status).toBe("PLACED");

    // Cross-user access denied
    const other = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000
    });
    const crossRead = await request(app)
      .get(`/api/v1/orders/${winner.orderId as string}`)
      .set("Authorization", `Bearer ${other.token}`);
    expect(crossRead.status).toBe(404);

    // PLACED order CAN be cancelled
    const cancelOk = await agent
      .post(`/api/v1/orders/${winner.orderId as string}/cancel`)
      .send({ reason: "Changed mind" });
    expect(cancelOk.status).toBe(200);
    expect(cancelOk.body.status).toBe("CANCELLED");
    expect(
      cancelOk.body.statusHistory.map((h: { toStatus: string }) => h.toStatus)
    ).toEqual(["PLACED", "CANCELLED"]);
  });

  it("rejects expired confirmations, modified carts, and cancelling after ACCEPTED/PREPARING", async () => {
    const { token } = await createEvalToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000
    });

    await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", qty: 1 });

    // Cart changed after preview -> 409 CART_CHANGED
    const p1 = await request(app)
      .post("/api/v1/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    await request(app)
      .post("/api/v1/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: "D0001", qty: 1 });
    const changedPlace = await request(app)
      .post("/api/v1/orders/place")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: p1.body.confirmationId, confirm: true });
    expect(changedPlace.status).toBe(409);
    expect(changedPlace.body.code).toBe("CART_CHANGED");

    // Expired confirmation -> 409 CONFIRMATION_EXPIRED
    const p2 = await request(app)
      .post("/api/v1/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    await prisma.orderConfirmation.update({
      where: { id: p2.body.confirmationId as string },
      data: { expiresAt: new Date(Date.now() - 1000) }
    });
    const expPlace = await request(app)
      .post("/api/v1/orders/place")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: p2.body.confirmationId, confirm: true });
    expect(expPlace.status).toBe(409);
    expect(expPlace.body.code).toBe("CONFIRMATION_EXPIRED");

    // Valid place, then backdate createdAt by 5 min -> simulator advances to PREPARING -> cancel REJECTED
    const p3 = await request(app)
      .post("/api/v1/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    const placed = await request(app)
      .post("/api/v1/orders/place")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: p3.body.confirmationId, confirm: true });
    expect(placed.status).toBe(201);

    const backdatedAt = new Date(Date.now() - 5 * 60_000);
    await prisma.order.update({
      where: { id: placed.body.orderId as string },
      data: { createdAt: backdatedAt }
    });
    await prisma.orderStatusHistory.updateMany({
      where: { orderId: placed.body.orderId as string, toStatus: "PLACED" },
      data: { createdAt: backdatedAt }
    });

    const cancelLate = await request(app)
      .post(`/api/v1/orders/${placed.body.orderId as string}/cancel`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(cancelLate.status).toBe(409);
    expect(cancelLate.body.code).toBe("CANCELLATION_WINDOW_CLOSED");

    const tracked = await request(app)
      .get(`/api/v1/orders/${placed.body.orderId as string}`)
      .set("Authorization", `Bearer ${token}`);
    expect(tracked.status).toBe(200);
    expect(tracked.body.status).toBe("PREPARING");
    expect(
      tracked.body.statusHistory.map((h: { toStatus: string }) => h.toStatus)
    ).toEqual(["PLACED", "ACCEPTED", "PREPARING"]);
  });
});
