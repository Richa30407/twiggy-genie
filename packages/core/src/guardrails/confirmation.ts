import { createHash } from "node:crypto";

export interface CartHashItem {
  dishId: string;
  qty: number;
  price: number;
}

export interface CartHashInput {
  userId: string;
  restaurantId: string;
  items: readonly CartHashItem[];
  total: number;
  deliveryAddress: string | null;
}

/**
 * Computes a deterministic SHA-256 hash binding a confirmation record to the
 * exact user, restaurant, sorted cart contents/prices, zero-fee total, and address.
 */
export function computeCartHash(input: CartHashInput): string {
  const sortedItems = [...input.items]
    .map((i) => ({ dishId: i.dishId, qty: i.qty, price: i.price }))
    .sort((a, b) => a.dishId.localeCompare(b.dishId));

  const canonical = JSON.stringify({
    userId: input.userId,
    restaurantId: input.restaurantId,
    items: sortedItems,
    total: input.total,
    deliveryAddress: (input.deliveryAddress ?? "").trim()
  });

  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function isConfirmationExpired(
  expiresAt: Date,
  now: Date = new Date()
): boolean {
  return expiresAt.getTime() <= now.getTime();
}

export function requiresHumanConsentTimestamp(
  consentChannel: string,
  requireOobWebConsent: boolean
): boolean {
  return consentChannel === "web_ui" || requireOobWebConsent;
}
