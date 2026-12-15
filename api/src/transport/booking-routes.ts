import { Hono } from "hono";
import { z } from "zod";
import { requireStaff } from "../auth/require-role";
import { db } from "../db/client";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { acceptQuote } from "./acceptance";

const acceptBody = z.object({
  quoteId: z.uuid("Choose a quote."),
  // The quote's version: the price staff are looking at is the one that gets accepted.
  version: z.number().int().positive(),
});

export const transportBookingRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/", validate("json", acceptBody), async (c) => {
    const id = await db.transaction((tx) =>
      acceptQuote(tx, {
        ...c.req.valid("json"),
        actorId: c.get("user").id,
        requestId: c.get("requestId"),
      }),
    );
    return c.json({ data: { id } }, 201);
  });
