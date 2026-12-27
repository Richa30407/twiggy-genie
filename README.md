# Twiggy Genie — Order Food from Any AI Assistant over MCP

AI-powered food ordering platform built as a TypeScript monorepo with three cleanly separated components sharing PostgreSQL (Prisma ORM) and deterministic backend guardrails:

1. **Twiggy Commerce Backend** (`apps/backend`) — Express REST API & `POST /api/eval/token`.
2. **Twiggy MCP Server** (`apps/mcp-server`) — Single authoritative implementation of the 8 required MCP tools exposed at `/mcp` over Streamable HTTP with per-user Bearer token authentication.
3. **Genie AI Web App** (`apps/web`) — Next.js + Tailwind CSS UI and server-side LLM orchestrator consuming live `/mcp` tools.

## Project Status

- **Milestone 1 (Foundation & Monorepo):** Complete ([`1d5a503`](https://github.com/Richa30407/twiggy-genie/commit/1d5a503c2ce2c6e0fe05a5dd6937f2f700f66d3d)) — workspaces, Docker Compose PostgreSQL 16, strict TypeScript & ESLint, Prisma schema & initial migration with 12 SQL `CHECK` constraints.
- **Milestone 2 (Official Dataset Import & Core Guardrails):** Complete ([`db34e32`](https://github.com/Richa30407/twiggy-genie/commit/db34e328ebac7dcf74916a2b98d3402bdca5b418)) — idempotent importer/verifier for all 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`), explicit `VegType` diet & 7-allergen synonym guardrails, zero-fee budget cap, single-restaurant cart policy, IST overnight `open_hours` parser, Haversine ETA, deterministic 5-stage order lifecycle simulator, prompt-injection sanitizer/scanner, crypto helpers, shared commerce services, and 26 passing Vitest unit tests.
- **Milestone 3 (Twiggy Commerce Backend):** Complete ([`8f3e81b`](https://github.com/Richa30407/twiggy-genie/commit/8f3e81b63b1a4ef7042a97cc058d893a7c4fc94d)) — Express REST API (`/api/v1/*`), exact `POST /api/eval/token`, web-session-only human consent approval endpoint (`POST /api/v1/confirmations/:id/consent`), Helmet, strict CORS allowlist, rate limiting, `64kb` body cap, token-redacted structured logging, and 12 passing real-DB Supertest integration tests.
- **Milestone 4 (Twiggy MCP Server):** Complete — single authoritative implementation of the exact 8 MCP tools using official `@modelcontextprotocol/sdk` (`1.32.3`) over stateless Streamable HTTP at `/mcp` with per-user SHA-256 Bearer auth (mounted inside `apps/backend` at `:4000/mcp` and runnable standalone at `:4100/mcp`), plus 6 passing official MCP Client SDK integration tests (44/44 total).
- **Milestones 5–7:** Pending approval after each milestone completion report.

## Prerequisites

- Node.js `>= 20` (tested on `v22.23.5`)
- npm `>= 10`
- Docker & Docker Compose (for local PostgreSQL 16)

## Local Setup

```bash
cp .env.example .env
npm install
npm run db:up          # Starts PostgreSQL 16 on localhost:5432
npm run db:migrate     # Applies Prisma migrations & CHECK constraints
npm run db:import      # Idempotent import of twiggy_genie_v1 (placed under gitignored packages/db/data/)
npm run db:verify      # Asserts exact 120 restaurants, 3,000 dishes, IDs, counts & 40 intents
npm run build          # Topological workspace build
npm run typecheck
npm run lint
npm test               # Runs core + backend + official MCP SDK tests (44 tests)
npm --workspace=@twiggy/backend run dev      # Starts Commerce API + /mcp on http://localhost:4000
npm --workspace=@twiggy/mcp-server run dev   # Optional standalone MCP server on http://localhost:4100/mcp
```

## Exact Required Contracts (Preserved)

- **MCP Endpoint:** `ALL /mcp` (Streamable HTTP, `Authorization: Bearer <token>`)
- **MCP Tools (8):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **Eval Token Endpoint:** `POST /api/eval/token` → returns `{ "token": "<64-char hex>" }`

### Connecting External MCP Clients (Claude Desktop / Cursor / MCP Inspector)

First issue a per-user bearer token via `POST /api/eval/token` (or your profile token manager in Milestone 5):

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
