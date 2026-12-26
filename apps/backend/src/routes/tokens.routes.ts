import { issueUserToken, listUserTokens, revokeUserToken } from "@twiggy/core";
import { Router } from "express";
import { z } from "zod";
import type { BackendConfig } from "../config.js";
import { requireWebSession } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";

const createTokenSchema = z.object({
  label: z.string().trim().min(1).max(60).default("mcp-client"),
  expires_in_days: z.number().int().min(1).max(365).optional()
});

export function createTokensRouter(config: BackendConfig): Router {
  const router = Router();

  // All token management requires web session (cannot escalate via bearer token).
  router.use(requireWebSession(config));

  router.get(
    "/",
    asyncHandler(async (req, res) => {
      const tokens = await listUserTokens(req.authUser!.id);
      res.json({ tokens });
    })
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const body = createTokenSchema.parse(req.body ?? {});
      const issued = await issueUserToken(
        req.authUser!.id,
        body.label,
        body.expires_in_days
      );
      res.status(201).json(issued);
    })
  );

  router.delete(
    "/:idPrefix",
    asyncHandler(async (req, res) => {
      await revokeUserToken(req.authUser!.id, req.params.idPrefix ?? "");
      res.json({ ok: true });
    })
  );

  return router;
}
