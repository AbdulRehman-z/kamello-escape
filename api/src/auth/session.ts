import { Hono } from "hono";
import { z } from "zod";
import { userRole } from "../db/schema";
import type { PublicEnv, SessionUser } from "../http/types";
import { auth } from "./auth";

const roleSchema = z.enum(userRole.enumValues);

// Reads the signed-in user from the session cookie. Returns null when there is no valid session.
// refresh: false skips Better Auth's sliding-expiry update. Staff routes use that, because they
// cannot pass the renewed cookie back; GET /api/v1/auth/session renews it instead.
export async function readSession(headers: Headers, { refresh }: { refresh: boolean }) {
  const result = await auth.api.getSession({
    headers,
    query: { disableRefresh: !refresh },
    returnHeaders: true,
  });
  if (!result.response) return { user: null, headers: result.headers };
  const { user } = result.response;
  const sessionUser: SessionUser = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: roleSchema.parse(user.role),
  };
  return { user: sessionUser, headers: result.headers };
}

// GET /api/v1/auth/session (A04, C01). The web app calls it to learn who is signed in.
// It returns only what the screens need: never the session token.
export const sessionRoutes = new Hono<PublicEnv>().get("/", async (c) => {
  const { user, headers } = await readSession(c.req.raw.headers, { refresh: true });
  // Pass on the renewed cookie, so 7 days counts from the last visit, not from sign-in.
  for (const cookie of headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
  return c.json({ data: user ? { user } : null });
});
