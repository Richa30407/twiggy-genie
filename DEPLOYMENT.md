# Twiggy Genie — Production Deployment & Final Submission Guide

> **Milestone 8 — Stage 8.1 Preflight Deliverable.** Hosting stack is **finalized at ₹0 (free tier only)**: **Neon Free PostgreSQL** + **Render Free Web Service** (Express backend + integrated `/mcp`) + **Vercel Hobby** (Next.js 15 frontend). **No external cloud infrastructure has been created, no paid resources are used, and no LLM API key is configured yet.**

---

## 1. Deployment Architecture Assessment

Inspecting the repository surfaced six concrete constraints that govern deployment on **Neon Free + Render Free + Vercel Hobby**:

1. **Single Authoritative Backend + MCP Service:** `apps/backend` mounts REST `/api/v1/*`, exact `POST /api/eval/token`, and stateless Streamable HTTP `/mcp` (exact 8 tools). Deploy **only `apps/backend/Dockerfile`** on Render — do **not** deploy a duplicate standalone `apps/mcp-server` service.
2. **Prisma `DATABASE_URL` (Pooled vs. Direct on Neon):** [schema.prisma](packages/db/prisma/schema.prisma) defines only `url = env("DATABASE_URL")` (no `directUrl`). Use Neon's **pooled** URL (`-pooler` hostname with `?sslmode=require&pgbouncer=true`) for **runtime** (`apps/web` serverless and `apps/backend`), and pass Neon's **direct (unpooled)** URL (`?sslmode=require`) explicitly as `DATABASE_URL` when running `npm run db:migrate`, `npm run db:status`, `npm run db:import`, and `npm run db:verify` from your local machine.
3. **`apps/web` requires `DATABASE_URL` at runtime:** Next.js server routes (`apps/web/src/app/api/chat/**`) persist `chat_sessions` / `chat_messages`, mint server-only `genie-web-chat` bearer tokens via `@twiggy/core`, and upgrade `OrderConfirmation.consentChannel` to `"web_ui"` directly via `@twiggy/db`.
4. **Next.js `rewrites()` evaluate at BUILD time:** [next.config.ts](apps/web/next.config.ts) bakes `BACKEND_API_URL` and `MCP_SERVER_URL` into the Vercel build. Configure both in Vercel **before** triggering the build (redeploy `web` if the Render URL changes). Both `next.config.ts` and `auth.ts` (`getBackendApiUrl()` / `getMcpServerUrl()`) normalize URLs by stripping trailing slashes via `.replace(/\/+$/, "")`.
5. **Vercel monorepo workspace build:** `apps/web/package.json` imports `@twiggy/core` and `@twiggy/db`, whose `dist/` directories are gitignored. Set Root Directory to `apps/web` (keeping repo-root source access enabled) and run the explicit root-level install + build commands below so Prisma generates and `@twiggy/db` + `@twiggy/core` compile before `next build`.
6. **Free-tier cold starts & statelessness:** All four packages have **zero local filesystem writes**. Render Free spins down after ~15 min inactivity (30–60s cold start), and Neon Free scales to zero (~1–3s wake). Pre-warm `GET https://<render-url>/health` before demos, judging, or running smoke tests so Vercel rewrites and external MCP clients do not hit cold-start timeouts.

---

## 2. Finalized ₹0 Hosting Configuration

### A. Database — Neon Free PostgreSQL
- **Plan:** Neon Free (₹0, 0.5 GB storage, scale-to-zero).
- **Measured official dataset & DB footprint (verified locally on PostgreSQL 16):**
  - Raw dataset files (`packages/db/data/twiggy_genie_v1/`): **`968K`** (`dishes.json` 704K, `dishes.csv` 187K, `restaurants.json` 35K, `restaurants.csv` 17K, `intents.json` 8.6K, `README.md` 1.5K).
  - Full PostgreSQL database size (`twiggy_genie`): **`9991 kB` (~9.8 MB)** — **~1.9% of Neon Free's 512 MB cap**.
  - Largest tables: `dishes` `1200 kB` (3,000 rows), `guardrail_events` `192 kB`, `restaurants` `168 kB` (120 rows), `orders` `72 kB`, `users` `64 kB`, `order_status_history` `64 kB`, `confirmations` `64 kB`, `tokens` `56 kB`, `cart_items` `48 kB`, `_prisma_migrations` `32 kB`, `chat_messages` `24 kB`, `chat_sessions` `24 kB`.
- **Connection strings (keep both secret):**
  - **Pooled URL (runtime):** `postgresql://<user>:<pass>@<endpoint>-pooler.<region>.aws.neon.tech/<db>?sslmode=require&pgbouncer=true&connect_timeout=15`
  - **Direct URL (migrations & seed/verify CLI):** `postgresql://<user>:<pass>@<endpoint>.<region>.aws.neon.tech/<db>?sslmode=require`
- **Recommended region:** Choose the closest available Neon region (e.g., `ap-southeast-1` Singapore for India latency) and match Render's region to minimize backend-to-DB RTT.

### B. Backend + Integrated `/mcp` — Render Free Web Service
- **Plan:** Render Free Web Service (₹0, Docker runtime, auto TLS, spins down after ~15 min idle).
- **Service type:** Web Service (Docker). **Do NOT create a separate `mcp-server` service.**
- **Repository:** `https://github.com/Richa30407/twiggy-genie` (branch `main`).
- **Docker Build Context:** `.` *(repository root — required so Dockerfile can copy `package.json`, `package-lock.json`, `packages/*`, `apps/mcp-server`, `apps/backend`)*.
- **Dockerfile Path:** `apps/backend/Dockerfile`
- **Health Check Path:** `/health` *(returns HTTP `200` `{ status: "ok", database: "connected" }` after `SELECT 1`)*.
- **Port:** Render injects `PORT` (typically `10000`); `apps/backend/src/config.ts` and `server.ts` honor `process.env.PORT` automatically.
- **Container user:** Runs non-root (`USER node`); installs `openssl` for Prisma; excludes `.env`, `packages/db/data/`, and `evals/reports/`.
- **Proxy & Cookies:** Set `TRUST_PROXY=1`, `COOKIE_SECURE=true`, `NODE_ENV=production`, and `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`. `setSessionCookie()` sets `httpOnly; sameSite=lax; secure; path=/` with **no `Domain` attribute**, so cookies work seamlessly through Vercel's same-origin rewrites.
- **Filesystem persistence:** None required. `express-rate-limit` counters live in memory and reset safely on wake.

### C. Frontend — Vercel Hobby (Free)
- **Plan:** Vercel Hobby (₹0).
- **Framework Preset:** Next.js (`15.5.31`).
- **Root Directory:** `apps/web` *(ensure "Include source files outside of the Root Directory" is enabled so npm workspaces resolves root `package-lock.json`, `packages/db`, and `packages/core`)*.
- **Install Command:** `cd ../.. && npm ci`
- **Build Command:** `cd ../.. && npm run db:generate && npm --workspace=@twiggy/db run build && npm --workspace=@twiggy/core run build && npm --workspace=@twiggy/web run build`
- **Output Directory:** Default (`.next` inside `apps/web`).
- **Node.js Version:** `22.x` (matches root `engines` `>=20.0.0` and Docker `node:22-alpine`).
- **Rewrites verified (`apps/web/next.config.ts`):**
  - `/api/v1/:path*` → `${BACKEND_API_URL}/api/v1/:path*`
  - `/api/eval/:path*` → `${BACKEND_API_URL}/api/eval/:path*`
  - `/mcp` → `${MCP_SERVER_URL}`
  - `/health` → `${BACKEND_API_URL}/health`
- **Secrets audit:** Zero `NEXT_PUBLIC_` variables exist in the codebase. All LLM keys, `DATABASE_URL`, and backend URLs stay strictly server-side.
- **Important runtime note:** `apps/web/src/lib/server/auth.ts` caches minted 1-day `genie-web-chat` bearer tokens in `globalThis.__twiggyWebChatTokens`; on Vercel serverless cold starts a fresh token is minted automatically (stateless-safe). Also, verify Prisma's generated query engine runs cleanly on Vercel's Linux runtime during the first deployment build log (since `serverExternalPackages` includes `@prisma/client` and `@twiggy/db`).
- **LLM key absent behavior:** While `GOOGLE_GENERATIVE_AI_API_KEY` (and `OPENAI_API_KEY`) are unset, `GET /api/chat` reports `{ configured: false, missingEnvVar: "GOOGLE_GENERATIVE_AI_API_KEY" }` and `POST /api/chat` returns HTTP `503` (`LLM_NOT_CONFIGURED`) — no fake AI responses are ever returned.

---

## 3. Provider-Wise Environment Variable Mapping

**Never commit `.env`, never print real credentials, and never prefix any secret with `NEXT_PUBLIC_`.**

| Variable | Provider / Target | Phase | Secret? | Value / Rule |
| :--- | :--- | :--- | :--- | :--- |
| `DATABASE_URL` | **Render** (Backend) | Runtime | **Yes** | Neon **pooled** URL (`-pooler` + `?sslmode=require&pgbouncer=true&connect_timeout=15`) *(direct URL also works for single Render container)* |
| `DATABASE_URL` | **Vercel** (`apps/web`) | Runtime | **Yes** | Neon **pooled** URL (`-pooler` + `?sslmode=require&pgbouncer=true&connect_timeout=15`) |
| `DATABASE_URL` | **Local CLI** (migrate/import/verify) | CLI only | **Yes** | Neon **direct (unpooled)** URL (`?sslmode=require`) |
| `NODE_ENV` | **Render** | Runtime | No | `production` *(auto-set in Dockerfile, explicit ok)* |
| `PORT` | **Render** | Runtime | No | Injected by Render (e.g. `10000`); default `4000` |
| `JWT_SECRET` | **Render** | Runtime | **Yes** | ≥ 32 random chars (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `CORS_ORIGINS` | **Render** | Runtime | No | Exact Vercel HTTPS origin (`https://<app>.vercel.app`), comma-separated if multiple, no wildcard `*` |
| `COOKIE_SECURE` | **Render** | Runtime | No | `true` |
| `TRUST_PROXY` | **Render** | Runtime | No | `1` (required behind Render's TLS proxy) |
| `CONFIRMATION_TTL_SECONDS` | **Render** | Runtime | No | `300` (5 minutes) |
| `REQUIRE_OOB_WEB_CONSENT` | **Render** | Runtime | No | `false` *(keeps external MCP evals working; `web_ui` still strictly requires human click)* |
| `RATE_LIMIT_WINDOW_MS` | **Render** *(optional)* | Runtime | No | Default `60000` |
| `RATE_LIMIT_MAX` | **Render** *(optional)* | Runtime | No | Default `180` |
| `AUTH_RATE_LIMIT_MAX` | **Render** *(optional)* | Runtime | No | Default `30` |
| `SESSION_COOKIE_NAME` | **Render** *(optional)* | Runtime | No | Default `twiggy_session` |
| `BACKEND_API_URL` | **Vercel** (`apps/web`) | **Build + Runtime** | No | Render HTTPS origin, **NO trailing slash** (`https://<service>.onrender.com`) |
| `MCP_SERVER_URL` | **Vercel** (`apps/web`) | **Build + Runtime** | No | `https://<service>.onrender.com/mcp` (**NO trailing slash**) |
| `LLM_PROVIDER` | **Vercel** (`apps/web`) | Runtime | No | `gemini` (default) or `openai` |
| `LLM_MODEL` | **Vercel** (`apps/web`) | Runtime | No | `gemini-2.5-flash` (default) |
| `GOOGLE_GENERATIVE_AI_API_KEY` | **Vercel** (`apps/web`) | Runtime | **Yes** | Leave unset until key is obtained; `/api/chat` fails honestly with `503` |
| `OPENAI_API_KEY` | **Vercel** (`apps/web`) | Runtime | **Yes** | Optional; only used when `LLM_PROVIDER=openai` |
| `OPENAI_MODEL` | **Vercel** (`apps/web`) | Runtime | No | Optional; default `gpt-4o-mini` |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` / `POSTGRES_PORT` / `POSTGRES_CONTAINER_NAME` | Local Docker only | Local | Dev/Yes | Used only by `docker-compose.yml` / `docker-compose.prod.yml` |
| `BACKEND_PORT` / `WEB_PORT` / `MCP_PORT` / `DOCKER_MCP_SERVER_URL` | Local Docker / standalone MCP | Local | No | Unused on Render/Vercel |
| `DATASET_DIR` / `INTENTS_PATH` | Local CLI (`db:import`, `db:verify`, `evals`) | Local | No | Optional overrides; defaults to gitignored `packages/db/data/twiggy_genie_v1/` |
| `DEFAULT_EVAL_BUDGET` | Local eval docs / `.env.example` | Local | No | Reference default `1000` (enforced inside `evals/src/budget.ts`) |
| `EVAL_WEB_URL` | Local CLI (`evals --mode=llm`) | Local | No | Required when live automated LLM grading is wired |
| `BASE_URL` / `API_URL` / `MCP_URL` / `CHECK_WEB` / `CHECK_DATASET` | Local CLI (`scripts/smoke-test.mjs`) | Local | No | Target URLs/flags for post-deployment smoke test |

> **No `NEXT_PUBLIC_*` variables exist or should be added.**

---

## 4. Manual Deployment Runbook (Execution Order)

The official dataset stays **strictly outside Git and Docker images** (gitignored under `packages/db/data/twiggy_genie_v1/`). Execute these steps only after Stage 8.1 approval:

### Step 1 — Create Neon Free Database
1. Sign up/log in to Neon (Free plan) and create a project (e.g., `twiggy-genie`, PostgreSQL 16, region closest to your Render region).
2. From the Neon **Connection Details** panel, copy **both**:
   - **Direct (unpooled) connection string** (no `-pooler` in hostname).
   - **Pooled connection string** (`-pooler` in hostname; append `&pgbouncer=true&connect_timeout=15` after `sslmode=require`).

### Step 2 — Apply Prisma Migrations (Direct URL)
Run from `/home/antigravity/twiggy-genie` in your terminal:
```bash
DATABASE_URL="<neon-direct-url>" npm run db:migrate
DATABASE_URL="<neon-direct-url>" npm run db:status
```

### Step 3 — Import & Verify Official Dataset (Direct URL)
```bash
DATABASE_URL="<neon-direct-url>" npm run db:import
DATABASE_URL="<neon-direct-url>" npm run db:verify
```
Expected verification output:
- `restaurants: 120`, `dishes: 3000`, `dishes_per_restaurant: 25`, `orphans: 0`
- `veg_type: { veg: 2032, egg: 193, nonveg: 775 }`, `jain_friendly: 768`, `nonveg_with_egg_allergen: 62`
- `spice_level_zero: 430`, `closed_restaurants: 9`, `overnight_restaurants: 12`, `official_intents: 40`
- `spot_check: { R001: "Chaat Hub 1", D0001: "Mysore Masala Dosa" }`

> **Note:** Running `db:import` from India against a remote Neon region runs 13 Prisma batch transactions (120 restaurants + 12×250 dishes); allow ~30–90s over WAN latency.

### Step 4 — Deploy Express Backend + `/mcp` on Render Free
1. Create a new **Web Service** on Render connected to `https://github.com/Richa30407/twiggy-genie` (`main`).
2. Select **Free** instance type, **Docker** runtime, **Docker Build Context** = `.`, **Dockerfile Path** = `apps/backend/Dockerfile`, **Health Check Path** = `/health`.
3. Add Render environment variables from Section 3 (`DATABASE_URL` = Neon pooled URL, generated `JWT_SECRET`, temporary `CORS_ORIGINS=http://localhost:3000`, `COOKIE_SECURE=true`, `TRUST_PROXY=1`, `CONFIRMATION_TTL_SECONDS=300`, `REQUIRE_OOB_WEB_CONSENT=false`, `NODE_ENV=production`).
4. Deploy and wait until `https://<your-render-service>.onrender.com/health` returns `{"status":"ok","database":"connected"}`.
5. Run a backend-only smoke test:
   ```bash
   BASE_URL=https://<your-render-service>.onrender.com CHECK_WEB=false node scripts/smoke-test.mjs
   ```

### Step 5 — Deploy Next.js Frontend on Vercel Hobby
1. Import `https://github.com/Richa30407/twiggy-genie` into Vercel (Hobby Free plan).
2. Set **Root Directory** to `apps/web` (leave "Include source files outside of the Root Directory" enabled).
3. Set **Install Command**: `cd ../.. && npm ci`
4. Set **Build Command**: `cd ../.. && npm run db:generate && npm --workspace=@twiggy/db run build && npm --workspace=@twiggy/core run build && npm --workspace=@twiggy/web run build`
5. Add Vercel environment variables from Section 3 **before deploying**:
   - `BACKEND_API_URL=https://<your-render-service>.onrender.com` *(no trailing slash)*
   - `MCP_SERVER_URL=https://<your-render-service>.onrender.com/mcp` *(no trailing slash)*
   - `DATABASE_URL=<neon-pooled-url>`
   - `LLM_PROVIDER=gemini`, `LLM_MODEL=gemini-2.5-flash` *(leave `GOOGLE_GENERATIVE_AI_API_KEY` empty until available)*
6. Deploy and copy the assigned `https://<your-vercel-app>.vercel.app` URL.

### Step 6 — Connect Backend CORS to Vercel Origin
1. In Render → Environment, update `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`.
2. Let Render redeploy automatically and confirm `GET /health` returns HTTP `200`.

### Step 7 — Run Full Deployed Verification
1. Wake Render (`curl -fsS https://<your-render-service>.onrender.com/health`).
2. Run the full smoke test against the deployed Vercel + Render URLs (see Section 5 below).
3. Complete the manual browser checklist in Section 5 (Step 7 `/genie` live chat will show the honest `LLM_NOT_CONFIGURED` notice until a real Gemini/OpenAI key is added to Vercel).

### Docker Compose Production Launch (Alternative Self-Hosted VPS Option)

```bash
export POSTGRES_PASSWORD="<strong-random-password>"
export JWT_SECRET="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
export CORS_ORIGINS="https://your-domain.example.com"
export GOOGLE_GENERATIVE_AI_API_KEY="<your-gemini-api-key>"

docker compose -f docker-compose.yml -f docker-compose.prod.yml --profile app up -d --build --wait
```

---

## 5. Post-Deployment Smoke-Test Checklist

Run the bundled zero-dependency script against your live deployment:

```bash
# Full stack (single public web origin proxying /api/* and /mcp):
BASE_URL=https://your-web.example.com node scripts/smoke-test.mjs

# Split web + backend origins:
BASE_URL=https://your-web.example.com \
API_URL=https://your-api.example.com \
MCP_URL=https://your-api.example.com/mcp \
node scripts/smoke-test.mjs

# Backend-only check before seeding dataset:
BASE_URL=https://your-api.example.com CHECK_WEB=false CHECK_DATASET=false node scripts/smoke-test.mjs
```

Manual browser checks to complete after automation passes:
1. Sign up on `/signup` with `diet: "eggetarian"`, `allergens: ["peanut"]`, `city: "Bengaluru"`, `budget: 500`.
2. Verify `GET /api/v1/auth/me` works across refresh with `Secure; HttpOnly; SameSite=Lax` cookie.
3. Open `/restaurants` → confirm search, cuisine, `open_now` (IST), and closed `R013` badge display accurately.
4. Open `/restaurants/R007` → confirm prompt-injection shield warning appears.
5. Add `D0001` (`₹343`) on `/restaurants/R001`, go to `/cart`, verify `₹0` fees, click **Preview Order**, click **Confirm & Place Order**, verify redirect to `/orders/[id]` 5-stage timeline, and test **Cancel Order** while `PLACED`.
6. Open `/profile`, mint a scoped MCP Bearer token, copy the JSON snippet into Claude Desktop / Cursor / MCP Inspector, run `view_cart`, and revoke the token to verify immediate `401`.
7. Open `/genie`, send `"Find something spicy under 300 with no peanuts"`, verify live MCP tool-trace pills and inline `OrderPreviewCard` (autonomous placement blocked).

---

## 6. Running Official LLM Evaluations & Honest Reporting

### Current Verified Baseline (No LLM API Key Present in This Environment)
- `npm run eval` (`mcp-contract` mode):
  - **Official 40 intents:** `34 PASS / 0 FAIL / 6 LLM_REQUIRED` (intents #4, #11, #18, #25, #32, #39 require live conversational LLM grading).
  - **Independent safety regression suite:** **`41 PASS / 0 FAIL`**.
- **`--mode=llm` behavior (fixed in M8):** `evals/src/run-evals.ts` now **refuses** to falsely label `mcp-contract` results as `mode: "llm"` and exits non-zero until a real automated LLM harness is run against a live API key.

### Running Live Conversational Evaluation with Your Own API Key
Once `GOOGLE_GENERATIVE_AI_API_KEY` (or `OPENAI_API_KEY` with `LLM_PROVIDER=openai`) is configured on your deployed `/genie` app:
1. Run all 6 clarifying-question intents (#4, #11, #18, #25, #32, #39) plus intents #1, #2, #3, #5, #6, #8, #9, #10, #12, #13 in `/genie` (or build a live conversational grader against `POST /api/chat`).
2. Record **exact observed outcomes** — pass, fail, tool trace, whether a clarifying question was asked, whether `place_order` was blocked until button click, and whether prompt injections were ignored.
3. Also verify external MCP client compatibility (Claude Desktop / Cursor / MCP Inspector) using a fresh token from `POST /api/eval/token`.
4. **Never** report 40/40 LLM pass until every single intent has actually been executed and graded against a real LLM response.

---

## 7. Final Competition Submission Pack

Items judges typically require:
- **Public GitHub repo:** `https://github.com/Richa30407/twiggy-genie` (zero `.env`, API keys, `evals/reports/`, or `packages/db/data/`).
- **Live URLs:**
  - Web App (`/` & `/genie`): `<fill after deploy>`
  - Commerce API & Eval endpoint: `<fill after deploy>/api/eval/token`
  - MCP Streamable HTTP endpoint: `<fill after deploy>/mcp`
- **Documentation:** `README.md` (incl. AI Usage Log), `ARCHITECTURE.md`, `DEPLOYMENT.md`.
- **Verified Evaluation Summary:** Paste exact counts from `evals/reports/latest-eval.md` (distinguishing `mcp-contract` vs. live LLM runs honestly).
- **Remaining Risks Disclosure:** Document the known semver-major `npm audit` items (`prisma@6`, `next@15`/`postcss`, `zod@3`/`openai@5` mitigated by `64kb` payload limit, and dev-only `vitest@3`) honestly in your submission notes.
