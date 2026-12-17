import { Hono } from "hono";
import { z } from "zod";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { assignmentsBody, saveAssignments } from "./assignments";
import { changeLeg } from "./leg-actions";
import { activeDrivers, dayLegs } from "./leg-queries";

const dayQuery = z.object({ date: z.iso.date({ error: "Pick a date." }) });
const versionBody = z.object({ version: z.number().int().positive() });

export const transportLegRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  // A34's day: every ride, and the drivers it can be given to.
  .get("/", validate("query", dayQuery), async (c) => {
    const { date } = c.req.valid("query");
    const [legs, drivers] = await Promise.all([dayLegs(date), activeDrivers()]);
    return c.json({ data: { date, legs, drivers } });
  })
  .post("/:id/done", validate("json", versionBody), async (c) => {
    const { version } = c.req.valid("json");
    const id = parseId(c.req.param("id"));
    await changeLeg(id, "done", version, c.get("user").id, c.get("requestId"));
    return c.body(null, 204);
  })
  .post("/:id/undo", validate("json", versionBody), async (c) => {
    const { version } = c.req.valid("json");
    const id = parseId(c.req.param("id"));
    await changeLeg(id, "undo", version, c.get("user").id, c.get("requestId"));
    return c.body(null, 204);
  })
  .post("/:id/cancel", validate("json", versionBody), async (c) => {
    const { version } = c.req.valid("json");
    const id = parseId(c.req.param("id"));
    await changeLeg(id, "cancel", version, c.get("user").id, c.get("requestId"));
    return c.body(null, 204);
  });

// Handover §5 assigns one leg per call. A34 saves a whole day with one button, so this takes
// them together (spec, "API").
export const transportAssignmentRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/", validate("json", assignmentsBody), async (c) => {
    await saveAssignments(c.req.valid("json").legs, c.get("user").id, c.get("requestId"));
    return c.body(null, 204);
  });
