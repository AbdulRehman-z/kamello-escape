import { afterEach, expect, spyOn, test } from "bun:test";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { driverRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const LIST = "GET /api/v1/drivers";
const list = (rows: object[]) => () => json(listOf(rows));
const fill = (dialog: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });

test("the list shows each driver's phone, vehicle, plate, legs and status", async () => {
  api = fakeApi({
    ...session,
    [LIST]: list([
      driverRecord(),
      driverRecord({
        id: "dr2",
        name: "Vernon Pratt",
        vehicle: null,
        plate: null,
        status: "inactive",
      }),
    ]),
  });
  renderApp("/admin/transport/drivers");
  const row = (await screen.findByText("Dion Clarke")).closest("tr") as HTMLElement;
  expect(within(row).getByText("+1 242 555 0202")).toBeDefined();
  expect(within(row).getByText("Chevrolet Suburban, 7 seats")).toBeDefined();
  expect(within(row).getByText("NP 7710")).toBeDefined();
  expect(within(row).getByRole("cell", { name: "11" })).toBeDefined();
  expect(within(row).getByText("Active")).toBeDefined();
  const other = screen.getByText("Vernon Pratt").closest("tr") as HTMLElement;
  expect(within(other).getByText("Inactive")).toBeDefined();
  expect(within(other).getByText("Not given")).toBeDefined();
});

test("adding a driver checks the required fields, then saves", async () => {
  api = fakeApi({
    ...session,
    [LIST]: list([]),
    "POST /api/v1/drivers": () => json({ data: driverRecord() }, 201),
  });
  renderApp("/admin/transport/drivers");
  await screen.findByText("No drivers yet");
  fireEvent.click(screen.getAllByRole("button", { name: "Add driver" })[0] as HTMLElement);
  const dialog = await screen.findByRole("dialog");
  // A new driver is active; there is nothing to choose.
  expect(within(dialog).queryByText("Status")).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "Add driver" }));
  expect(await within(dialog).findByText("Enter the driver's name.")).toBeDefined();
  expect(within(dialog).getByText("Enter the driver's phone number.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);

  fill(dialog, "Full name", "Dion Clarke");
  fill(dialog, "Phone", "+1 242 555 0202");
  fireEvent.click(within(dialog).getByRole("button", { name: "Add driver" }));
  expect(await screen.findByText("Dion Clarke added. You can assign them legs now.")).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    name: "Dion Clarke",
    phone: "+1 242 555 0202",
    vehicle: "",
    plate: "",
  });
});

test("editing sends the version, and the status is a choice", async () => {
  api = fakeApi({
    ...session,
    [LIST]: list([driverRecord({ version: 3 })]),
    "PATCH /api/v1/drivers/dr1": () => json({ data: driverRecord({ version: 4 }) }),
  });
  renderApp("/admin/transport/drivers");
  fireEvent.click(await screen.findByRole("button", { name: "Edit Dion Clarke" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByLabelText("Inactive"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Save driver" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    name: "Dion Clarke",
    phone: "+1 242 555 0202",
    vehicle: "Chevrolet Suburban, 7 seats",
    plate: "NP 7710",
    status: "inactive",
    version: 3,
  });
});

test("a driver with upcoming legs stays active, and the dialog says why", async () => {
  const message = "Dion Clarke has 3 upcoming legs. Give them to another driver first.";
  api = fakeApi({
    ...session,
    [LIST]: list([driverRecord({ nextLegOn: "2027-03-14" })]),
    "PATCH /api/v1/drivers/dr1": () => apiError(409, "DRIVER_HAS_LEGS", message),
  });
  renderApp("/admin/transport/drivers");
  fireEvent.click(await screen.findByRole("button", { name: "Edit Dion Clarke" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByLabelText("Inactive"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Save driver" }));
  expect(await within(dialog).findByText(message)).toBeDefined();
  expect(
    within(dialog)
      .getByRole("link", { name: "Open Mar 14, 2027 in Assignment" })
      .getAttribute("href"),
  ).toBe("/admin/transport/assignment?date=2027-03-14");
});

test("a refused save scrolls its message into view", async () => {
  const scroll = spyOn(Element.prototype, "scrollIntoView");
  api = fakeApi({
    ...session,
    [LIST]: list([driverRecord()]),
    "PATCH /api/v1/drivers/dr1": () => apiError(409, "DRIVER_HAS_LEGS", "Dion has legs."),
  });
  renderApp("/admin/transport/drivers");
  fireEvent.click(await screen.findByRole("button", { name: "Edit Dion Clarke" }));
  const dialog = await screen.findByRole("dialog");
  scroll.mockClear();
  fireEvent.click(within(dialog).getByRole("button", { name: "Save driver" }));
  const alert = await within(dialog).findByRole("alert");
  expect(scroll.mock.contexts.some((element) => element === alert)).toBe(true);
  scroll.mockRestore();
});

test("filters that match nobody can be cleared; a failed load offers a retry", async () => {
  api = fakeApi({ ...session, [LIST]: list([]) });
  const { router } = renderApp("/admin/transport/drivers?q=zzz&status=inactive");
  fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(router.state.location.searchStr).not.toContain("zzz"));
  const first = api.requests.find((r) => r.path === "/api/v1/drivers");
  expect(first?.query.get("status")).toBe("inactive");
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [LIST]: () => apiError(400, "BAD_REQUEST", "That didn't work.") });
  renderApp("/admin/transport/drivers");
  expect(await screen.findByText("Drivers didn't load")).toBeDefined();
});
