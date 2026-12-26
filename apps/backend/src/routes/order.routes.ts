import {
  approveConfirmationByHuman,
  cancelOrderForUser,
  listOrdersForUser,
  placeOrderForUser,
  placeOrderInputSchema,
  previewOrderForUser,
  previewOrderInputSchema,
  trackOrderForUser
} from "@twiggy/core";
import { Router } from "express";
import { z } from "zod";
import type { BackendConfig } from "../config.js";
import { requireUser, requireWebSession } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";

const cancelBodySchema = z.object({
  reason: z.string().trim().max(240).optional()
});

const uuidParamSchema = z.string().uuid("Invalid UUID");

export function createOrderRouter(config: BackendConfig): Router {
  const router = Router();
  const orderOpts = {
    confirmationTtlSeconds: config.confirmationTtlSeconds,
    requireOobWebConsent: config.requireOobWebConsent
  };

  router.post(
    "/preview",
    requireUser(config),
    asyncHandler(async (req, res) => {
      const input = previewOrderInputSchema.parse(req.body ?? {});
      // Web sessions always require explicit human UI consent click before place_order.
      const consentChannel = req.authMethod === "session" ? "web_ui" : "mcp";
      const preview = await previewOrderForUser(
        req.authUser!,
        {
          deliveryAddress: input.delivery_address,
          consentChannel
        },
        "api",
        orderOpts
      );
      res.status(201).json(preview);
    })
  );

  router.post(
    "/place",
    requireUser(config),
    asyncHandler(async (req, res) => {
      const input = placeOrderInputSchema.parse(req.body);
      const order = await placeOrderForUser(
        req.authUser!,
        {
          confirmationId: input.confirmation_id,
          confirm: input.confirm
        },
        "api",
        orderOpts
      );
      res.status(201).json(order);
    })
  );

  router.get(
    "/",
    requireUser(config),
    asyncHandler(async (req, res) => {
      const orders = await listOrdersForUser(req.authUser!);
      res.json({ orders });
    })
  );

  router.get(
    "/:id",
    requireUser(config),
    asyncHandler(async (req, res) => {
      const id = uuidParamSchema.parse(req.params.id);
      const order = await trackOrderForUser(req.authUser!, id);
      res.json(order);
    })
  );

  router.post(
    "/:id/cancel",
    requireUser(config),
    asyncHandler(async (req, res) => {
      const id = uuidParamSchema.parse(req.params.id);
      const body = cancelBodySchema.parse(req.body ?? {});
      const cancelled = await cancelOrderForUser(
        req.authUser!,
        { orderId: id, reason: body.reason },
        "api"
      );
      res.json(cancelled);
    })
  );

  return router;
}

/**
 * Human-only consent endpoint: POST /api/v1/confirmations/:id/consent
 * Strictly requires an authenticated web browser session (httpOnly cookie) —
 * bearer tokens (MCP/AI clients) are ALWAYS rejected with 403 WEB_SESSION_REQUIRED.
 */
export function createConfirmationsRouter(config: BackendConfig): Router {
  const router = Router();

  router.post(
    "/:id/consent",
    requireWebSession(config),
    asyncHandler(async (req, res) => {
      const id = uuidParamSchema.parse(req.params.id);
      const approved = await approveConfirmationByHuman(req.authUser!, id);
      res.json({
        confirmationId: approved.id,
        userConsentedAt: approved.userConsentedAt?.toISOString() ?? null,
        expiresAt: approved.expiresAt.toISOString()
      });
    })
  );

  return router;
}
