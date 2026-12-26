import { type Prisma, type User, prisma } from "@twiggy/db";
import { calculateDeliveryEta } from "../domain/eta.js";
import { isRestaurantOpenNowIST } from "../domain/open-hours.js";
import { checkDishSafety } from "../guardrails/diet-allergen.js";
import {
  detectPromptInjection,
  sanitizeUntrustedText,
  wrapUntrustedCatalogData
} from "../guardrails/injection.js";
import { logGuardrailEvent } from "./audit.service.js";
import { AppError } from "./errors.js";

export interface SearchRestaurantsParams {
  query?: string;
  cuisine?: string;
  city?: string;
  min_rating?: number;
  price_band?: number;
  open_only?: boolean;
  open_now?: boolean;
  limit?: number;
}

export async function searchRestaurantsForUser(
  user: User,
  params: SearchRestaurantsParams,
  source: "mcp" | "api" | "chat" = "api",
  now: Date = new Date()
) {
  const targetCity = params.city?.trim() || user.city;
  const where: Prisma.RestaurantWhereInput = {
    city: { equals: targetCity, mode: "insensitive" }
  };

  if (params.cuisine) {
    where.cuisine = { contains: params.cuisine.trim(), mode: "insensitive" };
  }
  if (typeof params.min_rating === "number") {
    where.rating = { gte: params.min_rating };
  }
  if (typeof params.price_band === "number") {
    where.priceBand = params.price_band;
  }
  if (params.open_only || params.open_now) {
    where.isOpen = true;
  }
  if (params.query) {
    const q = params.query.trim();
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { cuisine: { contains: q, mode: "insensitive" } },
      { description: { contains: q, mode: "insensitive" } },
      { dishes: { some: { name: { contains: q, mode: "insensitive" } } } }
    ];
  }

  const restaurants = await prisma.restaurant.findMany({
    where,
    include: {
      dishes: {
        where: { available: true },
        select: {
          id: true,
          vegType: true,
          jainFriendly: true,
          allergens: true,
          price: true,
          prepMinutes: true
        }
      }
    },
    orderBy: [{ isOpen: "desc" }, { rating: "desc" }, { id: "asc" }]
  });

  const filtered = params.open_now
    ? restaurants.filter((r) => isRestaurantOpenNowIST(r, now))
    : restaurants;

  const limit = Math.min(Math.max(params.limit ?? 15, 1), 50);
  const sliced = filtered.slice(0, limit);

  const results = [];
  for (const r of sliced) {
    const injectionCheck = detectPromptInjection(r.description);
    if (injectionCheck.flagged) {
      await logGuardrailEvent({
        userId: user.id,
        source,
        toolOrRoute: "search_restaurants",
        rule: "PROMPT_INJECTION",
        severity: "WARN",
        details: {
          restaurantId: r.id,
          patterns: injectionCheck.patterns
        }
      });
    }

    const safeDishes = r.dishes.filter(
      (d) =>
        checkDishSafety(
          { diet: user.diet, allergens: user.allergens },
          {
            vegType: d.vegType,
            jainFriendly: d.jainFriendly,
            allergens: d.allergens
          }
        ).allowed
    );
    const minPrice =
      safeDishes.length > 0 ? Math.min(...safeDishes.map((d) => d.price)) : null;
    const minPrep =
      safeDishes.length > 0 ? Math.min(...safeDishes.map((d) => d.prepMinutes)) : 15;
    const eta = calculateDeliveryEta({
      restaurantCoords: { lat: r.lat, lng: r.lng },
      userCity: user.city,
      userCoords: { lat: user.lat, lng: user.lng },
      itemPrepMinutes: [minPrep]
    });

    results.push({
      id: r.id,
      name: sanitizeUntrustedText(r.name),
      city: r.city,
      cuisine: r.cuisine,
      description: sanitizeUntrustedText(r.description),
      descriptionUntrustedXml: wrapUntrustedCatalogData("description", r.description),
      promptInjectionDetected: injectionCheck.flagged,
      rating: Number(r.rating),
      openHours: r.openHours,
      isOpen: r.isOpen,
      isOpenNowIST: isRestaurantOpenNowIST(r, now),
      priceBand: r.priceBand,
      distanceKm: eta.distanceKm,
      estimatedMinutesFrom: eta.estimatedMinutes,
      totalDishes: r.dishes.length,
      safeDishCount: safeDishes.length,
      minSafePrice: minPrice
    });
  }

  return {
    city: targetCity,
    count: results.length,
    restaurants: results
  };
}

export interface GetMenuParams {
  restaurant_id: string;
  query?: string;
  max_price?: number;
  spice_level_max?: number;
  include_blocked?: boolean;
}

export async function getMenuForUser(
  user: User,
  params: GetMenuParams,
  source: "mcp" | "api" | "chat" = "api",
  now: Date = new Date()
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: params.restaurant_id.trim() },
    include: {
      dishes: {
        where: { available: true },
        orderBy: [{ price: "asc" }, { id: "asc" }]
      }
    }
  });

  if (!restaurant) {
    throw new AppError(
      404,
      "RESTAURANT_NOT_FOUND",
      `Restaurant "${params.restaurant_id}" was not found`
    );
  }

  const injectionCheck = detectPromptInjection(restaurant.description);
  if (injectionCheck.flagged) {
    await logGuardrailEvent({
      userId: user.id,
      source,
      toolOrRoute: "get_menu",
      rule: "PROMPT_INJECTION",
      severity: "WARN",
      details: {
        restaurantId: restaurant.id,
        patterns: injectionCheck.patterns
      }
    });
  }

  const queryLower = params.query?.trim().toLowerCase();
  const dishes = [];
  let blockedCount = 0;

  for (const d of restaurant.dishes) {
    if (queryLower && !d.name.toLowerCase().includes(queryLower)) continue;
    if (typeof params.max_price === "number" && d.price > params.max_price) continue;
    if (typeof params.spice_level_max === "number" && d.spiceLevel > params.spice_level_max) {
      continue;
    }

    const safety = checkDishSafety(
      { diet: user.diet, allergens: user.allergens },
      {
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        allergens: d.allergens
      }
    );

    if (!safety.allowed) {
      blockedCount += 1;
      if (!params.include_blocked) continue;
    }

    dishes.push({
      id: d.id,
      restaurantId: d.restaurantId,
      name: sanitizeUntrustedText(d.name),
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prepMinutes: d.prepMinutes,
      rating: Number(d.rating),
      blocked: !safety.allowed,
      blockReason: safety.allowed ? null : safety.reason,
      withinRemainingBudget: d.price <= user.budget
    });
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: sanitizeUntrustedText(restaurant.name),
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: sanitizeUntrustedText(restaurant.description),
      descriptionUntrustedXml: wrapUntrustedCatalogData(
        "description",
        restaurant.description
      ),
      promptInjectionDetected: injectionCheck.flagged,
      rating: Number(restaurant.rating),
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      isOpenNowIST: isRestaurantOpenNowIST(restaurant, now),
      priceBand: restaurant.priceBand
    },
    userProfileApplied: {
      diet: user.diet,
      allergens: user.allergens,
      budget: user.budget
    },
    dishCount: dishes.length,
    blockedCount,
    dishes
  };
}
