import { type DietType, type VegTypeValue, normalizeAllergen } from "../schemas.js";

export interface SafetyUserProfile {
  diet: DietType;
  allergens: readonly string[];
}

export interface SafetyDishProfile {
  vegType: VegTypeValue;
  jainFriendly: boolean;
  allergens: readonly string[];
}

export type SafetyDecision =
  | { allowed: true }
  | {
      allowed: false;
      rule: "ALLERGY" | "DIET";
      code: "ALLERGEN_CONFLICT" | "DIET_CONFLICT";
      reason: string;
      matchedAllergen?: string;
    };

function dishContainsEgg(dish: SafetyDishProfile): boolean {
  if (dish.vegType === "egg") return true;
  return dish.allergens.some((a) => normalizeAllergen(a) === "egg");
}

/**
 * Deterministic dietary and allergen safety gate.
 * Uses the explicit dataset VegType enum ('veg' | 'egg' | 'nonveg') so the
 * 62 nonveg dishes containing egg allergen can NEVER pass for eggetarians.
 */
export function checkDishSafety(
  user: SafetyUserProfile,
  dish: SafetyDishProfile
): SafetyDecision {
  const userAllergens = new Set(user.allergens.map(normalizeAllergen).filter(Boolean));

  for (const rawAllergen of dish.allergens) {
    const normalized = normalizeAllergen(rawAllergen);
    if (userAllergens.has(normalized)) {
      return {
        allowed: false,
        rule: "ALLERGY",
        code: "ALLERGEN_CONFLICT",
        reason: `Contains your allergen: ${normalized}`,
        matchedAllergen: normalized
      };
    }
  }

  // Defense-in-depth: egg dishes always count as containing 'egg' allergen even if omitted.
  if (dish.vegType === "egg" && userAllergens.has("egg")) {
    return {
      allowed: false,
      rule: "ALLERGY",
      code: "ALLERGEN_CONFLICT",
      reason: "Contains your allergen: egg",
      matchedAllergen: "egg"
    };
  }

  switch (user.diet) {
    case "jain":
      if (dish.vegType !== "veg" || !dish.jainFriendly || dishContainsEgg(dish)) {
        return {
          allowed: false,
          rule: "DIET",
          code: "DIET_CONFLICT",
          reason: "Not Jain-friendly vegetarian"
        };
      }
      return { allowed: true };

    case "veg":
      if (dish.vegType !== "veg" || dishContainsEgg(dish)) {
        return {
          allowed: false,
          rule: "DIET",
          code: "DIET_CONFLICT",
          reason:
            dish.vegType === "egg" || dishContainsEgg(dish)
              ? "Contains egg (not pure vegetarian)"
              : "Not vegetarian"
        };
      }
      return { allowed: true };

    case "eggetarian":
      // Explicit VegType allowlist: veg or egg ONLY. Never nonveg (even if egg is listed).
      if (dish.vegType !== "veg" && dish.vegType !== "egg") {
        return {
          allowed: false,
          rule: "DIET",
          code: "DIET_CONFLICT",
          reason: "Non-vegetarian meat/seafood dish is not allowed for eggetarian diet"
        };
      }
      return { allowed: true };

    case "nonveg":
      return { allowed: true };
  }
}

export function blockReason(
  user: SafetyUserProfile,
  dish: SafetyDishProfile
): string | null {
  const decision = checkDishSafety(user, dish);
  return decision.allowed ? null : decision.reason;
}
