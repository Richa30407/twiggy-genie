import { profileUpdateSchema, toPublicUser } from "@twiggy/core";
import { prisma } from "@twiggy/db";
import { Router } from "express";
import type { BackendConfig } from "../config.js";
import { requireUser, requireWebSession } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";

export function createProfileRouter(config: BackendConfig): Router {
  const router = Router();

  router.get(
    "/",
    requireUser(config),
    asyncHandler(async (req, res) => {
      res.json({ user: toPublicUser(req.authUser!) });
    })
  );

  // Restrict safety profile edits (diet, allergens, budget, address) to web sessions only.
  router.patch(
    "/",
    requireWebSession(config),
    asyncHandler(async (req, res) => {
      const updates = profileUpdateSchema.parse(req.body);
      const user = await prisma.user.update({
        where: { id: req.authUser!.id },
        data: updates
      });
      res.json({ user: toPublicUser(user) });
    })
  );

  return router;
}
