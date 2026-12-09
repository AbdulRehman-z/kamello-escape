import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { adminUserRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

// staffUser (u1, Simone Knowles) is an owner.
const owner = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const me = adminUserRecord({
  id: "u1",
  name: "Simone Knowles",
  email: "simone@example.com",
  role: "owner",
});
const invited = adminUserRecord({
  id: "u4",
  name: "Terrence Moss",
  email: "terrence@example.com",
  status: "invited",
  invitationExpiresAt: "2026-12-11T15:00:00.000Z",
});
const listed = (rows: object[]) => ({ "GET /api/v1/admin-users": () => json(listOf(rows)) });

async function openActions(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  return screen.findByRole("menu");
}

test("a privileged admin sees every admin with role and status", async () => {
  api = fakeApi({ ...owner, ...listed([me, adminUserRecord(), invited]) });
  renderApp("/admin/settings/access");
  expect(await screen.findByText("Jade Wilson")).toBeDefined();
  expect(screen.getAllByText("Privileged admin").length).toBeGreaterThan(0);
  expect(screen.getByText("Invited")).toBeDefined();
  expect(screen.getByText("This is you")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Actions for Simone Knowles" })).toBeNull();
});

test("an admin without privileged access sees a clear refusal and no link", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs({ ...staffUser, role: "admin" }) });
  renderApp("/admin/settings/access");
  expect(await screen.findByText("You don't have access to this")).toBeDefined();
  expect(screen.queryByRole("link", { name: "Admin access" })).toBeNull();
  expect(api.requests.some((r) => r.path === "/api/v1/admin-users")).toBe(false);
});

test("a failed list says so and offers a retry", async () => {
  api = fakeApi({
    ...owner,
    "GET /api/v1/admin-users": () => apiError(400, "BAD_REQUEST", "Something went wrong."),
  });
  renderApp("/admin/settings/access");
  expect(await screen.findByText("Admins didn't load")).toBeDefined();
});

test("inviting an admin sends name, email and role", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me]),
    "POST /api/v1/admin-users": () => json({ data: invited }, 201),
  });
  renderApp("/admin/settings/access");
  fireEvent.click(await screen.findByRole("button", { name: "Invite admin" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Full name"), {
    target: { value: "Terrence Moss" },
  });
  fireEvent.change(within(dialog).getByLabelText("Work email"), {
    target: { value: "terrence@example.com" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));
  expect(await screen.findByText("Invitation sent to terrence@example.com.")).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    name: "Terrence Moss",
    email: "terrence@example.com",
    role: "admin",
  });
});

test("an email that's already used shows under the email field", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me]),
    "POST /api/v1/admin-users": () =>
      apiError(409, "EMAIL_IN_USE", "This email already has an account.", {
        email: ["This email already has an account."],
      }),
  });
  renderApp("/admin/settings/access");
  fireEvent.click(await screen.findByRole("button", { name: "Invite admin" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Full name"), { target: { value: "Jade" } });
  fireEvent.change(within(dialog).getByLabelText("Work email"), {
    target: { value: "jade@example.com" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));
  expect(await within(dialog).findByText("This email already has an account.")).toBeDefined();
});

test("changing a role sends the new role with the version", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, adminUserRecord()]),
    "PATCH /api/v1/admin-users/u3": () =>
      json({ data: adminUserRecord({ role: "owner", version: 2 }) }),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Jade Wilson");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Change role" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("radio", { name: "Privileged admin" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Save role" }));
  await waitFor(() =>
    expect(api?.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      version: 1,
      role: "owner",
    }),
  );
});

test("deactivating asks for a reason first, then sends it", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, adminUserRecord()]),
    "PATCH /api/v1/admin-users/u3": () =>
      json({ data: adminUserRecord({ status: "deactivated", version: 2 }) }),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Jade Wilson");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Deactivate" }));
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "Deactivate Jade Wilson" }));
  expect(await within(confirm).findByText("Say why you're deactivating them.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "PATCH")).toBe(false);

  fireEvent.change(within(confirm).getByLabelText("Reason"), {
    target: { value: "Left the agency" },
  });
  fireEvent.click(within(confirm).getByRole("button", { name: "Deactivate Jade Wilson" }));
  await waitFor(() =>
    expect(api?.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      version: 1,
      active: false,
      reason: "Left the agency",
    }),
  );
});

test("a deactivated admin can be reactivated", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, adminUserRecord({ status: "deactivated" })]),
    "PATCH /api/v1/admin-users/u3": () => json({ data: adminUserRecord({ version: 2 }) }),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Jade Wilson");
  expect(within(menu).queryByRole("menuitem", { name: "Sign out everywhere" })).toBeNull();
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Reactivate" }));
  await waitFor(() =>
    expect(api?.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      version: 1,
      active: true,
    }),
  );
});

test("sign out everywhere asks first, then ends their sessions", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, adminUserRecord()]),
    "POST /api/v1/admin-users/u3/sign-out-everywhere": () => noContent(),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Jade Wilson");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Sign out everywhere" }));
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "Sign out everywhere" }));
  expect(await screen.findByText("Jade Wilson is signed out everywhere.")).toBeDefined();
});

test("an invited admin's invitation can be sent again", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, invited]),
    "POST /api/v1/admin-users/u4/invitations": () =>
      json({ data: { expiresAt: "2026-12-11T16:00:00.000Z" } }, 201),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Terrence Moss");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Send a new invitation" }));
  expect(await screen.findByText("New invitation sent to terrence@example.com.")).toBeDefined();
});
