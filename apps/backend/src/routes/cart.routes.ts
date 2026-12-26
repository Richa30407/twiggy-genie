import {
  MAX_QTY_PER_ITEM,
  addToCartForUser,
  addToCartInputSchema,
  clearCartForUser,
  removeCartItem,
  updateCartItemQty,
  viewCartForUser
} from "@twiggy/core";
import { Router } from "express";
import { z } from "zod";
import type { BackendConfig } from "../config.js";
import { requireUser } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";

const updateQtySchema = z.object({
  qty: z.number().int().min(0).max(MAX_QTY_PER_ITEM)
});

export function createCartRouter(config: BackendConfig): Router {
  const router = Router();
  router.use(requireUser(config));

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      res.json(await viewCartForUser(req.authUser!));
    })
  );

  router.post(
    "/items",
    asyncHandler(async (req, res) => {
      const input = addToCartInputSchema.parse(req.body);
      const cart = await addToCartForUser(
        req.authUser!,
        { dishId: input.dish_id, qty: input.qty },
        "api"
      );
      res.status(201).json(cart);
    })
  );

  router.patch(
    "/items/:dishId",
    asyncHandler(async (req, res) => {
      const { qty } = updateQtySchema.parse(req.body);
      const cart = await updateCartItemQty(
        req.authUser!,
        req.params.dishId ?? "",
        qty,
        "api"
      );
      res.json(cart);
    })
  );

  router.delete(
    "/items/:dishId",
    asyncHandler(async (req, res) => {
      const cart = await removeCartItem(req.authUser!, req.params.dishId ?? "");
      res.json(cart);
    })
  );

  // Explicit clear cart endpoint (called after user confirms switching restaurants).
  router.delete(
    "/",
    asyncHandler(async (req, res) => {
      res.json(await clearCartForUser(req.authUser!));
    })
  );

  return router;
}
