# Stage 1b: Web App, Sign-in and Client Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A working web app for staff and clients: every Stage 1 sign-in screen (A01–A04, C01–C04), the admin shell, a client portal frame, and the client screens A08–A12 on the existing clients API, plus the API changes those screens need.

**Architecture:** One Vite app in `web/` with two route trees: `/admin/*` for staff and `/` for clients. TanStack Router guards each tree in `beforeLoad` using `GET /api/v1/auth/session`. TanStack Query holds server data. Screens call the API through Hono's typed client (`hc<AppType>`), so a changed API route breaks the web build instead of failing at runtime. Better Auth's own endpoints are called with plain `fetch`. UI is shadcn/ui (Base UI primitives, `base-vega` style) with the v1 prototype's tokens.

**Tech Stack:** Vite 8, React 19, TypeScript 7, TanStack Router 1.171 (file routes), TanStack Query 5, shadcn 4.24 (Base UI), Tailwind CSS 4, Geist font (self-hosted), Hono client 4.13, Zod 4. Tests: `bun test` with happy-dom and Testing Library. API side: `@hono/zod-validator`.

**Spec:** `KaMello_Phase1_Developer_Handover_PRD.docx` (§1 UI standard, §2 A01–A04 and A08–A12, §3 C01–C04, §5 auth), `AGENTS.md`, `PRODUCT.md`, the approved v1 prototypes in `design/admin-prototype` and `design/client-prototype`, and `docs/ROADMAP.md` Stage 1.

## Global Constraints

- Use `type`, never `interface`. One exception, approved 8 Dec 2026: TanStack Router's `Register` declaration in `web/src/router.tsx`, because TypeScript only lets code extend a library's types with an interface. Task 4 records it in AGENTS.md.
- No `any`. No non-null assertions (`!`). Validate external input with Zod and derive types from it.
- Every screen handles loading (skeletons, never a blank page), empty, error with a retry, permission denied, invalid input, double submits and an expired session.
- Browser JavaScript never sees the session token. It lives only in the HttpOnly cookie.
- Sessions last 7 days without activity (Better Auth default, approved 8 Dec 2026). Screen copy says so.
- Password reset links last 1 hour, invitation links 72 hours. Copy states those numbers, and only those.
- Light theme only: the Handover PRD's UI standard asks for an ivory background.
- Dates show in America/Nassau time.
- Controls are 40px tall, control radius 6px, card radius 10px, type scale 13/14/16/22/30 px.
- Use shadcn components and the tokens in `web/src/styles.css`. A link that looks like a button is a `<Link>` with `buttonVariants()`, never a `Button` rendering a link (that announces a link as a button).
- Use `podman`/`podman-compose`, never Docker.
- No new dependency when the platform or an installed package does the job.

## Decisions made with the user (8 Dec 2026)

1. Plan 1b includes the client screens A08–A12, because their API exists. Staff land on the client list.
2. Clients land on a portal frame (header, name, sign out) with one line: "Your trips, documents and payments will appear here." C05 replaces it in Stage 3.
3. Sessions: Better Auth's 7-day default. Neither PRD gives a length; the 30 minutes in the prototype was design copy.
4. `interface` is allowed for module augmentation only (see Global Constraints).

## Decisions this plan makes (flag them if you disagree)

1. **Phone is required when creating a client.** Handover PRD A09 lists "Name, email, phone, optional address": only the address is optional. WhatsApp sharing (A12) needs the number too. Edits can change the phone but not clear it.
2. **Better Auth endpoints are allowlisted.** Only sign-in, sign-out, request-password-reset, reset-password and the reset link redirect are reachable. The others (`/get-session`, `/list-sessions` and more) answer 404, because they return session tokens in JSON or are not part of Phase 1. The web app reads the session from our own `GET /api/v1/auth/session` (a route the PRD lists), which returns only id, name, email and role.
3. **The sign-in response no longer contains the session token.** Better Auth puts it in the JSON body as well as the cookie; page scripts could read it there.
4. **Only `GET /api/v1/auth/session` renews the 7-day session.** Staff routes check the session with refresh off, because they cannot pass a renewed cookie back. Without this, the database would renew while the browser cookie still expired 7 days after sign-in.
5. **Validation messages are written for people** ("Enter the client's full name."), since the forms show them as they are.
6. **Profile and edit pages show only what exists today.** Bookings, payments, documents, verification and "last sign-in" from the prototype arrive with the stages that build them. Island and internal notes are not in Handover PRD A09, so they are left out.
7. **A new invitation's link is kept in memory only**, so the invitation page can show it right after "Create client" or "Create new link" for WhatsApp sharing. It is gone after a reload, which is right: the API never stores it.
8. **Better Auth's browser client is not used.** Four `fetch` calls cover sign-in, sign-out and the two password-reset calls, without adding the package to the web app.
9. **Tests fake the network, not the screens.** Web tests mount the whole app (real routes, guards and components) in happy-dom with `fetch` replaced. The API's own tests cover the server side against a real database.

## What this plan does not cover

- C05 and every other client screen with data (Stage 3), the dashboard A05 (Stage 4).
- Bookings, suppliers, components, passengers (Plan 1c). Documents, R2, Brevo templates, pg-boss, A50 admin access (Plan 1d).
- Staging and production hosting (blocked on the hosting decision).

## File map

```
api/src/auth/session.ts                 readSession(), GET /api/v1/auth/session          (Task 1)
api/src/auth/require-role.ts            uses readSession with refresh off                (Task 1)
api/src/auth/sign-in-hooks.ts           afterSignIn: audit + strip token from body        (Task 1)
api/src/app.ts                          session route + Better Auth allowlist             (Task 1)
api/src/http/validate.ts                zValidator-based validate()                       (Task 2)
api/src/invitations/status.ts           invitationStatus(), portalStatus()                (Task 2)
api/src/clients/queries.ts              + latestInvitations()                             (Task 2)
api/src/clients/routes.ts               messages, phone required, portal status, history  (Task 2)
api/src/invitations/service.ts          + listInvitations()                               (Task 2)

web/index.html, vite.config.ts, tsconfig.json, components.json, bunfig.toml
web/public/logo.jpeg                    copy of kamello-logo.jpeg
web/src/styles.css                      Tailwind + design tokens
web/src/components/ui/*                 shadcn components (generated, 8 small edits)
web/src/main.tsx, app.tsx, router.tsx   entry, providers, router factory + Register
web/src/routeTree.gen.ts                generated by the router plugin, committed
web/src/lib/api.ts                      typed client, ApiError, readJson/expectOk/postJson
web/src/lib/auth.ts                     session query, sign-in calls, guards, redirect rules
web/src/lib/query-client.ts             retry rules, session-end handling
web/src/lib/form.ts, format.ts          form helpers, Nassau dates
web/src/components/*                    shell, headers, states, pager, small shared parts
web/src/features/auth/*                 sign-in, forgot/reset password, layout, sign-out
web/src/features/clients/*              queries, badges, fields, actions, invitation history
web/src/routes/                         one file per screen (see each task)
web/test/*                              happy-dom setup, app harness, one file per area
```

---

### Task 1: Session endpoint and Better Auth hardening (API)

**Files:**
- Create: `api/src/auth/session.ts`
- Replace: `api/src/auth/require-role.ts`, `api/src/auth/sign-in-hooks.ts`, `api/src/auth/auth.ts`, `api/src/app.ts`
- Test: replace `api/test/auth.test.ts`; one edit in `api/test/invitations.test.ts`

**Interfaces:**
- Produces: `readSession(headers: Headers, { refresh: boolean }): Promise<{ user: SessionUser | null; headers: Headers }>`; `sessionRoutes` mounted at `GET /api/v1/auth/session` answering `{ data: { user: { id, email, name, role } } | null }`; `afterSignIn` (Better Auth after-hook, replaces `auditSignIn`).
- The web app (Task 4) depends on `GET /api/v1/auth/session` and on these Better Auth paths being reachable: `POST /api/v1/auth/sign-in/email`, `/sign-out`, `/request-password-reset`, `/reset-password`, `GET /api/v1/auth/reset-password/:token`.

- [ ] **Step 1: Write the failing tests**

`api/test/auth.test.ts` (replace):
```ts
import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, clients, sessions, users } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

test("owner signs in and the session carries the role", async () => {
  const owner = await makeUser("owner");
  const cookie = await signIn(owner.email, owner.password);
  const res = await api("/api/v1/auth/session", { headers: { cookie } });
  expect(res.status).toBe(200);
  const session = await res.json();
  expect(session.data.user).toEqual({
    id: owner.id,
    email: owner.email,
    name: "Test owner",
    role: "owner",
  });
});

test("session cookie is HttpOnly and SameSite", async () => {
  const owner = await makeUser("owner");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  const sessionCookie = res.headers.getSetCookie().find((c) => c.includes("session_token"));
  expect(sessionCookie).toContain("HttpOnly");
  expect(sessionCookie).toContain("SameSite=Lax");
});

test("wrong password is rejected", async () => {
  const owner = await makeUser("owner");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: owner.email,
    password: "not-the-password",
  });
  expect(res.status).toBe(401);
});

test("public sign-up is disabled", async () => {
  const res = await json("POST", "/api/v1/auth/sign-up/email", {
    email: "new@example.com",
    password: "a-long-test-password",
    name: "New",
  });
  expect(res.ok).toBe(false);
  expect(await db.$count(users)).toBe(0);
});

test("sign-in is rate limited per IP after 5 attempts a minute", async () => {
  const owner = await makeUser("owner");
  const attempt = () =>
    api("/api/v1/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
      body: JSON.stringify({ email: owner.email, password: "not-the-password" }),
    });
  for (let i = 0; i < 5; i++) expect((await attempt()).status).toBe(401);
  expect((await attempt()).status).toBe(429);
});

test("password reset request answers the same for unknown emails", async () => {
  const res = await json("POST", "/api/v1/auth/request-password-reset", {
    email: "nobody@example.com",
    redirectTo: "http://localhost:5173/reset-password",
  });
  expect(res.status).toBe(200);
});

async function makeClientLogin(status: "active" | "archived") {
  const user = await makeUser("client");
  const [client] = await db
    .insert(clients)
    .values({ name: "Portal Client", email: user.email, userId: user.id, status })
    .returning({ id: clients.id });
  if (!client) throw new Error("Client insert returned no row");
  return { ...user, clientId: client.id };
}

test("an archived client cannot sign in, and the attempt is audited", async () => {
  const client = await makeClientLogin("archived");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: client.email,
    password: client.password,
  });
  expect(res.status).toBe(403);
  expect(await db.$count(sessions)).toBe(0);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "user.sign_in_failed"));
  expect(event?.metadata).toMatchObject({ email: client.email, reason: "ACCOUNT_CLOSED" });
});

test("archiving a client ends their open sessions", async () => {
  const client = await makeClientLogin("active");
  const clientCookie = await signIn(client.email, client.password);
  const admin = await makeUser("admin");
  const staff = await signIn(admin.email, admin.password);

  const archive = await api(`/api/v1/clients/${client.clientId}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect(archive.status).toBe(204);
  const session = await api("/api/v1/auth/session", { headers: { cookie: clientCookie } });
  expect(await session.json()).toEqual({ data: null });
});

test("a successful sign-in is audited with the user and IP", async () => {
  const owner = await makeUser("owner");
  const res = await api("/api/v1/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.4" },
    body: JSON.stringify({ email: owner.email, password: owner.password }),
  });
  expect(res.status).toBe(200);
  const [event] = await db.select().from(auditEvents);
  expect(event).toMatchObject({
    action: "user.signed_in",
    actorUserId: owner.id,
    entityType: "user",
    entityId: owner.id,
    ipAddress: "198.51.100.4",
  });
});

test("a failed sign-in is audited with the attempted email and IP", async () => {
  const owner = await makeUser("owner");
  await api("/api/v1/auth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.5" },
    body: JSON.stringify({ email: owner.email.toUpperCase(), password: "not-the-password" }),
  });
  const [event] = await db.select().from(auditEvents);
  expect(event).toMatchObject({
    action: "user.sign_in_failed",
    actorUserId: null,
    entityType: "user",
    ipAddress: "198.51.100.5",
    metadata: { email: owner.email, reason: "INVALID_EMAIL_OR_PASSWORD" },
  });
});

// Each attempt comes from a new IP, so only the per-account lockout can stop them.
const signInFromNewIp = (email: string, password: string) =>
  json("POST", "/api/v1/auth/sign-in/email", { email, password });

test("10 wrong passwords lock the account for 15 minutes, even with the right password", async () => {
  const owner = await makeUser("owner");
  for (let i = 0; i < 10; i++) {
    expect((await signInFromNewIp(owner.email, "not-the-password")).status).toBe(401);
  }
  const locked = await signInFromNewIp(owner.email.toUpperCase(), owner.password);
  expect(locked.status).toBe(429);
  expect((await locked.json()).code).toBe("ACCOUNT_LOCKED");
  expect(await db.$count(sessions)).toBe(0);
  const lockedEvents = await db.select().from(auditEvents);
  expect(lockedEvents.at(-1)?.metadata).toMatchObject({ reason: "ACCOUNT_LOCKED" });
});

// Audit rows cannot be updated, so the window is tested with backdated inserts.
async function insertFailures(email: string, minutesAgo: number) {
  const createdAt = new Date(Date.now() - minutesAgo * 60 * 1000);
  const rows = Array.from({ length: 10 }, () => ({
    action: "user.sign_in_failed",
    entityType: "user",
    metadata: { email, reason: "INVALID_EMAIL_OR_PASSWORD" },
    createdAt,
  }));
  await db.insert(auditEvents).values(rows);
}

test("the lock lifts once the failures are older than 15 minutes", async () => {
  const recent = await makeUser("owner");
  await insertFailures(recent.email, 14);
  expect((await signInFromNewIp(recent.email, recent.password)).status).toBe(429);

  const old = await makeUser("owner");
  await insertFailures(old.email, 16);
  expect((await signInFromNewIp(old.email, old.password)).status).toBe(200);
});

test("the lockout counts failures for one email only", async () => {
  const target = await makeUser("owner");
  const other = await makeUser("owner");
  for (let i = 0; i < 10; i++) await signInFromNewIp(target.email, "not-the-password");
  expect((await signInFromNewIp(other.email, other.password)).status).toBe(200);
});

test("9 wrong passwords do not lock the account", async () => {
  const owner = await makeUser("owner");
  for (let i = 0; i < 9; i++) await signInFromNewIp(owner.email, "not-the-password");
  expect((await signInFromNewIp(owner.email, owner.password)).status).toBe(200);
});

test("the sign-in response never contains the session token", async () => {
  const owner = await makeUser("owner");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: owner.email,
    password: owner.password,
  });
  const body = await res.json();
  expect(body.user.id).toBe(owner.id);
  expect(body).not.toHaveProperty("token");
  const [stored] = await db.select({ token: sessions.token }).from(sessions);
  expect(JSON.stringify(body)).not.toContain(stored?.token ?? "missing");
});

test("Better Auth endpoints the app does not use are not reachable", async () => {
  const owner = await makeUser("owner");
  const cookie = await signIn(owner.email, owner.password);
  for (const path of ["get-session", "list-sessions", "update-user", "change-email"]) {
    expect((await api(`/api/v1/auth/${path}`, { headers: { cookie } })).status).toBe(404);
    expect((await json("POST", `/api/v1/auth/${path}`, {}, cookie)).status).toBe(404);
  }
});

test("the session endpoint answers with null when nobody is signed in", async () => {
  const res = await api("/api/v1/auth/session");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ data: null });
});

const DAY_MS = 24 * 60 * 60 * 1000;

// Better Auth renews a 7-day session once it is more than a day old. Backdate the expiry
// to 5 days from now, which is what a session signed in 2 days ago looks like.
async function signInWithAgedSession() {
  const owner = await makeUser("owner");
  const cookie = await signIn(owner.email, owner.password);
  await db.update(sessions).set({ expiresAt: new Date(Date.now() + 5 * DAY_MS) });
  return cookie;
}

const storedExpiry = async () => {
  const [row] = await db.select({ expiresAt: sessions.expiresAt }).from(sessions);
  return row?.expiresAt.getTime() ?? 0;
};

test("the session endpoint renews an aged session and sends the renewed cookie", async () => {
  const cookie = await signInWithAgedSession();
  const res = await api("/api/v1/auth/session", { headers: { cookie } });
  expect((await res.json()).data.user.role).toBe("owner");
  expect(await storedExpiry()).toBeGreaterThan(Date.now() + 6.9 * DAY_MS);
  const renewed = res.headers.getSetCookie().find((c) => c.includes("session_token"));
  expect(renewed).toContain("Max-Age=604800");
});

test("staff routes do not renew the session, since they cannot pass the cookie back", async () => {
  const cookie = await signInWithAgedSession();
  const before = await storedExpiry();
  expect((await api("/api/v1/clients", { headers: { cookie } })).status).toBe(200);
  expect(await storedExpiry()).toBe(before);
});
```

In `api/test/invitations.test.ts`, replace:
```ts
  const session = await (await api("/api/v1/auth/get-session", { headers: { cookie } })).json();
  expect(session.user.role).toBe("client");
```
with:
```ts
  const session = await (await api("/api/v1/auth/session", { headers: { cookie } })).json();
  expect(session.data.user.role).toBe("client");
```

- [ ] **Step 2: Run them and watch them fail**

Run: `bun run --cwd api test`
Expected: FAIL. The session tests get 404 from `/api/v1/auth/session`, the token test finds `token` in the body, and the unreachable-endpoints test gets 200 from `/get-session`.

- [ ] **Step 3: Write the implementation**

`api/src/auth/session.ts` (create):
```ts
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
```

`api/src/auth/require-role.ts` (replace):
```ts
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
```

`api/src/auth/sign-in-hooks.ts` (replace):
```ts
import { APIError, createAuthMiddleware, getIP, isAPIError } from "better-auth/api";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { db } from "../db/client";
import { auditEvents, clients } from "../db/schema";

// Per-account lockout: stops password guessing spread across many IP addresses,
// which the per-IP rate limit in auth.ts cannot see.
const LOCK_AFTER_FAILURES = 10;
const LOCK_WINDOW_MINUTES = 15;

// Runs before Better Auth stores a new session, so it stops every sign-in path.
export async function blockArchivedClients(session: { userId: string }) {
  const [client] = await db
    .select({ status: clients.status })
    .from(clients)
    .where(eq(clients.userId, session.userId));
  if (client?.status === "archived") {
    throw new APIError("FORBIDDEN", {
      code: "ACCOUNT_CLOSED",
      message: "This account is closed. Contact Ka'Mello Escapes for help.",
    });
  }
}

const signInBody = z.object({ email: z.string() });

// Same form the failure audit stores, so the lockout count matches it.
// Cut to the longest valid email so junk input cannot bloat the audit table.
function attemptedEmail(body: unknown) {
  const parsed = signInBody.safeParse(body);
  return parsed.success ? parsed.data.email.trim().toLowerCase().slice(0, 254) : null;
}

type SignInContext = { request?: Request; context: { options: Parameters<typeof getIP>[1] } };

const requestIp = (ctx: SignInContext) =>
  ctx.request ? getIP(ctx.request, ctx.context.options) : null;

const recordFailure = (ctx: SignInContext, email: string | null, reason: unknown) =>
  writeAudit(db, {
    actorUserId: null,
    action: "user.sign_in_failed",
    entityType: "user",
    metadata: { email, reason },
    ipAddress: requestIp(ctx),
  });

// Counts only wrong-password failures. Attempts refused by the lock itself are not
// counted, so an attacker who keeps trying cannot keep the account locked past the window.
async function recentWrongPasswords(email: string) {
  const [row] = await db
    .select({ failures: count() })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.action, "user.sign_in_failed"),
        sql`${auditEvents.metadata}->>'email' = ${email}`,
        sql`${auditEvents.metadata}->>'reason' = 'INVALID_EMAIL_OR_PASSWORD'`,
        gt(auditEvents.createdAt, sql`now() - make_interval(mins => ${LOCK_WINDOW_MINUTES})`),
      ),
    );
  return row?.failures ?? 0;
}

// Runs before Better Auth checks the password, so a locked account gets no more guesses.
export const lockOutRepeatedFailures = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/sign-in/email") return;
  const email = attemptedEmail(ctx.body);
  if (!email || (await recentWrongPasswords(email)) < LOCK_AFTER_FAILURES) return;

  await recordFailure(ctx, email, "ACCOUNT_LOCKED");
  throw new APIError("TOO_MANY_REQUESTS", {
    code: "ACCOUNT_LOCKED",
    message: `Too many failed sign-in attempts. Try again in ${LOCK_WINDOW_MINUTES} minutes.`,
  });
});

// Better Auth puts the raw session token in the sign-in response body. The browser already
// holds it in an HttpOnly cookie; page scripts must never be able to read it.
function withoutSessionToken(body: unknown) {
  if (typeof body !== "object" || body === null || !("token" in body)) return null;
  const { token: _token, ...rest } = body;
  return rest;
}

// Records every email sign-in attempt that reaches the password check, and strips the
// session token from a successful response. Requests refused by the rate limiter or the
// lockout hook never reach here.
export const afterSignIn = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/sign-in/email") return;

  const signedIn = ctx.context.newSession;
  if (signedIn) {
    await writeAudit(db, {
      actorUserId: signedIn.user.id,
      action: "user.signed_in",
      entityType: "user",
      entityId: signedIn.user.id,
      ipAddress: signedIn.session.ipAddress ?? null,
    });
    const safeBody = withoutSessionToken(ctx.context.returned);
    if (safeBody) return ctx.json(safeBody);
    return;
  }

  const returned = ctx.context.returned;
  const reason = isAPIError(returned) ? (returned.body?.code ?? returned.status) : "UNKNOWN";
  await recordFailure(ctx, attemptedEmail(ctx.body), reason);
});
```

`api/src/auth/auth.ts` (replace):
```ts
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "../db/client";
import { accounts, sessions, users, verifications } from "../db/schema";
import { mailer } from "../email/mailer";
import { passwordResetEmail } from "../email/messages";
import { env } from "../env";
import { hashPassword, verifyPassword } from "./password";
import { afterSignIn, blockArchivedClients, lockOutRepeatedFailures } from "./sign-in-hooks";

export const auth = betterAuth({
  appName: "Ka'Mello Escapes",
  baseURL: env.API_ORIGIN,
  basePath: "/api/v1/auth",
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],
  database: drizzleAdapter(db, {
    provider: "pg",
    usePlural: true,
    schema: { users, sessions, accounts, verifications },
  }),
  advanced: { database: { generateId: "uuid" } },
  user: {
    additionalFields: {
      // input: false stops anyone setting their own role through Better Auth endpoints.
      role: { type: "string", required: true, defaultValue: "client", input: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true, // staff create clients; clients join by invitation only
    minPasswordLength: 12,
    maxPasswordLength: 128,
    password: { hash: hashPassword, verify: verifyPassword },
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await mailer.send(passwordResetEmail(user.email, url));
    },
  },
  databaseHooks: {
    session: { create: { before: blockArchivedClients } },
  },
  hooks: { before: lockOutRepeatedFailures, after: afterSignIn },
  rateLimit: {
    enabled: true, // Better Auth turns it off outside production unless set
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 15 * 60, max: 3 },
    },
  },
});
```

`api/src/app.ts` (replace):
```ts
import { type Context, Hono } from "hono";
import { csrf } from "hono/csrf";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { auth } from "./auth/auth";
import { sessionRoutes } from "./auth/session";
import { clientRoutes } from "./clients/routes";
import { env } from "./env";
import { errorResponse, routeNotFound } from "./http/errors";
import type { PublicEnv } from "./http/types";
import { activationRoutes } from "./invitations/activation";
import { invitationRoutes } from "./invitations/routes";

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
  .route("/api/v1/invitations", invitationRoutes);

app.onError(errorResponse);
app.notFound(routeNotFound);

export type AppType = typeof app;
```

Each Better Auth path gets its own `.post()`. A single `.on("POST", [...paths])` call types its path as `string`, which hides every `/api/v1/auth/*` route from the typed web client (`client.auth` disappears).

- [ ] **Step 4: Run the checks**

Run: `bun run --cwd api test && bun run --cwd api typecheck && bun run lint`
Expected: 55 tests pass; typecheck and lint clean.

- [ ] **Step 5: Prove the security tests bite**

Each of these temporary changes must make the named test fail. Undo each one after checking.
1. In `afterSignIn`, change `if (safeBody) return ctx.json(safeBody);` to `if (safeBody) return;`. Expect "the sign-in response never contains the session token" to fail.
2. In `sessionRoutes`, delete the `for (const cookie of headers.getSetCookie())` line. Expect "the session endpoint renews an aged session and sends the renewed cookie" to fail.
3. In `requireRole`, change `{ refresh: false }` to `{ refresh: true }`. Expect "staff routes do not renew the session" to fail.

- [ ] **Step 6: Commit**

```bash
git add api/src/auth api/src/app.ts api/test/auth.test.ts api/test/invitations.test.ts
git commit -m "feat(api): add session endpoint, hide session tokens and allowlist Better Auth routes"
```

---

### Task 2: Client API changes for the screens (API)

**Files:**
- Modify: `api/package.json` (add `@hono/zod-validator`)
- Create: `api/src/invitations/status.ts`
- Replace: `api/src/http/validate.ts`, `api/src/clients/queries.ts`, `api/src/clients/routes.ts`, `api/src/invitations/service.ts`, `api/src/invitations/activation.ts`
- Test: replace `api/test/clients.test.ts`, `api/test/invitations.test.ts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - Client DTO (list, detail, create, edit) drops `portalActive` and adds `portalStatus: "active" | "invited" | "invite_expired" | "not_invited"` and `invitationExpiresAt: string | null` (set only while `invited`).
  - `GET /api/v1/clients/:id/invitations` (staff) → `{ data: [{ id, status: "open" | "used" | "revoked" | "expired", expiresAt, consumedAt, revokedAt, createdAt, createdByName }] }`, newest first, never token hashes.
  - `POST /api/v1/clients` requires `phone` (7–20 characters of digits, spaces, `()`, `-`, optional leading `+`).
  - `validate(target, schema)` keeps its behaviour (422 `VALIDATION_FAILED` with `fieldErrors`) and now gives the typed web client the schema's input type, so defaulted fields such as `page` and `limit` are optional there.

- [ ] **Step 1: Install the validator**

Run: `bun add --cwd api @hono/zod-validator@^0.9.1`

- [ ] **Step 2: Write the failing tests**

`api/test/clients.test.ts` (replace):
```ts
import { beforeEach, expect, test } from "bun:test";
import { db } from "../src/db/client";
import { auditEvents } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
});

// Phone is required (Handover PRD A09); tests that are not about it use this one.
const create = (body: Record<string, unknown>, cookie = staff) =>
  json("POST", "/api/v1/clients", { phone: "+1 242 555 0100", ...body }, cookie);

test("staff creates a client with a normalized email and an audit event", async () => {
  const res = await create({ name: "Tamika Rolle", email: "  Tamika.Rolle@Example.com " });
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    email: "tamika.rolle@example.com",
    status: "active",
    version: 1,
    portalStatus: "not_invited",
    invitationExpiresAt: null,
  });
  const events = await db.select().from(auditEvents);
  expect(events.map((e) => e.action)).toContain("client.created");
});

test("duplicate email is a 409 regardless of case", async () => {
  await create({ name: "A", email: "a@example.com" });
  const res = await create({ name: "B", email: "A@EXAMPLE.COM" });
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("EMAIL_TAKEN");
});

test("invalid input is rejected without creating anything", async () => {
  const res = await create({ name: "", email: "not-an-email" });
  expect(res.status).toBe(422);
  const { error } = await res.json();
  expect(Object.keys(error.fieldErrors).sort()).toEqual(["email", "name"]);
  const list = await (await api("/api/v1/clients", { headers: { cookie: staff } })).json();
  expect(list.meta.total).toBe(0);
});

test("list searches, filters and paginates", async () => {
  for (const name of ["Ann Major", "Bob Moss", "Ann Pinder"]) {
    await create({ name, email: `${name.replace(" ", ".")}@example.com` });
  }
  const res = await api("/api/v1/clients?q=ann&limit=1&page=2", { headers: { cookie: staff } });
  const body = await res.json();
  expect(body.meta).toEqual({ page: 2, limit: 1, total: 2 });
  expect(body.data).toHaveLength(1);

  const { data } = await (await create({ name: "Cara Moss", email: "cara@example.com" })).json();
  await api(`/api/v1/clients/${data.id}/archive`, { method: "POST", headers: { cookie: staff } });
  const archived = await api("/api/v1/clients?status=archived", { headers: { cookie: staff } });
  expect((await archived.json()).data.map((c: { id: string }) => c.id)).toEqual([data.id]);
});

test("search treats % and _ as plain text", async () => {
  await create({ name: "Ann Major", email: "ann@example.com" });
  const res = await api("/api/v1/clients?q=%25", { headers: { cookie: staff } });
  expect((await res.json()).meta.total).toBe(0);
});

test("edit with a stale version is a 409", async () => {
  const { data } = await (await create({ name: "C", email: "c@example.com" })).json();
  const first = await json(
    "PATCH",
    `/api/v1/clients/${data.id}`,
    { version: 1, name: "C2" },
    staff,
  );
  expect(first.status).toBe(200);
  expect((await first.json()).data.version).toBe(2);
  const stale = await json(
    "PATCH",
    `/api/v1/clients/${data.id}`,
    { version: 1, name: "C3" },
    staff,
  );
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("an empty address clears it, but the phone cannot be cleared", async () => {
  const { data } = await (
    await create({ name: "E", email: "e@example.com", address: "Nassau" })
  ).json();
  const cleared = await json(
    "PATCH",
    `/api/v1/clients/${data.id}`,
    { version: 1, address: "  " },
    staff,
  );
  expect((await cleared.json()).data).toMatchObject({ address: null, phone: "+1 242 555 0100" });
  const noPhone = await json(
    "PATCH",
    `/api/v1/clients/${data.id}`,
    { version: 2, phone: "" },
    staff,
  );
  expect(noPhone.status).toBe(422);
});

test("phone is required and must include enough digits", async () => {
  const missing = await json(
    "POST",
    "/api/v1/clients",
    { name: "F", email: "f@example.com" },
    staff,
  );
  expect(missing.status).toBe(422);
  expect((await missing.json()).error.fieldErrors.phone).toHaveLength(1);
  const short = await create({ name: "F", email: "f@example.com", phone: "242" });
  expect((await short.json()).error.fieldErrors.phone).toEqual([
    "Enter a phone number with country code, like +1 242 555 0142.",
  ]);
});

test("validation messages are written for people", async () => {
  const res = await create({ name: " ", email: "nope" });
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.name).toEqual(["Enter the client's full name."]);
  expect(fieldErrors.email).toEqual(["Enter an email address like name@example.com."]);
});

test("archive keeps the record, bumps the version and returns 204", async () => {
  const { data } = await (await create({ name: "D", email: "d@example.com" })).json();
  const res = await api(`/api/v1/clients/${data.id}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect(res.status).toBe(204);
  const after = await (
    await api(`/api/v1/clients/${data.id}`, { headers: { cookie: staff } })
  ).json();
  expect(after.data).toMatchObject({ status: "archived", version: 2 });
});

test("unknown or malformed id is a 404", async () => {
  const malformed = await api("/api/v1/clients/not-a-uuid", { headers: { cookie: staff } });
  expect(malformed.status).toBe(404);
  const unknown = `/api/v1/clients/${crypto.randomUUID()}`;
  expect((await api(unknown, { headers: { cookie: staff } })).status).toBe(404);
  expect((await json("PATCH", unknown, { version: 1, name: "X" }, staff)).status).toBe(404);
});

test("clients and anonymous callers cannot use admin client routes", async () => {
  const client = await makeUser("client");
  const clientCookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/clients", { headers: { cookie: clientCookie } })).status).toBe(403);
  expect((await api("/api/v1/clients")).status).toBe(401);
});
```

`api/test/invitations.test.ts` (replace):
```ts
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { invitations } from "../src/db/schema";
import { mailer } from "../src/email/mailer";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let clientId = "";
const sendSpy = spyOn(mailer, "send");

beforeEach(async () => {
  sendSpy.mockReset();
  sendSpy.mockResolvedValue(undefined);
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  const res = await json(
    "POST",
    "/api/v1/clients",
    { name: "Marcus Pinder", email: "m.pinder@example.com", phone: "+1 242 555 0190" },
    staff,
  );
  clientId = (await res.json()).data.id;
});
afterEach(() => sendSpy.mockReset());

const invite = () => json("POST", `/api/v1/clients/${clientId}/invitations`, {}, staff);
const tokenFrom = (url: string) => new URL(url).hash.replace("#token=", "");
const activate = (token: string, password = "a-brand-new-password") =>
  json("POST", "/api/v1/auth/activate", { token, password });

test("invitation emails a single-use link and activation lets the client sign in", async () => {
  const res = await invite();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data.url).toContain("/activate#token=");
  expect(sendSpy).toHaveBeenCalledTimes(1);

  const token = tokenFrom(data.url);
  const preview = await json("POST", "/api/v1/auth/activate/preview", { token });
  expect((await preview.json()).data).toEqual({
    name: "Marcus Pinder",
    email: "m.pinder@example.com",
  });

  expect((await activate(token)).status).toBe(204);
  const cookie = await signIn("m.pinder@example.com", "a-brand-new-password");
  const session = await (await api("/api/v1/auth/session", { headers: { cookie } })).json();
  expect(session.data.user.role).toBe("client");

  const reuse = await activate(token);
  expect(reuse.status).toBe(410);
  expect((await reuse.json()).error.code).toBe("INVITATION_INVALID");

  const again = await invite();
  expect(again.status).toBe(409);
  expect((await again.json()).error.code).toBe("ALREADY_ACTIVE");
});

test("expired invitation is refused", async () => {
  const { data } = await (await invite()).json();
  await db
    .update(invitations)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(invitations.id, data.id));
  expect((await activate(tokenFrom(data.url))).status).toBe(410);
});

test("a new invitation revokes the previous one", async () => {
  const first = (await (await invite()).json()).data;
  await invite();
  expect((await activate(tokenFrom(first.url))).status).toBe(410);
});

test("revoked invitation is refused and cannot be revoked twice", async () => {
  const { data } = await (await invite()).json();
  const revoke = () =>
    api(`/api/v1/invitations/${data.id}/revoke`, { method: "POST", headers: { cookie: staff } });
  expect((await revoke()).status).toBe(204);
  const twice = await revoke();
  expect(twice.status).toBe(409);
  expect((await twice.json()).error.code).toBe("INVITATION_CLOSED");
  expect((await activate(tokenFrom(data.url))).status).toBe(410);
});

test("revoking an unknown invitation is a 404", async () => {
  const res = await api(`/api/v1/invitations/${crypto.randomUUID()}/revoke`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect(res.status).toBe(404);
});

test("archived client cannot be invited", async () => {
  await api(`/api/v1/clients/${clientId}/archive`, { method: "POST", headers: { cookie: staff } });
  const res = await invite();
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("CLIENT_ARCHIVED");
  expect(sendSpy).not.toHaveBeenCalled();
});

test("short password is a 422 and does not use up the invitation", async () => {
  const { data } = await (await invite()).json();
  const token = tokenFrom(data.url);
  expect((await activate(token, "short")).status).toBe(422);
  expect((await activate(token)).status).toBe(204);
});

test("garbage token is a 410, not a crash", async () => {
  expect((await activate("x".repeat(43))).status).toBe(410);
});

test("activation is refused when the email already has a login", async () => {
  const { data } = await (await invite()).json();
  await makeUser("admin", { email: "m.pinder@example.com" });
  const res = await activate(tokenFrom(data.url));
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("EMAIL_IN_USE");
});

test("changing an active client's email changes their sign-in email", async () => {
  const { data } = await (await invite()).json();
  await activate(tokenFrom(data.url));
  const client = await (
    await api(`/api/v1/clients/${clientId}`, { headers: { cookie: staff } })
  ).json();
  const res = await json(
    "PATCH",
    `/api/v1/clients/${clientId}`,
    { version: client.data.version, email: "marcus@example.com" },
    staff,
  );
  expect(res.status).toBe(200);
  await signIn("marcus@example.com", "a-brand-new-password");
});

test("clients and anonymous callers cannot invite or revoke", async () => {
  const other = await makeUser("client");
  const clientCookie = await signIn(other.email, other.password);
  const asClient = await json("POST", `/api/v1/clients/${clientId}/invitations`, {}, clientCookie);
  expect(asClient.status).toBe(403);
  const anonymous = await api(`/api/v1/invitations/${crypto.randomUUID()}/revoke`, {
    method: "POST",
  });
  expect(anonymous.status).toBe(401);
});

const clientDto = async () =>
  (await (await api(`/api/v1/clients/${clientId}`, { headers: { cookie: staff } })).json()).data;

test("portal status follows the client's invitations", async () => {
  expect(await clientDto()).toMatchObject({
    portalStatus: "not_invited",
    invitationExpiresAt: null,
  });

  const { data } = await (await invite()).json();
  expect(await clientDto()).toMatchObject({
    portalStatus: "invited",
    invitationExpiresAt: data.expiresAt,
  });

  await db
    .update(invitations)
    .set({ expiresAt: new Date(Date.now() - 1000) })
    .where(eq(invitations.id, data.id));
  expect(await clientDto()).toMatchObject({
    portalStatus: "invite_expired",
    invitationExpiresAt: null,
  });

  const second = (await (await invite()).json()).data;
  await api(`/api/v1/invitations/${second.id}/revoke`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect((await clientDto()).portalStatus).toBe("not_invited");

  const third = (await (await invite()).json()).data;
  await activate(tokenFrom(third.url));
  expect((await clientDto()).portalStatus).toBe("active");

  const list = await (await api("/api/v1/clients", { headers: { cookie: staff } })).json();
  expect(list.data[0].portalStatus).toBe("active");
});

test("invitation history lists every invitation, newest first, without tokens", async () => {
  const first = (await (await invite()).json()).data;
  const second = (await (await invite()).json()).data;
  const res = await api(`/api/v1/clients/${clientId}/invitations`, { headers: { cookie: staff } });
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(data.map((i: { id: string }) => i.id)).toEqual([second.id, first.id]);
  expect(data[0]).toMatchObject({ status: "open", createdByName: "Test admin" });
  expect(data[1].status).toBe("revoked");
  expect(JSON.stringify(data)).not.toContain(tokenFrom(first.url));
  expect(Object.keys(data[0])).not.toContain("tokenHash");
});

test("invitation history needs staff access and an existing client", async () => {
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  const path = `/api/v1/clients/${clientId}/invitations`;
  expect((await api(path, { headers: { cookie } })).status).toBe(403);
  const unknown = `/api/v1/clients/${crypto.randomUUID()}/invitations`;
  expect((await api(unknown, { headers: { cookie: staff } })).status).toBe(404);
});
```

- [ ] **Step 3: Run them and watch them fail**

Run: `bun run --cwd api test`
Expected: FAIL. `portalStatus` is undefined, a missing phone returns 201, messages are Zod's defaults, and `/clients/:id/invitations` returns 404.

- [ ] **Step 4: Write the implementation**

`api/src/invitations/status.ts` (create):
```ts
import type { invitations } from "../db/schema";

type InvitationDates = Pick<
  typeof invitations.$inferSelect,
  "expiresAt" | "consumedAt" | "revokedAt"
>;

export type InvitationStatus = "open" | "used" | "revoked" | "expired";

export function invitationStatus(invitation: InvitationDates, now: Date): InvitationStatus {
  if (invitation.consumedAt) return "used";
  if (invitation.revokedAt) return "revoked";
  if (invitation.expiresAt <= now) return "expired";
  return "open";
}

// What staff see in the client list and profile (A08, A10).
export type PortalStatus = "active" | "invited" | "invite_expired" | "not_invited";

export function portalStatus(
  hasLogin: boolean,
  latest: InvitationDates | undefined,
  now: Date,
): PortalStatus {
  if (hasLogin) return "active";
  if (!latest) return "not_invited";
  const status = invitationStatus(latest, now);
  if (status === "open") return "invited";
  if (status === "expired") return "invite_expired";
  // Revoked. ("used" always comes with a login, handled above.)
  return "not_invited";
}
```

`api/src/http/validate.ts` (replace):
```ts
import { zValidator } from "@hono/zod-validator";
import type { ValidationTargets } from "hono";
import type { z } from "zod";
import { AppError, type FieldErrors } from "./errors";

function toFieldErrors(issues: z.core.$ZodIssue[]) {
  const fieldErrors: FieldErrors = {};
  for (const issue of issues) {
    const key = issue.path.join(".") || "_form";
    fieldErrors[key] ??= [];
    fieldErrors[key].push(issue.message);
  }
  return fieldErrors;
}

// Validates one part of the request with a Zod schema. Handlers read the result with
// c.req.valid(target). zValidator also hands the schema's input type to the typed web
// client, so fields with defaults (page, limit) stay optional there.
export function validate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return zValidator(target, schema, (result) => {
    if (!result.success) {
      const fieldErrors = toFieldErrors(result.error.issues);
      throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", fieldErrors);
    }
  });
}
```

`api/src/clients/queries.ts` (replace):
```ts
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client";
import { clients, invitations } from "../db/schema";
import { notFound } from "../http/errors";

const uuid = z.uuid();

// A malformed id is "absent" to the caller, so it maps to 404 rather than 422.
export function parseId(raw: string) {
  const parsed = uuid.safeParse(raw);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

export async function findClient(id: string) {
  const [row] = await db.select().from(clients).where(eq(clients.id, id));
  if (!row) throw notFound();
  return row;
}

// The newest invitation of each client, in one query, keyed by client id.
export async function latestInvitations(clientIds: string[]) {
  if (clientIds.length === 0) return new Map<string, typeof invitations.$inferSelect>();
  const rows = await db
    .selectDistinctOn([invitations.clientId])
    .from(invitations)
    .where(inArray(invitations.clientId, clientIds))
    .orderBy(invitations.clientId, desc(invitations.createdAt));
  return new Map(rows.map((row) => [row.clientId, row]));
}
```

`api/src/clients/routes.ts` (replace):
```ts
import { and, count, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { clients, type invitations, sessions, users } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { createInvitation, listInvitations } from "../invitations/service";
import { portalStatus } from "../invitations/status";
import { findClient, latestInvitations, parseId } from "./queries";

type ClientRow = typeof clients.$inferSelect;
type InvitationRow = typeof invitations.$inferSelect;

function toClientDto(row: ClientRow, latestInvitation: InvitationRow | undefined, now: Date) {
  const status = portalStatus(row.userId !== null, latestInvitation, now);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    address: row.address,
    status: row.status,
    portalStatus: status,
    // Set only while an invitation is waiting to be used, so the list can say when it runs out.
    invitationExpiresAt: status === "invited" ? (latestInvitation?.expiresAt ?? null) : null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    version: row.version,
  };
}

async function toClientDtos(rows: ClientRow[]) {
  const latest = await latestInvitations(rows.map((row) => row.id));
  const now = new Date();
  return rows.map((row) => toClientDto(row, latest.get(row.id), now));
}

async function toOneClientDto(row: ClientRow) {
  const [dto] = await toClientDtos([row]);
  if (!dto) throw new Error("Client DTO missing");
  return dto;
}

const createBody = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the client's full name.")
    .max(200, "Keep the name under 200 characters."),
  email: z
    .string()
    .trim()
    .pipe(z.email("Enter an email address like name@example.com."))
    .transform((e) => e.toLowerCase()),
  // WhatsApp sharing (A12) needs a full number with country code.
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{7,20}$/, "Enter a phone number with country code, like +1 242 555 0142."),
  // An empty string stores null, so the edit form can clear it.
  address: z
    .string()
    .trim()
    .max(500, "Keep the address under 500 characters.")
    .transform((v) => v || null)
    .optional(),
});

const patchBody = createBody.partial().extend({
  version: z.number().int().positive(),
  // "archived" goes through POST /:id/archive so it is always audited as an archive.
  status: z.enum(["active", "inactive"]).optional(),
});

const listParams = listQuery.extend({ status: z.enum(clients.status.enumValues).optional() });

// Covers another client's email and, for clients with portal access, a staff login's email.
const emailTaken = () =>
  new AppError(409, "EMAIL_TAKEN", "This email is already in use.", {
    email: ["This email is already in use."],
  });

export const clientRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(ilike(clients.name, pattern), ilike(clients.email, pattern));
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(clients.status, status));
    const where = and(...filters);

    const [rows, [totalRow]] = await Promise.all([
      db
        .select()
        .from(clients)
        .where(where)
        .orderBy(desc(clients.createdAt), desc(clients.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(clients).where(where),
    ]);
    return c.json({
      data: await toClientDtos(rows),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    try {
      const row = await db.transaction(async (tx) => {
        const [created] = await tx.insert(clients).values(body).returning();
        if (!created) throw new Error("Client insert returned no row");
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "client.created",
          entityType: "client",
          entityId: created.id,
          requestId: c.get("requestId"),
        });
        return created;
      });
      return c.json({ data: await toOneClientDto(row) }, 201);
    } catch (err) {
      if (isUniqueViolation(err)) throw emailTaken();
      throw err;
    }
  })
  .get("/:id", async (c) => {
    const row = await findClient(parseId(c.req.param("id")));
    return c.json({ data: await toOneClientDto(row) });
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    try {
      const row = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(clients)
          .set({ ...changes, version: version + 1 })
          .where(and(eq(clients.id, id), eq(clients.version, version)))
          .returning();
        if (!updated) {
          await findClient(id); // throws 404 when the client does not exist
          throw versionConflict();
        }
        // The portal login uses the client's email, so keep the two in step.
        if (changes.email && updated.userId) {
          await tx
            .update(users)
            .set({ email: changes.email, version: sql`${users.version} + 1` })
            .where(eq(users.id, updated.userId));
        }
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "client.updated",
          entityType: "client",
          entityId: id,
          metadata: { fields: Object.keys(changes) },
          requestId: c.get("requestId"),
        });
        return updated;
      });
      return c.json({ data: await toOneClientDto(row) });
    } catch (err) {
      if (isUniqueViolation(err)) throw emailTaken();
      throw err;
    }
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(clients)
        // Bump version so an edit opened before the archive cannot silently undo it.
        .set({ status: "archived", version: sql`${clients.version} + 1` })
        .where(eq(clients.id, id))
        .returning({ userId: clients.userId });
      if (!row) throw notFound();
      // Sign the client out everywhere; Better Auth refuses new sign-ins for archived clients.
      if (row.userId) await tx.delete(sessions).where(eq(sessions.userId, row.userId));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "client.archived",
        entityType: "client",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  })
  .get("/:id/invitations", async (c) => {
    return c.json({ data: await listInvitations(c.req.param("id")) });
  })
  .post("/:id/invitations", async (c) => {
    const data = await createInvitation(c.req.param("id"), c.get("user").id, c.get("requestId"));
    return c.json({ data }, 201);
  });
```

`api/src/invitations/service.ts` (replace):
```ts
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { writeAudit } from "../audit";
import { newToken } from "../auth/tokens";
import { findClient, parseId } from "../clients/queries";
import { db } from "../db/client";
import { invitations, users } from "../db/schema";
import { mailer } from "../email/mailer";
import { invitationEmail } from "../email/messages";
import { env } from "../env";
import { AppError } from "../http/errors";
import { invitationStatus } from "./status";

export const INVITATION_TTL_HOURS = 72;

// Called by POST /api/v1/clients/:id/invitations (clients/routes.ts).
export async function createInvitation(clientIdRaw: string, actorId: string, requestId: string) {
  const client = await findClient(parseId(clientIdRaw));
  if (client.userId) {
    throw new AppError(409, "ALREADY_ACTIVE", "This client already has portal access.");
  }
  if (client.status === "archived") {
    throw new AppError(409, "CLIENT_ARCHIVED", "Restore this client before inviting them.");
  }

  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

  const invitation = await db.transaction(async (tx) => {
    // Only the newest link should work.
    await tx
      .update(invitations)
      .set({ revokedAt: new Date(), version: sql`${invitations.version} + 1` })
      .where(
        and(
          eq(invitations.clientId, client.id),
          isNull(invitations.consumedAt),
          isNull(invitations.revokedAt),
        ),
      );
    const [created] = await tx
      .insert(invitations)
      .values({ clientId: client.id, tokenHash: hash, expiresAt, createdBy: actorId })
      .returning({ id: invitations.id });
    if (!created) throw new Error("Invitation insert returned no row");
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "invitation.created",
      entityType: "client",
      entityId: client.id,
      metadata: { invitationId: created.id },
      requestId,
    });
    return created;
  });

  // Fragment, not query string: browsers never send it to a server, so it stays out of logs.
  const url = `${env.WEB_ORIGIN}/activate#token=${token}`;
  await mailer.send(invitationEmail(client.email, client.name, url, expiresAt));
  // The URL is returned once so staff can copy it into WhatsApp (A12). It is never stored.
  return { id: invitation.id, url, expiresAt };
}

// Called by GET /api/v1/clients/:id/invitations (A12 history). Newest first. Never returns token hashes.
export async function listInvitations(clientIdRaw: string) {
  const client = await findClient(parseId(clientIdRaw));
  const rows = await db
    .select({ invitation: invitations, createdByName: users.name })
    .from(invitations)
    .innerJoin(users, eq(users.id, invitations.createdBy))
    .where(eq(invitations.clientId, client.id))
    .orderBy(desc(invitations.createdAt));
  const now = new Date();
  return rows.map(({ invitation, createdByName }) => ({
    id: invitation.id,
    status: invitationStatus(invitation, now),
    expiresAt: invitation.expiresAt,
    consumedAt: invitation.consumedAt,
    revokedAt: invitation.revokedAt,
    createdAt: invitation.createdAt,
    createdByName,
  }));
}
```

`api/src/invitations/activation.ts` (replace):
```ts
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { hashToken } from "../auth/tokens";
import { createUserWithPassword } from "../auth/users";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { clients, invitations } from "../db/schema";
import { AppError } from "../http/errors";
import type { PublicEnv } from "../http/types";
import { validate } from "../http/validate";

const tokenBody = z.object({ token: z.string().min(20).max(200) });
const activateBody = tokenBody.extend({
  password: z
    .string()
    .min(12, "Use at least 12 characters.")
    .max(128, "Use 128 characters or fewer."),
});

// One message for unknown, used, revoked and expired, so the endpoint does not reveal which.
const invalid = () =>
  new AppError(
    410,
    "INVITATION_INVALID",
    "This invitation link is no longer valid. Ask Ka'Mello Escapes for a new one.",
  );

// Finds an open invitation and locks it so two activations cannot race.
async function openInvitation(tx: Tx, token: string) {
  const [row] = await tx
    .select({ invitation: invitations, client: clients })
    .from(invitations)
    .innerJoin(clients, eq(clients.id, invitations.clientId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .for("update");
  if (!row) throw invalid();
  const { invitation, client } = row;
  const closed =
    invitation.consumedAt || invitation.revokedAt || invitation.expiresAt <= new Date();
  if (closed || client.userId || client.status === "archived") throw invalid();
  return row;
}

export const activationRoutes = new Hono<PublicEnv>()
  .post("/preview", validate("json", tokenBody), async (c) => {
    const { client } = await db.transaction((tx) => openInvitation(tx, c.req.valid("json").token));
    return c.json({ data: { name: client.name, email: client.email } });
  })
  .post("/", validate("json", activateBody), async (c) => {
    const { token, password } = c.req.valid("json");
    try {
      await db.transaction(async (tx) => {
        const { invitation, client } = await openInvitation(tx, token);
        const user = await createUserWithPassword(tx, {
          email: client.email,
          name: client.name,
          role: "client",
          password,
        });
        await tx
          .update(invitations)
          .set({ consumedAt: new Date(), version: invitation.version + 1 })
          .where(eq(invitations.id, invitation.id));
        await tx
          .update(clients)
          .set({ userId: user.id, version: client.version + 1 })
          .where(eq(clients.id, client.id));
        await writeAudit(tx, {
          actorUserId: user.id,
          action: "invitation.activated",
          entityType: "client",
          entityId: client.id,
          metadata: { invitationId: invitation.id },
          requestId: c.get("requestId"),
        });
      });
    } catch (err) {
      // A staff account already uses this email. Staff must change one of them first.
      if (isUniqueViolation(err)) {
        throw new AppError(
          409,
          "EMAIL_IN_USE",
          "This email already has an account. Contact Ka'Mello Escapes for help.",
        );
      }
      throw err;
    }
    return c.body(null, 204);
  });
```

- [ ] **Step 5: Run the checks**

Run: `bun run --cwd api test && bun run --cwd api typecheck && bun run lint`
Expected: 60 tests pass; typecheck and lint clean.

- [ ] **Step 6: Commit**

```bash
git add api/package.json bun.lock api/src api/test
git commit -m "feat(api): require phone, add portal status and invitation history, plain validation messages"
```

---

### Task 3: Web scaffold and design system

**Files:**
- Create: `web/index.html`, `web/vite.config.ts`, `web/tsconfig.json`, `web/src/main.tsx`, `web/src/styles.css`, `web/public/logo.jpeg`
- Generated by shadcn: `web/components.json`, `web/src/lib/utils.ts`, `web/src/components/ui/*` (23 files), `web/src/hooks/use-mobile.ts`
- Modify: `web/package.json`, root `package.json`, `biome.json`

**Interfaces:**
- Produces: shadcn components under `@/components/ui/*`; design tokens as Tailwind colours (`bg-background`, `text-muted-foreground`, `bg-highlight`, `text-success`, `bg-sidebar`, `bg-logo-ground` and the rest in `styles.css`); Badge variants `success | warning | info | highlight`; Alert variant `highlight`; `@/` import alias.

- [ ] **Step 1: Write the base files**

`web/index.html` (create):
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <link rel="icon" href="/logo.jpeg" />
    <title>Ka'Mello Escapes</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

`web/tsconfig.json` (create):
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vite/client"],
    "paths": { "@/*": ["./src/*"] }
  },
  "include": ["src", "test", "vite.config.ts"]
}
```

`web/vite.config.ts` (create; Task 4 adds the router plugin):
```ts
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // The API runs on its own port in development. Proxying keeps the browser on one origin,
  // so the session cookie and the API's origin checks work as they will in production.
  server: { proxy: { "/api": "http://localhost:3000" } },
});
```

`web/src/styles.css` (create; shadcn rewrites it in Step 2 and Step 4 replaces it):
```css
@import "tailwindcss";
```

`web/src/main.tsx` (create; Task 4 replaces it):
```tsx
import "./styles.css";
```

Copy the logo: `cp kamello-logo.jpeg web/public/logo.jpeg`

- [ ] **Step 2: Initialise shadcn and add the components**

Run from `web/`:
```bash
bunx --bun shadcn@4.24.1 init -b base -p vega --no-monorepo --no-rtl -y
bun remove @fontsource-variable/inter
bun add @fontsource-variable/geist@^5.3.1
bunx --bun shadcn@4.24.1 add button input field alert spinner sidebar dropdown-menu avatar table badge skeleton empty select input-group alert-dialog card textarea toast checkbox -y
```
Expected: `components.json` with `"style": "base-vega"` and `"iconLibrary": "lucide"`; 23 files under `src/components/ui` plus `src/hooks/use-mobile.ts`; dependencies `@base-ui/react`, `class-variance-authority`, `cn`, `lucide-react`, `shadcn`, `tw-animate-css` in `web/package.json`. The vega preset picks Inter; the prototype uses Geist, hence the swap.

- [ ] **Step 3: Format the generated files**

Run from the repo root: `bunx biome check --write web`
Biome reformats the generated files (quotes, semicolons). Do this before Step 5 so the edit strings below match.

- [ ] **Step 4: Write the design tokens**

`web/src/styles.css` (replace):
```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";
@import "@fontsource-variable/geist";

/* Ka'Mello design tokens, taken from the approved v1 prototype (design/admin-prototype).
   Ivory ground, near-black ink, logo gold as the single accent, muted status tones.
   Light theme only: the Handover PRD's UI standard asks for an ivory background. */

/* shadcn components carry dark: classes. Tie them to a .dark class that is never set,
   so a dark operating-system setting cannot switch on half a dark theme. */
@custom-variant dark (&:is(.dark *));

/* Type scale 13 / 14 / 16 / 22 / 30: text-xs, text-sm, text-base, text-xl, text-3xl. */
@theme {
  --text-xs: 0.8125rem;
  --text-xs--line-height: 1.25rem;
  --text-xl: 1.375rem;
  --text-xl--line-height: 1.75rem;
}

@theme inline {
  --font-sans: "Geist Variable", ui-sans-serif, system-ui, sans-serif;
  --font-heading: var(--font-sans);
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-info: var(--info);
  --color-highlight: var(--highlight);
  --color-highlight-foreground: var(--highlight-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-logo-ground: var(--logo-ground);
  --color-sidebar: var(--sidebar);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar-muted-foreground: var(--sidebar-muted-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-ring: var(--sidebar-ring);
  /* Controls (buttons, inputs) 6px, cards and dialogs 10px. */
  --radius-sm: 4px;
  --radius-md: 6px;
  --radius-lg: 8px;
  --radius-xl: 10px;
  --radius-2xl: 14px;
  --radius-3xl: 18px;
  --radius-4xl: 999px;
}

:root {
  --background: #f8f6f1; /* ivory page */
  --foreground: #17140f; /* ink */
  --card: #ffffff;
  --card-foreground: #17140f;
  --popover: #ffffff;
  --popover-foreground: #17140f;
  --primary: #17140f; /* main buttons are ink, not gold */
  --primary-foreground: #ffffff;
  --secondary: #f2efe8;
  --secondary-foreground: #17140f;
  --muted: #f2efe8;
  --muted-foreground: #655e53;
  --accent: #f2efe8;
  --accent-foreground: #17140f;
  --destructive: #b42318;
  --success: #2d6a4d;
  --warning: #8a5a00;
  --info: #2f5b8a;
  --highlight: #f5edd9; /* soft gold, for "check your email" style notices */
  --highlight-foreground: #83631a;
  --border: #e6e1d6;
  --input: #d3cbbc;
  --ring: #b8913a; /* logo gold: focus rings */
  --radius: 8px;
  --logo-ground: #000000; /* the logo file's own background, so its edges never show */
  /* The sidebar is black in the logo's colours. */
  --sidebar: #0d0c0a;
  --sidebar-foreground: #d8d0c2;
  --sidebar-muted-foreground: #8f877b;
  --sidebar-primary: #d9b865;
  --sidebar-primary-foreground: #0d0c0a;
  --sidebar-accent: #1f1c17;
  --sidebar-accent-foreground: #f6ebcf;
  --sidebar-border: #24211c;
  --sidebar-ring: #d9b865;
}

@layer base {
  * {
    @apply border-border outline-ring/50;
  }
  html {
    @apply font-sans;
  }
  body {
    @apply bg-background text-sm text-foreground antialiased;
  }
}
```

- [ ] **Step 5: Fit the components to the prototype**

The prototype's controls are 40px tall; vega's are 36px. Make these edits in `web/src/components/ui/`. If a "replace" text is not found, the shadcn registry has changed since this plan: stop and report, do not guess.

1. `button.tsx`: replace `"h-9 gap-1.5 px-2.5 in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2"` with `"h-10 gap-2 px-4 in-data-[slot=button-group]:rounded-md has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3"`, and `icon: "size-9",` with `icon: "size-10",`.
2. `input.tsx`: replace `h-9 w-full min-w-0 rounded-md border border-input bg-transparent px-2.5 py-1` with `h-10 w-full min-w-0 rounded-md border border-input bg-transparent px-3 py-1`.
3. `input-group.tsx`: replace `relative flex h-9 w-full` with `relative flex h-10 w-full`.
4. `select.tsx`: replace `data-[size=default]:h-9` with `data-[size=default]:h-10`.
5. `field.tsx`: replace `group/field flex w-full gap-3` with `group/field flex w-full gap-2` (the prototype keeps labels close to their inputs).
6. `sidebar.tsx`: replace `const SIDEBAR_WIDTH = "16rem";` with `const SIDEBAR_WIDTH = "15.5rem"; // 248px, as in the prototype`.
7. `badge.tsx`: replace `inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2 py-0.5` with `inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-4xl border border-transparent px-2.5 py-0.5`, then add these variants after the `link:` variant:
```ts
        // Status pills, as in the prototype: tinted background, coloured text.
        success: "bg-success/10 text-success",
        warning: "bg-warning/10 text-warning",
        info: "bg-info/10 text-info",
        highlight: "bg-highlight text-highlight-foreground",
```
8. `alert.tsx`: add this variant after the `destructive:` variant:
```ts
        // Good news that needs reading, such as "check your email".
        highlight:
          "border-highlight-foreground/25 bg-highlight text-highlight-foreground *:data-[slot=alert-description]:text-highlight-foreground",
```

- [ ] **Step 6: Lint settings**

`biome.json` (replace):
```json
{
  "vcs": {
    "enabled": true,
    "clientKind": "git",
    "useIgnoreFile": true
  },
  "files": {
    "includes": ["**", "!design", "!.impeccable", "!**/drizzle/meta", "!docs"]
  },
  "formatter": {
    "indentStyle": "space",
    "lineWidth": 100
  },
  "css": {
    "parser": {
      "tailwindDirectives": true
    }
  },
  "linter": {
    "rules": {
      "preset": "recommended",
      "suspicious": {
        "noExplicitAny": "error"
      },
      "style": {
        "noNonNullAssertion": "error",
        "useConsistentTypeDefinitions": {
          "level": "error",
          "options": {
            "style": "type"
          }
        }
      }
    }
  },
  "javascript": {
    "formatter": {
      "quoteStyle": "double",
      "semicolons": "always"
    }
  },
  "overrides": [
    {
      "includes": ["web/src/components/ui/**", "web/src/hooks/use-mobile.ts"],
      "linter": {
        "enabled": false
      }
    }
  ]
}
```

What changed: Biome now reads `.gitignore` (so it skips `dist/`), understands Tailwind's CSS directives, and does not lint the generated shadcn files. Those files are regenerated by the CLI, so hand-fixing its lint findings would be overwritten.

- [ ] **Step 7: Scripts**

In `web/package.json`, set:
```json
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "typecheck": "tsc"
  },
```
In the root `package.json`, add `"dev:web": "bun run --cwd web dev"` and `"build:web": "bun run --cwd web build"`, and change `"typecheck"` to `"bun run --cwd api typecheck && bun run --cwd web typecheck"`.

- [ ] **Step 8: Run the checks**

Run: `bun run lint && bun run typecheck && bun run build:web`
Expected: all clean; the build writes `web/dist`.

- [ ] **Step 9: Commit**

```bash
git add web package.json bun.lock biome.json
git commit -m "chore(web): scaffold Vite app with shadcn and the v1 design tokens"
```

---

### Task 4: Sign-in, sessions and the signed-in frames (A01, A04, C01, A08)

Staff and clients can sign in, land somewhere real and sign out. A08 lists clients read-only here; later tasks add its links as their pages appear (Task 6 links names to profiles, Task 8 adds "New client").

**Files:**
- Create: `web/bunfig.toml`, everything under `web/src/lib/`, `web/src/router.tsx`, `web/src/app.tsx`, the components, features and routes listed in Steps 3–5, and the tests in Step 2
- Replace: `web/vite.config.ts`, `web/src/main.tsx`, `.gitignore`, `.github/workflows/ci.yml`
- Modify: `biome.json`, root `package.json`, `web/package.json`, `AGENTS.md`

**Interfaces:**
- Consumes: Task 1 (`/api/v1/auth/session`, Better Auth paths), Task 2 (client DTO with `portalStatus`).
- Produces (later tasks import these):
  - `@/lib/api`: `client` (typed Hono client at `/api/v1`), `ApiError(status, code, message, fieldErrors)`, `FieldErrors`, `readJson(request)`, `expectOk(request)`, `postJson(path, body)`, `toApiError(res)`, `validationError(fieldErrors)`, `fieldError(error, field)`.
  - `@/lib/auth`: `sessionQuery`, `SessionUser`, `isStaff`, `homeFor`, `safeRedirect`, `destinationAfterSignIn`, `signIn`, `signOut`, guards `requireStaff`, `requireClient`, `skipIfSignedIn`.
  - `@/lib/query-client`: `createQueryClient(onSessionEnd)`, `isSessionEnd`, `shouldRetry`.
  - `@/lib/form`: `readText`, `requireValues`, `useFocusFirstInvalid`. `@/lib/format`: `formatDate`, `formatDateTime`, `firstName`.
  - `@/router`: `createAppRouter(history?)`, `AppRouter`. `@/app`: `App`.
  - Components: `PageHeader`, `Pager`, `ErrorState`, `AccessDenied`, `FormAlert`, `BrandMark`, `AdminShell`. Features: `AuthLayout`, `AuthHeading`, `authPaths`, `Audience`, `SignInPage`, `useSignOut`, `clientListQuery`, `ClientDto`, `ClientList`, `PortalBadge`, `ClientStatusBadge`.
  - Test harness `web/test/app.tsx`: `fakeApi(handlers)`, `renderApp(path)`, `json`, `noContent`, `apiError`, `signedInAs`, `staffUser`, `clientUser`; `web/test/fixtures.ts`: `clientRecord()`, `listOf()`.

- [ ] **Step 1: Install dependencies**

Run from `web/`:
```bash
bun add hono@^4.13.23 zod@^4.6.7
bun add -d @happy-dom/global-registrator @testing-library/react @testing-library/dom
```
`hono` must stay on the API's version (4.13): the typed client checks against the API's Hono types, and a different major version fails to compile.

In `web/package.json` scripts, add `"test": "bun test"`. In the root `package.json`, change `"test"` to `"bun run --cwd api test && bun run --cwd web test"`.

- [ ] **Step 2: Write the failing tests**

`web/bunfig.toml` (create):
```toml
[test]
preload = ["./test/setup.ts"]
```

`web/test/setup.ts` (create):
```ts
import { GlobalRegistrator } from "@happy-dom/global-registrator";

// A browser-like document for React components. It must exist before React loads.
GlobalRegistrator.register({ url: "http://localhost:5173" });

const { afterEach } = await import("bun:test");
const { cleanup } = await import("@testing-library/react");
afterEach(cleanup);
```

`web/test/app.tsx` (create):
```tsx
import { spyOn } from "bun:test";
import { createMemoryHistory } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { App } from "@/app";
import { createAppRouter } from "@/router";

export type FakeRequest = { method: string; path: string; query: URLSearchParams; body: unknown };
type Handler = (request: FakeRequest) => Response | Promise<Response>;

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export const noContent = () => new Response(null, { status: 204 });

export const apiError = (status: number, code: string, message: string, fieldErrors = {}) =>
  json({ error: { code, message, fieldErrors, requestId: "test" } }, status);

// Answers fetch calls from a table like { "GET /api/v1/clients": () => json(...) }.
// Unknown requests fail the test loudly instead of hanging. Returns the list of requests made.
export function fakeApi(handlers: Record<string, Handler>) {
  const requests: FakeRequest[] = [];
  const fake = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = input instanceof Request ? input.url : String(input);
    const url = new URL(raw, "http://localhost:5173");
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const text = typeof init?.body === "string" ? init.body : undefined;
    const request = {
      method,
      path: url.pathname,
      query: url.searchParams,
      body: text ? JSON.parse(text) : undefined,
    };
    requests.push(request);
    const handler = handlers[`${method} ${url.pathname}`];
    if (!handler) throw new Error(`No fake for ${method} ${url.pathname}`);
    return handler(request);
  };
  // Bun's fetch type also carries preconnect(); the fake does not need it.
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(fake, { preconnect: () => {} }),
  );
  return { requests, restore: () => fetchSpy.mockRestore() };
}

export const staffUser = {
  id: "u1",
  name: "Simone Knowles",
  email: "simone@example.com",
  role: "owner",
};
export const clientUser = {
  id: "u2",
  name: "Tamika Rolle",
  email: "tamika@example.com",
  role: "client",
};
export const signedInAs = (user: object | null) => () => json({ data: user ? { user } : null });

// Mounts the whole app at `path`, with real routes, guards and screens.
export function renderApp(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  const view = render(<App router={router} />);
  return { router, ...view };
}
```

`web/test/fixtures.ts` (create):
```ts
// A client as GET /api/v1/clients/:id returns it.
export function clientRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "c1",
    name: "Marcus Pinder",
    email: "m.pinder@example.com",
    phone: "+1 242 555 0190",
    address: null,
    status: "active",
    portalStatus: "not_invited",
    invitationExpiresAt: null,
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

export const listOf = (rows: object[], total = rows.length) => ({
  data: rows,
  meta: { page: 1, limit: 25, total },
});
```

`web/test/api.test.ts` (create):
```ts
import { afterEach, expect, spyOn, test } from "bun:test";
import { ApiError, expectOk, fieldError, toApiError } from "@/lib/api";
import { apiError, json } from "./app";

test("reads our API's error shape, field errors included", async () => {
  const error = await toApiError(
    apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
      email: ["Enter an email."],
    }),
  );
  expect(error).toMatchObject({
    status: 422,
    code: "VALIDATION_FAILED",
    fieldErrors: { email: ["Enter an email."] },
  });
  expect(fieldError(error, "email")).toBe("Enter an email.");
  expect(fieldError(error, "name")).toBeUndefined();
});

test("reads Better Auth's error shape", async () => {
  const error = await toApiError(json({ code: "INVALID_TOKEN", message: "Invalid token" }, 400));
  expect(error).toMatchObject({ status: 400, code: "INVALID_TOKEN", message: "Invalid token" });
});

test("gives a plain message when the body is not an error we know", async () => {
  const rateLimited = await toApiError(json({ message: "Too many requests." }, 429));
  expect(rateLimited.message).toBe("Too many attempts. Wait a minute, then try again.");
  const crashed = await toApiError(new Response("<html>Bad gateway</html>", { status: 502 }));
  expect(crashed).toMatchObject({
    code: "UNKNOWN",
    message: "Something went wrong on our side. Try again.",
  });
});

let fetchSpy: ReturnType<typeof spyOn> | undefined;
afterEach(() => fetchSpy?.mockRestore());

test("a dropped connection becomes a NETWORK error with advice", async () => {
  fetchSpy = spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
  const failure = expectOk(fetch("/api/v1/anything"));
  expect(failure).rejects.toBeInstanceOf(ApiError);
  expect(failure).rejects.toMatchObject({ code: "NETWORK", status: 0 });
});
```

`web/test/auth-rules.test.ts` (create):
```ts
import { expect, test } from "bun:test";
import { ApiError } from "@/lib/api";
import { destinationAfterSignIn, homeFor, safeRedirect } from "@/lib/auth";
import { isSessionEnd, shouldRetry } from "@/lib/query-client";

const staff = { id: "1", name: "S", email: "s@example.com", role: "admin" as const };
const traveller = { id: "2", name: "T", email: "t@example.com", role: "client" as const };

test("only same-site paths are accepted as a redirect", () => {
  expect(safeRedirect("/admin/clients?page=2")).toBe("/admin/clients?page=2");
  for (const unsafe of [
    "//evil.example",
    "/\\evil.example",
    "https://evil.example",
    "evil",
    "",
    undefined,
  ]) {
    expect(safeRedirect(unsafe)).toBeUndefined();
  }
});

test("staff and clients each start at their own home", () => {
  expect(homeFor(staff)).toBe("/admin/clients");
  expect(homeFor(traveller)).toBe("/");
});

test("after sign-in, people return to the page they asked for only if they may see it", () => {
  expect(destinationAfterSignIn(staff, "/admin/clients/abc")).toBe("/admin/clients/abc");
  expect(destinationAfterSignIn(staff, "/")).toBe("/admin/clients");
  expect(destinationAfterSignIn(traveller, "/admin/clients")).toBe("/");
  expect(destinationAfterSignIn(staff, "//evil.example/admin/")).toBe("/admin/clients");
});

test("only our UNAUTHENTICATED answer counts as a session end, not a wrong password", () => {
  expect(isSessionEnd(new ApiError(401, "UNAUTHENTICATED", "Your session has ended."))).toBe(true);
  expect(isSessionEnd(new ApiError(401, "INVALID_EMAIL_OR_PASSWORD", "Wrong"))).toBe(false);
});

test("client errors are not retried; network and server errors are, twice", () => {
  expect(shouldRetry(0, new ApiError(404, "NOT_FOUND", "x"))).toBe(false);
  expect(shouldRetry(0, new ApiError(0, "NETWORK", "x"))).toBe(true);
  expect(shouldRetry(1, new ApiError(500, "INTERNAL", "x"))).toBe(true);
  expect(shouldRetry(2, new ApiError(500, "INTERNAL", "x"))).toBe(false);
});
```

`web/test/guards.test.tsx` (create):
```tsx
import { afterEach, expect, test } from "bun:test";
import { screen, waitFor } from "@testing-library/react";
import { apiError, clientUser, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const emptyList = () => json({ data: [], meta: { page: 1, limit: 25, total: 0 } });

test("signed-out visitors to an admin page go to sign-in, remembering where they were", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs(null) });
  const { router } = renderApp("/admin/clients?page=2");
  await screen.findByRole("heading", { name: "Sign in" });
  expect(router.state.location.pathname).toBe("/admin/login");
  expect(router.state.location.search).toEqual({ redirect: "/admin/clients?page=2" });
});

test("a client who opens an admin page lands in the portal instead", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs(clientUser) });
  const { router } = renderApp("/admin/clients");
  await screen.findByRole("heading", { name: "Welcome, Tamika" });
  expect(router.state.location.pathname).toBe("/");
});

test("staff who open the portal land in the admin console", async () => {
  api = fakeApi({
    "GET /api/v1/auth/session": signedInAs(staffUser),
    "GET /api/v1/clients": emptyList,
  });
  const { router } = renderApp("/");
  await screen.findByRole("heading", { name: "Clients" });
  expect(router.state.location.pathname).toBe("/admin/clients");
  // The sidebar entry is a real link, so it opens in a new tab and reads as a link.
  expect(screen.getByRole("link", { name: "Clients" }).getAttribute("href")).toBe("/admin/clients");
});

test("a session that ends mid-use sends staff to the session-ended page", async () => {
  api = fakeApi({
    "GET /api/v1/auth/session": signedInAs(staffUser),
    "GET /api/v1/clients": () =>
      apiError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again."),
  });
  const { router } = renderApp("/admin/clients");
  await screen.findByRole("heading", { name: "Your session has ended" });
  expect(router.state.location.pathname).toBe("/admin/session-ended");
});

test("an unknown address shows a page-not-found message with a way out", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs(null) });
  renderApp("/no-such-page");
  expect(await screen.findByText("Page not found")).toBeDefined();
  expect(screen.getByRole("link", { name: "Go to the start page" })).toBeDefined();
});

test("signed-in people who open a sign-in page go straight home", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs(clientUser) });
  const { router } = renderApp("/login");
  await waitFor(() => expect(router.state.location.pathname).toBe("/"));
});
```

`web/test/sign-in.test.tsx` (create):
```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { fakeApi, json, renderApp, staffUser } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

test("empty fields are flagged without contacting the server", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": () => json({ data: null }) });
  renderApp("/admin/login");
  await screen.findByRole("heading", { name: "Sign in" });
  submit();
  expect(await screen.findByText("Enter your email.")).toBeDefined();
  expect(screen.getByText("Enter your password.")).toBeDefined();
  expect(api.requests.filter((r) => r.path.includes("sign-in"))).toHaveLength(0);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Work email")));
});

test("a wrong password says so in plain words", async () => {
  api = fakeApi({
    "GET /api/v1/auth/session": () => json({ data: null }),
    "POST /api/v1/auth/sign-in/email": () =>
      json({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }, 401),
  });
  renderApp("/admin/login");
  await screen.findByRole("heading", { name: "Sign in" });
  fill("Work email", "simone@example.com");
  fill("Password", "wrong-password");
  submit();
  expect(await screen.findByText("Email or password is incorrect.")).toBeDefined();
});

test("a locked account shows the API's explanation", async () => {
  api = fakeApi({
    "GET /api/v1/auth/session": () => json({ data: null }),
    "POST /api/v1/auth/sign-in/email": () =>
      json(
        {
          code: "ACCOUNT_LOCKED",
          message: "Too many failed sign-in attempts. Try again in 15 minutes.",
        },
        429,
      ),
  });
  renderApp("/login");
  await screen.findByRole("heading", { name: "Sign in to your trips" });
  fill("Email", "tamika@example.com");
  fill("Password", "whatever-password");
  submit();
  expect(
    await screen.findByText("Too many failed sign-in attempts. Try again in 15 minutes."),
  ).toBeDefined();
});

test("signing in sends staff back to the page they asked for, and a second click does nothing", async () => {
  let signedIn = false;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  api = fakeApi({
    "GET /api/v1/auth/session": () => json({ data: signedIn ? { user: staffUser } : null }),
    "POST /api/v1/auth/sign-in/email": async () => {
      await held;
      signedIn = true;
      return json({ redirect: false, user: staffUser });
    },
    "GET /api/v1/clients/c1": () =>
      json({ error: { code: "NOT_FOUND", message: "x", fieldErrors: {} } }, 404),
  });
  const { router } = renderApp("/admin/login?redirect=%2Fadmin%2Fclients%2Fc1");
  await screen.findByRole("heading", { name: "Sign in" });
  fill("Work email", "simone@example.com");
  fill("Password", "a-long-password");
  submit();
  expect(await screen.findByRole("button", { name: /Signing in/ })).toHaveProperty(
    "disabled",
    true,
  );
  fireEvent.submit(screen.getByLabelText("Password").closest("form") as HTMLFormElement);
  release();
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/clients/c1"));
  expect(api.requests.filter((r) => r.path.endsWith("/sign-in/email"))).toHaveLength(1);
});
```

`web/test/clients-list.test.tsx` (create):
```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { clientRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };

test("with no clients yet, the list says what is missing", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/clients");
  expect(await screen.findByText("No clients yet")).toBeDefined();
  expect(screen.getByText(/Add a client, then send them a portal invitation/)).toBeDefined();
});

test("rows show contact details and portal status", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () =>
      json(
        listOf([
          clientRecord({
            portalStatus: "invited",
            invitationExpiresAt: "2026-12-10T14:00:00.000Z",
          }),
        ]),
      ),
  });
  renderApp("/admin/clients");
  expect(await screen.findByText("Marcus Pinder")).toBeDefined();
  expect(screen.getByText("m.pinder@example.com")).toBeDefined();
  expect(screen.getByText("Invited until Dec 10, 2026")).toBeDefined();
  expect(screen.getByText("Showing 1–1 of 1")).toBeDefined();
});

test("search waits for typing to pause, then asks for page 1 of the matches", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  const { router } = renderApp("/admin/clients?page=3");
  fireEvent.change(await screen.findByLabelText("Search clients by name or email"), {
    target: { value: "  marcus " },
  });
  await waitFor(() => expect(router.state.location.search).toEqual({ page: 1, q: "marcus" }));
  const last = api.requests.filter((r) => r.path === "/api/v1/clients").at(-1);
  expect(last?.query.get("q")).toBe("marcus");
  expect(last?.query.get("page")).toBe("1");
  expect(await screen.findByText("No clients match")).toBeDefined();
});

test("a failed load says so and retries on request", async () => {
  let calls = 0;
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => {
      calls += 1;
      return calls === 1
        ? apiError(400, "BAD_REQUEST", "The request could not be read.")
        : json(listOf([clientRecord()]));
    },
  });
  renderApp("/admin/clients");
  expect(await screen.findByText("Clients didn't load")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Marcus Pinder")).toBeDefined();
});

test("a refused load shows the no-access message and no data", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => apiError(403, "FORBIDDEN", "You do not have access to this."),
  });
  renderApp("/admin/clients");
  expect(await screen.findByText("You don't have access to this")).toBeDefined();
  expect(screen.queryByRole("table")).toBeNull();
});
```

- [ ] **Step 3: Run them and watch them fail**

Run: `bun run --cwd web test`
Expected: FAIL, cannot resolve `@/app` and `@/lib/api`.

- [ ] **Step 4: Write the data layer and router**

`web/src/lib/api.ts` (create):
```ts
import { type ClientResponse, hc } from "hono/client";
import { z } from "zod";
import type { AppType } from "../../../api/src/app";

// Typed client for our API. Paths, inputs and response bodies are checked against the
// API's own route definitions at compile time. Example: client.clients.$get({ query }).
export const client = hc<AppType>("/").api.v1;

export type FieldErrors = Record<string, string[]>;

// Every failed request becomes an ApiError, so screens handle one shape.
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fieldErrors: FieldErrors = {},
  ) {
    super(message);
  }
}

// Our API: { error: { code, message, fieldErrors } }. Better Auth: { code, message }.
const ourErrorBody = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    fieldErrors: z.record(z.string(), z.array(z.string())),
  }),
});
const betterAuthErrorBody = z.object({ code: z.string(), message: z.string().optional() });

function fallbackMessage(status: number) {
  if (status === 429) return "Too many attempts. Wait a minute, then try again.";
  if (status === 403) return "You do not have access to this.";
  if (status === 404) return "We could not find that.";
  return "Something went wrong on our side. Try again.";
}

export async function toApiError(res: { status: number; json(): Promise<unknown> }) {
  const body: unknown = await res.json().catch(() => null);
  const ours = ourErrorBody.safeParse(body);
  if (ours.success) {
    const { code, message, fieldErrors } = ours.data.error;
    return new ApiError(res.status, code, message, fieldErrors);
  }
  const betterAuth = betterAuthErrorBody.safeParse(body);
  if (betterAuth.success) {
    const { code, message } = betterAuth.data;
    return new ApiError(res.status, code, message ?? fallbackMessage(res.status));
  }
  return new ApiError(res.status, "UNKNOWN", fallbackMessage(res.status));
}

const networkError = () =>
  new ApiError(0, "NETWORK", "We could not reach the server. Check your connection and try again.");

// Sends the request and returns the typed JSON body, or throws ApiError.
export async function readJson<T>(request: Promise<ClientResponse<T, number, "json">>): Promise<T> {
  const res = await request.catch(() => {
    throw networkError();
  });
  if (!res.ok) throw await toApiError(res);
  return res.json();
}

// For endpoints that answer 204 No Content.
export async function expectOk(
  request: Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>,
): Promise<void> {
  const res = await request.catch(() => {
    throw networkError();
  });
  if (!res.ok) throw await toApiError(res);
}

// Better Auth's endpoints are not part of the typed client. They take JSON and answer JSON.
export function postJson(path: string, body: unknown) {
  return expectOk(
    fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

// Field problems found in the browser, shown the same way as the API's 422 answers.
export const validationError = (fieldErrors: FieldErrors) =>
  new ApiError(422, "VALIDATION_FAILED", "Some fields need attention.", fieldErrors);

// The first message for a field, from a 422 response. Undefined for any other error.
export function fieldError(error: unknown, field: string) {
  return error instanceof ApiError ? error.fieldErrors[field]?.[0] : undefined;
}
```

`web/src/lib/auth.ts` (create):
```ts
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import type { InferResponseType } from "hono/client";
import { ApiError, client, postJson, readJson } from "./api";

export type SessionUser = NonNullable<
  InferResponseType<typeof client.auth.session.$get>["data"]
>["user"];

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async () => (await readJson(client.auth.session.$get())).data?.user ?? null,
  // Checked again at most every 5 minutes while moving between pages. Each check also
  // renews the 7-day session on the server.
  staleTime: 5 * 60 * 1000,
});

export const isStaff = (user: SessionUser) => user.role === "owner" || user.role === "admin";

// Where each kind of user starts after signing in.
export const homeFor = (user: SessionUser) => (isStaff(user) ? "/admin/clients" : "/");

// Same-site paths only, so a crafted sign-in link cannot send someone to another website.
export function safeRedirect(path: string | undefined) {
  if (!path?.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return undefined;
  return path;
}

// Back to the page that asked for sign-in, if this kind of user may see it; otherwise home.
export function destinationAfterSignIn(user: SessionUser, requested: string | undefined) {
  const path = safeRedirect(requested);
  const isAdminPath = path?.startsWith("/admin/") ?? false;
  if (path && isAdminPath === isStaff(user)) return path;
  return homeFor(user);
}

const EMAIL_HINT = "Enter an email address like name@example.com.";

// Better Auth's messages are short and technical. Say what happened and what to do.
function friendlier(error: unknown) {
  if (!(error instanceof ApiError)) return error;
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return new ApiError(error.status, error.code, "Email or password is incorrect.");
    case "INVALID_EMAIL":
    case "VALIDATION_ERROR":
      return new ApiError(error.status, error.code, "Some fields need attention.", {
        email: [EMAIL_HINT],
      });
    case "INVALID_TOKEN":
      return new ApiError(error.status, error.code, "This reset link has expired or was used.");
    case "PASSWORD_TOO_SHORT":
      return new ApiError(error.status, error.code, "Some fields need attention.", {
        newPassword: ["Use at least 12 characters."],
      });
    default:
      return error;
  }
}

async function postAuth(path: string, body: unknown) {
  try {
    await postJson(`/api/v1/auth${path}`, body);
  } catch (error) {
    throw friendlier(error);
  }
}

export const signIn = (email: string, password: string) =>
  postAuth("/sign-in/email", { email, password });

export const signOut = () => postAuth("/sign-out", {});

type GuardInput = { context: { queryClient: QueryClient }; location: { href: string } };

// beforeLoad for staff pages.
export async function requireStaff({ context, location }: GuardInput) {
  const user = await context.queryClient.fetchQuery(sessionQuery);
  if (!user) throw redirect({ to: "/admin/login", search: { redirect: location.href } });
  if (!isStaff(user)) throw redirect({ to: "/" });
  return { user };
}

// beforeLoad for the client portal.
export async function requireClient({ context, location }: GuardInput) {
  const user = await context.queryClient.fetchQuery(sessionQuery);
  if (!user) throw redirect({ to: "/login", search: { redirect: location.href } });
  if (isStaff(user)) throw redirect({ to: "/admin/clients" });
  return { user };
}

// beforeLoad for sign-in pages: someone already signed in goes straight home.
// A failed session check still shows the page, so sign-in keeps working.
export async function skipIfSignedIn({ context }: GuardInput) {
  const user = await context.queryClient.fetchQuery(sessionQuery).catch(() => null);
  if (user) throw redirect({ to: homeFor(user) });
}
```

`web/src/lib/format.ts` (create):
```ts
// Dates show in the agency's time zone, whatever the viewer's computer is set to.
const TIME_ZONE = "America/Nassau";

const dateFormat = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "short",
});

// "Dec 8, 2026"
export const formatDate = (iso: string) => dateFormat.format(new Date(iso));

// "Dec 8, 2026, 9:12 AM"
export const formatDateTime = (iso: string) => dateTimeFormat.format(new Date(iso));

// "Tamika Rolle" becomes "Tamika", for greetings.
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
```

`web/src/lib/form.ts` (create):
```ts
import { type RefObject, useEffect } from "react";
import { type FieldErrors, validationError } from "./api";

// Reads a text input by name. Text inputs always submit strings; a missing one reads as "".
export function readText(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

// After a failed submit, move keyboard focus to the first field marked invalid.
export function useFocusFirstInvalid(formRef: RefObject<HTMLFormElement | null>, error: unknown) {
  useEffect(() => {
    if (!error) return;
    formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
  }, [error, formRef]);
}

// Throws a validation error, without a request, when a required value is blank.
// messages maps each required field name to what to tell the person.
export function requireValues(values: Record<string, string>, messages: Record<string, string>) {
  const fieldErrors: FieldErrors = {};
  for (const [name, message] of Object.entries(messages)) {
    if (!values[name]?.trim()) fieldErrors[name] = [message];
  }
  if (Object.keys(fieldErrors).length > 0) throw validationError(fieldErrors);
}
```

`web/src/lib/query-client.ts` (create):
```ts
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api";
import { sessionQuery } from "./auth";

// Our API answers 401 UNAUTHENTICATED when a session has expired or was revoked.
// (Better Auth's 401 for a wrong password has a different code and is not a session end.)
export const isSessionEnd = (error: unknown) =>
  error instanceof ApiError && error.code === "UNAUTHENTICATED";

// Client errors (4xx) will fail the same way again. Network and server errors may not.
export const shouldRetry = (failureCount: number, error: unknown) => {
  const isClientError = error instanceof ApiError && error.status >= 400 && error.status < 500;
  return !isClientError && failureCount < 2;
};

export function createQueryClient(onSessionEnd: () => void) {
  const queryClient: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: { queries: { retry: shouldRetry } },
  });
  function handle(error: unknown) {
    if (!isSessionEnd(error)) return;
    queryClient.setQueryData(sessionQuery.queryKey, null);
    onSessionEnd();
  }
  return queryClient;
}
```

`web/src/router.tsx` (create):
```tsx
import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { createQueryClient } from "@/lib/query-client";
import { routeTree } from "./routeTree.gen";

// Builds the app's router and its query cache. main.tsx uses the browser's address bar;
// tests pass an in-memory history.
export function createAppRouter(history?: RouterHistory) {
  // When any request finds the session gone, send staff to A04 and clients back to sign-in.
  const queryClient = createQueryClient(() => {
    const onAdmin = router.state.location.pathname.startsWith("/admin");
    if (onAdmin) router.navigate({ to: "/admin/session-ended" });
    else router.navigate({ to: "/login", search: { notice: "session-ended" } });
  });
  const router = createRouter({
    routeTree,
    history,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
  });
  return router;
}

export type AppRouter = ReturnType<typeof createAppRouter>;

// TanStack Router learns the app's routes through this declaration, which makes every
// <Link to> and navigate() call type-checked. TypeScript only allows extending a library's
// types with an interface, so this is the one place the project uses one (see AGENTS.md).
declare module "@tanstack/react-router" {
  // biome-ignore lint/style/useConsistentTypeDefinitions: module augmentation requires an interface.
  interface Register {
    router: AppRouter;
  }
}
```

`web/src/app.tsx` (create):
```tsx
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import { Toaster } from "@/components/ui/toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { AppRouter } from "./router";

export function App({ router }: { router: AppRouter }) {
  return (
    <QueryClientProvider client={router.options.context.queryClient}>
      <TooltipProvider>
        <Toaster>
          <RouterProvider router={router} />
        </Toaster>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
```

`web/vite.config.ts` (replace):
```ts
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  // The router plugin must run before React's, so it can generate src/routeTree.gen.ts.
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // The API runs on its own port in development. Proxying keeps the browser on one origin,
  // so the session cookie and the API's origin checks work as they will in production.
  server: { proxy: { "/api": "http://localhost:3000" } },
});
```

`web/src/main.tsx` (replace):
```tsx
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./app";
import { createAppRouter } from "./router";
import "./styles.css";

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App router={createAppRouter()} />
    </StrictMode>,
  );
}
```

- [ ] **Step 5: Write the components, features and routes**

`web/src/components/brand.tsx` (create):
```tsx
import { cn } from "@/lib/utils";

// The KE monogram cropped from the full logo, as a small round mark.
// The background size and offset centre the logo's circle in a 40px disc.
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "size-10 shrink-0 rounded-full bg-logo-ground bg-[length:86px_82px] bg-[position:-23px_-5px] bg-no-repeat",
        className,
      )}
      style={{ backgroundImage: "url(/logo.jpeg)" }}
    />
  );
}
```

`web/src/components/page-header.tsx` (create):
```tsx
import type { ReactNode } from "react";

type PageHeaderProps = {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  // A link back to the parent page, shown above the title.
  back?: ReactNode;
};

export function PageHeader({ title, description, actions, back }: PageHeaderProps) {
  return (
    <header className="mb-6 flex flex-col gap-3">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
            {title}
          </h1>
          {description && (
            <div className="max-w-[72ch] text-base text-muted-foreground">{description}</div>
          )}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}
```

`web/src/components/pager.tsx` (create):
```tsx
import { Button } from "@/components/ui/button";

type PagerProps = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
};

// "Showing 26–50 of 60" with Previous and Next.
export function Pager({ page, pageSize, total, onPageChange }: PagerProps) {
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <nav
      aria-label="Pages"
      className="flex flex-wrap items-center justify-between gap-4 border-t px-6 py-3 text-muted-foreground"
    >
      <p className="tabular-nums">
        Showing {first}–{last} of {total.toLocaleString("en-US")}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= lastPage}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
```

`web/src/components/query-states.tsx` (create):
```tsx
import { BanIcon, CircleAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { ApiError } from "@/lib/api";

// A04's "no permission" case: says so plainly and shows nothing from the refused record.
export function AccessDenied() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <BanIcon />
        </EmptyMedia>
        <EmptyTitle>You don't have access to this</EmptyTitle>
        <EmptyDescription>Ask a privileged admin if you need it.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

type ErrorStateProps = {
  error: unknown;
  title: string;
  onRetry: () => void;
  // Shown instead of the default when the record does not exist (404).
  notFound?: ReactNode;
};

// For a failed load: says what went wrong and offers a retry.
export function ErrorState({ error, title, onRetry, notFound }: ErrorStateProps) {
  if (error instanceof ApiError && error.status === 403) return <AccessDenied />;
  if (notFound && error instanceof ApiError && error.status === 404) return notFound;
  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CircleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{message}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onRetry}>Try again</Button>
      </EmptyContent>
    </Empty>
  );
}
```

`web/src/components/form-alert.tsx` (create):
```tsx
import { CircleAlertIcon } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { ApiError } from "@/lib/api";

// A form-level error. Field problems show under their fields instead, so this stays empty then.
export function FormAlert({ error }: { error: unknown }) {
  if (!error) return null;
  if (error instanceof ApiError && Object.keys(error.fieldErrors).length > 0) return null;
  const message = error instanceof Error ? error.message : "Something went wrong. Try again.";
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle>{message}</AlertTitle>
    </Alert>
  );
}
```

`web/src/components/admin-shell.tsx` (create):
```tsx
import { Link, useMatchRoute } from "@tanstack/react-router";
import { ChevronsUpDownIcon, LogOutIcon, UsersIcon } from "lucide-react";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { useSignOut } from "@/features/auth/use-sign-out";
import type { SessionUser } from "@/lib/auth";

const roleLabel: Record<SessionUser["role"], string> = {
  owner: "Privileged admin",
  admin: "Admin",
  client: "Client",
};

// "Tamika Rolle" becomes "TR".
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

function Brand() {
  return (
    <div className="flex items-center gap-3 px-2 py-2">
      <BrandMark />
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-semibold text-sidebar-accent-foreground">
          Ka'Mello Escapes
        </span>
        <span className="text-xs text-sidebar-muted-foreground">Admin</span>
      </div>
    </div>
  );
}

function UserMenu({ user }: { user: SessionUser }) {
  const signOut = useSignOut("staff");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
        <Avatar className="size-8">
          <AvatarFallback className="bg-sidebar-accent text-sidebar-primary">
            {initials(user.name)}
          </AvatarFallback>
        </Avatar>
        <div className="flex min-w-0 flex-1 flex-col text-left">
          <span className="truncate font-medium text-sidebar-accent-foreground">{user.name}</span>
          <span className="truncate text-xs text-sidebar-muted-foreground">
            {roleLabel[user.role]}
          </span>
        </div>
        <ChevronsUpDownIcon className="text-sidebar-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuGroup>
          <DropdownMenuItem disabled={signOut.isPending} onClick={() => signOut.mutate()}>
            <LogOutIcon />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// Signed-in staff layout: black sidebar on wide screens, a top bar with a menu button on phones.
export function AdminShell({ user, children }: { user: SessionUser; children: ReactNode }) {
  const matchRoute = useMatchRoute();
  return (
    <SidebarProvider>
      <Sidebar collapsible="offcanvas">
        <SidebarHeader className="border-b border-sidebar-border">
          <Brand />
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/clients", fuzzy: true }))}
                    render={<Link to="/admin/clients" />}
                  >
                    <UsersIcon />
                    Clients
                  </SidebarMenuButton>
                </SidebarMenuItem>
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter className="border-t border-sidebar-border">
          <SidebarMenu>
            <SidebarMenuItem>
              <UserMenu user={user} />
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <header className="flex h-14 items-center gap-3 border-b bg-card px-4 md:hidden">
          <SidebarTrigger />
          <span className="font-semibold">Ka'Mello Escapes</span>
        </header>
        <main className="w-full max-w-[1384px] px-4 py-6 md:px-8 md:py-8">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
```

`web/src/features/auth/audience.ts` (create):
```ts
// Staff and clients use the same sign-in system, with their own pages and wording.
export type Audience = "staff" | "client";

export const authPaths = {
  staff: {
    signIn: "/admin/login",
    forgotPassword: "/admin/forgot-password",
    resetPassword: "/admin/reset-password",
  },
  client: {
    signIn: "/login",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
  },
} as const;
```

`web/src/features/auth/auth-layout.tsx` (create):
```tsx
import type { ReactNode } from "react";
import type { Audience } from "./audience";

const footnote: Record<Audience, string> = {
  staff: "Staff access only. Sessions end after 7 days without activity.",
  client: "Your trips, documents and payments in one place.",
};

// Logo panel beside the form on wide screens, a short logo band above it on phones.
export function AuthLayout({ audience, children }: { audience: Audience; children: ReactNode }) {
  return (
    <div className="grid min-h-svh grid-rows-[auto_1fr] md:grid-cols-2 md:grid-rows-1">
      <div className="flex flex-col justify-between gap-6 bg-logo-ground p-6 md:p-10">
        <img
          src="/logo.jpeg"
          alt="Ka'Mello Escapes. Curated journeys, elevated experiences."
          className="mx-auto w-40 md:my-auto md:w-[min(420px,80%)]"
        />
        <p className="hidden text-xs text-sidebar-muted-foreground md:block">
          {footnote[audience]}
        </p>
      </div>
      <main className="flex items-start justify-center px-6 py-10 md:items-center">
        <div className="flex w-full max-w-[400px] flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}

export function AuthHeading({ title, lead }: { title: string; lead: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-3xl leading-tight font-semibold tracking-tight">{title}</h1>
      <p className="text-base text-muted-foreground">{lead}</p>
    </div>
  );
}
```

`web/src/features/auth/sign-in-page.tsx` (create):
```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, fieldError } from "@/lib/api";
import { destinationAfterSignIn, sessionQuery, signIn } from "@/lib/auth";
import { readText, requireValues, useFocusFirstInvalid } from "@/lib/form";
import type { Audience } from "./audience";
import { AuthHeading, AuthLayout } from "./auth-layout";

const copy = {
  staff: {
    title: "Sign in",
    lead: "Staff access to clients, bookings and payments.",
    emailLabel: "Work email",
    footnote: "Accounts are created by a privileged admin. There is no public sign-up.",
  },
  client: {
    title: "Sign in to your trips",
    lead: "See your bookings and documents, and pay online.",
    emailLabel: "Email",
    footnote:
      "New to Ka'Mello? Your agent sends an invitation email to set up your account. Lost it? Ask your agent for a new one.",
  },
};

export type SignInNotice = "password-reset" | "session-ended";

const noticeText: Record<SignInNotice, string> = {
  "password-reset": "Password saved. Sign in with your new password.",
  "session-ended": "Your session ended. Sign in again to continue.",
};

type SignInPageProps = { audience: Audience; redirectTo?: string; notice?: SignInNotice };

export function SignInPage({ audience, redirectTo, notice }: SignInPageProps) {
  const text = copy[audience];
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const values = { email: readText(form, "email"), password: readText(form, "password") };
      requireValues(values, { email: "Enter your email.", password: "Enter your password." });
      await signIn(values.email, values.password);
      const user = await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
      if (!user) {
        // The API accepted the password but the browser did not keep the cookie.
        throw new ApiError(
          0,
          "NO_SESSION",
          "Your browser blocked the sign-in. Allow cookies for this site, then try again.",
        );
      }
      return user;
    },
    onSuccess: (user) =>
      navigate({ href: destinationAfterSignIn(user, redirectTo), replace: true }),
  });
  useFocusFirstInvalid(formRef, mutation.error);

  const emailError = fieldError(mutation.error, "email");
  const passwordError = fieldError(mutation.error, "password");

  return (
    <AuthLayout audience={audience}>
      <AuthHeading title={text.title} lead={text.lead} />
      {notice && !mutation.error && (
        <Alert variant={notice === "password-reset" ? "highlight" : "default"}>
          <AlertTitle>{noticeText[notice]}</AlertTitle>
        </Alert>
      )}
      <FormAlert error={mutation.error} />
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <FieldGroup className="gap-5">
          <Field data-invalid={Boolean(emailError)}>
            <FieldLabel htmlFor="email">{text.emailLabel}</FieldLabel>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              aria-invalid={Boolean(emailError)}
            />
            <FieldError>{emailError}</FieldError>
          </Field>
          <Field data-invalid={Boolean(passwordError)}>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              aria-invalid={Boolean(passwordError)}
            />
            <FieldError>{passwordError}</FieldError>
          </Field>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {mutation.isPending ? "Signing in…" : "Sign in"}
          </Button>
        </FieldGroup>
      </form>
      <p className="text-xs text-muted-foreground">{text.footnote}</p>
    </AuthLayout>
  );
}
```

`web/src/features/auth/use-sign-out.ts` (create):
```ts
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "@/components/ui/toast";
import { signOut } from "@/lib/auth";
import { type Audience, authPaths } from "./audience";

export function useSignOut(audience: Audience) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      // Drop every cached record, so nothing from this account stays in memory.
      queryClient.clear();
      navigate({ to: authPaths[audience].signIn, replace: true });
    },
    onError: () =>
      toast.add({
        type: "error",
        title: "We couldn't sign you out",
        description: "Check your connection and try again.",
      }),
  });
}
```

`web/src/features/clients/queries.ts` (create):
```ts
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type ClientList = InferResponseType<typeof client.clients.$get>;
export type ClientDto = InferResponseType<(typeof client.clients)[":id"]["$get"]>["data"];
export type ClientStatus = ClientDto["status"];
export type PortalStatus = ClientDto["portalStatus"];

export const CLIENTS_PAGE_SIZE = 25;

export type ClientListSearch = { page: number; q?: string; status?: ClientStatus };

export const clientListQuery = (search: ClientListSearch) =>
  queryOptions({
    queryKey: ["clients", "list", search],
    queryFn: () =>
      readJson(
        client.clients.$get({
          query: {
            page: String(search.page),
            limit: String(CLIENTS_PAGE_SIZE),
            q: search.q,
            status: search.status,
          },
        }),
      ),
    // Keep showing the current page while the next one loads.
    placeholderData: keepPreviousData,
  });
```

`web/src/features/clients/status-badges.tsx` (create):
```tsx
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import type { ClientDto, ClientStatus, PortalStatus } from "./queries";

type BadgeVariant = "success" | "info" | "warning" | "secondary" | "outline";

const portal: Record<PortalStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: "Portal active", variant: "success" },
  invited: { label: "Invited", variant: "info" },
  invite_expired: { label: "Invitation expired", variant: "warning" },
  not_invited: { label: "Not invited", variant: "secondary" },
};

export function PortalBadge({
  client,
}: {
  client: Pick<ClientDto, "portalStatus" | "invitationExpiresAt">;
}) {
  const { label, variant } = portal[client.portalStatus];
  const until = client.invitationExpiresAt
    ? ` until ${formatDate(client.invitationExpiresAt)}`
    : "";
  return <Badge variant={variant}>{`${label}${until}`}</Badge>;
}

const status: Record<ClientStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: "Active", variant: "outline" },
  inactive: { label: "Inactive", variant: "secondary" },
  archived: { label: "Archived", variant: "warning" },
};

export const clientStatusLabel = (value: ClientStatus) => status[value].label;

export function ClientStatusBadge({ value }: { value: ClientStatus }) {
  return <Badge variant={status[value].variant}>{status[value].label}</Badge>;
}
```

`web/src/routes/__root.tsx` (create):
```tsx
import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Link, Outlet } from "@tanstack/react-router";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

export type RouterContext = { queryClient: QueryClient };

export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
});

function FullPageMessage({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action: React.ReactNode;
}) {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <Empty>
        <EmptyHeader>
          <EmptyTitle className="text-xl font-semibold">{title}</EmptyTitle>
          <EmptyDescription>{body}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>{action}</EmptyContent>
      </Empty>
    </main>
  );
}

function NotFound() {
  return (
    <FullPageMessage
      title="Page not found"
      body="The address may be mistyped, or the page has moved."
      action={
        <Link to="/" className={buttonVariants()}>
          Go to the start page
        </Link>
      }
    />
  );
}

// Last resort for a page that failed to load or crashed while drawing.
function RouteError() {
  return (
    <FullPageMessage
      title="This page didn't load"
      body="The connection dropped or something went wrong on our side. Nothing was changed."
      action={<Button onClick={() => window.location.reload()}>Reload the page</Button>}
    />
  );
}
```

`web/src/routes/login.tsx` (create):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SignInPage } from "@/features/auth/sign-in-page";
import { skipIfSignedIn } from "@/lib/auth";

// C01 Client login
export const Route = createFileRoute("/login")({
  validateSearch: z.object({
    redirect: z.string().optional(),
    notice: z.enum(["password-reset", "session-ended"]).optional(),
  }),
  beforeLoad: skipIfSignedIn,
  component: function ClientLogin() {
    const { redirect, notice } = Route.useSearch();
    return <SignInPage audience="client" redirectTo={redirect} notice={notice} />;
  },
});
```

`web/src/routes/admin/login.tsx` (create):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { SignInPage } from "@/features/auth/sign-in-page";
import { skipIfSignedIn } from "@/lib/auth";

// A01 Admin login
export const Route = createFileRoute("/admin/login")({
  validateSearch: z.object({
    redirect: z.string().optional(),
    notice: z.enum(["password-reset"]).optional(),
  }),
  beforeLoad: skipIfSignedIn,
  component: function AdminLogin() {
    const { redirect, notice } = Route.useSearch();
    return <SignInPage audience="staff" redirectTo={redirect} notice={notice} />;
  },
});
```

`web/src/routes/admin/session-ended.tsx` (create):
```tsx
import { createFileRoute, Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { cn } from "@/lib/utils";

// A04 Access/session error: the session ended while working. Shows no protected data.
// (The "no permission" case is drawn inside the page that was refused; see AccessDenied.)
export const Route = createFileRoute("/admin/session-ended")({
  component: () => (
    <AuthLayout audience="staff">
      <AuthHeading
        title="Your session has ended"
        lead="You were signed out after 7 days without activity, or because your password changed or your access was removed. Changes you had not saved were not kept."
      />
      <Link to="/admin/login" className={cn(buttonVariants(), "w-fit")}>
        Sign in again
      </Link>
    </AuthLayout>
  ),
});
```

`web/src/routes/_portal.tsx` (create):
```tsx
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { BrandMark } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useSignOut } from "@/features/auth/use-sign-out";
import { requireClient } from "@/lib/auth";

// The client portal frame. Clients only; staff are sent to the admin console.
export const Route = createFileRoute("/_portal")({
  beforeLoad: requireClient,
  component: PortalFrame,
});

function PortalFrame() {
  const { user } = Route.useRouteContext();
  const signOut = useSignOut("client");
  return (
    <div className="min-h-svh">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 md:px-8">
          <div className="flex items-center gap-3">
            <BrandMark />
            <span className="font-semibold">Ka'Mello Escapes</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden truncate text-muted-foreground sm:block">{user.name}</span>
            <Button variant="outline" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
              {signOut.isPending && <Spinner data-icon="inline-start" />}
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 md:px-8 md:py-12">
        <Outlet />
      </main>
    </div>
  );
}
```

`web/src/routes/_portal/index.tsx` (create):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { firstName } from "@/lib/format";

// Portal home. C05 Client dashboard replaces this in Stage 3, once bookings exist.
export const Route = createFileRoute("/_portal/")({
  component: function PortalHome() {
    const { user } = Route.useRouteContext();
    return (
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">
          Welcome, {firstName(user.name)}
        </h1>
        <p className="text-base text-muted-foreground">
          Your trips, documents and payments will appear here.
        </p>
      </div>
    );
  },
});
```

`web/src/routes/admin/_staff.tsx` (create):
```tsx
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AdminShell } from "@/components/admin-shell";
import { requireStaff } from "@/lib/auth";

// Every signed-in admin page sits inside this layout. Staff only; clients go to their portal.
export const Route = createFileRoute("/admin/_staff")({
  beforeLoad: requireStaff,
  component: function StaffLayout() {
    const { user } = Route.useRouteContext();
    return (
      <AdminShell user={user}>
        <Outlet />
      </AdminShell>
    );
  },
});
```

`web/src/routes/admin/_staff/index.tsx` (create):
```tsx
import { createFileRoute, redirect } from "@tanstack/react-router";

// /admin opens the client list until the dashboard (A05) arrives in Stage 4.
export const Route = createFileRoute("/admin/_staff/")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/clients" });
  },
});
```

`web/src/routes/admin/_staff/clients/index.tsx` (create):
```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { SearchIcon, UsersIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  CLIENTS_PAGE_SIZE,
  type ClientDto,
  type ClientList,
  type ClientListSearch,
  clientListQuery,
} from "@/features/clients/queries";
import { ClientStatusBadge, PortalBadge } from "@/features/clients/status-badges";
import { formatDate } from "@/lib/format";

const statuses = ["active", "inactive", "archived"] as const;

// A08 All clients
export const Route = createFileRoute("/admin/_staff/clients/")({
  // A hand-edited address with a bad value falls back to the default instead of failing.
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statuses).optional().catch(undefined),
  }),
  component: ClientsPage,
});

const statusItems = [
  { label: "All statuses", value: null },
  { label: "Active", value: "active" },
  { label: "Inactive", value: "inactive" },
  { label: "Archived", value: "archived" },
];

function ClientsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const clients = useQuery(clientListQuery(search));
  const setSearch = (next: Partial<ClientListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });

  const total = clients.data?.meta.total;
  return (
    <>
      <PageHeader
        title="Clients"
        description={
          total === undefined
            ? "Only staff can create client accounts."
            : `${total.toLocaleString("en-US")} ${total === 1 ? "client" : "clients"}${search.q || search.status ? " match" : ""}. Only staff can create client accounts.`
        }
      />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox value={search.q ?? ""} onSearch={(q) => setSearch({ q: q || undefined })} />
          <Select
            items={statusItems}
            value={search.status ?? null}
            onValueChange={(value) => setSearch({ status: statuses.find((s) => s === value) })}
          >
            <SelectTrigger aria-label="Status" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {statusItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <ClientsTableArea
          query={clients}
          filtered={Boolean(search.q || search.status)}
          onClearFilters={() => setSearch({ q: undefined, status: undefined })}
        />
        {clients.data && clients.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={CLIENTS_PAGE_SIZE}
            total={clients.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

// Waits until typing pauses before searching, so every keystroke is not a request.
function SearchBox({ value, onSearch }: { value: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState(value);
  // Follow the address when it changes from outside, such as "Clear filters".
  useEffect(() => setText(value), [value]);
  const search = useEffectEvent((q: string) => {
    if (q !== value) onSearch(q);
  });
  useEffect(() => {
    const timer = setTimeout(() => search(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <InputGroup className="w-full max-w-sm">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label="Search clients by name or email"
        placeholder="Search name or email"
        maxLength={200}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </InputGroup>
  );
}

type TableAreaProps = {
  query: UseQueryResult<ClientList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function ClientsTableArea({ query, filtered, onClearFilters }: TableAreaProps) {
  if (query.isPending) return <ClientsTable rows={null} />;
  if (query.isError) {
    return (
      <ErrorState error={query.error} title="Clients didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.data.length > 0) return <ClientsTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No clients match</EmptyTitle>
          <EmptyDescription>Try another name or email, or clear the filters.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={onClearFilters}>
            Clear filters
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <UsersIcon />
        </EmptyMedia>
        <EmptyTitle>No clients yet</EmptyTitle>
        <EmptyDescription>
          Add a client, then send them a portal invitation so they can see their bookings and pay.
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function ClientsTable({ rows }: { rows: ClientDto[] | null }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Client</TableHead>
          <TableHead>Phone</TableHead>
          <TableHead>Portal</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-6">Added</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 6 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={5}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="max-w-[320px] pl-6">
                  <span className="block truncate font-medium">{row.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{row.email}</span>
                </TableCell>
                <TableCell className="tabular-nums">{row.phone}</TableCell>
                <TableCell>
                  <PortalBadge client={row} />
                </TableCell>
                <TableCell>
                  <ClientStatusBadge value={row.status} />
                </TableCell>
                <TableCell className="pr-6 whitespace-nowrap text-muted-foreground">
                  {formatDate(row.createdAt)}
                </TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
```

- [ ] **Step 6: Record the interface exception and commit the route tree**

In `AGENTS.md`, replace:
```md
- Always use `type`. Never use `interface`.
```
with:
```md
- Always use `type`. Never use `interface`, except where TypeScript requires one to extend a library's types (module augmentation, such as TanStack Router's `Register`). Mark each such place with a comment and a lint-ignore that say why.
```

`.gitignore` (replace):
```
node_modules
dist
.env
.env.*
!.env.example
!api/.env.test
*.tsbuildinfo
```

The router plugin generates `web/src/routeTree.gen.ts`. It is committed so a fresh clone typechecks without building first, and CI fails if someone adds a route without committing the regenerated file.

In `biome.json`, replace:
```json
    "includes": ["**", "!design", "!.impeccable", "!**/drizzle/meta", "!docs"]
```
with:
```json
    "includes": [
      "**",
      "!design",
      "!.impeccable",
      "!**/drizzle/meta",
      "!docs",
      "!web/src/routeTree.gen.ts"
    ]
```

`.github/workflows/ci.yml` (replace):
```yaml
name: CI
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:18
        env:
          POSTGRES_USER: kamello
          POSTGRES_PASSWORD: kamello
          POSTGRES_DB: kamello_test
        ports: ["5460:5432"]
        options: >-
          --health-cmd "pg_isready -U kamello" --health-interval 5s --health-retries 10
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
      - run: bun install --frozen-lockfile
      - run: bun run lint
      # The build regenerates web/src/routeTree.gen.ts. A diff means someone added a
      # route without committing the regenerated file.
      - run: bun run build:web
      - run: git diff --exit-code web/src/routeTree.gen.ts
      - run: bun run typecheck
      - run: bun run --cwd api db:check
      - run: bun run test
```

- [ ] **Step 7: Run the checks**

Run: `bun run build:web && bun run lint && bun run typecheck && bun run test`
Expected: build clean (Vite warns that the main chunk is over 500 kB: it holds React, the router, TanStack Query, Zod and Base UI, about 186 kB compressed, and each page loads separately; this warning is expected and not acted on); lint and typecheck clean; 60 API tests and 24 web tests pass.

- [ ] **Step 8: Prove two rules bite**

1. In `SignInPage`, change `if (!mutation.isPending) mutation.mutate(...)` to `mutation.mutate(...)`. Expect "signing in sends staff back to the page they asked for, and a second click does nothing" to fail.
2. In `safeRedirect`, delete `|| path.startsWith("//")`. Expect "only same-site paths are accepted as a redirect" to fail.
Undo both.

- [ ] **Step 9: Look at it**

Start everything: `bun run db:up`, `bun run dev:api`, `bun run dev:web`. Seed an owner if you have none (`bun run --cwd api seed:owner`, see Plan 1a). Screenshot `/admin/login`, `/login` and `/admin/session-ended` at 1280×900 and 390×844 (`impeccable shot <url> --viewport 1280x900,390x844 --out <dir>`) and compare with the prototypes' A01, C01 and A04. Then sign in as the owner in a real browser and check the admin shell and the client list match the prototype's A08. If your machine cannot run a headless browser, ask the user to do the signed-in check.

- [ ] **Step 10: Commit**

```bash
git add web package.json bun.lock biome.json .gitignore .github AGENTS.md
git commit -m "feat(web): add sign-in, session guards, admin shell, portal frame and client list"
```

---

### Task 5: Password reset and invitation activation (A02, A03, C02, C03, C04)

**Files:**
- Create: `web/src/components/back-link.tsx`, `web/src/features/auth/password-fields.tsx`, `web/src/features/auth/forgot-password-page.tsx`, `web/src/features/auth/reset-password-page.tsx`, `web/src/routes/forgot-password.tsx`, `web/src/routes/reset-password.tsx`, `web/src/routes/admin/forgot-password.tsx`, `web/src/routes/admin/reset-password.tsx`, `web/src/routes/activate.tsx`
- Modify: `web/src/lib/auth.ts`, `web/src/features/auth/sign-in-page.tsx`
- Test: `web/test/passwords.test.tsx`, `web/test/activation.test.tsx`

**Interfaces:**
- Consumes: Task 4.
- Produces: `requestPasswordReset(email, resetPage)`, `resetPassword(token, newPassword)` in `@/lib/auth`; `PasswordFields`, `checkNewPassword`, `MIN_PASSWORD_LENGTH`; `BackLink`.

- [ ] **Step 1: Write the failing tests**

`web/test/passwords.test.tsx` (create):
```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { checkNewPassword } from "@/features/auth/password-fields";
import { fakeApi, json, renderApp } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

test("new passwords need 12 characters and a matching confirmation", () => {
  expect(checkNewPassword("short", "short")).toEqual({
    newPassword: ["Use at least 12 characters."],
  });
  expect(checkNewPassword("long-enough-pass", "different-pass")).toEqual({
    confirmPassword: ["The two passwords do not match."],
  });
  expect(checkNewPassword("long-enough-pass", "long-enough-pass")).toEqual({});
});

test("forgot password confirms without saying whether the account exists", async () => {
  api = fakeApi({ "POST /api/v1/auth/request-password-reset": () => json({ status: true }) });
  renderApp("/admin/forgot-password");
  fireEvent.change(await screen.findByLabelText("Work email"), {
    target: { value: "simone@example.com" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
  expect(await screen.findByText("Check your email.")).toBeDefined();
  expect(screen.getByText(/If an account exists for simone@example.com/)).toBeDefined();
  expect(api.requests[0]?.body).toEqual({
    email: "simone@example.com",
    redirectTo: "http://localhost:5173/admin/reset-password",
  });
});

test("a reset link Better Auth rejected shows the expired message and no form", async () => {
  api = fakeApi({});
  renderApp("/reset-password?error=INVALID_TOKEN");
  expect(await screen.findByText("This reset link has expired or was already used.")).toBeDefined();
  expect(screen.queryByLabelText("New password")).toBeNull();
  expect(screen.getByRole("link", { name: "Request a new one" }).getAttribute("href")).toBe(
    "/forgot-password",
  );
});

test("saving a new password goes to sign-in with a confirmation", async () => {
  api = fakeApi({
    "POST /api/v1/auth/reset-password": () => json({ status: true }),
    "GET /api/v1/auth/session": () => json({ data: null }),
  });
  const { router } = renderApp("/admin/reset-password?token=abc123");
  fireEvent.change(await screen.findByLabelText("New password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  expect(await screen.findByText("Password saved. Sign in with your new password.")).toBeDefined();
  expect(router.state.location.pathname).toBe("/admin/login");
  expect(api.requests[0]?.body).toEqual({ token: "abc123", newPassword: "a-brand-new-password" });
});

test("mismatched passwords are caught before sending", async () => {
  api = fakeApi({});
  renderApp("/reset-password?token=abc123");
  fireEvent.change(await screen.findByLabelText("New password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm new password"), {
    target: { value: "something-else-here" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Save password" }));
  expect(await screen.findByText("The two passwords do not match.")).toBeDefined();
  expect(api.requests).toHaveLength(0);
  await waitFor(() =>
    expect(document.activeElement).toBe(screen.getByLabelText("Confirm new password")),
  );
});
```

`web/test/activation.test.tsx` (create):
```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, clientUser, fakeApi, json, noContent, renderApp } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const TOKEN = "t".repeat(43);

test("a link without a token, or one the API refuses, explains what to do next", async () => {
  api = fakeApi({
    "POST /api/v1/auth/activate/preview": () =>
      apiError(410, "INVITATION_INVALID", "This invitation link is no longer valid."),
  });
  renderApp(`/activate#token=${TOKEN}`);
  expect(
    await screen.findByRole("heading", { name: "This invitation can't be used" }),
  ).toBeDefined();
  expect(screen.getByRole("link", { name: "sign in" }).getAttribute("href")).toBe("/login");
});

test("a valid invitation creates the account, signs in and opens the portal", async () => {
  let signedIn = false;
  api = fakeApi({
    "POST /api/v1/auth/activate/preview": () =>
      json({ data: { name: "Tamika Rolle", email: "tamika@example.com" } }),
    "POST /api/v1/auth/activate": () => noContent(),
    "POST /api/v1/auth/sign-in/email": () => {
      signedIn = true;
      return json({ redirect: false, user: clientUser });
    },
    "GET /api/v1/auth/session": () => json({ data: signedIn ? { user: clientUser } : null }),
  });
  const { router } = renderApp(`/activate#token=${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "Welcome, Tamika Rolle" })).toBeDefined();
  expect(screen.getByLabelText("Email")).toHaveProperty("value", "tamika@example.com");
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  const activate = api.requests.find((r) => r.path === "/api/v1/auth/activate");
  expect(activate?.body).toEqual({ token: TOKEN, password: "a-brand-new-password" });
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `bun run --cwd web test`
Expected: FAIL. The new routes do not exist yet (page not found) and `@/features/auth/password-fields` cannot be resolved.

- [ ] **Step 3: Write the implementation**

In `web/src/lib/auth.ts`, replace:
```ts
export const signOut = () => postAuth("/sign-out", {});
```
with:
```ts
export const signOut = () => postAuth("/sign-out", {});

// redirectTo is the web page the emailed link ends on, such as /admin/reset-password.
export const requestPasswordReset = (email: string, resetPage: string) =>
  postAuth("/request-password-reset", {
    email,
    redirectTo: `${window.location.origin}${resetPage}`,
  });

export const resetPassword = (token: string, newPassword: string) =>
  postAuth("/reset-password", { token, newPassword });
```

In `web/src/features/auth/sign-in-page.tsx`, replace:
```tsx
import { useNavigate } from "@tanstack/react-router";
```
with:
```tsx
import { Link, useNavigate } from "@tanstack/react-router";
```

In `web/src/features/auth/sign-in-page.tsx`, replace:
```tsx
import type { Audience } from "./audience";
```
with:
```tsx
import { type Audience, authPaths } from "./audience";
```

In `web/src/features/auth/sign-in-page.tsx`, replace:
```tsx
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
```
with:
```tsx
            <div className="flex items-center justify-between gap-4">
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Link
                to={authPaths[audience].forgotPassword}
                className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <Input
```

`web/src/components/back-link.tsx` (create):
```tsx
import { Link, type LinkProps } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";

// "Back to ..." above a page title.
export function BackLink({ children, ...link }: LinkProps & { children: string }) {
  return (
    <Link
      {...link}
      className="inline-flex w-fit items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground"
    >
      <ArrowLeftIcon className="size-4" />
      {children}
    </Link>
  );
}
```

`web/src/features/auth/password-fields.tsx` (create):
```tsx
import { CheckIcon, DotIcon } from "lucide-react";
import { useState } from "react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

export const MIN_PASSWORD_LENGTH = 12;

// The same rules the API applies, checked before sending so the person sees them at once.
export function checkNewPassword(password: string, confirmation: string): FieldErrors {
  const errors: FieldErrors = {};
  if (password.length < MIN_PASSWORD_LENGTH) {
    errors.newPassword = [`Use at least ${MIN_PASSWORD_LENGTH} characters.`];
  } else if (password !== confirmation) {
    errors.confirmPassword = ["The two passwords do not match."];
  }
  return errors;
}

type PasswordFieldsProps = {
  newLabel: string;
  confirmLabel: string;
  errors: FieldErrors;
};

// New password and confirmation, with a live checklist of the rules.
// Inputs are named newPassword and confirmPassword.
export function PasswordFields({ newLabel, confirmLabel, errors }: PasswordFieldsProps) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const newError = errors.newPassword?.[0];
  const confirmError = errors.confirmPassword?.[0];
  const rules = [
    {
      label: `At least ${MIN_PASSWORD_LENGTH} characters`,
      met: password.length >= MIN_PASSWORD_LENGTH,
    },
    { label: "Both entries match", met: password.length > 0 && password === confirmation },
  ];

  return (
    <>
      <Field data-invalid={Boolean(newError)}>
        <FieldLabel htmlFor="newPassword">{newLabel}</FieldLabel>
        <Input
          id="newPassword"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          aria-invalid={Boolean(newError)}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <FieldError>{newError}</FieldError>
      </Field>
      <Field data-invalid={Boolean(confirmError)}>
        <FieldLabel htmlFor="confirmPassword">{confirmLabel}</FieldLabel>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          aria-invalid={Boolean(confirmError)}
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
        />
        <FieldError>{confirmError}</FieldError>
      </Field>
      <ul className="flex flex-col gap-1.5 text-xs text-muted-foreground">
        {rules.map((rule) => (
          <li
            key={rule.label}
            className={cn("flex items-center gap-2", rule.met && "text-success")}
          >
            {rule.met ? <CheckIcon className="size-3.5" /> : <DotIcon className="size-3.5" />}
            <span className="sr-only">{rule.met ? "Done:" : "Still needed:"}</span>
            {rule.label}
          </li>
        ))}
      </ul>
    </>
  );
}
```

`web/src/features/auth/forgot-password-page.tsx` (create):
```tsx
import { useMutation } from "@tanstack/react-query";
import { MailIcon } from "lucide-react";
import { useRef } from "react";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { fieldError } from "@/lib/api";
import { requestPasswordReset } from "@/lib/auth";
import { readText, requireValues, useFocusFirstInvalid } from "@/lib/form";
import { type Audience, authPaths } from "./audience";
import { AuthHeading, AuthLayout } from "./auth-layout";

const copy = {
  staff: {
    lead: "Enter your work email. If it belongs to an account, we'll send a reset link that works for 1 hour.",
    emailLabel: "Work email",
    footnote:
      "We show the same message whether or not the email has an account, so no one can check who does.",
  },
  client: {
    lead: "Enter the email you sign in with. We'll send a reset link that works for 1 hour.",
    emailLabel: "Email",
    footnote: "No email after 10 minutes? Check your spam folder, or ask your agent for help.",
  },
};

export function ForgotPasswordPage({ audience }: { audience: Audience }) {
  const text = copy[audience];
  const paths = authPaths[audience];
  const formRef = useRef<HTMLFormElement>(null);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const email = readText(form, "email").trim();
      requireValues({ email }, { email: "Enter your email." });
      await requestPasswordReset(email, paths.resetPassword);
      return email;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const emailError = fieldError(mutation.error, "email");

  return (
    <AuthLayout audience={audience}>
      <BackLink to={paths.signIn}>Back to sign in</BackLink>
      <AuthHeading title="Reset your password" lead={text.lead} />
      {mutation.isSuccess ? (
        <Alert variant="highlight" role="status">
          <MailIcon />
          <AlertTitle>Check your email.</AlertTitle>
          <AlertDescription>
            If an account exists for {mutation.data}, a reset link is on its way. It can take a few
            minutes.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <FormAlert error={mutation.error} />
          <form
            ref={formRef}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
            }}
          >
            <FieldGroup className="gap-5">
              <Field data-invalid={Boolean(emailError)}>
                <FieldLabel htmlFor="email">{text.emailLabel}</FieldLabel>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  aria-invalid={Boolean(emailError)}
                />
                <FieldError>{emailError}</FieldError>
              </Field>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending && <Spinner data-icon="inline-start" />}
                {mutation.isPending ? "Sending…" : "Send reset link"}
              </Button>
            </FieldGroup>
          </form>
        </>
      )}
      <p className="text-xs text-muted-foreground">{text.footnote}</p>
    </AuthLayout>
  );
}
```

`web/src/features/auth/reset-password-page.tsx` (create):
```tsx
import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { useRef } from "react";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { ApiError, validationError } from "@/lib/api";
import { resetPassword } from "@/lib/auth";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { type Audience, authPaths } from "./audience";
import { AuthHeading, AuthLayout } from "./auth-layout";
import { checkNewPassword, PasswordFields } from "./password-fields";

const lead: Record<Audience, string> = {
  staff: "This link works once. After you save, you'll be signed out everywhere else.",
  client: "This link works once. After you save, you'll be signed out on your other devices.",
};

type ResetPasswordPageProps = {
  audience: Audience;
  // From the emailed link. Better Auth adds error=INVALID_TOKEN instead when the link is bad.
  token?: string;
  linkError?: string;
};

function ExpiredLink({ audience }: { audience: Audience }) {
  return (
    <Alert variant="destructive">
      <CircleAlertIcon />
      <AlertTitle>This reset link has expired or was already used.</AlertTitle>
      <AlertDescription>
        Links last 1 hour and work once.{" "}
        <Link
          to={authPaths[audience].forgotPassword}
          className="font-medium underline underline-offset-4"
        >
          Request a new one
        </Link>
        .
      </AlertDescription>
    </Alert>
  );
}

export function ResetPasswordPage({ audience, token, linkError }: ResetPasswordPageProps) {
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const password = readText(form, "newPassword");
      const problems = checkNewPassword(password, readText(form, "confirmPassword"));
      if (Object.keys(problems).length > 0) throw validationError(problems);
      await resetPassword(token ?? "", password);
    },
    onSuccess: () =>
      navigate({
        to: authPaths[audience].signIn,
        search: { notice: "password-reset" },
        replace: true,
      }),
  });
  useFocusFirstInvalid(formRef, mutation.error);

  const linkIsBad =
    !token ||
    Boolean(linkError) ||
    (mutation.error instanceof ApiError && mutation.error.code === "INVALID_TOKEN");
  const fieldErrors = mutation.error instanceof ApiError ? mutation.error.fieldErrors : {};

  return (
    <AuthLayout audience={audience}>
      <AuthHeading title="Choose a new password" lead={lead[audience]} />
      {linkIsBad ? (
        <ExpiredLink audience={audience} />
      ) : (
        <>
          <FormAlert error={mutation.error} />
          <form
            ref={formRef}
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
            }}
          >
            <FieldGroup className="gap-5">
              <PasswordFields
                newLabel="New password"
                confirmLabel="Confirm new password"
                errors={fieldErrors}
              />
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending && <Spinner data-icon="inline-start" />}
                {mutation.isPending ? "Saving…" : "Save password"}
              </Button>
            </FieldGroup>
          </form>
        </>
      )}
    </AuthLayout>
  );
}
```

`web/src/routes/forgot-password.tsx` (create):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/features/auth/forgot-password-page";

// C03 Forgot password
export const Route = createFileRoute("/forgot-password")({
  component: () => <ForgotPasswordPage audience="client" />,
});
```

`web/src/routes/reset-password.tsx` (create):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ResetPasswordPage } from "@/features/auth/reset-password-page";

// C04 Reset password
export const Route = createFileRoute("/reset-password")({
  validateSearch: z.object({ token: z.string().optional(), error: z.string().optional() }),
  component: function ClientResetPassword() {
    const { token, error } = Route.useSearch();
    return <ResetPasswordPage audience="client" token={token} linkError={error} />;
  },
});
```

`web/src/routes/admin/forgot-password.tsx` (create):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { ForgotPasswordPage } from "@/features/auth/forgot-password-page";

// A02 Forgot password
export const Route = createFileRoute("/admin/forgot-password")({
  component: () => <ForgotPasswordPage audience="staff" />,
});
```

`web/src/routes/admin/reset-password.tsx` (create):
```tsx
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { ResetPasswordPage } from "@/features/auth/reset-password-page";

// A03 Reset password
export const Route = createFileRoute("/admin/reset-password")({
  validateSearch: z.object({ token: z.string().optional(), error: z.string().optional() }),
  component: function AdminResetPassword() {
    const { token, error } = Route.useSearch();
    return <ResetPasswordPage audience="staff" token={token} linkError={error} />;
  },
});
```

`web/src/routes/activate.tsx` (create):
```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useLocation, useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon, InfoIcon } from "lucide-react";
import { useRef } from "react";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { AuthHeading, AuthLayout } from "@/features/auth/auth-layout";
import { checkNewPassword, PasswordFields } from "@/features/auth/password-fields";
import { ApiError, client, expectOk, readJson, validationError } from "@/lib/api";
import { sessionQuery, signIn } from "@/lib/auth";
import { readText, useFocusFirstInvalid } from "@/lib/form";

// C02 Invitation activation. The emailed link is /activate#token=...; the token sits after
// the # so it never reaches a server log.
export const Route = createFileRoute("/activate")({ component: ActivatePage });

const tokenFromHash = (hash: string) => new URLSearchParams(hash.replace(/^#/, "")).get("token");

function ActivatePage() {
  const token = tokenFromHash(useLocation({ select: (location) => location.hash })) ?? "";
  const preview = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => readJson(client.auth.activate.preview.$post({ json: { token } })),
    enabled: token.length > 0,
    retry: false,
  });

  if (
    !token ||
    (preview.error instanceof ApiError && preview.error.code === "INVITATION_INVALID")
  ) {
    return <InvitationUnusable />;
  }
  if (preview.isPending) {
    return (
      <AuthLayout audience="client">
        <p role="status" className="flex items-center gap-3 text-base">
          <Spinner />
          Checking your invitation…
        </p>
      </AuthLayout>
    );
  }
  if (preview.isError) {
    return (
      <AuthLayout audience="client">
        <AuthHeading title="We couldn't check your invitation" lead={preview.error.message} />
        <Button onClick={() => preview.refetch()}>Try again</Button>
      </AuthLayout>
    );
  }
  return (
    <CreateAccount token={token} name={preview.data.data.name} email={preview.data.data.email} />
  );
}

function InvitationUnusable() {
  return (
    <AuthLayout audience="client">
      <AuthHeading
        title="This invitation can't be used"
        lead="Invitation links expire after 72 hours and work only once. This one has expired, was replaced by a newer link, or was already used."
      />
      <Alert>
        <InfoIcon />
        <AlertDescription>
          Ask your agent for a new invitation. If you already set a password,{" "}
          <Link to="/login" className="font-medium text-foreground underline underline-offset-4">
            sign in
          </Link>{" "}
          instead.
        </AlertDescription>
      </Alert>
    </AuthLayout>
  );
}

type CreateAccountProps = { token: string; name: string; email: string };

function CreateAccount({ token, name, email }: CreateAccountProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const password = readText(form, "newPassword");
      const problems = checkNewPassword(password, readText(form, "confirmPassword"));
      if (Object.keys(problems).length > 0) throw validationError(problems);
      await expectOk(client.auth.activate.$post({ json: { token, password } }));
      // The account exists now. Sign in with the new password so the client lands in the portal.
      await signIn(email, password).catch(() => undefined);
      return queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
    },
    onSuccess: (user) => {
      if (user) navigate({ to: "/", replace: true });
      else navigate({ to: "/login", replace: true });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);

  const errorCode = mutation.error instanceof ApiError ? mutation.error.code : undefined;
  if (errorCode === "INVITATION_INVALID") return <InvitationUnusable />;
  const fieldErrors = mutation.error instanceof ApiError ? mutation.error.fieldErrors : {};
  // The API names the field "password"; this form calls it newPassword.
  const passwordErrors = {
    ...fieldErrors,
    newPassword: fieldErrors.newPassword ?? fieldErrors.password ?? [],
  };

  return (
    <AuthLayout audience="client">
      <AuthHeading
        title={`Welcome, ${name}`}
        lead="Choose a password to finish setting up your Ka'Mello Escapes account."
      />
      {errorCode === "EMAIL_IN_USE" ? (
        <Alert variant="destructive">
          <CircleAlertIcon />
          <AlertTitle>{mutation.error?.message}</AlertTitle>
        </Alert>
      ) : (
        <FormAlert error={mutation.error} />
      )}
      <form
        ref={formRef}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <FieldGroup className="gap-5">
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input id="email" value={email} readOnly autoComplete="username" />
            <FieldDescription>You'll sign in with this email.</FieldDescription>
          </Field>
          <PasswordFields
            newLabel="Password"
            confirmLabel="Confirm password"
            errors={passwordErrors}
          />
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {mutation.isPending ? "Creating account…" : "Create account"}
          </Button>
        </FieldGroup>
      </form>
    </AuthLayout>
  );
}
```

- [ ] **Step 4: Run the checks**

Run: `bun run build:web && bun run lint && bun run typecheck && bun run --cwd web test`
Expected: clean; 31 web tests pass. Commit the regenerated `web/src/routeTree.gen.ts`.

- [ ] **Step 5: Look at it**

Screenshot `/admin/forgot-password`, `/admin/reset-password`, `/reset-password?error=INVALID_TOKEN` and `/activate` at both sizes and compare with A02, A03, C04 and C02. Then run the reset flow against the dev API: request a reset for the owner (without a Brevo key the dev API prints the email, link included, to its console), follow the link, set a new password and sign in with it. The activation flow gets its hands-on check in Task 7, once staff can create invitation links from the UI.

- [ ] **Step 6: Commit**

```bash
git add web
git commit -m "feat(web): add password reset and invitation activation"
```

---

### Task 6: Client profile, edit, archive and restore (A10, A11)

**Files:**
- Create: `web/src/components/loading-page.tsx`, `web/src/features/clients/client-fields.tsx`, `web/src/features/clients/client-actions.tsx`, `web/src/features/clients/client-not-found.tsx`, `web/src/routes/admin/_staff/clients/$clientId/index.tsx`, `web/src/routes/admin/_staff/clients/$clientId/edit.tsx`
- Modify: `web/src/features/clients/queries.ts`, `web/src/routes/admin/_staff/clients/index.tsx`
- Test: `web/test/client-profile.test.tsx`

**Interfaces:**
- Consumes: Tasks 4–5.
- Produces: `clientQuery(id)`; `ClientFields`, `readClientFields(form)`; `ArchiveOrRestore`; `ClientNotFound`; `LoadingPage`.

- [ ] **Step 1: Write the failing tests**

`web/test/client-profile.test.tsx` (create):
```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { clientRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("a client's name in the list opens their profile", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => json(listOf([clientRecord()])),
    "GET /api/v1/clients/c1": () => json({ data: clientRecord() }),
  });
  const { router } = renderApp("/admin/clients");
  const link = await screen.findByRole("link", { name: "Marcus Pinder" });
  expect(link.getAttribute("href")).toBe("/admin/clients/c1");
  fireEvent.click(link);
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/clients/c1"));
  expect(await screen.findByRole("heading", { name: "Marcus Pinder" })).toBeDefined();
});

test("archiving asks first, then shows the client as archived with a Restore action", async () => {
  let archived = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () =>
      json({ data: clientRecord(archived ? { status: "archived", version: 2 } : {}) }),
    "POST /api/v1/clients/c1/archive": () => {
      archived = true;
      return noContent();
    },
  });
  renderApp("/admin/clients/c1");
  fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
  expect(await screen.findByText("Archive Marcus Pinder?")).toBeDefined();
  expect(api.requests.some((r) => r.path.endsWith("/archive"))).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Archive client" }));
  expect(await screen.findByRole("button", { name: "Restore" })).toBeDefined();
  expect(screen.getByText("Restore this client before inviting them.")).toBeDefined();
});

test("an edit that lost a race with someone else's says so and offers their version", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () => json({ data: clientRecord() }),
    "PATCH /api/v1/clients/c1": () =>
      apiError(409, "VERSION_CONFLICT", "Someone else changed this record."),
  });
  renderApp("/admin/clients/c1/edit");
  await screen.findByRole("heading", { name: "Edit client" });
  fill("Full name", "Marcus J. Pinder");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(
    await screen.findByText("Someone else changed this client while you were editing."),
  ).toBeDefined();
  expect(screen.getByRole("button", { name: "Load their changes" })).toBeDefined();
  const patch = api.requests.find((r) => r.method === "PATCH");
  expect(patch?.body).toMatchObject({ name: "Marcus J. Pinder", version: 1, status: "active" });
});

test("a missing client shows not-found with a way back", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c9": () => apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/clients/c9");
  expect(await screen.findByText("Client not found")).toBeDefined();
  expect(screen.getByRole("link", { name: "Back to clients" }).getAttribute("href")).toBe(
    "/admin/clients",
  );
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `bun run --cwd web test`
Expected: FAIL. List names are plain text and the profile route does not exist.

- [ ] **Step 3: Write the implementation**

In `web/src/routes/admin/_staff/clients/index.tsx`, replace:
```tsx
import { createFileRoute, useNavigate } from "@tanstack/react-router";
```
with:
```tsx
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
```

In `web/src/routes/admin/_staff/clients/index.tsx`, replace:
```tsx
                  <span className="block truncate font-medium">{row.name}</span>
```
with:
```tsx
                  <Link
                    to="/admin/clients/$clientId"
                    params={{ clientId: row.id }}
                    className="block truncate font-medium underline-offset-4 hover:underline"
                  >
                    {row.name}
                  </Link>
```

In `web/src/features/clients/queries.ts`, replace:
```ts
    placeholderData: keepPreviousData,
  });
```
with:
```ts
    placeholderData: keepPreviousData,
  });

export const clientQuery = (id: string) =>
  queryOptions({
    queryKey: ["clients", "detail", id],
    queryFn: async () => (await readJson(client.clients[":id"].$get({ param: { id } }))).data,
  });
```

`web/src/components/loading-page.tsx` (create):
```tsx
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

// Skeleton for a page whose record is loading. Screen readers hear `label`.
export function LoadingPage({
  label,
  back,
  children,
}: {
  label: string;
  back: ReactNode;
  children: ReactNode;
}) {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">{label}</span>
      {back}
      <Skeleton className="h-9 w-72 max-w-full" />
      {children}
    </div>
  );
}
```

`web/src/features/clients/client-fields.tsx` (create):
```tsx
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { fieldError } from "@/lib/api";
import { readText } from "@/lib/form";
import type { ClientDto } from "./queries";

// What the create (A09) and edit (A11) forms send.
export function readClientFields(form: FormData) {
  return {
    name: readText(form, "name"),
    email: readText(form, "email"),
    phone: readText(form, "phone"),
    address: readText(form, "address"),
  };
}

type ClientFieldsProps = {
  defaults?: Pick<ClientDto, "name" | "email" | "phone" | "address">;
  emailHint: string;
  error: unknown;
};

// Name, email, phone and address, with the API's field errors under each one.
export function ClientFields({ defaults, emailHint, error }: ClientFieldsProps) {
  const errors = {
    name: fieldError(error, "name"),
    email: fieldError(error, "email"),
    phone: fieldError(error, "phone"),
    address: fieldError(error, "address"),
  };
  return (
    <>
      <Field data-invalid={Boolean(errors.name)} className="md:col-span-2">
        <FieldLabel htmlFor="name">Full name</FieldLabel>
        <Input
          id="name"
          name="name"
          autoComplete="off"
          maxLength={200}
          defaultValue={defaults?.name}
          aria-invalid={Boolean(errors.name)}
        />
        <FieldError>{errors.name}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.email)}>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="off"
          defaultValue={defaults?.email}
          aria-invalid={Boolean(errors.email)}
        />
        {errors.email ? (
          <FieldError>{errors.email}</FieldError>
        ) : (
          <FieldDescription>{emailHint}</FieldDescription>
        )}
      </Field>
      <Field data-invalid={Boolean(errors.phone)}>
        <FieldLabel htmlFor="phone">Phone</FieldLabel>
        <Input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="off"
          maxLength={20}
          defaultValue={defaults?.phone ?? ""}
          aria-invalid={Boolean(errors.phone)}
        />
        {errors.phone ? (
          <FieldError>{errors.phone}</FieldError>
        ) : (
          <FieldDescription>
            Include the country code, for example{" "}
            <span className="whitespace-nowrap">+1 242 555 0142</span>.
          </FieldDescription>
        )}
      </Field>
      <Field data-invalid={Boolean(errors.address)} className="md:col-span-2">
        <FieldLabel htmlFor="address">Address</FieldLabel>
        <Input
          id="address"
          name="address"
          autoComplete="off"
          maxLength={500}
          defaultValue={defaults?.address ?? ""}
          aria-invalid={Boolean(errors.address)}
        />
        {errors.address ? (
          <FieldError>{errors.address}</FieldError>
        ) : (
          <FieldDescription>Optional.</FieldDescription>
        )}
      </Field>
    </>
  );
}
```

`web/src/features/clients/client-actions.tsx` (create):
```tsx
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ApiError, client, expectOk, readJson } from "@/lib/api";
import type { ClientDto } from "./queries";

const refreshClients = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["clients"] });

// Archive (with a confirmation) or restore. Archiving keeps every record and signs the client out.
export function ArchiveOrRestore({ record }: { record: ClientDto }) {
  return record.status === "archived" ? (
    <RestoreButton record={record} />
  ) : (
    <ArchiveButton record={record} />
  );
}

function ArchiveButton({ record }: { record: ClientDto }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () => expectOk(client.clients[":id"].archive.$post({ param: { id: record.id } })),
    onSuccess: async () => {
      await refreshClients(queryClient);
      setOpen(false);
      toast.add({
        type: "success",
        title: `${record.name} is archived and can no longer sign in.`,
      });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The client wasn't archived", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Archive</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive {record.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            They are signed out and can't sign in. Their records stay, and you can restore them
            later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={archive.isPending}
            onClick={() => archive.mutate()}
          >
            {archive.isPending && <Spinner data-icon="inline-start" />}
            Archive client
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RestoreButton({ record }: { record: ClientDto }) {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () =>
      readJson(
        client.clients[":id"].$patch({
          param: { id: record.id },
          json: { version: record.version, status: "active" },
        }),
      ),
    onSuccess: async () => {
      await refreshClients(queryClient);
      toast.add({ type: "success", title: `${record.name} is restored.` });
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        await refreshClients(queryClient);
        toast.add({
          type: "warning",
          title: "Someone else changed this client",
          description: "The latest details are shown now. Try again.",
        });
        return;
      }
      toast.add({ type: "error", title: "The client wasn't restored", description: error.message });
    },
  });
  return (
    <Button variant="outline" disabled={restore.isPending} onClick={() => restore.mutate()}>
      {restore.isPending && <Spinner data-icon="inline-start" />}
      Restore
    </Button>
  );
}
```

`web/src/features/clients/client-not-found.tsx` (create):
```tsx
import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

export function ClientNotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Client not found</EmptyTitle>
        <EmptyDescription>The link may be wrong, or the address was mistyped.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/clients" className={buttonVariants()}>
          Back to clients
        </Link>
      </EmptyContent>
    </Empty>
  );
}
```

`web/src/routes/admin/_staff/clients/$clientId/index.tsx` (create):
```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { PencilIcon } from "lucide-react";
import type { ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ArchiveOrRestore } from "@/features/clients/client-actions";
import { ClientNotFound } from "@/features/clients/client-not-found";
import { type ClientDto, clientQuery } from "@/features/clients/queries";
import { ClientStatusBadge, PortalBadge } from "@/features/clients/status-badges";
import { formatDate } from "@/lib/format";

// A10 Client profile. Bookings, payments, documents and identity checks join this page in
// the stages that build them.
export const Route = createFileRoute("/admin/_staff/clients/$clientId/")({
  component: ClientProfilePage,
});

function ClientProfilePage() {
  const { clientId } = Route.useParams();
  const query = useQuery(clientQuery(clientId));
  const back = <BackLink to="/admin/clients">Clients</BackLink>;

  if (query.isPending) return <ProfileSkeleton back={back} />;
  if (query.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This profile didn't load"
          onRetry={() => query.refetch()}
          notFound={<ClientNotFound />}
        />
      </>
    );
  }
  const record = query.data;
  return (
    <>
      <PageHeader
        back={back}
        title={record.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {record.status !== "active" && <ClientStatusBadge value={record.status} />}
            <PortalBadge client={record} />
            <span>Client since {formatDate(record.createdAt)}</span>
          </span>
        }
        actions={
          <>
            <ArchiveOrRestore record={record} />
            <Link
              to="/admin/clients/$clientId/edit"
              params={{ clientId: record.id }}
              className={buttonVariants()}
            >
              <PencilIcon data-icon="inline-start" />
              Edit
            </Link>
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <ContactCard record={record} />
        <PortalCard record={record} />
      </div>
    </>
  );
}

function ContactCard({ record }: { record: ClientDto }) {
  const rows = [
    ["Email", record.email],
    ["Phone", record.phone ?? "Not added"],
    ["Address", record.address ?? "Not added"],
    ["Client since", formatDate(record.createdAt)],
  ];
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Contact</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

const portalText: Record<ClientDto["portalStatus"], string> = {
  active: "Signs in to the client portal with their email.",
  invited: "An invitation is waiting to be used.",
  invite_expired: "The last invitation expired before it was used.",
  not_invited: "No working invitation. Send one so they can see their bookings and pay.",
};

function PortalCard({ record }: { record: ClientDto }) {
  const archived = record.status === "archived";
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Portal access</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <PortalBadge client={record} />
        <p className="text-muted-foreground">
          {archived ? "Restore this client before inviting them." : portalText[record.portalStatus]}
        </p>
      </CardContent>
    </Card>
  );
}

function ProfileSkeleton({ back }: { back: ReactNode }) {
  return (
    <LoadingPage label="Loading client" back={back}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-48" />
        <Skeleton className="h-48" />
      </div>
    </LoadingPage>
  );
}
```

`web/src/routes/admin/_staff/clients/$clientId/edit.tsx` (create):
```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { useRef } from "react";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ClientFields, readClientFields } from "@/features/clients/client-fields";
import { ClientNotFound } from "@/features/clients/client-not-found";
import { type ClientDto, clientQuery } from "@/features/clients/queries";
import { ApiError, client, readJson } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";

// A11 Edit client
export const Route = createFileRoute("/admin/_staff/clients/$clientId/edit")({
  component: EditClientPage,
});

function EditClientPage() {
  const { clientId } = Route.useParams();
  const query = useQuery(clientQuery(clientId));
  const back = (
    <BackLink to="/admin/clients/$clientId" params={{ clientId }}>
      Back to profile
    </BackLink>
  );

  if (query.isPending) {
    return (
      <LoadingPage label="Loading client" back={back}>
        <Skeleton className="h-80 max-w-3xl" />
      </LoadingPage>
    );
  }
  if (query.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This client didn't load"
          onRetry={() => query.refetch()}
          notFound={<ClientNotFound />}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={back}
        title="Edit client"
        description={`${query.data.name}. Changes are recorded in the audit log.`}
      />
      {/* A new version (after "Load their changes") remounts the form with fresh values. */}
      <EditForm key={query.data.version} record={query.data} onReload={() => query.refetch()} />
    </>
  );
}

const statusItems = [
  { label: "Active", value: "active" },
  { label: "Inactive", value: "inactive" },
];

function EditForm({ record, onReload }: { record: ClientDto; onReload: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const archived = record.status === "archived";

  const mutation = useMutation({
    mutationFn: (form: FormData) => {
      const status = readText(form, "status");
      return readJson(
        client.clients[":id"].$patch({
          param: { id: record.id },
          json: {
            ...readClientFields(form),
            version: record.version,
            // Archived clients keep their status here; Restore on the profile brings them back.
            status: status === "active" || status === "inactive" ? status : undefined,
          },
        }),
      );
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      toast.add({ type: "success", title: "Changes saved." });
      navigate({ to: "/admin/clients/$clientId", params: { clientId: record.id } });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const conflict = mutation.error instanceof ApiError && mutation.error.code === "VERSION_CONFLICT";

  return (
    <Card className="max-w-3xl">
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <CardContent className="flex flex-col gap-5">
          {conflict ? (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Someone else changed this client while you were editing.</AlertTitle>
              <AlertDescription>Load their changes, then make yours again.</AlertDescription>
              <AlertAction>
                <Button variant="outline" size="sm" onClick={onReload}>
                  Load their changes
                </Button>
              </AlertAction>
            </Alert>
          ) : (
            <FormAlert error={mutation.error} />
          )}
          <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            <ClientFields
              defaults={record}
              error={mutation.error}
              emailHint="The client signs in with this email, so changing it changes their sign-in."
            />
            {archived ? (
              <Field className="md:col-span-2">
                <FieldLabel>Status</FieldLabel>
                <FieldDescription>
                  Archived. Restore the client from their profile to make them active again.
                </FieldDescription>
              </Field>
            ) : (
              <Field>
                <FieldLabel htmlFor="status">Status</FieldLabel>
                <Select name="status" items={statusItems} defaultValue={record.status}>
                  <SelectTrigger id="status" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {statusItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Inactive clients can still sign in. To close an account, archive it.
                </FieldDescription>
              </Field>
            )}
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end gap-2 border-t">
          <Link
            to="/admin/clients/$clientId"
            params={{ clientId: record.id }}
            className={buttonVariants({ variant: "ghost" })}
          >
            Cancel
          </Link>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {mutation.isPending ? "Saving…" : "Save changes"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
```

- [ ] **Step 4: Run the checks**

Run: `bun run build:web && bun run lint && bun run typecheck && bun run --cwd web test`
Expected: clean; 35 web tests pass. Commit the regenerated route tree.

- [ ] **Step 5: Look at it**

Screenshot a profile and its edit page at both sizes and compare with A10 and A11. In a browser: edit a client, archive and restore one, and try saving an edit in two tabs to see the conflict message.

- [ ] **Step 6: Commit**

```bash
git add web
git commit -m "feat(web): add client profile, edit, archive and restore"
```

---

### Task 7: Portal invitation (A12)

**Files:**
- Create: `web/src/components/copy-button.tsx`, `web/src/features/clients/invitation-history.tsx`, `web/src/routes/admin/_staff/clients/$clientId/invitation.tsx`
- Modify: `web/src/features/clients/queries.ts`, `web/src/routes/admin/_staff/clients/$clientId/index.tsx`
- Test: `web/test/invitation.test.tsx`

**Interfaces:**
- Consumes: Tasks 4–6.
- Produces: `invitationsQuery(clientId)`, `InvitationDto`, `FreshLink`, `rememberFreshLink(queryClient, clientId, link)`, `useFreshLink(clientId)`; `CopyButton`; `InvitationHistory`, `InvitationStatusBadge`.

- [ ] **Step 1: Write the failing tests**

`web/test/invitation.test.tsx` (create):
```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { clientRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };

const openInvitation = {
  id: "i1",
  status: "open",
  expiresAt: "2026-12-10T14:00:00.000Z",
  consumedAt: null,
  revokedAt: null,
  createdAt: "2026-12-07T14:00:00.000Z",
  createdByName: "Simone Knowles",
};

test("an open invitation can be revoked after confirming", async () => {
  let revoked = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () =>
      json({
        data: clientRecord(
          revoked ? {} : { portalStatus: "invited", invitationExpiresAt: openInvitation.expiresAt },
        ),
      }),
    "GET /api/v1/clients/c1/invitations": () =>
      json({
        data: [
          revoked
            ? { ...openInvitation, status: "revoked", revokedAt: "2026-12-08T09:00:00.000Z" }
            : openInvitation,
        ],
      }),
    "POST /api/v1/invitations/i1/revoke": () => {
      revoked = true;
      return noContent();
    },
  });
  renderApp("/admin/clients/c1/invitation");
  expect(
    await screen.findByText(/The link itself is shown only right after it's created/),
  ).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
  fireEvent.click(await screen.findByRole("button", { name: "Revoke invitation" }));
  expect(await screen.findByRole("button", { name: "Create and email invitation" })).toBeDefined();
  await waitFor(() => expect(screen.getByText("Revoked")).toBeDefined());
});

test("a client with portal access needs no invitation", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () => json({ data: clientRecord({ portalStatus: "active" }) }),
    "GET /api/v1/clients/c1/invitations": () =>
      json({
        data: [{ ...openInvitation, status: "used", consumedAt: "2026-12-08T09:00:00.000Z" }],
      }),
  });
  renderApp("/admin/clients/c1/invitation");
  expect(
    await screen.findByText("Marcus Pinder has activated their portal account."),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: /invitation|link/ })).toBeNull();
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `bun run --cwd web test`
Expected: FAIL, the invitation route does not exist.

- [ ] **Step 3: Write the implementation**

In `web/src/features/clients/queries.ts`, replace:
```ts
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
```
with:
```ts
import { keepPreviousData, type QueryClient, queryOptions, useQuery } from "@tanstack/react-query";
```

In `web/src/features/clients/queries.ts`, replace:
```ts
export type PortalStatus = ClientDto["portalStatus"];
```
with:
```ts
export type PortalStatus = ClientDto["portalStatus"];
export type InvitationDto = InferResponseType<
  (typeof client.clients)[":id"]["invitations"]["$get"]
>["data"][number];
```

In `web/src/features/clients/queries.ts`, replace:
```ts
export const clientQuery = (id: string) =>
  queryOptions({
    queryKey: ["clients", "detail", id],
    queryFn: async () => (await readJson(client.clients[":id"].$get({ param: { id } }))).data,
  });
```
with:
```ts
export const clientQuery = (id: string) =>
  queryOptions({
    queryKey: ["clients", "detail", id],
    queryFn: async () => (await readJson(client.clients[":id"].$get({ param: { id } }))).data,
  });

export const invitationsQuery = (clientId: string) =>
  queryOptions({
    queryKey: ["clients", "detail", clientId, "invitations"],
    queryFn: async () =>
      (await readJson(client.clients[":id"].invitations.$get({ param: { id: clientId } }))).data,
  });

// A new invitation's link is returned once and never stored, but staff need it to share on
// WhatsApp. Keep it in memory so the invitation page (A12) can show it right after it is made.
// It is gone after a reload or sign-out, which is the point.
export type FreshLink = InferResponseType<
  (typeof client.clients)[":id"]["invitations"]["$post"]
>["data"];

const freshLinkKey = (clientId: string) => ["clients", "fresh-link", clientId];

export function rememberFreshLink(
  queryClient: QueryClient,
  clientId: string,
  link: FreshLink | null,
) {
  queryClient.setQueryData(freshLinkKey(clientId), link);
}

export function useFreshLink(clientId: string) {
  const { data } = useQuery<FreshLink | null>({
    queryKey: freshLinkKey(clientId),
    queryFn: () => null,
    staleTime: Number.POSITIVE_INFINITY,
  });
  return data ?? null;
}
```

In `web/src/routes/admin/_staff/clients/$clientId/index.tsx`, replace:
```tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
```
with:
```tsx
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
```

In `web/src/routes/admin/_staff/clients/$clientId/index.tsx`, replace:
```tsx
        </p>
      </CardContent>
```
with:
```tsx
        </p>
      </CardContent>
      {!archived && record.portalStatus !== "active" && (
        <CardFooter>
          <Link
            to="/admin/clients/$clientId/invitation"
            params={{ clientId: record.id }}
            className={buttonVariants({ variant: "outline" })}
          >
            {record.portalStatus === "invited" ? "Manage invitation" : "Send invitation"}
          </Link>
        </CardFooter>
      )}
```

`web/src/components/copy-button.tsx` (create):
```tsx
import { CopyIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";

export function CopyButton({
  text,
  label,
  copiedMessage,
}: {
  text: string;
  label: string;
  copiedMessage: string;
}) {
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast.add({ type: "success", title: copiedMessage }),
      () =>
        toast.add({
          type: "error",
          title: "Couldn't copy",
          description: "Select the text and copy it yourself.",
        }),
    );
  return (
    <Button variant="outline" size="sm" onClick={copy}>
      <CopyIcon data-icon="inline-start" />
      {label}
    </Button>
  );
}
```

`web/src/features/clients/invitation-history.tsx` (create):
```tsx
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/format";
import type { InvitationDto } from "./queries";

type Variant = "info" | "success" | "secondary" | "warning";

const status: Record<InvitationDto["status"], { label: string; variant: Variant }> = {
  open: { label: "Open", variant: "info" },
  used: { label: "Used", variant: "success" },
  revoked: { label: "Revoked", variant: "secondary" },
  expired: { label: "Expired unused", variant: "warning" },
};

function outcome(invitation: InvitationDto) {
  if (invitation.status === "used" && invitation.consumedAt)
    return `Used ${formatDateTime(invitation.consumedAt)}`;
  if (invitation.status === "revoked" && invitation.revokedAt)
    return `Revoked ${formatDateTime(invitation.revokedAt)}`;
  if (invitation.status === "expired") return `Expired ${formatDateTime(invitation.expiresAt)}`;
  return `Expires ${formatDateTime(invitation.expiresAt)}`;
}

export function InvitationStatusBadge({ value }: { value: InvitationDto["status"] }) {
  return <Badge variant={status[value].variant}>{status[value].label}</Badge>;
}

export function InvitationHistory({ invitations }: { invitations: InvitationDto[] }) {
  if (invitations.length === 0) return <p className="text-muted-foreground">No invitations yet.</p>;
  return (
    <ol className="flex flex-col divide-y">
      {invitations.map((invitation) => (
        <li key={invitation.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-center gap-2">
            <InvitationStatusBadge value={invitation.status} />
            <span className="text-xs text-muted-foreground">{outcome(invitation)}</span>
          </div>
          <span className="text-xs text-muted-foreground">
            Created {formatDateTime(invitation.createdAt)} by {invitation.createdByName}
          </span>
        </li>
      ))}
    </ol>
  );
}
```

`web/src/routes/admin/_staff/clients/$clientId/invitation.tsx` (create):
```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { CheckIcon, MailIcon, RefreshCwIcon } from "lucide-react";
import { useState } from "react";
import { BackLink } from "@/components/back-link";
import { CopyButton } from "@/components/copy-button";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ClientNotFound } from "@/features/clients/client-not-found";
import { InvitationHistory, InvitationStatusBadge } from "@/features/clients/invitation-history";
import {
  type ClientDto,
  clientQuery,
  type FreshLink,
  type InvitationDto,
  invitationsQuery,
  rememberFreshLink,
  useFreshLink,
} from "@/features/clients/queries";
import { client, expectOk, readJson } from "@/lib/api";
import { firstName, formatDateTime } from "@/lib/format";

// A12 Client invitation
export const Route = createFileRoute("/admin/_staff/clients/$clientId/invitation")({
  component: InvitationPage,
});

function InvitationPage() {
  const { clientId } = Route.useParams();
  const clientResult = useQuery(clientQuery(clientId));
  const invitationsResult = useQuery(invitationsQuery(clientId));
  const back = (
    <BackLink to="/admin/clients/$clientId" params={{ clientId }}>
      Back to profile
    </BackLink>
  );

  const error = clientResult.error ?? invitationsResult.error;
  if (error) {
    return (
      <>
        {back}
        <ErrorState
          error={error}
          title="The invitation didn't load"
          onRetry={() => {
            clientResult.refetch();
            invitationsResult.refetch();
          }}
          notFound={<ClientNotFound />}
        />
      </>
    );
  }
  if (!clientResult.data || !invitationsResult.data) {
    return (
      <LoadingPage label="Loading invitation" back={back}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </LoadingPage>
    );
  }
  const record = clientResult.data;
  const invitations = invitationsResult.data;
  return (
    <>
      <PageHeader back={back} title="Portal invitation" description={record.name} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <CurrentInvitation record={record} latest={invitations[0]} />
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
            </CardHeader>
            <CardContent>
              <InvitationHistory invitations={invitations} />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Rules</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="flex flex-col gap-2">
                {[
                  "Works once, then the client sets a password",
                  "Expires after 72 hours",
                  "Creating a new link revokes the old one",
                ].map((rule) => (
                  <li key={rule} className="flex gap-2">
                    <CheckIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    {rule}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

type CurrentInvitationProps = { record: ClientDto; latest: InvitationDto | undefined };

function CurrentInvitation({ record, latest }: CurrentInvitationProps) {
  const queryClient = useQueryClient();
  // Every client query, so the profile and list show the new status too.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["clients"] });
  const freshLink = useFreshLink(record.id);

  const create = useMutation({
    mutationFn: async () =>
      (await readJson(client.clients[":id"].invitations.$post({ param: { id: record.id } }))).data,
    onSuccess: async (link) => {
      rememberFreshLink(queryClient, record.id, link);
      await refresh();
      toast.add({ type: "success", title: `Invitation emailed to ${record.email}.` });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The invitation wasn't created",
        description: error.message,
      }),
  });

  if (record.portalStatus === "active") {
    return (
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>Current invitation</CardTitle>
        </CardHeader>
        <CardContent>
          <Alert>
            <CheckIcon />
            <AlertTitle>{record.name} has activated their portal account.</AlertTitle>
            <AlertDescription>No invitation is needed.</AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }
  if (record.status === "archived") {
    return (
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>Current invitation</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">
            This client is archived. Restore them from their profile before inviting them.
          </p>
        </CardContent>
      </Card>
    );
  }

  const open = latest?.status === "open" ? latest : undefined;
  const createButton = (
    <Button disabled={create.isPending} onClick={() => create.mutate()}>
      {create.isPending ? (
        <Spinner data-icon="inline-start" />
      ) : open ? (
        <RefreshCwIcon data-icon="inline-start" />
      ) : (
        <MailIcon data-icon="inline-start" />
      )}
      {open ? "Create new link" : "Create and email invitation"}
    </Button>
  );

  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Current invitation</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {open ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <InvitationStatusBadge value="open" />
              <span className="text-muted-foreground">
                Expires {formatDateTime(open.expiresAt)} (Nassau time)
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              Emailed to {record.email} on {formatDateTime(open.createdAt)}. Single use.
            </p>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {latest?.status === "expired"
              ? "The last invitation expired before it was used. Create a new one."
              : "No working invitation. Create one to email the client a secure link."}
          </p>
        )}
        {open && freshLink?.id === open.id && <ShareLink record={record} link={freshLink} />}
        {open && freshLink?.id !== open.id && (
          <p className="text-xs text-muted-foreground">
            The link itself is shown only right after it's created. To share it on WhatsApp, create
            a new link.
          </p>
        )}
      </CardContent>
      <CardFooter className="justify-end gap-2 border-t">
        {open && <RevokeButton record={record} invitation={open} />}
        {createButton}
      </CardFooter>
    </Card>
  );
}

function ShareLink({ record, link }: { record: ClientDto; link: FreshLink }) {
  const message = `Hi ${firstName(record.name)}, here is your secure link to the Ka'Mello Escapes client portal: ${link.url} It works once and expires on ${formatDateTime(link.expiresAt)} (Nassau time).`;
  return (
    <div className="flex flex-col gap-5 rounded-lg border bg-background p-4">
      <Field>
        <FieldLabel htmlFor="invitation-link">Invitation link</FieldLabel>
        <div className="flex gap-2">
          <Input
            id="invitation-link"
            value={link.url}
            readOnly
            onFocus={(event) => event.target.select()}
          />
          <CopyButton text={link.url} label="Copy link" copiedMessage="Link copied." />
        </div>
        <FieldDescription>Shown only now. If you lose it, create a new link.</FieldDescription>
      </Field>
      <Field>
        <FieldLabel htmlFor="whatsapp-message">Message for WhatsApp</FieldLabel>
        <Textarea id="whatsapp-message" value={message} readOnly rows={4} />
        <div className="flex flex-wrap items-center gap-3">
          <CopyButton text={message} label="Copy message" copiedMessage="Message copied." />
          <span className="text-xs text-muted-foreground">
            Paste it into WhatsApp yourself. Nothing is sent automatically.
          </span>
        </div>
      </Field>
    </div>
  );
}

function RevokeButton({ record, invitation }: { record: ClientDto; invitation: InvitationDto }) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["clients"] });
  const [dialogOpen, setDialogOpen] = useState(false);
  const revoke = useMutation({
    mutationFn: () =>
      expectOk(client.invitations[":id"].revoke.$post({ param: { id: invitation.id } })),
    onSuccess: async () => {
      rememberFreshLink(queryClient, record.id, null);
      await refresh();
      setDialogOpen(false);
      toast.add({ type: "success", title: "Invitation revoked. The link no longer works." });
    },
    onError: async (error) => {
      await refresh();
      toast.add({
        type: "error",
        title: "The invitation wasn't revoked",
        description: error.message,
      });
    },
  });
  return (
    <AlertDialog open={dialogOpen} onOpenChange={setDialogOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Revoke</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revoke this invitation?</AlertDialogTitle>
          <AlertDialogDescription>
            The link stops working at once. {record.name} will need a new invitation to set up their
            account.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={revoke.isPending} onClick={() => revoke.mutate()}>
            {revoke.isPending && <Spinner data-icon="inline-start" />}
            Revoke invitation
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 4: Run the checks**

Run: `bun run build:web && bun run lint && bun run typecheck && bun run --cwd web test`
Expected: clean; 37 web tests pass. Commit the regenerated route tree.

- [ ] **Step 5: Look at it**

In a browser: create a link, copy it and the WhatsApp message, open the link in a private window and activate the account, then check the profile shows "Portal active". Revoke a second client's link and confirm the old link shows "This invitation can't be used". Screenshot the page with a fresh link showing, at both sizes, and compare with A12.

- [ ] **Step 6: Commit**

```bash
git add web
git commit -m "feat(web): add the portal invitation page with WhatsApp sharing"
```

---

### Task 8: Create client (A09)

**Files:**
- Create: `web/src/routes/admin/_staff/clients/new.tsx`
- Modify: `web/src/routes/admin/_staff/clients/index.tsx`
- Test: `web/test/create-client.test.tsx`

**Interfaces:**
- Consumes: Tasks 4–7 (`ClientFields`, `rememberFreshLink`, the invitation page).

- [ ] **Step 1: Write the failing tests**

`web/test/create-client.test.tsx` (create):
```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { clientRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("the list offers New client in the header and in the empty state", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/clients");
  await screen.findByText("No clients yet");
  const links = screen.getAllByRole("link", { name: "New client" });
  expect(links).toHaveLength(2);
  for (const link of links) expect(link.getAttribute("href")).toBe("/admin/clients/new");
});

test("create shows the API's field errors under the fields and moves focus there", async () => {
  api = fakeApi({
    ...session,
    "POST /api/v1/clients": () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        phone: ["Enter a phone number with country code, like +1 242 555 0142."],
      }),
  });
  renderApp("/admin/clients/new");
  await screen.findByLabelText("Full name");
  fill("Full name", "Marcus Pinder");
  fill("Email", "m.pinder@example.com");
  fill("Phone", "242");
  fireEvent.click(screen.getByRole("button", { name: "Create client" }));
  expect(
    await screen.findByText("Enter a phone number with country code, like +1 242 555 0142."),
  ).toBeDefined();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Phone")));
});

test("create with an invitation opens the invitation page with the link ready to share", async () => {
  const created = clientRecord();
  const invited = {
    ...created,
    portalStatus: "invited",
    invitationExpiresAt: "2026-12-10T14:00:00.000Z",
  };
  const invitation = {
    id: "i1",
    url: "http://localhost:5173/activate#token=abc",
    expiresAt: "2026-12-10T14:00:00.000Z",
  };
  let invitationSent = false;
  api = fakeApi({
    ...session,
    "POST /api/v1/clients": () => json({ data: created }, 201),
    "POST /api/v1/clients/c1/invitations": () => {
      invitationSent = true;
      return json({ data: invitation }, 201);
    },
    "GET /api/v1/clients/c1": () => json({ data: invitationSent ? invited : created }),
    "GET /api/v1/clients/c1/invitations": () =>
      json({
        data: [
          {
            id: "i1",
            status: "open",
            expiresAt: invitation.expiresAt,
            consumedAt: null,
            revokedAt: null,
            createdAt: "2026-12-07T14:00:00.000Z",
            createdByName: "Simone Knowles",
          },
        ],
      }),
    "GET /api/v1/clients": () => json({ data: [], meta: { page: 1, limit: 25, total: 0 } }),
  });
  const { router } = renderApp("/admin/clients/new");
  await screen.findByLabelText("Full name");
  fill("Full name", "Marcus Pinder");
  fill("Email", "m.pinder@example.com");
  fill("Phone", "+1 242 555 0190");
  fireEvent.click(screen.getByRole("button", { name: "Create client" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/clients/c1/invitation"));
  expect(await screen.findByLabelText("Invitation link")).toHaveProperty("value", invitation.url);
  const message = screen.getByLabelText("Message for WhatsApp") as HTMLTextAreaElement;
  expect(message.value).toContain("Hi Marcus, here is your secure link");
  expect(message.value).toContain(invitation.url);
});
```

- [ ] **Step 2: Run them and watch them fail**

Run: `bun run --cwd web test`
Expected: FAIL. The list has no "New client" links and `/admin/clients/new` does not exist.

- [ ] **Step 3: Write the implementation**

In `web/src/routes/admin/_staff/clients/index.tsx`, replace:
```tsx
import { SearchIcon, UsersIcon } from "lucide-react";
```
with:
```tsx
import { PlusIcon, SearchIcon, UsersIcon } from "lucide-react";
```

In `web/src/routes/admin/_staff/clients/index.tsx`, replace:
```tsx
import { Button } from "@/components/ui/button";
```
with:
```tsx
import { Button, buttonVariants } from "@/components/ui/button";
```

In `web/src/routes/admin/_staff/clients/index.tsx`, replace:
```tsx
            : `${total.toLocaleString("en-US")} ${total === 1 ? "client" : "clients"}${search.q || search.status ? " match" : ""}. Only staff can create client accounts.`
        }
```
with:
```tsx
            : `${total.toLocaleString("en-US")} ${total === 1 ? "client" : "clients"}${search.q || search.status ? " match" : ""}. Only staff can create client accounts.`
        }
        actions={
          <Link to="/admin/clients/new" className={buttonVariants()}>
            <PlusIcon data-icon="inline-start" />
            New client
          </Link>
        }
```

In `web/src/routes/admin/_staff/clients/index.tsx`, replace:
```tsx
      </EmptyHeader>
    </Empty>
  );
}
```
with:
```tsx
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/clients/new" className={buttonVariants()}>
          <PlusIcon data-icon="inline-start" />
          New client
        </Link>
      </EmptyContent>
    </Empty>
  );
}
```

`web/src/routes/admin/_staff/clients/new.tsx` (create):
```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ClientFields, readClientFields } from "@/features/clients/client-fields";
import { rememberFreshLink } from "@/features/clients/queries";
import { client, readJson } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { isSessionEnd } from "@/lib/query-client";

// A09 Create client
export const Route = createFileRoute("/admin/_staff/clients/new")({ component: NewClientPage });

const nextSteps = [
  ["The profile is created", "Staff can see it straight away."],
  [
    "The invitation is emailed",
    "It works once and expires in 72 hours. You can also copy it to WhatsApp.",
  ],
  ["The client sets a password", "They see only their own bookings and documents."],
  [
    "Identity check before the first payment",
    "Didit verifies a government ID, a selfie and liveness.",
  ],
];

function NewClientPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [sendInvitation, setSendInvitation] = useState(true);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const { data: created } = await readJson(
        client.clients.$post({ json: readClientFields(form) }),
      );
      if (!sendInvitation) return { created, invitation: null, invitationFailed: false };
      try {
        const { data: invitation } = await readJson(
          client.clients[":id"].invitations.$post({ param: { id: created.id } }),
        );
        return { created, invitation, invitationFailed: false };
      } catch (error) {
        // The client exists either way. Only a lost session should stop the flow.
        if (isSessionEnd(error)) throw error;
        return { created, invitation: null, invitationFailed: true };
      }
    },
    onSuccess: ({ created, invitation, invitationFailed }) => {
      queryClient.invalidateQueries({ queryKey: ["clients"] });
      if (invitation) {
        rememberFreshLink(queryClient, created.id, invitation);
        toast.add({
          type: "success",
          title: `Client created. Invitation emailed to ${created.email}.`,
        });
        navigate({ to: "/admin/clients/$clientId/invitation", params: { clientId: created.id } });
        return;
      }
      if (invitationFailed) {
        toast.add({
          type: "warning",
          title: "Client created, but the invitation wasn't sent",
          description: "Send it from the client's invitation page.",
        });
      } else {
        toast.add({ type: "success", title: "Client created." });
      }
      navigate({ to: "/admin/clients/$clientId", params: { clientId: created.id } });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);

  return (
    <>
      <PageHeader
        back={<BackLink to="/admin/clients">Clients</BackLink>}
        title="New client"
        description="Clients can't sign up themselves. They get access only through an invitation you send."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Client details</CardTitle>
          </CardHeader>
          <form
            ref={formRef}
            noValidate
            className="flex flex-col gap-6"
            onSubmit={(event) => {
              event.preventDefault();
              if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
            }}
          >
            <CardContent className="flex flex-col gap-5">
              <FormAlert error={mutation.error} />
              <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
                <ClientFields
                  error={mutation.error}
                  emailHint="The client signs in with this email. It must be unique."
                />
                <Field orientation="horizontal" className="md:col-span-2">
                  <Checkbox
                    id="sendInvitation"
                    checked={sendInvitation}
                    onCheckedChange={(checked) => setSendInvitation(checked)}
                  />
                  <FieldContent>
                    <FieldLabel htmlFor="sendInvitation">
                      Email a portal invitation after saving
                    </FieldLabel>
                    <FieldDescription>
                      The link works once and expires in 72 hours.
                    </FieldDescription>
                  </FieldContent>
                </Field>
              </FieldGroup>
            </CardContent>
            <CardFooter className="justify-end gap-2 border-t">
              <Link to="/admin/clients" className={buttonVariants({ variant: "ghost" })}>
                Cancel
              </Link>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending && <Spinner data-icon="inline-start" />}
                {mutation.isPending ? "Creating…" : "Create client"}
              </Button>
            </CardFooter>
          </form>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>What happens next</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-4">
              {nextSteps.map(([title, detail], index) => (
                <li key={title} className="grid grid-cols-[1.5rem_1fr] gap-x-2">
                  <span className="font-medium text-muted-foreground tabular-nums">
                    {index + 1}.
                  </span>
                  <span className="font-medium">{title}</span>
                  <span className="col-start-2 text-xs text-muted-foreground">{detail}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
```

- [ ] **Step 4: Run the checks**

Run: `bun run build:web && bun run lint && bun run typecheck && bun run test`
Expected: clean; 60 API tests and 40 web tests pass. Commit the regenerated route tree.

- [ ] **Step 5: Look at it**

Screenshot `/admin/clients/new` at both sizes and compare with A09. In a browser, create a client with the invitation box ticked and check you land on the invitation page with the link ready; create one with it unticked and check you land on the profile.

- [ ] **Step 6: Commit**

```bash
git add web
git commit -m "feat(web): add create client with an optional emailed invitation"
```

---

### Task 9: Design check and roadmap

**Files:**
- Modify: `docs/ROADMAP.md`

- [ ] **Step 1: Run the design detector**

From `web/`, run Impeccable's detector over the changed UI: `impeccable detect --json --changed`. Fix real findings; note any you judge to be false positives, with the reason.

- [ ] **Step 2: Walk every screen once**

With the dev servers running, go through A01–A04, C01–C04, the portal frame and A08–A12 at 1280×900 and 390×844. Check against the prototypes: spacing, the 40px controls, ivory page and black sidebar, gold focus rings on keyboard focus (Tab through each form), and that no screen is blank while loading. Keep the screenshots with the PR.

- [ ] **Step 3: Update the roadmap**

In `docs/ROADMAP.md` Stage 1, tick A01–A04, A08–A12 and C01–C04, and change the setup item to "Repository, modular monolith, TypeScript frontend and backend". Under "Auth and access", note: "Session read through `GET /api/v1/auth/session`; Better Auth endpoints allowlisted (Plan 1b)."

- [ ] **Step 4: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs: update roadmap for Stage 1b"
```

---

## Self-review notes

- **Spec coverage:** A01 and C01 (Task 4 `SignInPage`), A02, A03, C03, C04 (Task 5), A04 session end (Task 4 `/admin/session-ended`) and no-permission (`AccessDenied`, Task 4), C02 (Task 5), A08 (Task 4, links in Tasks 6 and 8), A09 (Task 8), A10, A11 (Task 6), A12 (Task 7).
- **Order:** each task's code and tests were rebuilt in isolation (the codebase as it stands after that task, nothing later) and checked: build, typecheck, lint and tests pass at every task. Counts: API 55 then 60; web 24, 31, 35, 37, 40.
- **Proof:** each claimed rule has a test, and Tasks 1 and 4 list the deliberate breaks that must make those tests fail.
- **Cannot be checked without running:** the hands-on browser steps in Tasks 4–9, and whether the shadcn registry still produces the same component files (Task 3, Step 5 says what to do if not).
