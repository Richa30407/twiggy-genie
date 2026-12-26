import type { NextFunction, Request, Response } from "express";

const REDACTED = "[REDACTED]";
const SENSITIVE_HEADER_NAMES = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "proxy-authorization"
]);
const SENSITIVE_QUERY_KEYS = new Set(["token", "api_key", "apikey", "key", "secret", "password"]);

export function redactHeaders(
  headers: Record<string, string | string[] | undefined>
): Record<string, string | string[] | undefined> {
  const safe: Record<string, string | string[] | undefined> = {};
  for (const [k, v] of Object.entries(headers)) {
    safe[k] = SENSITIVE_HEADER_NAMES.has(k.toLowerCase()) ? REDACTED : v;
  }
  return safe;
}

export function redactUrl(rawUrl: string): string {
  const qIndex = rawUrl.indexOf("?");
  if (qIndex === -1) return rawUrl;
  const pathname = rawUrl.slice(0, qIndex);
  const query = rawUrl.slice(qIndex + 1);
  const params = new URLSearchParams(query);
  for (const key of Array.from(params.keys())) {
    if (SENSITIVE_QUERY_KEYS.has(key.toLowerCase())) {
      params.set(key, REDACTED);
    }
  }
  const encoded = params.toString();
  return encoded ? `${pathname}?${encoded}` : pathname;
}

export function requestLogger(silent = false) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const start = Date.now();
    res.on("finish", () => {
      if (silent) return;
      const entry = {
        ts: new Date().toISOString(),
        method: req.method,
        path: redactUrl(req.originalUrl || req.url),
        status: res.statusCode,
        durationMs: Date.now() - start,
        hasAuth: Boolean(req.headers.authorization),
        userId: req.authUser?.id ?? null
      };
      console.log(JSON.stringify(entry));
    });
    next();
  };
}
