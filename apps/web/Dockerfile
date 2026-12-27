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
ARG BACKEND_API_URL=http://backend:4000
ARG MCP_SERVER_URL=http://backend:4000/mcp
ENV BACKEND_API_URL=${BACKEND_API_URL}
ENV MCP_SERVER_URL=${MCP_SERVER_URL}
ENV NEXT_TELEMETRY_DISABLED=1

COPY tsconfig.base.json ./
COPY packages/db packages/db
COPY packages/core packages/core
COPY apps/web apps/web
RUN npm run db:generate \
  && npm --workspace=@twiggy/db run build \
  && npm --workspace=@twiggy/core run build \
  && npm --workspace=@twiggy/web run build

FROM base AS runner
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/package.json /app/package-lock.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/packages/db/package.json ./packages/db/
COPY --from=build --chown=node:node /app/packages/db/dist ./packages/db/dist
COPY --from=build --chown=node:node /app/packages/db/prisma ./packages/db/prisma
COPY --from=build --chown=node:node /app/packages/core/package.json ./packages/core/
COPY --from=build --chown=node:node /app/packages/core/dist ./packages/core/dist
COPY --from=build --chown=node:node /app/apps/web/package.json ./apps/web/
COPY --from=build --chown=node:node /app/apps/web/next.config.ts ./apps/web/
COPY --from=build --chown=node:node /app/apps/web/public ./apps/web/public
COPY --from=build --chown=node:node /app/apps/web/.next ./apps/web/.next

USER node
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --retries=5 --start-period=15s \
  CMD wget -qO- http://127.0.0.1:3000/ >/dev/null || exit 1

CMD ["npm", "--workspace=@twiggy/web", "run", "start"]
