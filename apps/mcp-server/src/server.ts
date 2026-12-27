import "dotenv/config";
import { prisma } from "@twiggy/db";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { createMcpRouter } from "./router.js";

const port = Number(process.env.PORT ?? process.env.MCP_PORT ?? 4100);
const confirmationTtlSeconds = Number(process.env.CONFIRMATION_TTL_SECONDS ?? 300);
const requireOobWebConsent = process.env.REQUIRE_OOB_WEB_CONSENT === "true";
const corsOrigins = (process.env.CORS_ORIGINS ?? "http://localhost:3000")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || corsOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(null, false);
    },
    allowedHeaders: ["Content-Type", "Authorization", "Mcp-Session-Id", "Last-Event-ID"],
    exposedHeaders: ["Mcp-Session-Id"]
  })
);
app.use(express.json({ limit: "64kb" }));

app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: "ok",
      service: "twiggy-mcp-server",
      endpoint: "/mcp",
      database: "connected"
    });
  } catch {
    res.status(503).json({
      status: "degraded",
      service: "twiggy-mcp-server",
      endpoint: "/mcp",
      database: "disconnected"
    });
  }
});

app.use(
  "/mcp",
  createMcpRouter({
    bodyAlreadyParsed: true,
    confirmationTtlSeconds,
    requireOobWebConsent
  })
);

const server = app.listen(port, () => {
  console.log(
    JSON.stringify({
      service: "twiggy-mcp-server",
      port,
      endpoint: "/mcp",
      requireOobWebConsent
    })
  );
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down MCP server...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
