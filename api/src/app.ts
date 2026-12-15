import { type Context, Hono } from "hono";
import { csrf } from "hono/csrf";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { adminUserRoutes } from "./admin-users/routes";
import { auth } from "./auth/auth";
import { sessionRoutes } from "./auth/session";
import { componentRoutes } from "./bookings/components";
import { documentRoutes } from "./bookings/documents";
import { passengerRoutes } from "./bookings/passengers";
import { bookingRoutes } from "./bookings/routes";
import { clientRoutes } from "./clients/routes";
import { commissionRoutes } from "./commission/record-routes";
import { commissionRuleRoutes } from "./commission/rule-routes";
import { env } from "./env";
import { errorResponse, routeNotFound } from "./http/errors";
import type { PublicEnv } from "./http/types";
import { activationRoutes } from "./invitations/activation";
import { invitationRoutes } from "./invitations/routes";
import { supplierRoutes } from "./suppliers/routes";
import { transportAttachmentRoutes } from "./transport/attachments";
import { transportBookingRoutes } from "./transport/booking-routes";
import { driverRoutes } from "./transport/driver-routes";
import { transportExpenseRoutes } from "./transport/expenses";
import { guestTransportRoutes } from "./transport/guest-routes";
import { transportAssignmentRoutes, transportLegRoutes } from "./transport/leg-routes";
import { transportQuoteRoutes } from "./transport/quote-routes";
import { transportRequestRoutes } from "./transport/request-routes";
import { transportSummaryRoutes } from "./transport/summary-routes";

// Hands a request to Better Auth unchanged.
const betterAuth = (c: Context<PublicEnv>) => auth.handler(c.req.raw);

export const app = new Hono<PublicEnv>()
  .use(requestId())
  .use(secureHeaders())
  // Rejects form posts from other sites. JSON from other origins is already blocked: there is no CORS.
  .use(csrf({ origin: env.WEB_ORIGIN }))
  .route("/api/v1/auth/activate", activationRoutes)
  .route("/api/v1/auth/session", sessionRoutes)
  // Only the Better Auth endpoints the app uses. The rest (get-session, list-sessions and
  // others) return session tokens in their bodies or are not part of Phase 1, so they 404.
  .post("/api/v1/auth/sign-in/email", betterAuth)
  .post("/api/v1/auth/sign-out", betterAuth)
  .post("/api/v1/auth/request-password-reset", betterAuth)
  .post("/api/v1/auth/reset-password", betterAuth)
  // The emailed reset link lands here; Better Auth checks the token and redirects to the web page.
  .get("/api/v1/auth/reset-password/:token", betterAuth)
  .route("/api/v1/clients", clientRoutes)
  .route("/api/v1/invitations", invitationRoutes)
  .route("/api/v1/suppliers", supplierRoutes)
  .route("/api/v1/bookings", bookingRoutes)
  .route("/api/v1/components", componentRoutes)
  .route("/api/v1/passengers", passengerRoutes)
  .route("/api/v1/documents", documentRoutes)
  .route("/api/v1/admin-users", adminUserRoutes)
  .route("/api/v1/commission-rules", commissionRuleRoutes)
  .route("/api/v1/commissions", commissionRoutes)
  .route("/api/v1/public/transport", guestTransportRoutes)
  .route("/api/v1/transport/requests", transportRequestRoutes)
  .route("/api/v1/transport/quotes", transportQuoteRoutes)
  .route("/api/v1/transport/bookings", transportBookingRoutes)
  .route("/api/v1/transport/legs", transportLegRoutes)
  .route("/api/v1/transport/assignments", transportAssignmentRoutes)
  .route("/api/v1/transport/expenses", transportExpenseRoutes)
  .route("/api/v1/transport/attachments", transportAttachmentRoutes)
  .route("/api/v1/transport/summary", transportSummaryRoutes)
  .route("/api/v1/drivers", driverRoutes);

app.onError(errorResponse);
app.notFound(routeNotFound);

export type AppType = typeof app;
