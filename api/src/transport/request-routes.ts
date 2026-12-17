import { and, count, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import { transferType, transportBookings, transportQuotes, transportRequests } from "../db/schema";
import { AppError, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import {
  displayStatusSql,
  lockRequest,
  requestAccepted,
  requestDetail,
  toRequestDto,
} from "./queries";

// The service date: the arrival, or the departure for a departure-only request.
const serviceDate = sql`COALESCE(${transportRequests.arrivalDate}, ${transportRequests.departureDate})`;

const listParams = listQuery.extend({
  // "open" means waiting on staff or the guest: new, or quoted and not expired.
  status: z
    .enum(["open", "new", "quoted", "expired", "declined", "accepted", "completed", "cancelled"])
    .optional(),
  type: z.enum(transferType.enumValues).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

// Stage 2 only declines through PATCH. Other changes arrive with the stages that need them.
const declineBody = z.object({
  status: z.literal("declined", { error: "Only declining a request is supported." }),
  version: z.number().int().positive(),
});

const alreadyDeclined = () =>
  new AppError(409, "REQUEST_DECLINED", "This request was already declined.");

export const transportRequestRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status, type, from, to } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(
        ilike(transportRequests.guestName, pattern),
        ilike(transportRequests.guestEmail, pattern),
        ilike(transportRequests.reference, pattern),
      );
      if (match) filters.push(match);
    }
    if (status === "open") filters.push(sql`${displayStatusSql} IN ('new', 'quoted')`);
    else if (status) filters.push(sql`${displayStatusSql} = ${status}`);
    if (type) filters.push(eq(transportRequests.transferType, type));
    if (from) filters.push(sql`${serviceDate} >= ${from}`);
    if (to) filters.push(sql`${serviceDate} <= ${to}`);
    const where = and(...filters);

    const [rows, [totalRow]] = await Promise.all([
      db
        .select({ request: transportRequests, status: displayStatusSql })
        .from(transportRequests)
        .leftJoin(transportQuotes, eq(transportQuotes.requestId, transportRequests.id))
        .leftJoin(transportBookings, eq(transportBookings.quoteId, transportQuotes.id))
        .where(where)
        .orderBy(desc(transportRequests.createdAt), desc(transportRequests.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db
        .select({ total: count() })
        .from(transportRequests)
        .leftJoin(transportQuotes, eq(transportQuotes.requestId, transportRequests.id))
        .leftJoin(transportBookings, eq(transportBookings.quoteId, transportQuotes.id))
        .where(where),
    ]);
    return c.json({
      data: rows.map((row) => toRequestDto(row.request, row.status)),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  .get("/:id", async (c) => {
    return c.json({ data: await requestDetail(parseId(c.req.param("id"))) });
  })
  .patch("/:id", validate("json", declineBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const current = await lockRequest(tx, id);
      if (current.status === "declined") throw alreadyDeclined();
      if (current.status === "accepted") throw requestAccepted();
      const now = new Date();
      const [updated] = await tx
        .update(transportRequests)
        .set({ status: "declined", declinedAt: now, declinedBy: actor.id, version: version + 1 })
        .where(and(eq(transportRequests.id, id), eq(transportRequests.version, version)))
        .returning({ id: transportRequests.id });
      if (!updated) throw versionConflict();
      // The guest's link stops working at once (spec, "Decline").
      await tx
        .update(transportQuotes)
        .set({
          status: "declined",
          declinedAt: now,
          tokenHash: null,
          version: sql`${transportQuotes.version} + 1`,
        })
        .where(eq(transportQuotes.requestId, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_request.declined",
        entityType: "transport_request",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: await requestDetail(id) });
  });
