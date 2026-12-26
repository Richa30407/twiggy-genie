import { z } from "zod";

export const OPEN_HOURS_REGEX = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

export const CANONICAL_ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish"
] as const;

export function normalizeAllergenTag(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_");
}

export const datasetRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/, "Restaurant ID must match R001..R999"),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string().nullable().optional(),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  rating: z.number().finite().min(0).max(5),
  open_hours: z.string().regex(OPEN_HOURS_REGEX, "open_hours must be HH:MM-HH:MM"),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4)
});

export const datasetDishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/, "Dish ID must match D0001..D9999"),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  // Official dataset includes 430 dishes with spice_level = 0
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()).transform((arr) =>
    Array.from(new Set(arr.map(normalizeAllergenTag).filter(Boolean)))
  ),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().finite().min(0).max(5)
});

export const datasetRestaurantsSchema = z.array(datasetRestaurantSchema).min(1);
export const datasetDishesSchema = z.array(datasetDishSchema).min(1);

export type DatasetRestaurant = z.infer<typeof datasetRestaurantSchema>;
export type DatasetDish = z.infer<typeof datasetDishSchema>;

export function splitOpenHours(openHours: string): { opens: string; closes: string } {
  const match = OPEN_HOURS_REGEX.exec(openHours);
  if (!match) {
    throw new Error(`Invalid open_hours format: ${openHours}`);
  }
  return {
    opens: `${match[1]}:${match[2]}`,
    closes: `${match[3]}:${match[4]}`
  };
}
