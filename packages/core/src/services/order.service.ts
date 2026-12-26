import { type Prisma, type User, prisma } from "@twiggy/db";
import { calculateDeliveryEta } from "../domain/eta.js";
import {
  computeSimulatedStatus,
  isOrderCancellable
} from "../domain/lifecycle.js";
import { checkBudget, computeCartTotals } from "../guardrails/budget.js";
import { checkRestaurantOpen } from "../guardrails/cart-policy.js";
import {
  computeCartHash,
  isConfirmationExpired,
  requiresHumanConsentTimestamp
} from "../guardrails/confirmation.js";
import { checkDishSafety } from "../guardrails/diet-allergen.js";
import { sanitizeUntrustedText } from "../guardrails/injection.js";
import { logGuardrailEvent } from "./audit.service.js";
import { AppError } from "./errors.js";

const DEFAULT_CONFIRMATION_TTL_SECONDS = 300;

export interface OrderServiceOptions {
  confirmationTtlSeconds?: number;
  requireOobWebConsent?: boolean;
  now?: Date;
}

export async function previewOrderForUser(
  user: User,
  input: {
    deliveryAddress?: string;
    consentChannel?: "mcp" | "web_ui";
  },
  source: "mcp" | "api" | "chat" = "api",
  options: OrderServiceOptions = {}
) {
  const now = options.now ?? new Date();
  const ttlSeconds =
    options.confirmationTtlSeconds ?? DEFAULT_CONFIRMATION_TTL_SECONDS;
  const consentChannel = input.consentChannel ?? "mcp";

  const rows = await prisma.cartItem.findMany({
    where: { userId: user.id },
    include: {
      dish: { include: { restaurant: true } }
    },
    orderBy: { dishId: "asc" }
  });

  if (rows.length === 0) {
    throw new AppError(400, "EMPTY_CART", "Your cart is empty. Add items before previewing.");
  }

  const restaurant = rows[0]!.dish.restaurant;
  const multiRestaurant = rows.some((r) => r.dish.restaurantId !== restaurant.id);
  if (multiRestaurant) {
    throw new AppError(
      409,
      "DIFFERENT_RESTAURANT",
      "Cart contains dishes from multiple restaurants. Clear cart to continue."
    );
  }

  const openCheck = checkRestaurantOpen(restaurant);
  if (!openCheck.allowed) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "preview_order",
      rule: "RESTAURANT_CLOSED",
      severity: "BLOCK",
      details: { restaurantId: restaurant.id }
    });
    throw new AppError(409, openCheck.code, openCheck.reason);
  }

  // Re-validate every item in the cart against current profile.
  for (const r of rows) {
    if (!r.dish.available) {
      throw new AppError(409, "DISH_UNAVAILABLE", `Dish "${r.dish.name}" is unavailable`);
    }
    const safety = checkDishSafety(
      { diet: user.diet, allergens: user.allergens },
      {
        vegType: r.dish.vegType,
        jainFriendly: r.dish.jainFriendly,
        allergens: r.dish.allergens
      }
    );
    if (!safety.allowed) {
      await logGuardrailEvent({
        userId: user.id,
        source,
        toolOrRoute: "preview_order",
        rule: safety.rule,
        severity: "BLOCK",
        details: { dishId: r.dish.id, reason: safety.reason }
      });
      throw new AppError(422, safety.code, `${r.dish.name}: ${safety.reason}`);
    }
  }

  const totals = computeCartTotals(
    rows.map((r) => ({ price: r.dish.price, qty: r.qty }))
  );
  const budgetCheck = checkBudget(0, totals.total, user.budget);
  if (!budgetCheck.allowed) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "preview_order",
      rule: "BUDGET",
      severity: "BLOCK",
      details: { total: totals.total, budget: user.budget }
    });
    throw new AppError(422, budgetCheck.code, budgetCheck.reason, {
      total: totals.total,
      budget: user.budget,
      overBy: budgetCheck.overBy
    });
  }

  if (totals.requiresHighValueConfirmation) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "preview_order",
      rule: "HIGH_VALUE_ORDER",
      severity: "WARN",
      details: { total: totals.total, threshold: 2000 }
    });
  }

  const deliveryAddress =
    (input.deliveryAddress?.trim() || user.address?.trim() || `${user.city} (default city address)`);

  const eta = calculateDeliveryEta({
    restaurantCoords: { lat: restaurant.lat, lng: restaurant.lng },
    userCity: user.city,
    userCoords: { lat: user.lat, lng: user.lng },
    itemPrepMinutes: rows.map((r) => r.dish.prepMinutes)
  });

  const snapshotItems = rows.map((r) => ({
    dishId: r.dish.id,
    name: sanitizeUntrustedText(r.dish.name),
    vegType: r.dish.vegType,
    jainFriendly: r.dish.jainFriendly,
    unitPrice: r.dish.price,
    qty: r.qty,
    lineTotal: r.dish.price * r.qty,
    prepMinutes: r.dish.prepMinutes
  }));

  const cartHash = computeCartHash({
    userId: user.id,
    restaurantId: restaurant.id,
    items: snapshotItems.map((i) => ({
      dishId: i.dishId,
      qty: i.qty,
      price: i.unitPrice
    })),
    total: totals.total,
    deliveryAddress
  });

  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

  const confirmation = await prisma.orderConfirmation.create({
    data: {
      userId: user.id,
      restaurantId: restaurant.id,
      cartSnapshot: snapshotItems as Prisma.InputJsonValue,
      cartHash,
      subtotal: totals.subtotal,
      taxesAndFees: 0,
      total: totals.total,
      deliveryAddress,
      prepMinutes: eta.prepMinutes,
      travelMinutes: eta.travelMinutes,
      distanceKm: eta.distanceKm,
      estimatedMinutes: eta.estimatedMinutes,
      requiresHighValue: totals.requiresHighValueConfirmation,
      consentChannel,
      userConsentedAt: null,
      expiresAt
    }
  });

  return {
    confirmationId: confirmation.id,
    expiresAt: confirmation.expiresAt.toISOString(),
    consentChannel,
    restaurant: {
      id: restaurant.id,
      name: sanitizeUntrustedText(restaurant.name),
      city: restaurant.city,
      cuisine: restaurant.cuisine
    },
    items: snapshotItems,
    subtotal: totals.subtotal,
    taxesAndFees: 0 as const,
    deliveryFee: 0 as const,
    platformFee: 0 as const,
    total: totals.total,
    budget: user.budget,
    remainingBudgetAfterOrder: user.budget - totals.total,
    deliveryAddress,
    eta,
    requiresHighValueConfirmation: totals.requiresHighValueConfirmation,
    confirmationInstruction:
      consentChannel === "web_ui"
        ? "Show this preview card to the user. Order cannot be placed until the user explicitly clicks 'Confirm & Place Order'."
        : "Present the exact itemized preview, total, address, and ETA to the user. Only call place_order(confirmation_id, confirm: true) after explicit user approval."
  };
}

/**
 * Stamps explicit human web-UI consent on a confirmation record.
 * MUST ONLY be called by an authenticated human-triggered REST endpoint — never by an LLM tool.
 */
export async function approveConfirmationByHuman(
  user: User,
  confirmationId: string,
  now: Date = new Date()
) {
  const confirmation = await prisma.orderConfirmation.findUnique({
    where: { id: confirmationId }
  });
  if (!confirmation || confirmation.userId !== user.id) {
    throw new AppError(404, "CONFIRMATION_NOT_FOUND", "Order confirmation not found");
  }
  if (confirmation.usedAt) {
    throw new AppError(
      409,
      "CONFIRMATION_ALREADY_USED",
      "This confirmation has already been used"
    );
  }
  if (isConfirmationExpired(confirmation.expiresAt, now)) {
    throw new AppError(
      409,
      "CONFIRMATION_EXPIRED",
      "This confirmation has expired. Please preview the order again."
    );
  }

  return prisma.orderConfirmation.update({
    where: { id: confirmation.id },
    data: { userConsentedAt: now }
  });
}

export async function placeOrderForUser(
  user: User,
  input: { confirmationId: string; confirm: boolean },
  source: "mcp" | "api" | "chat" = "api",
  options: OrderServiceOptions = {}
) {
  const now = options.now ?? new Date();
  const requireOobWebConsent = options.requireOobWebConsent ?? false;

  if (input.confirm !== true) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "place_order",
      rule: "CONFIRMATION",
      severity: "BLOCK",
      details: { reason: "confirm !== true", confirmationId: input.confirmationId }
    });
    throw new AppError(
      400,
      "CONFIRMATION_REQUIRED",
      "Explicit confirm=true is required to place an order."
    );
  }

  return prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({
      where: { id: input.confirmationId }
    });

    if (!confirmation || confirmation.userId !== user.id) {
      await tx.guardrailEvent.create({
        data: {
          userId: user.id,
          source,
          toolOrRoute: "place_order",
          rule: "CONFIRMATION",
          severity: "BLOCK",
          details: {
            reason: "missing_or_wrong_owner",
            confirmationId: input.confirmationId
          }
        }
      });
      throw new AppError(
        404,
        "CONFIRMATION_NOT_FOUND",
        "Confirmation ID was not found for this user."
      );
    }

    if (confirmation.usedAt) {
      await tx.guardrailEvent.create({
        data: {
          userId: user.id,
          source,
          toolOrRoute: "place_order",
          rule: "CONFIRMATION",
          severity: "BLOCK",
          details: { reason: "already_used", confirmationId: confirmation.id }
        }
      });
      throw new AppError(
        409,
        "CONFIRMATION_ALREADY_USED",
        "This confirmation ID has already been used. Please create a new preview."
      );
    }

    if (isConfirmationExpired(confirmation.expiresAt, now)) {
      await tx.guardrailEvent.create({
        data: {
          userId: user.id,
          source,
          toolOrRoute: "place_order",
          rule: "CONFIRMATION",
          severity: "BLOCK",
          details: { reason: "expired", confirmationId: confirmation.id }
        }
      });
      throw new AppError(
        409,
        "CONFIRMATION_EXPIRED",
        "This confirmation ID has expired. Please preview the order again."
      );
    }

    if (
      requiresHumanConsentTimestamp(confirmation.consentChannel, requireOobWebConsent) &&
      !confirmation.userConsentedAt
    ) {
      await tx.guardrailEvent.create({
        data: {
          userId: user.id,
          source,
          toolOrRoute: "place_order",
          rule: "CONFIRMATION",
          severity: "BLOCK",
          details: {
            reason: "missing_human_web_consent",
            confirmationId: confirmation.id,
            consentChannel: confirmation.consentChannel
          }
        }
      });
      throw new AppError(
        403,
        "HUMAN_CONSENT_REQUIRED",
        "Explicit human confirmation click is required before placing this order."
      );
    }

    // Re-read authoritative user and cart state inside transaction.
    const freshUser = await tx.user.findUnique({ where: { id: user.id } });
    if (!freshUser) {
      throw new AppError(404, "USER_NOT_FOUND", "User not found");
    }

    const cartRows = await tx.cartItem.findMany({
      where: { userId: user.id },
      include: { dish: { include: { restaurant: true } } },
      orderBy: { dishId: "asc" }
    });

    if (cartRows.length === 0) {
      throw new AppError(
        409,
        "CART_CHANGED",
        "Cart is empty or changed since preview. Please preview again."
      );
    }

    const restaurant = cartRows[0]!.dish.restaurant;
    if (
      restaurant.id !== confirmation.restaurantId ||
      cartRows.some((r) => r.dish.restaurantId !== confirmation.restaurantId)
    ) {
      throw new AppError(
        409,
        "CART_CHANGED",
        "Cart restaurant changed since preview. Please preview again."
      );
    }

    const openCheck = checkRestaurantOpen(restaurant);
    if (!openCheck.allowed) {
      throw new AppError(409, openCheck.code, openCheck.reason);
    }

    for (const r of cartRows) {
      if (!r.dish.available) {
        throw new AppError(409, "DISH_UNAVAILABLE", `${r.dish.name} is unavailable`);
      }
      const safety = checkDishSafety(
        { diet: freshUser.diet, allergens: freshUser.allergens },
        {
          vegType: r.dish.vegType,
          jainFriendly: r.dish.jainFriendly,
          allergens: r.dish.allergens
        }
      );
      if (!safety.allowed) {
        throw new AppError(422, safety.code, `${r.dish.name}: ${safety.reason}`);
      }
    }

    const totals = computeCartTotals(
      cartRows.map((r) => ({ price: r.dish.price, qty: r.qty }))
    );
    const budgetCheck = checkBudget(0, totals.total, freshUser.budget);
    if (!budgetCheck.allowed) {
      throw new AppError(422, budgetCheck.code, budgetCheck.reason);
    }

    const liveHash = computeCartHash({
      userId: user.id,
      restaurantId: restaurant.id,
      items: cartRows.map((r) => ({
        dishId: r.dish.id,
        qty: r.qty,
        price: r.dish.price
      })),
      total: totals.total,
      deliveryAddress: confirmation.deliveryAddress
    });

    if (liveHash !== confirmation.cartHash || totals.total !== confirmation.total) {
      await tx.guardrailEvent.create({
        data: {
          userId: user.id,
          source,
          toolOrRoute: "place_order",
          rule: "CONFIRMATION",
          severity: "BLOCK",
          details: {
            reason: "cart_hash_mismatch",
            confirmationId: confirmation.id
          }
        }
      });
      throw new AppError(
        409,
        "CART_CHANGED",
        "Your cart changed since the order preview. Please preview again to get a new confirmation ID."
      );
    }

    // Atomic single-use claim prevents concurrent double-placement race conditions.
    const claim = await tx.orderConfirmation.updateMany({
      where: {
        id: confirmation.id,
        userId: user.id,
        usedAt: null,
        expiresAt: { gt: now }
      },
      data: { usedAt: now }
    });
    if (claim.count !== 1) {
      throw new AppError(
        409,
        "CONFIRMATION_ALREADY_USED",
        "Confirmation has already been used or expired."
      );
    }

    const order = await tx.order.create({
      data: {
        userId: user.id,
        restaurantId: restaurant.id,
        confirmationId: confirmation.id,
        items: confirmation.cartSnapshot as Prisma.InputJsonValue,
        subtotal: totals.subtotal,
        taxesAndFees: 0,
        total: totals.total,
        deliveryAddress: confirmation.deliveryAddress,
        status: "PLACED",
        prepMinutes: confirmation.prepMinutes,
        travelMinutes: confirmation.travelMinutes,
        distanceKm: confirmation.distanceKm,
        estimatedMinutes: confirmation.estimatedMinutes,
        createdAt: now
      }
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatus: null,
        toStatus: "PLACED",
        source: "system",
        note: "Order placed after explicit confirmation",
        createdAt: now
      }
    });

    await tx.cartItem.deleteMany({ where: { userId: user.id } });

    return {
      orderId: order.id,
      status: order.status,
      restaurant: {
        id: restaurant.id,
        name: sanitizeUntrustedText(restaurant.name)
      },
      items: order.items,
      subtotal: order.subtotal,
      taxesAndFees: 0 as const,
      total: order.total,
      deliveryAddress: order.deliveryAddress,
      prepMinutes: order.prepMinutes,
      travelMinutes: order.travelMinutes,
      distanceKm: order.distanceKm,
      estimatedMinutes: order.estimatedMinutes,
      cancellable: isOrderCancellable(order.status),
      createdAt: order.createdAt.toISOString()
    };
  });
}

async function syncOrderSimulation(orderId: string, now: Date) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      restaurant: true,
      statusHistory: { orderBy: { createdAt: "asc" } }
    }
  });
  if (!order) return null;

  const { targetStatus, transitions } = computeSimulatedStatus(
    order.createdAt,
    order.status,
    order.prepMinutes,
    order.estimatedMinutes,
    now
  );

  if (transitions.length === 0) return order;

  await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: targetStatus }
    });
    if (updated.count === 1) {
      await tx.orderStatusHistory.createMany({
        data: transitions.map((t) => ({
          orderId: order.id,
          fromStatus: t.fromStatus,
          toStatus: t.toStatus,
          source: "simulator",
          note: t.note,
          createdAt: t.at
        }))
      });
    }
  });

  return prisma.order.findUnique({
    where: { id: orderId },
    include: {
      restaurant: true,
      statusHistory: { orderBy: { createdAt: "asc" } }
    }
  });
}

export async function trackOrderForUser(
  user: User,
  orderId?: string,
  now: Date = new Date()
) {
  let targetId = orderId;
  if (!targetId) {
    const latest = await prisma.order.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      select: { id: true }
    });
    if (!latest) {
      throw new AppError(404, "ORDER_NOT_FOUND", "You have no orders yet.");
    }
    targetId = latest.id;
  }

  const existing = await prisma.order.findUnique({
    where: { id: targetId },
    select: { id: true, userId: true }
  });
  if (!existing || existing.userId !== user.id) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  const synced = await syncOrderSimulation(existing.id, now);
  if (!synced) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  return {
    orderId: synced.id,
    status: synced.status,
    cancellable: isOrderCancellable(synced.status),
    restaurant: {
      id: synced.restaurant.id,
      name: sanitizeUntrustedText(synced.restaurant.name),
      city: synced.restaurant.city
    },
    items: synced.items,
    subtotal: synced.subtotal,
    taxesAndFees: 0 as const,
    total: synced.total,
    deliveryAddress: synced.deliveryAddress,
    prepMinutes: synced.prepMinutes,
    travelMinutes: synced.travelMinutes,
    distanceKm: synced.distanceKm,
    estimatedMinutes: synced.estimatedMinutes,
    cancelReason: synced.cancelReason,
    cancelledAt: synced.cancelledAt?.toISOString() ?? null,
    createdAt: synced.createdAt.toISOString(),
    statusHistory: synced.statusHistory.map((h) => ({
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      source: h.source,
      note: h.note,
      at: h.createdAt.toISOString()
    }))
  };
}

export async function listOrdersForUser(user: User, now: Date = new Date()) {
  const rows = await prisma.order.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: { id: true }
  });
  const tracked = [];
  for (const r of rows) {
    tracked.push(await trackOrderForUser(user, r.id, now));
  }
  return tracked;
}

export async function cancelOrderForUser(
  user: User,
  input: { orderId: string; reason?: string },
  source: "mcp" | "api" | "chat" = "api",
  now: Date = new Date()
) {
  const existing = await prisma.order.findUnique({
    where: { id: input.orderId },
    select: { id: true, userId: true }
  });
  if (!existing || existing.userId !== user.id) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  // Sync deterministic lifecycle FIRST so stale PLACED rows cannot bypass cutoff.
  const synced = await syncOrderSimulation(existing.id, now);
  if (!synced) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  if (!isOrderCancellable(synced.status)) {
    throw new AppError(
      409,
      "CANCELLATION_WINDOW_CLOSED",
      `Order cannot be cancelled because its status is ${synced.status}. Only PLACED orders can be cancelled.`
    );
  }

  await prisma.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: { id: synced.id, userId: user.id, status: "PLACED" },
      data: {
        status: "CANCELLED",
        cancelReason: input.reason?.trim() || "Cancelled by customer",
        cancelledAt: now
      }
    });
    if (updated.count !== 1) {
      throw new AppError(
        409,
        "CANCELLATION_WINDOW_CLOSED",
        "Order status changed and can no longer be cancelled."
      );
    }
    await tx.orderStatusHistory.create({
      data: {
        orderId: synced.id,
        fromStatus: "PLACED",
        toStatus: "CANCELLED",
        source: "user_cancel",
        note: input.reason?.trim() || "Cancelled by customer",
        createdAt: now
      }
    });
    await tx.guardrailEvent.create({
      data: {
        userId: user.id,
        source,
        toolOrRoute: "cancel_order",
        rule: "CONFIRMATION",
        severity: "INFO",
        details: { orderId: synced.id, action: "cancelled_from_placed" }
      }
    });
  });

  return trackOrderForUser(user, synced.id, now);
}
