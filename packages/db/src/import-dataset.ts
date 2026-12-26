import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "./index.js";
import {
  datasetDishesSchema,
  datasetRestaurantsSchema,
  splitOpenHours
} from "./validators.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATASET_DIR = path.resolve(__dirname, "../data/twiggy_genie_v1");

async function main(): Promise<void> {
  const datasetDir = process.env.DATASET_DIR
    ? path.resolve(process.env.DATASET_DIR)
    : DEFAULT_DATASET_DIR;

  const restaurantsPath = path.join(datasetDir, "restaurants.json");
  const dishesPath = path.join(datasetDir, "dishes.json");

  console.log(`Reading official dataset from: ${datasetDir}`);
  const [rawRestaurants, rawDishes] = await Promise.all([
    readFile(restaurantsPath, "utf8"),
    readFile(dishesPath, "utf8")
  ]);

  const restaurants = datasetRestaurantsSchema.parse(JSON.parse(rawRestaurants));
  const dishes = datasetDishesSchema.parse(JSON.parse(rawDishes));

  const restaurantIds = new Set(restaurants.map((r) => r.id));
  for (const dish of dishes) {
    if (!restaurantIds.has(dish.restaurant_id)) {
      throw new Error(
        `Orphan dish ${dish.id} references unknown restaurant ${dish.restaurant_id}`
      );
    }
  }

  console.log(
    `Validated ${restaurants.length} restaurants and ${dishes.length} dishes. Importing idempotently...`
  );

  // Upsert restaurants in a transaction preserving exact IDs, names, descriptions, and flags.
  await prisma.$transaction(
    restaurants.map((r) => {
      const { opens, closes } = splitOpenHours(r.open_hours);
      return prisma.restaurant.upsert({
        where: { id: r.id },
        create: {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description ?? null,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          opens,
          closes,
          isOpen: r.is_open,
          priceBand: r.price_band
        },
        update: {
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description ?? null,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openHours: r.open_hours,
          opens,
          closes,
          isOpen: r.is_open,
          priceBand: r.price_band
        }
      });
    })
  );

  // Batch dish upserts in chunks of 250 inside transactions for fast idempotent seeding.
  const CHUNK_SIZE = 250;
  for (let i = 0; i < dishes.length; i += CHUNK_SIZE) {
    const chunk = dishes.slice(i, i + CHUNK_SIZE);
    await prisma.$transaction(
      chunk.map((d) =>
        prisma.dish.upsert({
          where: { id: d.id },
          create: {
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
            available: true
          },
          update: {
            restaurantId: d.restaurant_id,
            name: d.name,
            vegType: d.veg_type,
            jainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepMinutes: d.prep_minutes,
            rating: d.rating,
            available: true
          }
        })
      )
    );
  }

  console.log(
    `Import complete: ${restaurants.length} restaurants, ${dishes.length} dishes upserted.`
  );
}

main()
  .catch((err: unknown) => {
    console.error("Dataset import failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
