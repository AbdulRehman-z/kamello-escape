import { createMiddleware } from "hono/factory";
import type { Role } from "../db/schema";
import { AppError } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { readSession } from "./session";

export const requireRole = (...allowed: Role[]) =>
  createMiddleware<StaffEnv>(async (c, next) => {
    const { user } = await readSession(c.req.raw.headers, { refresh: false });
    if (!user) {
      throw new AppError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again.");
    }
    if (!allowed.includes(user.role)) {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this.");
    }
    c.set("user", user);
    await next();
  });

export const requireStaff = () => requireRole("owner", "admin");
