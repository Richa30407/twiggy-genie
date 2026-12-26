import { prisma } from "@twiggy/db";
import { Router } from "express";
import type { BackendConfig } from "../config.js";
import { requireUser } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";

export function createAuditRouter(config: BackendConfig): Router {
  const router = Router();
  router.use(requireUser(config));

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const events = await prisma.guardrailEvent.findMany({
        where: { userId: req.authUser!.id },
        orderBy: { createdAt: "desc" },
        take: 100
      });
      res.json({ events });
    })
  );

  return router;
}
