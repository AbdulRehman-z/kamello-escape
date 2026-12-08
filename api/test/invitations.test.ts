import { afterAll, afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { invitations } from "../src/db/schema";
import { emails } from "../src/email/queue";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let clientId = "";
const sendSpy = spyOn(emails, "queue");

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
// Spies outlive the file; restoring it lets later files, like jobs.test.ts, queue real jobs.
afterAll(() => sendSpy.mockRestore());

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
    audience: "client",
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
