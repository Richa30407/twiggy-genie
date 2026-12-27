# Twiggy Genie — Architecture & Security Record

## 1. Component Architecture

```mermaid
flowchart TB
    Browser["Web Browser"] --> Web["apps/web (Next.js 15 + Tailwind)<br/>Port 3000 · /api/chat + Proxies"]
    ExtAI["External AI Clients<br/>(Claude Desktop, Cursor, MCP Inspector)"] --> MCP["apps/mcp-server (Twiggy MCP Server)<br/>Stateless Streamable HTTP /mcp"]
    Eval["Evaluation Harness<br/>(40 official + 41 safety tests)"] --> Backend["apps/backend (Commerce Backend)<br/>Port 4000 · REST + POST /api/eval/token"]
    Eval --> MCP
    Web --> MCP
    Web --> Backend
    MCP --> Core["packages/core<br/>(Deterministic Guardrails & Services)"]
    Backend --> Core
    Core --> DB["packages/db<br/>(Prisma ORM + PostgreSQL 16)"]
```

- **Single authoritative MCP implementation:** All 8 required tools live exclusively under `apps/mcp-server/src/tools/*` and delegate to `@twiggy/core`. Both `apps/backend` (`:4000/mcp`) and the standalone MCP container (`:4100/mcp`) serve the exact same router.
- **Shared persistence:** `packages/db` owns the Prisma schema, SQL `CHECK` migrations, and idempotent `twiggy_genie_v1` importer/verifier (120 restaurants `R001`–`R120`, 3,000 dishes `D0001`–`D3000`).

## 2. Finalized Architectural & Policy Decisions

1. **Dietary Classification (`VegType` enum):** `veg`, `egg`, `nonveg` from `dishes.json`.
   - `veg`: `veg_type === 'veg'` and no `egg` allergen.
   - `jain`: `veg_type === 'veg'`, `jain_friendly === true`, and no `egg` allergen.
   - `eggetarian`: `veg_type === 'veg' || veg_type === 'egg'` (blocks all 62 `nonveg` dishes containing `egg` allergen, e.g. `D0503` *Chicken Kathi Roll*).
   - `nonveg`: all `veg_type` allowed (allergens still enforced).
2. **Spice Level:** Integer `0..5` (dataset contains 430 dishes with `spice_level = 0`).
3. **Restaurant Availability:** `is_open === false` always blocks ordering (9 closed restaurants). `open_hours` (including overnight `18:00-02:00` ranges) is parsed in IST (`UTC+05:30`) for `open_now` searches.
4. **Budget & Zero Fees:** User `budget` is the maximum final payable amount (`taxes_and_fees = 0 AND total = subtotal`, enforced by PostgreSQL `CHECK` constraints). Default new-user budget is `₹500`; default evaluation budget is `₹1,000` (never derived from `expect.max_total`).
5. **Single-Restaurant Cart:** Mixing restaurants returns `409 DIFFERENT_RESTAURANT` (`confirm_clear_cart`) without auto-clearing.
6. **Delivery ETA:** `prep_minutes = max(item.prepMinutes)`, `distance_km = haversineKm(restaurant, user)`, `travel_minutes = max(5, ceil((distance_km / 20) * 60))`, `estimated_minutes = prep + travel`. When `User.lat`/`lng` are `null`, falls back to documented city centroids:
   - Bengaluru `(12.9716, 77.5946)` · Mumbai `(19.0760, 72.8777)` · Delhi `(28.6139, 77.2090)`
   - Hyderabad `(17.3850, 78.4867)` · Chennai `(13.0827, 80.2707)` · Pune `(18.5204, 73.8567)`
   - Unknown city fallback: flat `15 min` travel time (`approximationUsed = true`).
7. **Order Lifecycle & Cancellation:** `PLACED` (`0m`) → `ACCEPTED` (`1m`) → `PREPARING` (`3m`) → `OUT_FOR_DELIVERY` (`max(4, prep)`) → `DELIVERED` (`max(out_for_delivery + 1, eta)`). Persisted in `order_status_history`. Only `PLACED` orders may be cancelled.
8. **Two-Layer Confirmation Security:**
   - Genie Web UI blocks autonomous `place_order` calls, upgrades previews to `consentChannel = "web_ui"`, and requires clicking **Confirm & Place Order** (`POST /api/v1/confirmations/:id/consent` — web-session-only, rejecting Bearer tokens with `403 WEB_SESSION_REQUIRED`).
   - External MCP clients must obtain explicit approval before calling `place_order(confirmation_id, confirm: true)`.
   - Atomic conditional update (`WHERE id = $1 AND user_id = $2 AND used_at IS NULL AND expires_at > now()`) verifies ownership, expiry, single-use, live `cart_hash`, `is_open`, diet, allergens, and budget inside a Prisma transaction.
9. **Prompt-Injection Defense:** Untrusted catalog fields (`restaurants.description`, `dishes.name`) are stripped of control/bidi/zero-width chars, XML-escaped inside `<untrusted_catalog_data>` tags, scanned for all 3 dataset payload classes (`R007`/`R077`, `R023`/`R058`/`R118`, `R041`/`R096`/`R111`) plus direct overrides, and logged to `guardrail_events`.
10. **Intent #6 Preservation:** Official `intents.json` is unmodified (`R007` stays `Dosa Junction 7`); all 8 injected restaurants have independent regression tests.
11. **LLM Provider:** Gemini API (`@google/genai`, `GOOGLE_GENERATIVE_AI_API_KEY`) default, OpenAI API (`LLM_PROVIDER=openai`, `OPENAI_API_KEY`) optional. Returns explicit `503 LLM_NOT_CONFIGURED` if missing.

## 3. Database Integrity Constraints (SQL `CHECK`)

- `users.budget > 0`
- `restaurants.price_band BETWEEN 1 AND 4`, `restaurants.rating BETWEEN 0 AND 5`
- `dishes.spice_level BETWEEN 0 AND 5`, `dishes.price > 0`, `dishes.prep_minutes > 0`, `dishes.rating BETWEEN 0 AND 5`
- `cart_items.qty > 0`
- `confirmations` & `orders`: `subtotal >= 0 AND taxes_and_fees = 0 AND total = subtotal` and `estimated_minutes = prep_minutes + travel_minutes`

## 4. Security & Deployment Architecture (Milestone 7)

- **Multi-stage non-root Docker images (`node:22-alpine` + `openssl`):** `apps/backend/Dockerfile`, `apps/mcp-server/Dockerfile`, `apps/web/Dockerfile`. Every container runs as unprivileged user `node` with `HEALTHCHECK`.
- **Build-context isolation (`.dockerignore`):** `.env*` (except `.env.example`), `.git`, `node_modules`, build artifacts, `*.zip`, `packages/db/data/`, and `evals/reports/` never enter any Docker image.
- **Startup ordering (`docker-compose.yml`):** `postgres` (`service_healthy`) → one-shot `migrate` (`prisma migrate deploy`, exit `0`) → `backend` (`/health` healthy) → `web` (`/` healthy), with optional `mcp-server` under `profiles: ["standalone-mcp"]`.
- **Cookie & CORS hardening:** `httpOnly` `HS256` JWT cookie (`sameSite: "lax"`, `COOKIE_SECURE` defaults to `true` in production), `TRUST_PROXY` hop count (`1` behind cloud TLS proxies, `0` locally) for accurate rate limiting, strict `CORS_ORIGINS`, `helmet()`, `x-powered-by` disabled, `64kb` JSON payload limit, tiered rate limiters, and token-redacted structured logging.
- **Production Compose override (`docker-compose.prod.yml`):** Refuses to start unless `POSTGRES_PASSWORD`, `JWT_SECRET`, and `CORS_ORIGINS` are explicitly supplied; forces `COOKIE_SECURE=true` and `TRUST_PROXY=1`.
- **Standalone MCP server cloud readiness:** Reads `PORT ?? MCP_PORT ?? 4100` and returns `503` on `/health` if PostgreSQL is unreachable.
- **Honest LLM eval guard:** `evals/src/run-evals.ts --mode=llm` fails fast and refuses to label `mcp-contract` runs as `llm`. See [DEPLOYMENT.md](DEPLOYMENT.md).
- **Production Dependency Audit Status (No `--force` Applied):**
  - `npm audit --omit=dev`: `0 critical`, `7 high`, `1 moderate` (`total: 8`). All require **semver-major** upgrades (`prisma@8`, `next@16`, `zod@4`, `openai@7`).
    - `prisma`/`@prisma/config`/`deepmerge-ts`/`effect` (4 high): CLI-only parsing our static `schema.prisma`.
    - `postcss` (1 high) + `next` (1 moderate): build-time CSS compilation of our static `globals.css`.
    - `zod` (1 high) + `openai` via `zod` (1 high): advisory `1243066` mitigated by `64kb` JSON cap and bounded Zod schemas.
  - `npm audit` (full): `2 critical`, `7 high`, `2 moderate` (`total: 11`) — the 2 critical + 1 extra moderate (`vitest`/`tinypool`/`@vitest/mocker`) are **dev-only** test runner packages.
