import { type User, prisma } from "@twiggy/db";
import { generateBearerToken, hashBearerToken } from "../auth/tokens.js";
import { type DietType } from "../schemas.js";
import { AppError } from "./errors.js";

export interface PublicUserProfile {
  id: string;
  name: string | null;
  email: string | null;
  city: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  diet: DietType;
  allergens: string[];
  budget: number;
  isEval: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export function toPublicUser(user: User): PublicUserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    city: user.city,
    address: user.address,
    lat: user.lat,
    lng: user.lng,
    diet: user.diet,
    allergens: user.allergens,
    budget: user.budget,
    isEval: user.isEval,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

export async function createEvalUserWithToken(input: {
  diet: DietType;
  allergens: string[];
  city: string;
  budget: number;
  address?: string;
  lat?: number;
  lng?: number;
}): Promise<{ userId: string; token: string }> {
  const { plaintextToken, tokenHash } = generateBearerToken();

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        city: input.city,
        address: input.address ?? null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        diet: input.diet,
        allergens: input.allergens,
        budget: input.budget,
        isEval: true
      }
    });
    await tx.apiToken.create({
      data: {
        tokenHash,
        userId: created.id,
        label: "eval"
      }
    });
    return created;
  });

  return { userId: user.id, token: plaintextToken };
}

export async function issueUserToken(
  userId: string,
  label: string,
  expiresInDays?: number
): Promise<{ token: string; tokenHashPrefix: string; label: string; expiresAt: Date | null }> {
  const { plaintextToken, tokenHash } = generateBearerToken();
  const expiresAt =
    expiresInDays && expiresInDays > 0
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  await prisma.apiToken.create({
    data: {
      tokenHash,
      userId,
      label: label.trim() || "default",
      expiresAt
    }
  });

  return {
    token: plaintextToken,
    tokenHashPrefix: tokenHash.slice(0, 12),
    label: label.trim() || "default",
    expiresAt
  };
}

export async function resolveUserByBearerToken(plaintextToken: string): Promise<User | null> {
  if (!plaintextToken || plaintextToken.trim().length < 16) return null;
  const tokenHash = hashBearerToken(plaintextToken.trim());
  const record = await prisma.apiToken.findUnique({
    where: { tokenHash },
    include: { user: true }
  });
  if (!record) return null;
  if (record.revokedAt) return null;
  if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) return null;

  // Non-blocking lastUsedAt tracking
  await prisma.apiToken
    .update({
      where: { tokenHash },
      data: { lastUsedAt: new Date() }
    })
    .catch(() => undefined);

  return record.user;
}

export async function listUserTokens(userId: string) {
  const rows = await prisma.apiToken.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      tokenHash: true,
      label: true,
      expiresAt: true,
      revokedAt: true,
      lastUsedAt: true,
      createdAt: true
    }
  });
  // Never expose full hashes to clients unnecessarily — return prefix only.
  return rows.map((r) => ({
    id: r.tokenHash.slice(0, 16),
    label: r.label,
    expiresAt: r.expiresAt,
    revokedAt: r.revokedAt,
    lastUsedAt: r.lastUsedAt,
    createdAt: r.createdAt,
    active: !r.revokedAt && (!r.expiresAt || r.expiresAt.getTime() > Date.now())
  }));
}

export async function revokeUserToken(userId: string, idPrefix: string): Promise<void> {
  if (!idPrefix || idPrefix.length < 8) {
    throw new AppError(400, "INVALID_TOKEN_ID", "Invalid token identifier");
  }
  const match = await prisma.apiToken.findFirst({
    where: {
      userId,
      tokenHash: { startsWith: idPrefix },
      revokedAt: null
    }
  });
  if (!match) {
    throw new AppError(404, "TOKEN_NOT_FOUND", "Active token not found");
  }
  await prisma.apiToken.update({
    where: { tokenHash: match.tokenHash },
    data: { revokedAt: new Date() }
  });
}
