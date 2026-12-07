import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { type Role, userRole } from "../db/schema";
import { AppError } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { auth } from "./auth";

const roleSchema = z.enum(userRole.enumValues);

export const requireRole = (...allowed: Role[]) =>
  createMiddleware<StaffEnv>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) {
      throw new AppError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again.");
    }

    const role = roleSchema.parse(session.user.role);
    if (!allowed.includes(role)) {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this.");
    }

    c.set("user", {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      role,
    });
    await next();
  });

export const requireStaff = () => requireRole("owner", "admin");
