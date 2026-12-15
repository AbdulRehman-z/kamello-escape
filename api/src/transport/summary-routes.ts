import { Hono } from "hono";
import { requireStaff } from "../auth/require-role";
import type { StaffEnv } from "../http/types";
import { transportSummary } from "./summary";

export const transportSummaryRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", async (c) => c.json({ data: await transportSummary() }));
