import { afterAll, afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, invitations, sessions } from "../src/db/schema";
import { emails } from "../src/email/queue";
import { api, json, makeUser, signIn } from "./helpers";

let ownerId = "";
let owner = "";
const queueSpy = spyOn(emails, "queue");

beforeEach(async () => {
  queueSpy.mockReset();
  queueSpy.mockResolvedValue(undefined);
  const user = await makeUser("owner");
  ownerId = user.id;
  owner = await signIn(user.email, user.password);
});
afterEach(() => queueSpy.mockReset());
// Spies outlive the file; restoring it lets later files, like jobs.test.ts, queue real jobs.
afterAll(() => queueSpy.mockRestore());

const list = async () => (await api("/api/v1/admin-users", { headers: { cookie: owner } })).json();
const invite = (overrides: Record<string, unknown> = {}) =>
  json(
    "POST",
    "/api/v1/admin-users",
    { name: "Jade Wilson", email: "Jade@Example.com", role: "admin", ...overrides },
    owner,
  );
const patch = (id: string, body: unknown, cookie = owner) =>
  json("PATCH", `/api/v1/admin-users/${id}`, body, cookie);
const post = (path: string, cookie = owner) => api(path, { method: "POST", headers: { cookie } });
const preview = (token: string) => json("POST", "/api/v1/auth/activate/preview", { token });
const signInStatus = async (email: string, password: string) =>
  (await json("POST", "/api/v1/auth/sign-in/email", { email, password })).status;

// The token sits after #token= in the queued email's link.
function lastEmailedToken() {
  const email = queueSpy.mock.calls.at(-1)?.[0];
  const token = email?.text.match(/#token=(\S+)/)?.[1];
  if (!token) throw new Error("No invitation link was queued");
  return token;
}

test("only privileged admins reach admin users", async () => {
  const admin = await makeUser("admin");
  const adminCookie = await signIn(admin.email, admin.password);
  expect((await api("/api/v1/admin-users", { headers: { cookie: adminCookie } })).status).toBe(403);
  const client = await makeUser("client");
  const clientCookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/admin-users", { headers: { cookie: clientCookie } })).status).toBe(
    403,
  );
  expect((await api("/api/v1/admin-users")).status).toBe(401);
});

test("an invited admin gets an emailed link, sets a password and signs in as staff", async () => {
  const res = await invite();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    name: "Jade Wilson",
    email: "jade@example.com",
    role: "admin",
    status: "invited",
  });
  expect(data.invitationExpiresAt).not.toBeNull();
  expect(queueSpy.mock.calls[0]?.[0]).toMatchObject({
    to: "jade@example.com",
    subject: "You're invited to the Ka'Mello Escapes admin",
  });

  const token = lastEmailedToken();
  expect((await (await preview(token)).json()).data).toEqual({
    name: "Jade Wilson",
    email: "jade@example.com",
    audience: "staff",
  });
  const activate = await json("POST", "/api/v1/auth/activate", {
    token,
    password: "a-brand-new-password",
  });
  expect(activate.status).toBe(204);
  const cookie = await signIn("jade@example.com", "a-brand-new-password");
  const session = await (await api("/api/v1/auth/session", { headers: { cookie } })).json();
  expect(session.data.user.role).toBe("admin");

  const rows = (await list()).data;
  expect(rows.find((r: { email: string }) => r.email === "jade@example.com")).toMatchObject({
    status: "active",
    invitationExpiresAt: null,
  });
});

test("an email that already has an account can't be invited", async () => {
  await makeUser("client", { email: "taken@example.com" });
  const res = await invite({ email: "taken@example.com" });
  expect(res.status).toBe(409);
  expect((await res.json()).error.fieldErrors.email).toEqual([
    "This email already has an account.",
  ]);
  expect(queueSpy).not.toHaveBeenCalled();
});

test("a role change checks the version and is audited", async () => {
  const admin = await makeUser("admin");
  const res = await patch(admin.id, { version: 1, role: "owner" });
  expect((await res.json()).data).toMatchObject({ role: "owner", version: 2 });
  expect((await patch(admin.id, { version: 1, role: "admin" })).status).toBe(409);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "admin_user.role_changed"));
  expect(event?.metadata).toEqual({ from: "admin", to: "owner" });
});

test("nobody changes their own access", async () => {
  const res = await patch(ownerId, { version: 1, active: false });
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("OWN_ACCESS");
});

test("deactivating ends sessions and blocks sign-in until reactivated", async () => {
  const admin = await makeUser("admin");
  await signIn(admin.email, admin.password);
  const off = await patch(admin.id, { version: 1, active: false, reason: "Left the agency" });
  expect((await off.json()).data.status).toBe("deactivated");
  expect(await db.$count(sessions, eq(sessions.userId, admin.id))).toBe(0);

  const refused = await json("POST", "/api/v1/auth/sign-in/email", {
    email: admin.email,
    password: admin.password,
  });
  expect(refused.status).toBe(403);
  expect((await refused.json()).code).toBe("ACCOUNT_CLOSED");

  await patch(admin.id, { version: 2, active: true });
  expect(await signInStatus(admin.email, admin.password)).toBe(200);
});

test("deactivating needs a reason, which the audit event keeps", async () => {
  const admin = await makeUser("admin");
  const missing = await patch(admin.id, { version: 1, active: false, reason: "  " });
  expect(missing.status).toBe(422);
  expect((await missing.json()).error.fieldErrors.reason).toEqual([
    "Say why you're deactivating them.",
  ]);
  expect((await list()).data.find((r: { id: string }) => r.id === admin.id).status).toBe("active");

  await patch(admin.id, { version: 1, active: false, reason: "Left the agency" });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "admin_user.deactivated"));
  expect(event?.metadata).toEqual({ reason: "Left the agency" });
});

test("deactivating an invited admin stops their link", async () => {
  const { data } = await (await invite()).json();
  const token = lastEmailedToken();
  await patch(data.id, { version: 1, active: false, reason: "Invited by mistake" });
  expect((await preview(token)).status).toBe(410);
});

test("sign out everywhere ends every session of that admin", async () => {
  const admin = await makeUser("admin");
  const first = await signIn(admin.email, admin.password);
  await signIn(admin.email, admin.password);
  expect((await post(`/api/v1/admin-users/${admin.id}/sign-out-everywhere`)).status).toBe(204);
  expect(await db.$count(sessions, eq(sessions.userId, admin.id))).toBe(0);
  const session = await api("/api/v1/auth/session", { headers: { cookie: first } });
  expect(await session.json()).toEqual({ data: null });
});

test("a new invitation replaces the old link; an admin with a password gets none", async () => {
  const { data } = await (await invite()).json();
  const oldToken = lastEmailedToken();
  const resend = await post(`/api/v1/admin-users/${data.id}/invitations`);
  expect(resend.status).toBe(201);
  expect((await preview(oldToken)).status).toBe(410);
  expect((await preview(lastEmailedToken())).status).toBe(200);

  const active = await makeUser("admin");
  const refused = await post(`/api/v1/admin-users/${active.id}/invitations`);
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.code).toBe("ALREADY_ACTIVE");
});

test("the client invitation revoke route can't touch staff invitations", async () => {
  await invite();
  const [row] = await db.select().from(invitations);
  const admin = await makeUser("admin");
  const adminCookie = await signIn(admin.email, admin.password);
  expect((await post(`/api/v1/invitations/${row?.id}/revoke`, adminCookie)).status).toBe(404);
});
