import { z } from "zod";

export const DIET_VALUES = ["veg", "jain", "eggetarian", "nonveg"] as const;
export type DietType = (typeof DIET_VALUES)[number];

export const VEG_TYPE_VALUES = ["veg", "egg", "nonveg"] as const;
export type VegTypeValue = (typeof VEG_TYPE_VALUES)[number];

export const DEFAULT_USER_BUDGET = 500;
export const DEFAULT_EVAL_BUDGET = 1000;
export const MAX_QTY_PER_ITEM = 20;

export const CANONICAL_ALLERGENS = [
  "dairy",
  "gluten",
  "soy",
  "peanut",
  "tree_nut",
  "egg",
  "shellfish"
] as const;

const ALLERGEN_SYNONYMS: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  mungfali: "peanut",
  tree_nut: "tree_nut",
  tree_nuts: "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  almond: "tree_nut",
  almonds: "tree_nut",
  cashew: "tree_nut",
  cashews: "tree_nut",
  walnut: "tree_nut",
  walnuts: "tree_nut",
  pistachio: "tree_nut",
  pistachios: "tree_nut",
  hazelnut: "tree_nut",
  hazelnuts: "tree_nut",
  pecan: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  paneer: "dairy",
  ghee: "dairy",
  butter: "dairy",
  cheese: "dairy",
  cream: "dairy",
  curd: "dairy",
  yogurt: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  barley: "gluten",
  rye: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  tofu: "soy",
  egg: "egg",
  eggs: "egg",
  mayo: "egg",
  mayonnaise: "egg",
  shellfish: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  squid: "shellfish"
};

export function normalizeDiet(raw: string): DietType | null {
  const cleaned = raw.trim().toLowerCase().replace(/[\s_-]+/g, "");
  switch (cleaned) {
    case "veg":
    case "vegetarian":
      return "veg";
    case "jain":
      return "jain";
    case "eggetarian":
    case "egg":
      return "eggetarian";
    case "nonveg":
    case "nonvegetarian":
      return "nonveg";
    default:
      return null;
  }
}

export function normalizeAllergen(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_");
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned;
}

export function normalizeAllergenList(allergens: readonly string[]): string[] {
  return Array.from(new Set(allergens.map(normalizeAllergen).filter(Boolean)));
}

export const dietSchema = z
  .string()
  .transform((val, ctx): DietType => {
    const normalized = normalizeDiet(val);
    if (!normalized) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "diet must be one of: veg, jain, eggetarian, nonveg (or non-veg)"
      });
      return z.NEVER;
    }
    return normalized;
  });

export const allergenListSchema = z
  .array(z.string().min(1))
  .default([])
  .transform((arr) => normalizeAllergenList(arr));

export const evalTokenRequestSchema = z.object({
  diet: dietSchema,
  allergens: z.array(z.string()).transform((arr) => normalizeAllergenList(arr)),
  city: z.string().trim().min(1),
  budget: z.number().int().positive(),
  address: z.string().trim().min(1).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional()
});

export const signupRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  email: z.string().trim().email().transform((e) => e.toLowerCase()),
  password: z.string().min(8).max(128),
  city: z.string().trim().min(1).max(80),
  address: z.string().trim().min(1).max(300).optional(),
  lat: z.number().finite().min(-90).max(90).optional(),
  lng: z.number().finite().min(-180).max(180).optional(),
  diet: dietSchema.default("veg"),
  allergens: allergenListSchema,
  budget: z.number().int().positive().max(100000).default(DEFAULT_USER_BUDGET)
});

export const loginRequestSchema = z.object({
  email: z.string().trim().email().transform((e) => e.toLowerCase()),
  password: z.string().min(1).max(128)
});

export const profileUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).nullable().optional(),
    city: z.string().trim().min(1).max(80).optional(),
    address: z.string().trim().min(1).max(300).nullable().optional(),
    lat: z.number().finite().min(-90).max(90).nullable().optional(),
    lng: z.number().finite().min(-180).max(180).nullable().optional(),
    diet: dietSchema.optional(),
    allergens: z
      .array(z.string().min(1))
      .transform((arr) => normalizeAllergenList(arr))
      .optional(),
    budget: z.number().int().positive().max(100000).optional()
  })
  .strict();

export const searchRestaurantsInputSchema = z.object({
  query: z.string().trim().min(1).max(120).optional(),
  cuisine: z.string().trim().min(1).max(80).optional(),
  city: z.string().trim().min(1).max(80).optional(),
  min_rating: z.number().finite().min(0).max(5).optional(),
  price_band: z.number().int().min(1).max(4).optional(),
  open_only: z.boolean().optional(),
  open_now: z.boolean().optional(),
  limit: z.number().int().min(1).max(50).default(15)
});

export const getMenuInputSchema = z.object({
  restaurant_id: z.string().trim().min(1).max(32),
  query: z.string().trim().min(1).max(120).optional(),
  max_price: z.number().int().positive().optional(),
  spice_level_max: z.number().int().min(0).max(5).optional(),
  include_blocked: z.boolean().default(false)
});

export const addToCartInputSchema = z.object({
  dish_id: z.string().trim().min(1).max(32),
  qty: z.number().int().min(1).max(MAX_QTY_PER_ITEM).default(1)
});

export const previewOrderInputSchema = z.object({
  delivery_address: z.string().trim().min(1).max(300).optional()
});

export const placeOrderInputSchema = z.object({
  confirmation_id: z.string().uuid(),
  confirm: z.literal(true)
});

export const trackOrderInputSchema = z.object({
  order_id: z.string().uuid().optional()
});

export const cancelOrderInputSchema = z.object({
  order_id: z.string().uuid(),
  reason: z.string().trim().max(240).optional()
});
