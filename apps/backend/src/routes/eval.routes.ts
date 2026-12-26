import { createEvalUserWithToken, evalTokenRequestSchema } from "@twiggy/core";
import { Router } from "express";
import { asyncHandler } from "../middleware/error-handler.js";

/**
 * Exact starter contract: POST /api/eval/token
 * Creates a fresh user from the supplied profile and returns { token }.
 */
export function createEvalRouter(): Router {
  const router = Router();

  router.post(
    "/token",
    asyncHandler(async (req, res) => {
      const parsed = evalTokenRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: "Invalid profile",
          details: parsed.error.issues.map((i) => ({
            path: i.path.join("."),
            message: i.message
          }))
        });
        return;
      }

      const { token } = await createEvalUserWithToken(parsed.data);
      res.json({ token });
    })
  );

  return router;
}
