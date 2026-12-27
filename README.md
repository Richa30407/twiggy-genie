# Twiggy Genie — Order Food from Any AI Assistant over MCP

AI-powered food ordering platform built as a TypeScript monorepo with three cleanly separated components sharing PostgreSQL (Prisma ORM) and deterministic backend guardrails:

1. **Twiggy Commerce Backend** (`apps/backend`) — Express REST API & `POST /api/eval/token`.
2. **Twiggy MCP Server** (`apps/mcp-server`) — Single authoritative implementation of the 8 required MCP tools exposed at `/mcp` over Streamable HTTP with per-user Bearer token authentication.
3. **Genie AI Web App** (`apps/web`) — Next.js + Tailwind CSS UI and server-side LLM orchestrator consuming live `/mcp` tools.

## Project Status

- **Milestone 1 (Foundation & Monorepo):** Complete ([`1d5a503`](https://github.com/Richa30407/twiggy-genie/commit/1d5a503c2ce2c6e0fe05a5dd6937f2f700f66d3d)) — workspaces, Docker Compose PostgreSQL 16, strict TypeScript & ESLint, Prisma schema & initial migration with 12 SQL `CHECK` constraints.
- **Milestone 2 (Official Dataset Import & Core Guardrails):** Complete ([`db34e32`](https://github.com/Richa30407/twiggy-genie/commit/db34e328ebac7dcf74916a2b98d3402bdca5b418)) — idempotent importer/verifier for all 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`), explicit `VegType` diet & 7-allergen synonym guardrails, zero-fee budget cap, single-restaurant cart policy, IST overnight `open_hours` parser, Haversine ETA, deterministic 5-stage order lifecycle simulator, prompt-injection sanitizer/scanner, crypto helpers, shared commerce services, and 26 passing Vitest unit tests.
- **Milestone 3 (Twiggy Commerce Backend):** Complete ([`8f3e81b`](https://github.com/Richa30407/twiggy-genie/commit/8f3e81b63b1a4ef7042a97cc058d893a7c4fc94d)) — Express REST API (`/api/v1/*`), exact `POST /api/eval/token`, web-session-only human consent approval endpoint (`POST /api/v1/confirmations/:id/consent`), Helmet, strict CORS allowlist, rate limiting, `64kb` body cap, token-redacted structured logging, and 12 passing real-DB Supertest integration tests.
- **Milestone 4 (Twiggy MCP Server):** Complete ([`27ab480`](https://github.com/Richa30407/twiggy-genie/commit/27ab4804eb70fce18e54a2291c346018cbca9228)) — single authoritative implementation of the exact 8 MCP tools using official `@modelcontextprotocol/sdk` (`1.32.3`) over stateless Streamable HTTP at `/mcp` with per-user SHA-256 Bearer auth (mounted inside `apps/backend` at `:4000/mcp` and runnable standalone at `:4100/mcp`), plus 6 passing official MCP Client SDK integration tests.
- **Milestone 5 (Genie AI Web App):** Complete ([`b54fc6e`](https://github.com/Richa30407/twiggy-genie/commit/b54fc6e71cf9d2766ebf13c4d370a5584d8ee7d9)) — Next.js 15 App Router + Tailwind CSS frontend with auth, profile & MCP token manager, guardrail activity feed, restaurant search/filters, menu safety badges, single-restaurant cart with zero-fee budget bar & switch-restaurant modal, explicit human `Confirm & Place Order` card, 5-stage order tracking timeline with `PLACED`-only cancel, and multi-turn Genie AI chat dynamically loading all 8 live `/mcp` tools (Gemini default + optional OpenAI adapter, autonomous `place_order` blocked).
- **Milestone 6 (Official Evaluations & Safety Regression Suite):** Complete — live `evals/` runner testing all **40 unmodified official intents** (`34 PASS / 0 FAIL / 6 LLM_REQUIRED` in `mcp-contract` mode with zero fake LLM responses) plus **41 independent safety regression tests** (`41/41 PASS`, covering all 8 prompt-injected restaurants, all 9 closed restaurants, explicit `VegType` diet matrix, all 7 allergen synonyms, budget cap, cart conflicts, confirmation replay/expiry/tamper/human consent, `PLACED`-only cancel across all 4 later stages, and high-value `> ₹2,000` flag). Emits JSON & Markdown scorecards under gitignored `evals/reports/`. **53/53 workspace tests passing.**
- **Milestone 7 (Final Hardening & Deployment Readiness):** Pending approval after Milestone 6 report.

## Prerequisites

- Node.js `>= 20` (tested on `v22.23.5`)
- npm `>= 10`
- Docker & Docker Compose (for local PostgreSQL 16)
- Server-side `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY` with `LLM_PROVIDER=openai`) for live Genie AI chat & `--mode=llm` evals

## Local Setup

```bash
cp .env.example .env
npm install
npm run db:up          # Starts PostgreSQL 16 on localhost:5432
npm run db:migrate     # Applies Prisma migrations & CHECK constraints
npm run db:import      # Idempotent import of twiggy_genie_v1 (placed under gitignored packages/db/data/)
npm run db:verify      # Asserts exact 120 restaurants, 3,000 dishes, IDs, counts & 40 intents
npm run build          # Topological workspace build (incl. Next.js production build)
npm run typecheck
npm run lint
npm test               # Runs core + backend + MCP SDK + web + evals tests (53 tests)
npm run eval           # Runs all 40 official intents + 41 safety regression tests (writes evals/reports/latest-eval.{json,md})
npm --workspace=@twiggy/backend run dev      # Starts Commerce API + /mcp on http://localhost:4000
npm --workspace=@twiggy/web run dev          # Starts Genie AI Web App on http://localhost:3000
npm --workspace=@twiggy/mcp-server run dev   # Optional standalone MCP server on http://localhost:4100/mcp
```

### Genie AI Web App Pages (`apps/web`)
- `/` — Landing page with safety guarantees and generated editorial hero photography
- `/login`, `/signup` — Registration & login with dietary, 7-allergen, city, address, and budget setup
- `/restaurants` — Live search & filters (city, cuisine, rating, price band, open only, IST `open_now`)
- `/restaurants/[id]` — Menu with Veg/Jain/Egg/Non-Veg/allergen/spice badges, blocked-dish toggle, injection shield banner, and switch-restaurant modal
- `/cart` — Single-restaurant cart, zero-fee budget tracker, ETA breakdown, preview & explicit human confirm
- `/orders`, `/orders/[id]` — Order history & 5-stage tracking timeline with `PLACED`-only cancellation
- `/profile` — Safety profile editor, MCP Bearer Token manager (one-time copy + Claude Desktop/Cursor JSON config), and guardrail activity log
- `/genie` — Multi-turn Genie AI chat dynamically calling live `/mcp` tools, persisted session sidebar, tool-trace pills, inline `OrderPreviewCard`, and live mini-cart drawer

## Exact Required Contracts (Preserved)

- **MCP Endpoint:** `ALL /mcp` (Streamable HTTP, `Authorization: Bearer <token>`)
- **MCP Tools (8):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **Eval Token Endpoint:** `POST /api/eval/token` → returns `{ "token": "<64-char hex>" }`

### Connecting External MCP Clients (Claude Desktop / Cursor / MCP Inspector)

First issue a per-user bearer token via `POST /api/eval/token` or from `/profile`:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Then configure your Streamable HTTP MCP client:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_TOKEN>"
      }
    }
  }
}
```

### Commerce Backend Endpoints (`apps/backend`)
- `GET /health` — DB readiness check
- `POST /api/eval/token` — Exact competition eval token creation endpoint
- `POST /api/v1/auth/signup`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`
- `GET /api/v1/profile`, `PATCH /api/v1/profile` *(web session only)*
- `GET /api/v1/tokens`, `POST /api/v1/tokens`, `DELETE /api/v1/tokens/:idPrefix` *(web session only)*
- `GET /api/v1/restaurants`, `GET /api/v1/restaurants/:id`, `GET /api/v1/restaurants/:id/menu`
- `GET /api/v1/cart`, `POST /api/v1/cart/items`, `PATCH /api/v1/cart/items/:dishId`, `DELETE /api/v1/cart/items/:dishId`, `DELETE /api/v1/cart`
- `POST /api/v1/orders/preview`, `POST /api/v1/orders/place`, `GET /api/v1/orders`, `GET /api/v1/orders/:id`, `POST /api/v1/orders/:id/cancel`
- `POST /api/v1/confirmations/:id/consent` *(web session only — bearer tokens rejected with `403 WEB_SESSION_REQUIRED`)*
- `GET /api/v1/guardrail-events` *(user-scoped audit log)*

## AI Usage Log

- **26 Dec 2026 (Starter):** Claude drafted the initial starter schema, diet/allergen guard, and eval token route (`twiggy-genie-starter.zip`).
- **26 Dec 2026 (Planning & M1):** Antigravity audited both the starter archive and the official `twiggy_genie_v1` dataset, drafted and revised `implementation_plan.md` v2 incorporating all 10 corrections and 8 finalized decisions, and scaffolded the Milestone 1 monorepo foundation (workspaces, Docker Compose Postgres 16, ESLint, strict TS, Prisma schema, and SQL `CHECK` constraints).
- **26 Dec 2026 (M2):** Antigravity connected the `Richa30407/twiggy-genie` GitHub repository, implemented the idempotent `twiggy_genie_v1` importer and verifier (`packages/db`), built `@twiggy/core` guardrails, IST `open_hours` parser, Haversine ETA, deterministic 5-stage lifecycle simulator, crypto helpers, shared commerce services, and 26 passing Vitest unit tests.
- **26 Dec 2026 (M3):** Antigravity ran a targeted `npm audit` (prod vs. dev), implemented the Express Commerce Backend (`apps/backend`) with `/api/v1/*`, exact `POST /api/eval/token`, web-session-only human consent endpoint, Helmet, strict CORS, rate limiting, token-redacted logging, and 12 passing real-DB Supertest integration tests.
- **27 Dec 2026 (M4):** Antigravity implemented the single authoritative Twiggy MCP Server (`apps/mcp-server`) using `@modelcontextprotocol/sdk@1.32.3` over stateless Streamable HTTP at `/mcp` with per-user SHA-256 Bearer auth and exact 8 tools, mounted `/mcp` in `apps/backend` plus a standalone server entrypoint, enforced topological build order, and verified with 6 official MCP Client SDK integration tests (44/44 total passing).
- **27 Dec 2026 (M5):** Antigravity built the complete Genie AI Web App (`apps/web`) in Next.js 15 App Router + Tailwind CSS, generated editorial hero food photography, wired live `/mcp` Streamable HTTP dynamic tool discovery with Gemini default + optional OpenAI adapter, enforced blocked autonomous `place_order` and explicit human consent clicks, added 5 web unit tests, and passed full build/typecheck/lint/test (49/49 passing).
- **27 Dec 2026 (M6):** Antigravity reviewed all `npm audit` vulnerabilities without `--force`, built the live evaluation runner (`evals/`) executing all 40 unmodified official intents (`34 PASS / 0 FAIL / 6 LLM_REQUIRED` in `mcp-contract` mode) and 41 independent safety regression tests (`41/41 PASS`, covering all 8 prompt-injected restaurants, all 9 closed restaurants, diet/allergen/budget/cart/confirmation/consent/cancel/high-value gates), emitted JSON & Markdown scorecards, added 4 eval unit tests (53/53 passing).
