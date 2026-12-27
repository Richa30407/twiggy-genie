import { z } from "zod";

const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  CONFIRMATION_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
  REQUIRE_OOB_WEB_CONSENT: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  SESSION_COOKIE_NAME: z.string().min(1).default("twiggy_session"),
  COOKIE_SECURE: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(180),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(30)
});

export interface BackendConfig {
  nodeEnv: "development" | "test" | "production";
  isProd: boolean;
  cookieSecure: boolean;
  trustProxy: number;
  port: number;
  jwtSecret: string;
  corsOrigins: string[];
  confirmationTtlSeconds: number;
  requireOobWebConsent: boolean;
  sessionCookieName: string;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  authRateLimitMax: number;
}

export function loadBackendConfig(
  env: Record<string, string | undefined> = process.env
): BackendConfig {
  const parsed = configSchema.parse(env);

  if (parsed.NODE_ENV === "production" && parsed.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters in production");
  }

  const corsOrigins = parsed.CORS_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    nodeEnv: parsed.NODE_ENV,
    isProd: parsed.NODE_ENV === "production",
    cookieSecure: parsed.COOKIE_SECURE ?? parsed.NODE_ENV === "production",
    trustProxy: parsed.TRUST_PROXY,
    port: parsed.PORT,
    jwtSecret: parsed.JWT_SECRET,
    corsOrigins,
    confirmationTtlSeconds: parsed.CONFIRMATION_TTL_SECONDS,
    requireOobWebConsent: parsed.REQUIRE_OOB_WEB_CONSENT,
    sessionCookieName: parsed.SESSION_COOKIE_NAME,
    rateLimitWindowMs: parsed.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: parsed.RATE_LIMIT_MAX,
    authRateLimitMax: parsed.AUTH_RATE_LIMIT_MAX
  };
}
