# Twiggy Genie — Order Food from Any AI Assistant over MCP

AI-powered food ordering platform built as a TypeScript monorepo with three cleanly separated components sharing PostgreSQL (Prisma ORM) and deterministic backend guardrails:

1. **Twiggy Commerce Backend** (`apps/backend`) — Express REST API & `POST /api/eval/token`.
2. **Twiggy MCP Server** (`apps/mcp-server`) — Single authoritative implementation of the 8 required MCP tools exposed at `/mcp` over Streamable HTTP with per-user Bearer token authentication.
3. **Genie AI Web App** (`apps/web`) — Next.js + Tailwind CSS UI and server-side LLM orchestrator consuming live `/mcp` tools.

## Project Status

- **Milestone 1 (Foundation & Monorepo):** In progress / initial scaffold (workspaces, Docker Compose PostgreSQL 16, strict TypeScript & ESLint, Prisma schema & initial migration with SQL `CHECK` constraints).
- **Milestones 2–7:** Pending approval after each milestone completion report.

## Prerequisites

- Node.js `>= 20` (tested on `v22.23.5`)
- npm `>= 10`
- Docker & Docker Compose (for local PostgreSQL 16)

## Local Setup (Milestone 1)

```bash
cp .env.example .env
npm install
npm run db:up          # Starts PostgreSQL 16 on localhost:5432
npm run db:migrate     # Applies Prisma migrations & CHECK constraints
npm run typecheck
npm run lint
npm run build
```

## Exact Required Contracts (Preserved)

- **MCP Endpoint:** `ALL /mcp` (Streamable HTTP, `Authorization: Bearer <token>`)
- **MCP Tools (8):** `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
- **Eval Token Endpoint:** `POST /api/eval/token` → returns `{ "token": "<64-char hex>" }`

## AI Usage Log

- **26 Dec 2026 (Starter):** Claude drafted the initial starter schema, diet/allergen guard, and eval token route (`twiggy-genie-starter.zip`).
- **26 Dec 2026 (Planning & M1):** Antigravity audited both the starter archive and the official `twiggy_genie_v1` dataset, drafted and revised `implementation_plan.md` v2 incorporating all 10 corrections and 8 finalized decisions, and scaffolded the Milestone 1 monorepo foundation (workspaces, Docker Compose Postgres 16, ESLint, strict TS, Prisma schema, and SQL `CHECK` constraints).
