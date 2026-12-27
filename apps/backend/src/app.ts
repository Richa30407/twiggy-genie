import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Express, type Router } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { BackendConfig } from "./config.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { requestLogger } from "./middleware/request-logger.js";
import { createAuditRouter } from "./routes/audit.routes.js";
import { createAuthRouter } from "./routes/auth.routes.js";
import { createCartRouter } from "./routes/cart.routes.js";
import { createCatalogRouter } from "./routes/catalog.routes.js";
import { createEvalRouter } from "./routes/eval.routes.js";
import { createHealthRouter } from "./routes/health.routes.js";
import {
  createConfirmationsRouter,
  createOrderRouter
} from "./routes/order.routes.js";
import { createProfileRouter } from "./routes/profile.routes.js";
import { createTokensRouter } from "./routes/tokens.routes.js";

export interface CreateAppOptions {
  config: BackendConfig;
  silentLogs?: boolean;
  disableRateLimit?: boolean;
  /** Optional routers mounted cleanly before the 404 handler (e.g. /mcp in Milestone 4). */
  extraMounts?: Array<{ path: string; router: Router }>;
}

export function createBackendApp(options: CreateAppOptions): Express {
  const { config } = options;
  const app = express();

  app.disable("x-powered-by");
  if (config.trustProxy > 0) {
    app.set("trust proxy", config.trustProxy);
  }
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Allow non-browser clients (curl, MCP clients, eval harness) with no Origin header.
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
      allowedHeaders: ["Content-Type", "Authorization", "Mcp-Session-Id", "Last-Event-ID"],
      exposedHeaders: ["Mcp-Session-Id"]
    })
  );

  // Bounded JSON parser protects against oversized payloads.
  app.use(express.json({ limit: "64kb" }));
  app.use(cookieParser());
  app.use(requestLogger(options.silentLogs ?? config.nodeEnv === "test"));

  if (!options.disableRateLimit) {
    const generalLimiter = rateLimit({
      windowMs: config.rateLimitWindowMs,
      max: config.rateLimitMax,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many requests", code: "RATE_LIMITED" }
    });
    const authEvalLimiter = rateLimit({
      windowMs: config.rateLimitWindowMs,
      max: config.authRateLimitMax,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: "Too many auth/token requests", code: "RATE_LIMITED" }
    });
    app.use("/api/eval", authEvalLimiter);
    app.use("/api/v1/auth", authEvalLimiter);
    app.use("/api/v1", generalLimiter);
  }

  // Health & exact competition eval endpoint
  app.use("/health", createHealthRouter());
  app.use("/api/eval", createEvalRouter());

  // Versioned Commerce REST API
  app.use("/api/v1/auth", createAuthRouter(config));
  app.use("/api/v1/profile", createProfileRouter(config));
  app.use("/api/v1/tokens", createTokensRouter(config));
  app.use("/api/v1/restaurants", createCatalogRouter(config));
  app.use("/api/v1/cart", createCartRouter(config));
  app.use("/api/v1/orders", createOrderRouter(config));
  app.use("/api/v1/confirmations", createConfirmationsRouter(config));
  app.use("/api/v1/guardrail-events", createAuditRouter(config));

  if (options.extraMounts) {
    for (const mount of options.extraMounts) {
      app.use(mount.path, mount.router);
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
