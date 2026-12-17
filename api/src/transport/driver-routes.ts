import { and, asc, count, eq, gte, ilike, ne, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { addDays, todayInNassau } from "../dates";
import { db, type Tx } from "../db/client";
import { driverStatus, drivers, transportLegs } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { optionalText, requiredText } from "./fields";

const createBody = z.object({
  name: requiredText(200, "Enter the driver's name.", "Keep the name under 200 characters."),
  phone: requiredText(
    40,
    "Enter the driver's phone number.",
    "Keep the phone number under 40 characters.",
  ),
  vehicle: optionalText(200, "Keep the vehicle under 200 characters."),
  plate: optionalText(20, "Keep the plate under 20 characters."),
});

const patchBody = createBody.partial().extend({
  version: z.number().int().positive(),
  status: z.enum(driverStatus.enumValues, { error: "Choose a status." }).optional(),
});

const listParams = listQuery.extend({ status: z.enum(driverStatus.enumValues).optional() });

// Each driver's legs this Nassau month, and the date of their next unfinished leg.
function driverLegs() {
  const today = todayInNassau();
  const monthStart = `${today.slice(0, 7)}-01`;
  // Day 1 plus 32 days always lands in the next month.
  const nextMonthStart = `${addDays(monthStart, 32).slice(0, 7)}-01`;
  return db
    .select({
      driverId: transportLegs.driverId,
      thisMonth:
        sql<string>`count(*) FILTER (WHERE ${transportLegs.serviceDate} >= ${monthStart} AND ${transportLegs.serviceDate} < ${nextMonthStart})`.as(
          "this_month",
        ),
      nextOn: sql<
        string | null
      >`(min(${transportLegs.serviceDate}) FILTER (WHERE ${transportLegs.status} = 'assigned' AND ${transportLegs.serviceDate} >= ${today}))::text`.as(
        "next_on",
      ),
    })
    .from(transportLegs)
    .where(ne(transportLegs.status, "cancelled"))
    .groupBy(transportLegs.driverId)
    .as("driver_legs");
}

function selectDrivers() {
  const legs = driverLegs();
  return db
    .select({
      id: drivers.id,
      name: drivers.name,
      phone: drivers.phone,
      vehicle: drivers.vehicle,
      plate: drivers.plate,
      status: drivers.status,
      legsThisMonth: sql<number>`coalesce(${legs.thisMonth}, 0)`.mapWith(Number),
      nextLegOn: legs.nextOn,
      version: drivers.version,
    })
    .from(drivers)
    .leftJoin(legs, eq(legs.driverId, drivers.id));
}

async function findDriver(id: string) {
  const [row] = await selectDrivers().where(eq(drivers.id, id));
  if (!row) throw notFound();
  return row;
}

// An inactive driver can't have rides ahead of them. Assigning a leg locks the same driver row
// (assignments.ts), so a ride can't slip in between this check and the save.
async function requireNoUpcomingLegs(tx: Tx, id: string, name: string) {
  const [row] = await tx
    .select({ legs: count() })
    .from(transportLegs)
    .where(
      and(
        eq(transportLegs.driverId, id),
        eq(transportLegs.status, "assigned"),
        gte(transportLegs.serviceDate, todayInNassau()),
      ),
    );
  const legs = row?.legs ?? 0;
  if (legs === 0) return;
  throw new AppError(
    409,
    "DRIVER_HAS_LEGS",
    `${name} has ${legs} upcoming ${legs === 1 ? "leg. Give it" : "legs. Give them"} to another driver first.`,
  );
}

export const driverRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(
        ilike(drivers.name, pattern),
        ilike(drivers.phone, pattern),
        ilike(drivers.plate, pattern),
      );
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(drivers.status, status));
    const where = and(...filters);
    const [rows, [totalRow]] = await Promise.all([
      selectDrivers()
        .where(where)
        .orderBy(asc(drivers.name), asc(drivers.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(drivers).where(where),
    ]);
    return c.json({ data: rows, meta: pageMeta(page, limit, totalRow?.total ?? 0) });
  })
  .post("/", validate("json", createBody), async (c) => {
    const actor = c.get("user");
    const id = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(drivers)
        .values({ ...c.req.valid("json"), createdBy: actor.id })
        .returning({ id: drivers.id });
      if (!created) throw new Error("Driver insert returned no row");
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "driver.added",
        entityType: "driver",
        entityId: created.id,
        requestId: c.get("requestId"),
      });
      return created.id;
    });
    return c.json({ data: await findDriver(id) }, 201);
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [current] = await tx.select().from(drivers).where(eq(drivers.id, id)).for("update");
      if (!current) throw notFound();
      if (current.version !== version) throw versionConflict();
      if (changes.status === "inactive" && current.status === "active") {
        await requireNoUpcomingLegs(tx, id, current.name);
      }
      await tx
        .update(drivers)
        .set({ ...changes, version: version + 1 })
        .where(eq(drivers.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "driver.updated",
        entityType: "driver",
        entityId: id,
        metadata: {
          fields: Object.keys(changes),
          ...(changes.status && changes.status !== current.status
            ? { status: { from: current.status, to: changes.status } }
            : {}),
        },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: await findDriver(id) });
  });
