import { issueUserToken } from "@twiggy/core";
import { cookies } from "next/headers";
import type { PublicUser } from "../types";

export interface AuthenticatedWebSession {
  user: PublicUser;
  cookieHeader: string;
}

export function getBackendApiUrl(): string {
  return (process.env.BACKEND_API_URL ?? "http://localhost:4000").replace(/\/+$/, "");
}

export function getMcpServerUrl(): string {
  return (process.env.MCP_SERVER_URL ?? `${getBackendApiUrl()}/mcp`).replace(/\/+$/, "");
}

/**
 * Verifies the user's httpOnly session cookie against the Commerce Backend.
 * Server-side only — never trusts client-supplied user IDs.
 */
export async function requireServerWebSession(): Promise<AuthenticatedWebSession | null> {
  const cookieStore = await cookies();
  const cookieHeader = cookieStore
    .getAll()
    .map((c) => `${c.name}=${c.value}`)
    .join("; ");

  if (!cookieHeader) return null;

  const res = await fetch(`${getBackendApiUrl()}/api/v1/auth/me`, {
    method: "GET",
    headers: { Cookie: cookieHeader },
    cache: "no-store"
  }).catch(() => null);

  if (!res || !res.ok) return null;
  const body = (await res.json().catch(() => null)) as { user?: PublicUser } | null;
  if (!body?.user) return null;

  return { user: body.user, cookieHeader };
}

interface CachedToken {
  token: string;
  expiresAtMs: number;
}

const globalTokenCache = globalThis as unknown as {
  __twiggyWebChatTokens?: Map<string, CachedToken>;
};

function getCache(): Map<string, CachedToken> {
  if (!globalTokenCache.__twiggyWebChatTokens) {
    globalTokenCache.__twiggyWebChatTokens = new Map();
  }
  return globalTokenCache.__twiggyWebChatTokens;
}

/**
 * Mints (or reuses) a short-lived server-only MCP Bearer token for the authenticated user
 * so Genie AI Chat executes every tool call over the REAL /mcp Streamable HTTP endpoint.
 * Never exposed to browsers or logs.
 */
export async function getOrCreateServerMcpToken(userId: string): Promise<string> {
  const cache = getCache();
  const existing = cache.get(userId);
  if (existing && existing.expiresAtMs > Date.now() + 5 * 60_000) {
    return existing.token;
  }

  const issued = await issueUserToken(userId, "genie-web-chat", 1);
  const expiresAtMs = issued.expiresAt?.getTime() ?? Date.now() + 24 * 60 * 60_000;
  cache.set(userId, { token: issued.token, expiresAtMs });
  return issued.token;
}
