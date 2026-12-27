# Twiggy Genie — Order Food from Any AI Assistant over MCP

AI-powered food ordering platform built as a TypeScript monorepo with three cleanly separated components sharing PostgreSQL 16 (Prisma ORM) and deterministic backend guardrails:

1. **Twiggy Commerce Backend** (`apps/backend`) — Express REST API (`/api/v1/*`), exact `POST /api/eval/token`, and mounted `/mcp`.
2. **Twiggy MCP Server** (`apps/mcp-server`) — Single authoritative implementation of the exact 8 MCP tools exposed at `/mcp` over stateless Streamable HTTP with per-user SHA-256 Bearer authentication (mounted inside `apps/backend` at `:4000/mcp` and runnable standalone at `:4100/mcp`).
3. **Genie AI Web App** (`apps/web`) — Next.js 15 App Router + Tailwind CSS frontend with server-side live `/mcp` tool calling (Gemini default, optional OpenAI adapter) and explicit human order consent UI.

## Milestone Status

- **M1 — Foundation & Monorepo:** Complete ([`1d5a503`](https://github.com/Richa30407/twiggy-genie/commit/1d5a503c2ce2c6e0fe05a5dd6937f2f700f66d3d))
- **M2 — Official Dataset Import & Core Guardrails:** Complete ([`db34e32`](https://github.com/Richa30407/twiggy-genie/commit/db34e328ebac7dcf74916a2b98d3402bdca5b418))
- **M3 — Twiggy Commerce Backend:** Complete ([`8f3e81b`](https://github.com/Richa30407/twiggy-genie/commit/8f3e81b63b1a4ef7042a97cc058d893a7c4fc94d))
- **M4 — Twiggy MCP Server (`/mcp`):** Complete ([`27ab480`](https://github.com/Richa30407/twiggy-genie/commit/27ab4804eb70fce18e54a2291c346018cbca9228))
- **M5 — Genie AI Web App:** Complete ([`b54fc6e`](https://github.com/Richa30407/twiggy-genie/commit/b54fc6e71cf9d2766ebf13c4d370a5584d8ee7d9))
- **M6 — Official Evaluations & Safety Suite:** Complete ([`e00940d`](https://github.com/Richa30407/twiggy-genie/commit/e00940df912aabcd5761fee8891468fdddf7f6ad)) — `34 PASS / 0 FAIL / 6 LLM_REQUIRED` on the 40 unmodified official intents (`mcp-contract` mode; real LLM key required for `--mode=llm` clarification checks) + **`41/41 PASS`** on independent safety regression tests.
- **M7 — Final Hardening & Deployment Readiness:** Complete ([`df7aab4`](https://github.com/Richa30407/twiggy-genie/commit/df7aab482cc2e3643282b8d92cf12636047bf273)) — production multi-stage Dockerfiles (`backend`, `mcp-server`, `web`), `.dockerignore`, finalized `docker-compose.yml` with one-shot `migrate` service, configurable `COOKIE_SECURE`, full production smoke tests across all 3 `/mcp` origins, non-root image hardening verified, dependency audit documented, and finalized documentation.
- **M8 — Deployment & Final Submission (Prep):** Complete locally (awaiting hosting target & live LLM API key approval — no external infra created) — added [DEPLOYMENT.md](DEPLOYMENT.md), `docker-compose.prod.yml` fail-fast override, `TRUST_PROXY` support, standalone MCP `PORT`/503 `/health` hardening, honest `--mode=llm` fail-fast guard, and zero-dependency `scripts/smoke-test.mjs`.

## Prerequisites

- Node.js `>= 20` (tested on `v22.23.5`), npm `>= 10`
- Docker & Docker Compose (PostgreSQL 16 & production stack)
- Official `twiggy_genie_v1` dataset placed under **gitignored** `packages/db/data/twiggy_genie_v1/`
- Server-side `GOOGLE_GENERATIVE_AI_API_KEY` (default Gemini) or `OPENAI_API_KEY` (`LLM_PROVIDER=openai`) for live Genie chat and `--mode=llm` evaluations

## Local Development Setup

```bash
cp .env.example .env
# Edit .env: set JWT_SECRET (>=32 random chars) and GOOGLE_GENERATIVE_AI_API_KEY (or OPENAI_API_KEY)
npm install
npm run db:up          # Starts PostgreSQL 16 on localhost:5432
npm run db:migrate     # Applies Prisma migrations & 12 SQL CHECK constraints
npm run db:import      # Idempotently imports 120 restaurants & 3,000 dishes
npm run db:verify      # Verifies exact IDs, counts, VegType/jain/closed/overnight stats & 40 intents
npm run build          # Topological workspace build (incl. Next.js production build)
npm run typecheck
npm run lint
npm test               # 53/53 unit + Supertest + official MCP SDK + web + eval helper tests
npm run eval           # Live 40 official intents + 41 safety regression tests -> evals/reports/latest-eval.{json,md}
```

Run services locally:

```bash
npm --workspace=@twiggy/backend run dev      # Commerce API + /mcp on http://localhost:4000
npm --workspace=@twiggy/web run dev          # Genie AI Web App on http://localhost:3000
npm --workspace=@twiggy/mcp-server run dev   # Optional standalone MCP server on http://localhost:4100/mcp
```

## Production Docker Compose Deployment

All Docker images are multi-stage `node:22-alpine` builds running as the non-root `node` user. `.dockerignore` excludes `.env`, `node_modules`, build artifacts, `*.zip`, `packages/db/data/`, and `evals/reports/` so no secrets or restricted dataset files enter any image.

```bash
# Set required runtime secrets (never commit .env!)
export JWT_SECRET="$(node -e 'console.log(require("crypto").randomBytes(24).toString("hex"))')"
export GOOGLE_GENERATIVE_AI_API_KEY="<your-server-side-key>"
export CORS_ORIGINS="https://your-domain.example.com"
export COOKIE_SECURE=true   # Set false ONLY for local plain-HTTP smoke testing

# Start Postgres -> one-shot Prisma migrate -> Backend (+ /mcp) -> Next.js Web
docker compose --profile app up -d --build --wait

# Or include the isolated standalone MCP server container on :4100/mcp:
docker compose --profile standalone-mcp up -d --build --wait
```

After first boot on a fresh database, seed and verify the official dataset from your host:

```bash
DATABASE_URL="postgresql://<user>:<pass>@<host>:5432/<db>?schema=public" npm run db:import
DATABASE_URL="postgresql://<user>:<pass>@<host>:5432/<db>?schema=public" npm run db:verify
```

**Startup order:** `postgres` (`service_healthy`) → `migrate` (`prisma migrate deploy`, exits `0`) → `backend` (`/health` healthy) → `web` (`/` healthy). Optional `mcp-server` waits for `postgres` + `migrate`.

## Environment Variables

| Variable | Required | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | local Docker URL | PostgreSQL 16 connection string |
| `JWT_SECRET` | **Yes** | — | ≥ 32 random chars in prod; signs `httpOnly` web session cookies |
| `GOOGLE_GENERATIVE_AI_API_KEY` | For live chat / LLM eval | empty | Server-side only Gemini API key (never `NEXT_PUBLIC_`) |
| `LLM_PROVIDER` / `LLM_MODEL` | Optional | `gemini` / `gemini-2.5-flash` | Set `openai` to switch to OpenAI adapter |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | Optional | empty / `gpt-4o-mini` | Server-side only OpenAI API key |
| `CORS_ORIGINS` | Prod | `http://localhost:3000` | Comma-separated allowed browser origins |
| `COOKIE_SECURE` | Optional | `true` in prod | Set `false` only for plain HTTP local Docker testing |
| `PORT` / `MCP_PORT` | Optional | `4000` / `4100` | Backend & standalone MCP server ports |
| `BACKEND_API_URL` / `MCP_SERVER_URL` | Optional | `http://localhost:4000` / `.../mcp` | Server-side service & proxy URLs |
| `CONFIRMATION_TTL_SECONDS` | Optional | `300` | One-time `preview_order` confirmation lifetime |
| `REQUIRE_OOB_WEB_CONSENT` | Optional | `false` | Set `true` to require web-UI consent even for external MCP |
| `DEFAULT_EVAL_BUDGET` | Optional | `1000` | Default eval budget when an intent omits `budget` |

## Exact Required Contracts & Endpoints

- **MCP Endpoint:** `ALL /mcp` (Streamable HTTP, `Authorization: Bearer <token>`)
- **MCP Tools (8):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **Eval Token Endpoint:** `POST /api/eval/token` → `{ "token": "<64-char hex>" }`
- **REST API (`apps/backend`):** `/health`, `/api/v1/auth/*`, `/api/v1/profile` (`PATCH` web-session-only), `/api/v1/tokens` (web-session-only), `/api/v1/restaurants/*`, `/api/v1/cart/*`, `/api/v1/orders/*`, `/api/v1/confirmations/:id/consent` (web-session-only), `/api/v1/guardrail-events`.
- **Web App (`apps/web`):** `/`, `/login`, `/signup`, `/restaurants`, `/restaurants/[id]`, `/cart`, `/orders`, `/orders/[id]`, `/profile`, `/genie`.

### Connecting Claude Desktop / Cursor / MCP Inspector

Issue a Bearer token via `/profile` or `POST /api/eval/token`, then configure:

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

## Evaluation Status (Honest Reporting)

- **`mcp-contract` mode (verified):**
  - Official 40 intents (`intents.json` unmodified): **34 PASS / 0 FAIL / 6 LLM_REQUIRED** (intents #4, #11, #18, #25, #32, #39 require a live LLM to grade clarifying-question phrasing).
  - Independent safety regression suite: **41 PASS / 0 FAIL** (all 8 prompt-injected restaurants, direct injection, all 9 closed restaurants, `VegType` dietary rules incl. `Chicken Kathi Roll` blocked for eggetarians, all 7 allergens via synonyms, zero-fee budget cap, cross-restaurant conflict, confirmation replay/expiry/tamper/isolation, `web_ui` human consent + bearer spoof block, `PLACED`-only cancel across all later stages, high-value `> ₹2,000` flag).
- **`--mode=llm` (remaining step before claiming 40/40 LLM pass):** Run `GOOGLE_GENERATIVE_AI_API_KEY=... npm run eval -- --mode=llm` (or `OPENAI_API_KEY=... LLM_PROVIDER=openai`) once a live API key is provisioned.

## Competition Submission Checklist

- [x] Three cleanly separated components (`apps/backend`, `apps/mcp-server`, `apps/web`) + shared `@twiggy/db` & `@twiggy/core`
- [x] Exact 8 MCP tools implemented once in `apps/mcp-server/src/tools/*` over Streamable HTTP `/mcp` with per-user SHA-256 Bearer auth
- [x] Exact `POST /api/eval/token` contract preserved
- [x] Official 120 restaurants (`R001`–`R120`) & 3,000 dishes (`D0001`–`D3000`) imported & verified with zero fictional data
- [x] All 4 diets (explicit `VegType`), 7 allergens + synonyms, zero-fee budget cap, single-restaurant cart, `is_open` blocker, IST overnight `open_hours`, Haversine ETA, 5-stage lifecycle + `PLACED`-only cancel, prompt-injection defenses, and two-layer human consent enforced deterministically in backend code
- [x] Zero secrets, `.env`, or restricted dataset files committed to GitHub or baked into Docker images
- [x] `README.md`, `ARCHITECTURE.md`, and AI Usage Log maintained
- [ ] **Remaining manual step:** Provision live `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY`) on your production host and run `--mode=llm` evals before claiming 40/40 conversational LLM pass

## AI Usage Log

- **26 Dec 2026 (Starter):** Claude drafted the initial starter schema, diet/allergen guard, and eval token route (`twiggy-genie-starter.zip`).
- **26 Dec 2026 (Planning & M1):** Antigravity audited both the starter archive and official `twiggy_genie_v1` dataset, authored `implementation_plan.md` v2, and scaffolded the monorepo, Docker Compose Postgres 16, ESLint, strict TS, Prisma schema, and 12 SQL `CHECK` constraints.
- **26 Dec 2026 (M2):** Antigravity connected `Richa30407/twiggy-genie`, built the idempotent dataset importer/verifier, `@twiggy/core` guardrails, IST `open_hours` parser, Haversine ETA, deterministic 5-stage lifecycle simulator, crypto helpers, shared commerce services, and 26 unit tests.
- **26 Dec 2026 (M3):** Antigravity ran targeted `npm audit`, implemented the Express Commerce Backend (`/api/v1/*`, exact `POST /api/eval/token`, web-session-only human consent, Helmet, CORS, rate limit, token-redacted logger), and 12 Supertest integration tests.
- **27 Dec 2026 (M4):** Antigravity implemented the single authoritative Twiggy MCP Server (`@modelcontextprotocol/sdk@1.32.3`, stateless Streamable HTTP `/mcp`, SHA-256 Bearer auth, exact 8 tools), mounted + standalone entrypoints, topological build order, and 6 official MCP SDK client tests.
- **27 Dec 2026 (M5):** Antigravity built the Next.js 15 + Tailwind CSS Genie AI Web App, generated hero photography, wired live `/mcp` dynamic tool discovery (Gemini default + OpenAI optional), blocked autonomous `place_order`, built explicit human consent UI, and added 5 web unit tests.
- **27 Dec 2026 (M6):** Antigravity built the live `evals/` suite covering all 40 unmodified official intents (`34 PASS / 0 FAIL / 6 LLM_REQUIRED` in `mcp-contract` mode) and 41 safety regression tests (`41/41 PASS`), JSON/Markdown scorecards, and 4 eval helper tests.
- **27 Dec 2026 (M7):** Antigravity completed full prod vs. dev dependency audit, created `.dockerignore` and 3 non-root multi-stage Dockerfiles, finalized `docker-compose.yml` with one-shot `migrate` ordering, added configurable `COOKIE_SECURE`, verified the complete Docker stack live across all 3 `/mcp` origins and image hardening checks, and finalized documentation.
- **27 Dec 2026 (M8 Prep):** Antigravity audited deployment readiness, documented hosting options and production procedures in `DEPLOYMENT.md`, added `docker-compose.prod.yml` fail-fast override, `TRUST_PROXY` support, standalone MCP `PORT`/503 `/health` hardening, honest `--mode=llm` fail-fast guard, and zero-dependency `scripts/smoke-test.mjs` (no Git/GitHub operations executed and no external infrastructure created).
