# syntax=docker/dockerfile:1.7
FROM node:22-alpine AS base
RUN apk add --no-cache openssl
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json ./
COPY packages/db/package.json packages/db/
COPY packages/core/package.json packages/core/
COPY apps/mcp-server/package.json apps/mcp-server/
COPY apps/backend/package.json apps/backend/
COPY apps/web/package.json apps/web/
COPY evals/package.json evals/
RUN npm ci

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/db packages/db
COPY packages/core packages/core
COPY apps/mcp-server apps/mcp-server
COPY apps/backend apps/backend
RUN npm run db:generate \
  && npm --workspace=@twiggy/db run build \
  && npm --workspace=@twiggy/core run build \
  && npm --workspace=@twiggy/mcp-server run build \
  && npm --workspace=@twiggy/backend run build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/db/package.json ./packages/db/
COPY --from=build --chown=node:node /app/packages/db/dist ./packages/db/dist
COPY --from=build --chown=node:node /app/packages/db/prisma ./packages/db/prisma
COPY --from=build --chown=node:node /app/packages/core/package.json ./packages/core/
COPY --from=build --chown=node:node /app/packages/core/dist ./packages/core/dist
COPY --from=build --chown=node:node /app/apps/mcp-server/package.json ./apps/mcp-server/
COPY --from=build --chown=node:node /app/apps/mcp-server/dist ./apps/mcp-server/dist
COPY --from=build --chown=node:node /app/apps/backend/package.json ./apps/backend/
COPY --from=build --chown=node:node /app/apps/backend/dist ./apps/backend/dist

USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=5s --retries=5 --start-period=10s \
  CMD wget -qO- http://127.0.0.1:${PORT:-4000}/health || exit 1

CMD ["node", "apps/backend/dist/server.js"]
