import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "./index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATASET_DIR = path.resolve(__dirname, "../data/twiggy_genie_v1");

const EXPECTED_CLOSED_IDS = [
  "R013",
  "R026",
  "R039",
  "R052",
  "R065",
  "R078",
  "R091",
  "R104",
  "R117"
];

async function main(): Promise<void> {
  const datasetDir = process.env.DATASET_DIR
    ? path.resolve(process.env.DATASET_DIR)
    : DEFAULT_DATASET_DIR;

  const [
    restaurantCount,
    dishCount,
    closedRestaurants,
    overnightCount,
    vegCounts,
    jainCount,
    invalidJainCount,
    zeroSpiceCount,
    nonvegWithEggCount,
    dishesPerRestaurant,
    r001,
    d0001
  ] = await Promise.all([
    prisma.restaurant.count(),
    prisma.dish.count(),
    prisma.restaurant.findMany({
      where: { isOpen: false },
      select: { id: true },
      orderBy: { id: "asc" }
    }),
    prisma.restaurant.count({ where: { openHours: "18:00-02:00" } }),
    prisma.dish.groupBy({
      by: ["vegType"],
      _count: { _all: true }
    }),
    prisma.dish.count({ where: { jainFriendly: true } }),
    prisma.dish.count({ where: { jainFriendly: true, vegType: { not: "veg" } } }),
    prisma.dish.count({ where: { spiceLevel: 0 } }),
    prisma.dish.count({ where: { vegType: "nonveg", allergens: { has: "egg" } } }),
    prisma.dish.groupBy({
      by: ["restaurantId"],
      _count: { _all: true }
    }),
    prisma.restaurant.findUnique({ where: { id: "R001" } }),
    prisma.dish.findUnique({ where: { id: "D0001" } })
  ]);

  const byVegType = Object.fromEntries(vegCounts.map((g) => [g.vegType, g._count._all]));
  const closedIds = closedRestaurants.map((r) => r.id);

  assert.equal(restaurantCount, 120, `Expected 120 restaurants, got ${restaurantCount}`);
  assert.equal(dishCount, 3000, `Expected 3000 dishes, got ${dishCount}`);
  assert.equal(dishesPerRestaurant.length, 120, "All 120 restaurants must have dishes");
  for (const row of dishesPerRestaurant) {
    assert.equal(
      row._count._all,
      25,
      `Restaurant ${row.restaurantId} expected 25 dishes, got ${row._count._all}`
    );
  }
  assert.deepEqual(closedIds, EXPECTED_CLOSED_IDS, "Closed restaurant IDs mismatch");
  assert.equal(overnightCount, 12, `Expected 12 overnight restaurants, got ${overnightCount}`);
  assert.equal(byVegType.veg, 2032, `Expected 2032 veg dishes, got ${byVegType.veg}`);
  assert.equal(byVegType.egg, 193, `Expected 193 egg dishes, got ${byVegType.egg}`);
  assert.equal(byVegType.nonveg, 775, `Expected 775 nonveg dishes, got ${byVegType.nonveg}`);
  assert.equal(jainCount, 768, `Expected 768 jain-friendly dishes, got ${jainCount}`);
  assert.equal(invalidJainCount, 0, "No non-veg/egg dish may be marked jain_friendly");
  assert.equal(zeroSpiceCount, 430, `Expected 430 spice_level=0 dishes, got ${zeroSpiceCount}`);
  assert.equal(
    nonvegWithEggCount,
    62,
    `Expected 62 nonveg dishes with egg allergen, got ${nonvegWithEggCount}`
  );
  assert.ok(r001 && r001.name === "Chaat Hub 1", "Expected R001 Chaat Hub 1");
  assert.ok(
    d0001 && d0001.restaurantId === "R001" && d0001.name === "Mysore Masala Dosa",
    "Expected D0001 Mysore Masala Dosa at R001"
  );

  // Verify official 40 intents file is present and unmodified in count.
  const intentsRaw = await readFile(path.join(datasetDir, "intents.json"), "utf8");
  const intents = JSON.parse(intentsRaw) as Array<{ id: number }>;
  assert.equal(intents.length, 40, `Expected 40 official intents, got ${intents.length}`);

  // Verify zero orphan dishes via raw query.
  const orphanRows = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*)::bigint AS count
    FROM dishes d
    LEFT JOIN restaurants r ON r.id = d.restaurant_id
    WHERE r.id IS NULL
  `;
  assert.equal(Number(orphanRows[0]?.count ?? 0), 0, "Expected 0 orphan dishes");

  console.log("DATASET VERIFICATION PASSED:");
  console.log(
    JSON.stringify(
      {
        restaurants: restaurantCount,
        dishes: dishCount,
        dishes_per_restaurant: 25,
        orphans: 0,
        veg_type: byVegType,
        jain_friendly: jainCount,
        nonveg_with_egg_allergen: nonvegWithEggCount,
        spice_level_zero: zeroSpiceCount,
        closed_restaurants: closedIds.length,
        overnight_restaurants: overnightCount,
        official_intents: intents.length,
        spot_check: {
          R001: r001.name,
          D0001: d0001.name
        }
      },
      null,
      2
    )
  );
}

main()
  .catch((err: unknown) => {
    console.error("Dataset verification failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
