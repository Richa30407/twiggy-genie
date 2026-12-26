import {
  AppError,
  getMenuForUser,
  getMenuInputSchema,
  searchRestaurantsForUser,
  searchRestaurantsInputSchema
} from "@twiggy/core";
import { prisma } from "@twiggy/db";
import { Router } from "express";
import { z } from "zod";
import type { BackendConfig } from "../config.js";
import { requireUser } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";

const booleanQueryParam = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1")
  .optional();

const restaurantQuerySchema = z.object({
  query: z.string().optional(),
  cuisine: z.string().optional(),
  city: z.string().optional(),
  min_rating: z.coerce.number().optional(),
  price_band: z.coerce.number().optional(),
  open_only: booleanQueryParam,
  open_now: booleanQueryParam,
  limit: z.coerce.number().optional()
});

const menuQuerySchema = z.object({
  query: z.string().optional(),
  max_price: z.coerce.number().optional(),
  spice_level_max: z.coerce.number().optional(),
  include_blocked: booleanQueryParam
});

export function createCatalogRouter(config: BackendConfig): Router {
  const router = Router();
  router.use(requireUser(config));

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const parsedQuery = restaurantQuerySchema.parse(req.query);
      const input = searchRestaurantsInputSchema.parse(parsedQuery);
      const source = req.authMethod === "bearer" ? "api" : "api";
      const result = await searchRestaurantsForUser(req.authUser!, input, source);
      res.json(result);
    })
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      const id = req.params.id?.trim() ?? "";
      const restaurant = await prisma.restaurant.findUnique({ where: { id } });
      if (!restaurant) {
        throw new AppError(404, "RESTAURANT_NOT_FOUND", `Restaurant "${id}" was not found`);
      }
      res.json({
        restaurant: {
          ...restaurant,
          rating: Number(restaurant.rating)
        }
      });
    })
  );

  router.get(
    "/:id/menu",
    asyncHandler(async (req, res) => {
      const parsedQuery = menuQuerySchema.parse(req.query);
      const input = getMenuInputSchema.parse({
        restaurant_id: req.params.id ?? "",
        ...parsedQuery
      });
      const result = await getMenuForUser(req.authUser!, input, "api");
      res.json(result);
    })
  );

  return router;
}
