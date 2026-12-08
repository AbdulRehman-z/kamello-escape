import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, clientRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const profile = { ...session, "GET /api/v1/bookings": () => json(listOf([])) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("a client's name in the list opens their profile", async () => {
  api = fakeApi({
    ...profile,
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
    ...profile,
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

test("an edit that lost a race says so, then loads their version and keeps what was typed", async () => {
  let reads = 0;
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () => {
      reads += 1;
      return json({
        data: reads === 1 ? clientRecord() : clientRecord({ phone: "+1 242 555 0199", version: 2 }),
      });
    },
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

  fireEvent.click(screen.getByRole("button", { name: "Load their changes" }));
  expect((await screen.findByRole("status")).textContent).toContain(
    "Phone is now +1 242 555 0199.",
  );
  expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe("Marcus J. Pinder");
  expect((screen.getByLabelText("Phone") as HTMLInputElement).value).toBe("+1 242 555 0199");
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

test("the profile lists the client's bookings and starts a new one for them", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () => json({ data: clientRecord() }),
    "GET /api/v1/bookings": () => json(listOf([bookingRecord()])),
  });
  renderApp("/admin/clients/c1");
  const card = await screen.findByRole("region", { name: "Bookings" });
  expect(await within(card).findByRole("link", { name: "Western Caribbean cruise" })).toBeDefined();
  expect(within(card).getByRole("link", { name: "New booking" }).getAttribute("href")).toBe(
    "/admin/bookings/new?clientId=c1",
  );
  const request = api.requests.find((r) => r.path === "/api/v1/bookings");
  expect(request?.query.get("clientId")).toBe("c1");
});
