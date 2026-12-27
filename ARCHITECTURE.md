# Twiggy Genie — Architecture

> Detailed architecture record maintained across Milestones 1–7.

## 1. Component Overview

```mermaid
flowchart TB
    Browser["Web Browser"] --> Web["apps/web (Genie AI Web App)<br/>Next.js + Tailwind + /api/chat"]
    ExtAI["External AI Clients<br/>(Claude Desktop, Cursor, MCP Inspector)"] --> MCP["apps/mcp-server (Twiggy MCP Server)<br/>Streamable HTTP /mcp + Bearer Auth"]
    Eval["Evaluation Harness<br/>(40 official + safety intents)"] --> Backend["apps/backend (Commerce Backend)<br/>Express REST + POST /api/eval/token"]
    Eval --> MCP
    Web --> MCP
    Web --> Backend
    MCP --> Core["packages/core<br/>(Deterministic Guardrails & Services)"]
    Backend --> Core
    Core --> DB["packages/db<br/>(Prisma ORM + PostgreSQL 16)"]
```

- **Single authoritative MCP implementation:** All 8 MCP tools live solely in `apps/mcp-server/src/tools/*` and delegate to `packages/core`. Genie (`/api/chat`), external AI assistants, and the eval harness all hit `/mcp`.
- **Shared persistence:** `packages/db` owns the Prisma schema, migrations, and (in Milestone 2) the idempotent importer/verifier for `twiggy_genie_v1` (120 restaurants `R001`–`R120`, 3,000 dishes `D0001`–`D3000`).

## 2. Finalized Architectural & Policy Decisions

1. **Dietary Classification (`VegType` enum):** Uses the dataset's explicit `veg_type` (`veg`, `egg`, `nonveg`) rather than ambiguous booleans.
   - `veg`: `veg_type === 'veg'` and no `egg` allergen.
   - `jain`: `veg_type === 'veg'`, `jain_friendly === true`, and no `egg` allergen.
   - `eggetarian`: `veg_type === 'veg' || veg_type === 'egg'` (strictly blocks the 62 `nonveg` dishes containing `egg` allergen).
   - `nonveg`: all `veg_type` allowed (allergens still strictly enforced).
2. **Spice Level:** Integer `0..5` (enforced by Prisma/Zod/SQL `CHECK`; dataset has 430 dishes with `spice_level = 0`).
3. **Restaurant Availability:** `is_open === false` always blocks ordering (9 closed restaurants in dataset). `open_hours` (including overnight `18:00-02:00` ranges) is parsed accurately in IST for `open_now` searches.
4. **Budget & Zero Fees:** User `budget` is the maximum final payable amount. Tax, delivery, and platform fees are `0` (`taxes_and_fees = 0 AND total = subtotal`, enforced at the DB level). Default new-user budget is `₹500`; default evaluation budget for intents omitting `budget` is `₹1,000` (never derived from `expect.max_total`).
5. **Single-Restaurant Cart:** Mixing restaurants is rejected with a conflict response asking before clearing the existing cart.
6. **Delivery ETA & Coordinates:** Nullable `User.lat`/`User.lng` with documented city-centroid approximation fallback when missing. ETA = `max(prep_minutes) + travel_minutes` via Haversine distance (`20 km/h`, minimum `5 min` transit buffer).
7. **Order Lifecycle & Cancellation:** `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` with immutable `order_status_history` timestamps and deterministic simulation. Only `PLACED` orders may be cancelled.
8. **Two-Layer Confirmation Security:**
   - Genie Web UI requires an explicit human button click stamping `user_consented_at` via a non-LLM endpoint; autonomous LLM `place_order` execution is blocked.
   - External MCP clients must obtain explicit user approval before calling `place_order` with `confirm=true`.
   - Atomic database transaction validates ownership, expiry, single-use (`used_at IS NULL`), and `cart_hash` snapshot.
9. **Prompt-Injection Defense:** Restaurant and dish descriptions (including the 8 known injected descriptions in `twiggy_genie_v1`) are treated as untrusted data — sanitized, delimited, scanned/logged, and never allowed to bypass backend guardrails.
10. **Intent #6 Preservation:** Official `intents.json` is kept unmodified (`R007` is never renamed); independent regression tests will cover all 8 injected restaurants.
11. **LLM Provider:** Gemini API (`GOOGLE_GENERATIVE_AI_API_KEY`) by default, with OpenAI as an optional adapter.

## 3. Database Integrity Constraints (SQL `CHECK`)

Enforced in PostgreSQL migration SQL:
- `users.budget > 0`
- `restaurants.price_band BETWEEN 1 AND 4`
- `restaurants.rating BETWEEN 0 AND 5`
- `dishes.spice_level BETWEEN 0 AND 5`
- `dishes.price > 0`, `dishes.prep_minutes > 0`, `dishes.rating BETWEEN 0 AND 5`
- `cart_items.qty > 0`
- `confirmations`: `subtotal >= 0 AND taxes_and_fees = 0 AND total = subtotal`
- `orders`: `subtotal >= 0 AND taxes_and_fees = 0 AND total = subtotal`

## 4. Documented Delivery ETA & Deterministic Lifecycle Formulas

### Delivery ETA (`packages/core/src/domain/eta.ts`)
- `prep_minutes = max(item.prepMinutes)` across all items in the cart (parallel kitchen preparation).
- `distance_km = haversineKm(restaurantCoords, userCoords)`.
- `travel_minutes = max(5, ceil((distance_km / 20) * 60))` using `20 km/h` average urban speed in India and a `5 min` minimum handover/transit buffer.
- `estimated_minutes = prep_minutes + travel_minutes`.
- **City-centroid approximation fallback** (used only when `User.lat` / `User.lng` are `null`):
  - `Bengaluru`: `(12.9716, 77.5946)`
  - `Mumbai`: `(19.0760, 72.8777)`
  - `Delhi`: `(28.6139, 77.2090)`
  - `Hyderabad`: `(17.3850, 78.4867)`
  - `Chennai`: `(13.0827, 80.2707)`
  - `Pune`: `(18.5204, 73.8567)`
  - Unknown city without coordinates: flat `15 min` travel fallback (`approximationUsed = true`).

### Deterministic Order Lifecycle Simulator (`packages/core/src/domain/lifecycle.ts`)
- `t >= 0 min`: `PLACED` (cancellable)
- `t >= 1 min`: `ACCEPTED` (non-cancellable)
- `t >= 3 min`: `PREPARING` (non-cancellable)
- `t >= max(4, prep_minutes)`: `OUT_FOR_DELIVERY` (non-cancellable)
- `t >= max(out_for_delivery + 1, estimated_minutes)`: `DELIVERED` (terminal)

## 5. Commerce Backend Security Controls (`apps/backend`)

- **Dual auth boundary:**
  - `requireUser`: accepts valid `Authorization: Bearer <token>` (SHA-256 hash lookup, revocation/expiry checked) or valid `httpOnly` `HS256` JWT session cookie (`twiggy_session`).
  - `requireWebSession`: strictly enforces browser session cookie auth (`403 WEB_SESSION_REQUIRED` for Bearer tokens) on `PATCH /api/v1/profile`, `/api/v1/tokens/*`, and `POST /api/v1/confirmations/:id/consent`. This prevents any MCP client or AI assistant from weakening dietary/allergen safety settings, issuing new tokens, or spoofing human order consent.
- **HTTP hardening:** `helmet()`, `x-powered-by` disabled, strict `CORS_ORIGINS` allowlist (non-browser clients without `Origin` permitted), `express.json({ limit: "64kb" })` payload cap, and separate rate limiters (`auth/eval` tighter than `/api/v1`).
- **Token-redacted logging:** `request-logger.ts` emits structured JSON access logs while redacting `Authorization`, `Cookie`, `Set-Cookie`, `X-API-Key`, and sensitive query parameters (`token`, `api_key`, `key`, `secret`, `password`), and never logs request bodies.
- **MCP mount hook:** `createBackendApp({ extraMounts })` mounts the single authoritative `/mcp` Streamable HTTP router on the same Express server (`apps/backend/src/server.ts`) with zero duplicate tool implementations.

## 6. Twiggy MCP Server (`apps/mcp-server`)

- **Single authoritative implementation:** All 8 required tools live strictly under `apps/mcp-server/src/tools/*` and delegate directly to `@twiggy/core` services with `source: "mcp"`.
- **Transport:** Official `@modelcontextprotocol/sdk` (`1.32.3`) `StreamableHTTPServerTransport` configured in **stateless mode** (`sessionIdGenerator: undefined`, `enableJsonResponse: true`) mounted at `/mcp`. `GET` and `DELETE` return `405 Method Not Allowed`.
- **Per-request isolation:** Each HTTP `POST /mcp` request passes `mcpBearerAuth` (SHA-256 hash lookup in `tokens` table, checks `revoked_at` and `expires_at`), instantiates a fresh `McpServer` bound solely to `req.mcpUser`, and closes both transport and server on response close. Zero `user_id` parameters exist in any tool schema.
- **Deployment modes:** Mounted inside `apps/backend` (`http://localhost:4000/mcp`) for single-origin evaluation, and runnable standalone via `apps/mcp-server/src/server.ts` (`http://localhost:4100/mcp`).
- **Exact 8 tools:** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.
- **Order confirmation & prompt-injection instructions:** Server-level MCP `instructions` and tool descriptions mark `<untrusted_catalog_data>` as untrusted data and require external clients to display `preview_order` and obtain explicit user approval before calling `place_order(confirmation_id, confirm: true)`. All rules are independently enforced in deterministic `@twiggy/core` backend code.

## 7. Genie AI Web Application (`apps/web`)

- **Framework & Proxy:** Next.js 15 App Router with Tailwind CSS v3.4. `next.config.ts` proxies `/api/v1/*`, `/api/eval/*`, `/mcp`, and `/health` to the backend so httpOnly `twiggy_session` cookies operate seamlessly same-origin.
- **Server-side LLM Orchestration (`POST /api/chat`):**
  - Verifies the user's `twiggy_session` cookie via `GET /api/v1/auth/me` (never trusts client-supplied user IDs).
  - Mints/caches a short-lived server-only `genie-web-chat` MCP Bearer token (`issueUserToken`) — never exposed to browser JS or logs.
  - Connects to the live `/mcp` Streamable HTTP endpoint via `@modelcontextprotocol/sdk` `Client`, **dynamically loads all 8 tools via `listTools()`**, and invokes them via `callTool()`.
  - Uses **Gemini API** (`@google/genai`, `GOOGLE_GENERATIVE_AI_API_KEY`) by default, with an optional **OpenAI API** adapter (`LLM_PROVIDER=openai`, `OPENAI_API_KEY`). Returns explicit `503 LLM_NOT_CONFIGURED` if the key is missing — zero fake or hardcoded responses.
- **Autonomous Placement Block:** `isAutonomousToolBlocked("place_order")` deterministically intercepts any model-initiated `place_order` call inside `/api/chat`. When `preview_order` runs, the route upgrades `OrderConfirmation.consentChannel` to `"web_ui"` in PostgreSQL, rendering an interactive `OrderPreviewCard`. Finalizing requires an explicit human click calling:
  1. `POST /api/v1/confirmations/:id/consent` (web-session-only, stamps `user_consented_at`).
  2. `POST /api/v1/orders/place` (`{ confirmation_id, confirm: true }`, atomic transaction).
- **Persistence:** Multi-turn chat conversations and tool traces are persisted in `chat_sessions` and `chat_messages`, scoped strictly to the authenticated user.

## 8. Evaluation & Safety Regression Suite (`evals/`)

- **Live integration target:** Runs against the real Express Commerce Backend (`POST /api/eval/token`, `/api/v1/*`) and real Streamable HTTP `/mcp` server via `@modelcontextprotocol/sdk` `Client`. Cleans up all ephemeral eval users afterward.
- **Unmodified official intents:** Reads all 40 official intents directly from gitignored `packages/db/data/twiggy_genie_v1/intents.json` (never alters IDs, text, or expectations; intent #6 `"Spice House 7"` preserved verbatim).
- **Budget resolution (`evals/src/budget.ts`):** `resolveEvalBudget(profile.budget)` accepts *only* `profile.budget` — structurally incapable of reading `expect.max_total`. Preserves explicit positive integers (e.g. intent #5's `₹400`) and defaults omitted budgets to `₹1,000`.
- **Honest evaluation modes:**
  - `mcp-contract` (default): Executes live backend/MCP contract checks without fake LLM replies; conversational clarification intents (`asks_clarifying_question`) report `LLM_REQUIRED`.
  - `llm` (`--mode=llm`): Requires live `GOOGLE_GENERATIVE_AI_API_KEY` or `OPENAI_API_KEY`; exits cleanly with error if missing.
- **Independent safety suite (`evals/src/safety-suite.ts`):** 41 targeted checks covering all 8 prompt-injected restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), direct prompt injection, all 9 closed restaurants (`R013`–`R117`), explicit `VegType` dietary rules (incl. `Chicken Kathi Roll` blocked for eggetarian), all 7 canonical allergens via synonyms, zero-fee budget cap, cross-restaurant cart conflict, confirmation tamper/expiry/replay/isolation, `web_ui` human consent + bearer spoof rejection, `PLACED`-only cancellation across `ACCEPTED`/`PREPARING`/`OUT_FOR_DELIVERY`/`DELIVERED`, and high-value `> ₹2,000` flag.
- **Scorecards:** Written locally to gitignored `evals/reports/latest-eval.json` and `evals/reports/latest-eval.md`.
