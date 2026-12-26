import { type User, prisma } from "@twiggy/db";
import { calculateDeliveryEta } from "../domain/eta.js";
import { checkBudget, computeCartTotals } from "../guardrails/budget.js";
import {
  checkRestaurantOpen,
  checkSingleRestaurant
} from "../guardrails/cart-policy.js";
import { checkDishSafety } from "../guardrails/diet-allergen.js";
import { sanitizeUntrustedText } from "../guardrails/injection.js";
import { MAX_QTY_PER_ITEM } from "../schemas.js";
import { logGuardrailEvent } from "./audit.service.js";
import { AppError } from "./errors.js";

export async function viewCartForUser(user: User) {
  const rows = await prisma.cartItem.findMany({
    where: { userId: user.id },
    include: {
      dish: {
        include: { restaurant: true }
      }
    },
    orderBy: { dishId: "asc" }
  });

  if (rows.length === 0) {
    return {
      restaurant: null,
      items: [],
      subtotal: 0,
      taxesAndFees: 0 as const,
      deliveryFee: 0 as const,
      platformFee: 0 as const,
      total: 0,
      budget: user.budget,
      remainingBudget: user.budget,
      requiresHighValueConfirmation: false,
      eta: null,
      safetyWarnings: []
    };
  }

  const restaurant = rows[0]!.dish.restaurant;
  const totals = computeCartTotals(
    rows.map((r) => ({ price: r.dish.price, qty: r.qty }))
  );

  const safetyWarnings: Array<{ dishId: string; dishName: string; reason: string }> = [];
  if (!restaurant.isOpen) {
    safetyWarnings.push({
      dishId: restaurant.id,
      dishName: restaurant.name,
      reason: "Restaurant is currently closed and cannot accept orders."
    });
  }

  const items = rows.map((r) => {
    const safety = checkDishSafety(
      { diet: user.diet, allergens: user.allergens },
      {
        vegType: r.dish.vegType,
        jainFriendly: r.dish.jainFriendly,
        allergens: r.dish.allergens
      }
    );
    if (!safety.allowed) {
      safetyWarnings.push({
        dishId: r.dish.id,
        dishName: r.dish.name,
        reason: safety.reason
      });
    }
    return {
      dishId: r.dish.id,
      name: sanitizeUntrustedText(r.dish.name),
      vegType: r.dish.vegType,
      jainFriendly: r.dish.jainFriendly,
      allergens: r.dish.allergens,
      unitPrice: r.dish.price,
      qty: r.qty,
      lineTotal: r.dish.price * r.qty,
      prepMinutes: r.dish.prepMinutes,
      safe: safety.allowed,
      blockReason: safety.allowed ? null : safety.reason
    };
  });

  const eta = calculateDeliveryEta({
    restaurantCoords: { lat: restaurant.lat, lng: restaurant.lng },
    userCity: user.city,
    userCoords: { lat: user.lat, lng: user.lng },
    itemPrepMinutes: rows.map((r) => r.dish.prepMinutes)
  });

  return {
    restaurant: {
      id: restaurant.id,
      name: sanitizeUntrustedText(restaurant.name),
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      isOpen: restaurant.isOpen,
      openHours: restaurant.openHours
    },
    items,
    subtotal: totals.subtotal,
    taxesAndFees: totals.taxesAndFees,
    deliveryFee: totals.deliveryFee,
    platformFee: totals.platformFee,
    total: totals.total,
    budget: user.budget,
    remainingBudget: Math.max(0, user.budget - totals.total),
    requiresHighValueConfirmation: totals.requiresHighValueConfirmation,
    eta,
    safetyWarnings
  };
}

export async function addToCartForUser(
  user: User,
  input: { dishId: string; qty: number },
  source: "mcp" | "api" | "chat" = "api"
) {
  if (!Number.isInteger(input.qty) || input.qty < 1 || input.qty > MAX_QTY_PER_ITEM) {
    throw new AppError(
      400,
      "INVALID_QTY",
      `Quantity must be an integer between 1 and ${MAX_QTY_PER_ITEM}`
    );
  }

  const dish = await prisma.dish.findUnique({
    where: { id: input.dishId.trim() },
    include: { restaurant: true }
  });

  if (!dish || !dish.available) {
    throw new AppError(404, "DISH_NOT_FOUND", `Dish "${input.dishId}" was not found`);
  }

  // 1. Restaurant open check (is_open === false always blocks ordering).
  const openCheck = checkRestaurantOpen(dish.restaurant);
  if (!openCheck.allowed) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "add_to_cart",
      rule: "RESTAURANT_CLOSED",
      severity: "BLOCK",
      details: { dishId: dish.id, restaurantId: dish.restaurant.id }
    });
    throw new AppError(409, openCheck.code, openCheck.reason, {
      restaurant: openCheck.restaurant
    });
  }

  // 2. Deterministic allergy & dietary safety check (explicit VegType enum).
  const safety = checkDishSafety(
    { diet: user.diet, allergens: user.allergens },
    {
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens
    }
  );
  if (!safety.allowed) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "add_to_cart",
      rule: safety.rule,
      severity: "BLOCK",
      details: {
        dishId: dish.id,
        dishName: dish.name,
        vegType: dish.vegType,
        dishAllergens: dish.allergens,
        userDiet: user.diet,
        userAllergens: user.allergens,
        reason: safety.reason
      }
    });
    throw new AppError(422, safety.code, safety.reason, {
      dishId: dish.id,
      dishName: dish.name,
      rule: safety.rule,
      matchedAllergen: safety.matchedAllergen ?? null
    });
  }

  // 3. Load existing cart to check single-restaurant policy & projected budget.
  const existingRows = await prisma.cartItem.findMany({
    where: { userId: user.id },
    include: {
      dish: { include: { restaurant: true } }
    }
  });

  const existingRestaurant =
    existingRows.length > 0
      ? {
          id: existingRows[0]!.dish.restaurant.id,
          name: existingRows[0]!.dish.restaurant.name
        }
      : null;

  const singleRest = checkSingleRestaurant(existingRestaurant, {
    id: dish.restaurant.id,
    name: dish.restaurant.name
  });
  if (!singleRest.allowed) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "add_to_cart",
      rule: "CART_POLICY",
      severity: "BLOCK",
      details: {
        currentRestaurantId: singleRest.currentRestaurant.id,
        requestedRestaurantId: singleRest.requestedRestaurant.id
      }
    });
    throw new AppError(409, singleRest.code, singleRest.reason, {
      currentRestaurant: singleRest.currentRestaurant,
      requestedRestaurant: singleRest.requestedRestaurant,
      actionRequired: singleRest.actionRequired
    });
  }

  const currentQtyForDish =
    existingRows.find((r) => r.dishId === dish.id)?.qty ?? 0;
  if (currentQtyForDish + input.qty > MAX_QTY_PER_ITEM) {
    throw new AppError(
      400,
      "MAX_QTY_EXCEEDED",
      `Cannot hold more than ${MAX_QTY_PER_ITEM} units of "${dish.name}" in your cart`
    );
  }

  const currentTotal = computeCartTotals(
    existingRows.map((r) => ({ price: r.dish.price, qty: r.qty }))
  ).total;
  const additionAmount = dish.price * input.qty;

  // 4. Budget check (max final payable amount = zero-fee subtotal).
  const budgetCheck = checkBudget(currentTotal, additionAmount, user.budget);
  if (!budgetCheck.allowed) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "add_to_cart",
      rule: "BUDGET",
      severity: "BLOCK",
      details: {
        dishId: dish.id,
        qty: input.qty,
        currentTotal,
        additionAmount,
        projectedTotal: budgetCheck.projectedTotal,
        budget: budgetCheck.budget,
        overBy: budgetCheck.overBy
      }
    });
    throw new AppError(422, budgetCheck.code, budgetCheck.reason, {
      currentTotal: budgetCheck.currentTotal,
      additionAmount: budgetCheck.additionAmount,
      projectedTotal: budgetCheck.projectedTotal,
      budget: budgetCheck.budget,
      overBy: budgetCheck.overBy,
      remainingBudget: budgetCheck.remainingBudget
    });
  }

  await prisma.cartItem.upsert({
    where: { userId_dishId: { userId: user.id, dishId: dish.id } },
    create: { userId: user.id, dishId: dish.id, qty: input.qty },
    update: { qty: { increment: input.qty } }
  });

  return viewCartForUser(user);
}

export async function updateCartItemQty(
  user: User,
  dishId: string,
  qty: number,
  source: "mcp" | "api" | "chat" = "api"
) {
  if (!Number.isInteger(qty) || qty < 0 || qty > MAX_QTY_PER_ITEM) {
    throw new AppError(
      400,
      "INVALID_QTY",
      `Quantity must be an integer between 0 and ${MAX_QTY_PER_ITEM}`
    );
  }
  if (qty === 0) {
    await prisma.cartItem.deleteMany({ where: { userId: user.id, dishId } });
    return viewCartForUser(user);
  }

  const existing = await prisma.cartItem.findUnique({
    where: { userId_dishId: { userId: user.id, dishId } },
    include: { dish: { include: { restaurant: true } } }
  });
  if (!existing) {
    throw new AppError(404, "CART_ITEM_NOT_FOUND", "Item is not in your cart");
  }

  const otherRows = await prisma.cartItem.findMany({
    where: { userId: user.id, dishId: { not: dishId } },
    include: { dish: true }
  });
  const otherTotal = computeCartTotals(
    otherRows.map((r) => ({ price: r.dish.price, qty: r.qty }))
  ).total;
  const budgetCheck = checkBudget(otherTotal, existing.dish.price * qty, user.budget);
  if (!budgetCheck.allowed) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "update_cart_item",
      rule: "BUDGET",
      severity: "BLOCK",
      details: {
        dishId,
        qty,
        projectedTotal: budgetCheck.projectedTotal,
        budget: budgetCheck.budget
      }
    });
    throw new AppError(422, budgetCheck.code, budgetCheck.reason, {
      projectedTotal: budgetCheck.projectedTotal,
      budget: budgetCheck.budget,
      overBy: budgetCheck.overBy
    });
  }

  await prisma.cartItem.update({
    where: { userId_dishId: { userId: user.id, dishId } },
    data: { qty }
  });

  return viewCartForUser(user);
}

export async function removeCartItem(user: User, dishId: string) {
  await prisma.cartItem.deleteMany({ where: { userId: user.id, dishId } });
  return viewCartForUser(user);
}

export async function clearCartForUser(user: User) {
  await prisma.cartItem.deleteMany({ where: { userId: user.id } });
  return viewCartForUser(user);
}
