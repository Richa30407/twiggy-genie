import { AppError, resolveUserByBearerToken } from "@twiggy/core";
import { type User, prisma } from "@twiggy/db";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { BackendConfig } from "../config.js";

export type AuthMethod = "session" | "bearer";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authUser?: User;
      authMethod?: AuthMethod;
    }
  }
}

interface SessionPayload {
  sub: string;
  typ: "session";
}

export function signSessionJwt(userId: string, secret: string): string {
  return jwt.sign({ sub: userId, typ: "session" } satisfies SessionPayload, secret, {
    expiresIn: "7d",
    algorithm: "HS256"
  });
}

export function verifySessionJwt(token: string, secret: string): string | null {
  try {
    const decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (
      typeof decoded === "object" &&
      decoded !== null &&
      "sub" in decoded &&
      "typ" in decoded &&
      decoded.typ === "session" &&
      typeof decoded.sub === "string"
    ) {
      return decoded.sub;
    }
    return null;
  } catch {
    return null;
  }
}

export function setSessionCookie(
  res: Response,
  token: string,
  config: BackendConfig
): void {
  res.cookie(config.sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

export function clearSessionCookie(res: Response, config: BackendConfig): void {
  res.clearCookie(config.sessionCookieName, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/"
  });
}

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match?.[1]?.trim() || null;
}

export function requireUser(config: BackendConfig) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      // 1. Prefer explicit Authorization: Bearer <token> (SHA-256 hash lookup in DB).
      const bearer = extractBearerToken(req.headers.authorization);
      if (bearer) {
        const user = await resolveUserByBearerToken(bearer);
        if (!user) {
          throw new AppError(401, "INVALID_TOKEN", "Invalid, expired, or revoked bearer token");
        }
        req.authUser = user;
        req.authMethod = "bearer";
        next();
        return;
      }

      // 2. Fall back to httpOnly signed session cookie (web app).
      const cookieToken = req.cookies?.[config.sessionCookieName] as string | undefined;
      if (cookieToken) {
        const userId = verifySessionJwt(cookieToken, config.jwtSecret);
        if (!userId) {
          throw new AppError(401, "INVALID_SESSION", "Session expired or invalid");
        }
        const user = await prisma.user.findUnique({ where: { id: userId } });
        if (!user) {
          throw new AppError(401, "INVALID_SESSION", "Session user not found");
        }
        req.authUser = user;
        req.authMethod = "session";
        next();
        return;
      }

      throw new AppError(401, "AUTH_REQUIRED", "Authentication required");
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Restricts sensitive human-only routes (human order consent, profile safety changes,
 * MCP token management) to authenticated web browser sessions — rejecting Bearer tokens.
 */
export function requireWebSession(config: BackendConfig) {
  const userMiddleware = requireUser(config);
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    await userMiddleware(req, res, (err?: unknown) => {
      if (err) {
        next(err);
        return;
      }
      if (req.authMethod !== "session") {
        next(
          new AppError(
            403,
            "WEB_SESSION_REQUIRED",
            "This action requires an authenticated web session and cannot be performed with a bearer token."
          )
        );
        return;
      }
      next();
    });
  };
}
