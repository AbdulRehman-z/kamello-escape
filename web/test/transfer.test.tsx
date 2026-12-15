import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  apiError,
  chooseOption,
  fakeApi,
  json,
  noContent,
  renderApp,
  signedInAs,
  staffUser,
} from "./app";
import { bookingRecord, listOf, transferLegRecord, transferRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const DETAIL = "GET /api/v1/transport/bookings/t1";
const PATCH = "PATCH /api/v1/transport/bookings/t1";
const URL = "/admin/transport/bookings/t1";
const transfer =
  (overrides: Record<string, unknown> = {}) =>
  () =>
    json({ data: transferRecord(overrides) });
const region = (name: string) => screen.findByRole("region", { name });
const sent = (method: string) => api?.requests.filter((r) => r.method === method) ?? [];

test("the page shows the legs, the timeline, and that nothing is paid or linked", async () => {
  api = fakeApi({ ...session, [DETAIL]: transfer() });
  renderApp(URL);
  expect(await screen.findByRole("heading", { name: "TR-1031 · Grace Albury" })).toBeDefined();

  const arrival = await region("Arrival");
  expect(within(arrival).getByText("Mar 14, 2026, pickup 2:10 PM")).toBeDefined();
  expect(within(arrival).getByText("Dion Clarke")).toBeDefined();
  expect(within(arrival).getByText("Chevrolet Suburban, 7 seats · NP 7710")).toBeDefined();
  expect(within(arrival).getByText("Assigned")).toBeDefined();
  expect(within(await region("Return")).getByText("Unassigned")).toBeDefined();

  const booking = await region("Booking");
  expect(within(booking).getByText("Guest, no client account")).toBeDefined();
  expect(within(booking).getByText("$140.00 (2 legs)")).toBeDefined();
  expect(within(booking).getByText("No payment recorded")).toBeDefined();
  // The list adds its own defaults (page, status) to the address.
  expect(within(booking).getByRole("link", { name: "View request" }).getAttribute("href")).toMatch(
    /^\/admin\/transport\/requests\?.*request=r1/,
  );

  const status = await region("Status");
  expect(within(status).getByText("Quote sent, $140.00")).toBeDefined();
  expect(
    within(status).getByText("Mar 2, 2026, 9:30 AM · recorded by Simone Knowles"),
  ).toBeDefined();
  expect(within(status).getByText("Arrival assigned, return pending")).toBeDefined();
  // The first leg without a driver decides the day.
  expect(screen.getByRole("link", { name: "Assign drivers" }).getAttribute("href")).toBe(
    "/admin/transport/assignment?date=2026-03-19",
  );
});

test("marking a leg done and undoing it send that leg's version", async () => {
  let done = false;
  api = fakeApi({
    ...session,
    [DETAIL]: () =>
      json({
        data: transferRecord({
          legs: [transferLegRecord(done ? { status: "completed", version: 2 } : {})],
          transferType: "arrival",
        }),
      }),
    "POST /api/v1/transport/legs/l1/done": () => {
      done = true;
      return noContent();
    },
    "POST /api/v1/transport/legs/l1/undo": () => {
      done = false;
      return noContent();
    },
  });
  renderApp(URL);
  fireEvent.click(within(await region("Arrival")).getByRole("button", { name: "Mark done" }));
  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  await screen.findByRole("button", { name: "Mark done" });
  expect(sent("POST").map((r) => r.body)).toEqual([{ version: 1 }, { version: 2 }]);
});

test("a leg that hasn't happened can't be marked done yet", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({ legs: [transferLegRecord({ serviceDate: "2099-03-14" })] }),
  });
  renderApp(URL);
  const arrival = await region("Arrival");
  const button = within(arrival).getByRole("button", { name: "Mark done" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(within(arrival).getByText("Available from Mar 14, 2099")).toBeDefined();
});

test("one leg can be cancelled after a question, but not the only one", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer(),
    "POST /api/v1/transport/legs/l2/cancel": () => noContent(),
  });
  renderApp(URL);
  fireEvent.click(within(await region("Return")).getByRole("button", { name: "Cancel leg" }));
  expect(await screen.findByText(/The client charge stays \$140\.00/)).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Cancel this leg" }));
  await waitFor(() => expect(sent("POST")).toHaveLength(1));
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [DETAIL]: transfer({ legs: [transferLegRecord()] }) });
  renderApp(URL);
  expect(within(await region("Arrival")).queryByRole("button", { name: "Cancel leg" })).toBeNull();
});

test("the operational status saves as it is chosen", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer(),
    [PATCH]: transfer({ status: "in_progress", version: 2 }),
  });
  renderApp(URL);
  chooseOption(await screen.findByRole("combobox", { name: "Status" }), "in_progress");
  await waitFor(() => expect(sent("PATCH")).toHaveLength(1));
  expect(sent("PATCH")[0]?.body).toEqual({ status: "in_progress", version: 1 });
});

test("cancelling the transfer asks for a reason first", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer(),
    "POST /api/v1/transport/bookings/t1/cancel": transfer({ status: "cancelled", version: 2 }),
  });
  renderApp(URL);
  chooseOption(await screen.findByRole("combobox", { name: "Status" }), "cancelled");
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel transfer" }));
  expect(await within(dialog).findByText("Give a reason for cancelling.")).toBeDefined();
  expect(sent("POST")).toHaveLength(0);
  fireEvent.change(within(dialog).getByLabelText("Reason"), {
    target: { value: "Flight cancelled" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel transfer" }));
  expect(await screen.findByText("Transfer cancelled.")).toBeDefined();
  expect(sent("POST")[0]?.body).toEqual({ reason: "Flight cancelled", version: 1 });
});

test("a cancelled transfer is read only and says who cancelled it and why", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({
      status: "cancelled",
      cancelledAt: "2026-03-10T14:00:00.000Z",
      cancelledByName: "Simone Knowles",
      cancelReason: "Flight cancelled",
      legs: [transferLegRecord({ status: "cancelled" })],
    }),
  });
  renderApp(URL);
  const status = await region("Status");
  expect(within(status).getByText(/by Simone Knowles: Flight cancelled/)).toBeDefined();
  expect(screen.queryByRole("combobox", { name: "Status" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Assign drivers" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Link a booking" })).toBeNull();
});

test("staff link a trip booking and remove it", async () => {
  const tripBooking = {
    id: "b1",
    reference: "BK-1048",
    title: "Exuma long weekend",
    client: { id: "c1", name: "Andre Cartwright" },
  };
  let linked = false;
  api = fakeApi({
    ...session,
    [DETAIL]: () => json({ data: transferRecord({ tripBooking: linked ? tripBooking : null }) }),
    "GET /api/v1/bookings": () => json(listOf([bookingRecord({ title: "Exuma long weekend" })])),
    [PATCH]: () => {
      linked = !linked;
      return json({ data: transferRecord() });
    },
  });
  renderApp(URL);
  fireEvent.click(await screen.findByRole("button", { name: "Link a booking" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Booking"), { target: { value: "exuma" } });
  fireEvent.click(await within(dialog).findByRole("radio", { name: /Exuma long weekend/ }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Link booking" }));
  const card = await region("Booking");
  expect(
    (await within(card).findByRole("link", { name: "BK-1048 · Exuma long weekend" })).getAttribute(
      "href",
    ),
  ).toBe("/admin/bookings/b1");
  expect(within(card).getByRole("link", { name: "Andre Cartwright" })).toBeDefined();
  fireEvent.click(within(card).getByRole("button", { name: "Remove link" }));
  expect(await within(card).findByText("Guest, no client account")).toBeDefined();
  expect(sent("PATCH").map((r) => r.body)).toEqual([
    { bookingId: "b1", version: 1 },
    { bookingId: null, version: 1 },
  ]);
});

test("a missing transfer and a failed load say so", async () => {
  api = fakeApi({ ...session, [DETAIL]: () => apiError(404, "NOT_FOUND", "Not found.") });
  renderApp(URL);
  expect(await screen.findByText("We couldn't find this transfer")).toBeDefined();
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [DETAIL]: () => apiError(400, "BAD_REQUEST", "That didn't work.") });
  renderApp(URL);
  expect(await screen.findByText("This transfer didn't load")).toBeDefined();
});
