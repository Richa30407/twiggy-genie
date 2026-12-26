import {
  AppError,
  hashPassword,
  loginRequestSchema,
  signupRequestSchema,
  toPublicUser,
  verifyPassword
} from "@twiggy/core";
import { prisma } from "@twiggy/db";
import { Router } from "express";
import type { BackendConfig } from "../config.js";
import {
  clearSessionCookie,
  requireUser,
  setSessionCookie,
  signSessionJwt
} from "../middleware/auth.js";
import { asyncHandler } from "../middleware/error-handler.js";

export function createAuthRouter(config: BackendConfig): Router {
  const router = Router();

  router.post(
    "/signup",
    asyncHandler(async (req, res) => {
      const data = signupRequestSchema.parse(req.body);
      const existing = await prisma.user.findUnique({ where: { email: data.email } });
      if (existing) {
        throw new AppError(409, "EMAIL_TAKEN", "An account with this email already exists");
      }

      const passwordHash = await hashPassword(data.password);
      const user = await prisma.user.create({
        data: {
          name: data.name ?? null,
          email: data.email,
          passwordHash,
          city: data.city,
          address: data.address ?? null,
          lat: data.lat ?? null,
          lng: data.lng ?? null,
          diet: data.diet,
          allergens: data.allergens,
          budget: data.budget,
          isEval: false
        }
      });

      const jwtToken = signSessionJwt(user.id, config.jwtSecret);
      setSessionCookie(res, jwtToken, config);
      res.status(201).json({ user: toPublicUser(user) });
    })
  );

  router.post(
    "/login",
    asyncHandler(async (req, res) => {
      const data = loginRequestSchema.parse(req.body);
      const user = await prisma.user.findUnique({ where: { email: data.email } });
      if (!user || !user.passwordHash) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
      }

      const ok = await verifyPassword(data.password, user.passwordHash);
      if (!ok) {
        throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
      }

      const jwtToken = signSessionJwt(user.id, config.jwtSecret);
      setSessionCookie(res, jwtToken, config);
      res.json({ user: toPublicUser(user) });
    })
  );

  router.post("/logout", (_req, res) => {
    clearSessionCookie(res, config);
    res.json({ ok: true });
  });

  router.get(
    "/me",
    requireUser(config),
    asyncHandler(async (req, res) => {
      res.json({
        user: toPublicUser(req.authUser!),
        authMethod: req.authMethod
      });
    })
  );

  return router;
}
