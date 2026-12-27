import { resolveUserByBearerToken } from "@twiggy/core";
import type { User } from "@twiggy/db";
import type { NextFunction, Request, Response } from "express";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      mcpUser?: User;
    }
  }
}

function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

/**
 * Strict per-user SHA-256 Bearer token auth for the /mcp Streamable HTTP endpoint.
 * Rejects missing, malformed, unknown, expired, or revoked tokens with HTTP 401.
 */
export async function mcpBearerAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: "Missing Authorization: Bearer <token> header"
        },
        id: null
      });
      return;
    }

    const user = await resolveUserByBearerToken(token);
    if (!user) {
      res.status(401).json({
        jsonrpc: "2.0",
        error: {
          code: -32001,
          message: "Invalid, expired, or revoked bearer token"
        },
        id: null
      });
      return;
    }

    req.mcpUser = user;
    next();
  } catch (err) {
    next(err);
  }
}
