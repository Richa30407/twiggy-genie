import { prisma } from "@twiggy/db";
import { Router } from "express";
import { asyncHandler } from "../middleware/error-handler.js";

export function createHealthRouter(): Router {
  const router = Router();
  router.get(
    "/",
    asyncHandler(async (_req, res) => {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: "ok", database: "connected" });
    })
  );
  return router;
}
