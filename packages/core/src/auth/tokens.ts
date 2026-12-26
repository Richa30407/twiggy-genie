import { createHash, randomBytes } from "node:crypto";

export interface GeneratedBearerToken {
  plaintextToken: string;
  tokenHash: string;
}

/**
 * Generates a 256-bit CSPRNG bearer token (64 hex chars).
 * Only the SHA-256 hash should ever be stored in PostgreSQL.
 */
export function generateBearerToken(): GeneratedBearerToken {
  const plaintextToken = randomBytes(32).toString("hex");
  return {
    plaintextToken,
    tokenHash: hashBearerToken(plaintextToken)
  };
}

export function hashBearerToken(plaintextToken: string): string {
  return createHash("sha256").update(plaintextToken, "utf8").digest("hex");
}
