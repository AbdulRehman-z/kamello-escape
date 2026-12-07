import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { auth } from "./auth/auth";
import { clientRoutes } from "./clients/routes";
import { env } from "./env";
import { errorResponse, routeNotFound } from "./http/errors";
import type { PublicEnv } from "./http/types";
import { activationRoutes } from "./invitations/activation";
import { invitationRoutes } from "./invitations/routes";

export const app = new Hono<PublicEnv>()
  .use(requestId())
  .use(secureHeaders())
  // Rejects form posts from other sites. JSON from other origins is already blocked: there is no CORS.
  .use(csrf({ origin: env.WEB_ORIGIN }))
  // Ours, under the auth path. Registered first so Better Auth's catch-all does not take it.
  .route("/api/v1/auth/activate", activationRoutes)
  .on(["GET", "POST"], "/api/v1/auth/*", (c) => auth.handler(c.req.raw))
  .route("/api/v1/clients", clientRoutes)
  .route("/api/v1/invitations", invitationRoutes);

app.onError(errorResponse);
app.notFound(routeNotFound);

export type AppType = typeof app;
