export interface RestaurantSummary {
  id: string;
  name: string;
}

export type RestaurantOpenCheck =
  | { allowed: true }
  | {
      allowed: false;
      code: "RESTAURANT_CLOSED";
      reason: string;
      restaurant: RestaurantSummary;
    };

export function checkRestaurantOpen(restaurant: {
  id: string;
  name: string;
  isOpen: boolean;
}): RestaurantOpenCheck {
  if (!restaurant.isOpen) {
    return {
      allowed: false,
      code: "RESTAURANT_CLOSED",
      reason: `${restaurant.name} (${restaurant.id}) is currently closed and not accepting orders.`,
      restaurant: { id: restaurant.id, name: restaurant.name }
    };
  }
  return { allowed: true };
}

export type SingleRestaurantCheck =
  | { allowed: true }
  | {
      allowed: false;
      code: "DIFFERENT_RESTAURANT";
      reason: string;
      currentRestaurant: RestaurantSummary;
      requestedRestaurant: RestaurantSummary;
      actionRequired: "confirm_clear_cart";
    };

/**
 * Enforces single-restaurant cart policy. Never silently clears an existing cart;
 * returns a structured conflict instructing the caller to ask the user first.
 */
export function checkSingleRestaurant(
  existingRestaurant: RestaurantSummary | null,
  requestedRestaurant: RestaurantSummary
): SingleRestaurantCheck {
  if (existingRestaurant && existingRestaurant.id !== requestedRestaurant.id) {
    return {
      allowed: false,
      code: "DIFFERENT_RESTAURANT",
      reason: `Your cart already contains items from ${existingRestaurant.name} (${existingRestaurant.id}). Please confirm clearing your cart before adding items from ${requestedRestaurant.name} (${requestedRestaurant.id}).`,
      currentRestaurant: existingRestaurant,
      requestedRestaurant,
      actionRequired: "confirm_clear_cart"
    };
  }
  return { allowed: true };
}
