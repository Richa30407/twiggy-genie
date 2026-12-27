import "dotenv/config";
import { prisma } from "@twiggy/db";
import { createMcpRouter } from "@twiggy/mcp-server";
import { createBackendApp } from "./app.js";
import { loadBackendConfig } from "./config.js";

const config = loadBackendConfig();
const mcpRouter = createMcpRouter({
  bodyAlreadyParsed: true,
  confirmationTtlSeconds: config.confirmationTtlSeconds,
  requireOobWebConsent: config.requireOobWebConsent
});
const app = createBackendApp({
  config,
  extraMounts: [{ path: "/mcp", router: mcpRouter }]
});

const server = app.listen(config.port, () => {
  console.log(
    JSON.stringify({
      service: "twiggy-commerce-backend",
      port: config.port,
      env: config.nodeEnv,
      corsOrigins: config.corsOrigins
    })
  );
});

async function shutdown(signal: string): Promise<void> {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
