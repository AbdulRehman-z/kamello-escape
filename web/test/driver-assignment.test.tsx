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
import { dayLegRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const DAY = "GET /api/v1/transport/legs";
const SAVE = "POST /api/v1/transport/assignments";
const URL = "/admin/transport/assignment?date=2027-03-14";
const ricardo = { id: "ricardo", name: "Ricardo Fox", vehicle: "Toyota HiAce, 12 seats" };
const keno = { id: "keno", name: "Keno Smith", vehicle: "Honda Odyssey, 7 seats" };
const day =
  (legs: object[], drivers: object[] = [keno, ricardo]) =>
  () =>
    json({ data: { date: "2027-03-14", legs, drivers } });

const owen = (overrides: Record<string, unknown> = {}) =>
  dayLegRecord({
    id: "l0",
    reference: "TR-1025",
    guestName: "Owen Rahming",
    pickupTime: "13:30",
    durationMinutes: 50,
    status: "assigned",
    driver: { id: "ricardo", name: "Ricardo Fox" },
    ...overrides,
  });
const driverOf = (guest: string) =>
  screen.getByRole("combobox", { name: new RegExp(`^Driver for ${guest}`) });
const row = (guest: string) => driverOf(guest).closest("li") as HTMLElement;
const saveButton = () =>
  screen.getByRole("button", { name: "Save assignments" }) as HTMLButtonElement;
const posted = () => api?.requests.filter((r) => r.method === "POST") ?? [];

test("a day shows its rides in order, with the drivers' load", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen(), dayLegRecord()]) });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  expect(screen.getByRole("heading", { name: "Sunday, March 14, 2027" })).toBeDefined();
  expect(screen.getByText("2 legs")).toBeDefined();
  expect(within(row("Grace Albury")).getByText("2:10 PM")).toBeDefined();
  expect(
    (within(row("Grace Albury")).getByLabelText(/^Expected end/) as HTMLInputElement).value,
  ).toBe("15:10");
  expect(
    within(row("Grace Albury")).getByText("LPIA arrivals → Westwind Villas, Cable Beach"),
  ).toBeDefined();
  const drivers = screen.getByRole("region", { name: "Drivers that day" });
  expect(within(drivers).getByText("1 leg")).toBeDefined();
  expect(within(drivers).getByText("1:30 PM to 2:20 PM")).toBeDefined();
  expect(within(drivers).getByText("Free")).toBeDefined();
  expect(saveButton().disabled).toBe(true);
  expect(api.requests.find((r) => r.path === "/api/v1/transport/legs")?.query.get("date")).toBe(
    "2027-03-14",
  );
});

test("saving sends only the changed rides", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen(), dayLegRecord()]), [SAVE]: () => noContent() });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(within(row("Grace Albury")).getByRole("button", { name: /^Add note/ }));
  fireEvent.change(within(row("Grace Albury")).getByLabelText(/^Note/), {
    target: { value: "Bring a child seat\nMeet at exit 2" },
  });
  fireEvent.click(saveButton());
  fireEvent.click(saveButton());
  expect(await screen.findByText("Assignments saved. Let the drivers know.")).toBeDefined();
  expect(posted().map((r) => r.body)).toEqual([
    {
      legs: [
        {
          id: "l1",
          version: 1,
          driverId: "keno",
          durationMinutes: 60,
          note: "Bring a child seat\nMeet at exit 2",
          confirmOverlap: false,
        },
      ],
    },
  ]);
});

test("an overlap is flagged as it is chosen, suggests who is free, and needs a tick", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen(), dayLegRecord()]), [SAVE]: () => noContent() });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "ricardo");
  expect(
    await screen.findByText("Ricardo Fox is busy until 2:20 PM with Owen Rahming (TR-1025)."),
  ).toBeDefined();
  expect(
    screen.getByText("Choose Keno Smith, who is free then, or confirm the overlap."),
  ).toBeDefined();

  fireEvent.click(saveButton());
  expect(await screen.findByText("Change or confirm the flagged legs first.")).toBeDefined();
  expect(posted()).toHaveLength(0);

  fireEvent.click(screen.getByRole("checkbox", { name: "Assign anyway" }));
  fireEvent.click(saveButton());
  await waitFor(() => expect(posted()).toHaveLength(1));
  expect(posted()[0]?.body).toMatchObject({
    legs: [{ id: "l1", driverId: "ricardo", confirmOverlap: true }],
  });
});

test("an overlap only the API sees shows on its row and can be confirmed", async () => {
  const message = "Keno Smith is busy from 12:15 AM with Early Guest (TR-1040).";
  let calls = 0;
  api = fakeApi({
    ...session,
    [DAY]: day([dayLegRecord({ pickupTime: "23:45" })]),
    [SAVE]: () => {
      calls += 1;
      return calls === 1
        ? apiError(409, "DRIVER_OVERLAP", "Nothing was saved.", { l1: [message] })
        : noContent();
    },
  });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(saveButton());
  expect(await within(row("Grace Albury")).findByText(message)).toBeDefined();
  fireEvent.click(screen.getByRole("checkbox", { name: "Assign anyway" }));
  fireEvent.click(saveButton());
  expect(await screen.findByText("Assignments saved. Let the drivers know.")).toBeDefined();
});

test("a bad end time is caught without a request", async () => {
  api = fakeApi({ ...session, [DAY]: day([dayLegRecord()]) });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  fireEvent.change(screen.getByLabelText(/^Expected end/), { target: { value: "14:15" } });
  expect(
    await screen.findByText("Set an end time 15 minutes to 12 hours after the pickup."),
  ).toBeDefined();
  fireEvent.click(saveButton());
  expect(posted()).toHaveLength(0);
});

test("changing a paid driver warns that the pay is cleared", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen({ driverPayableMinor: 3500 })]) });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Owen Rahming"), "keno");
  expect(
    await screen.findByText("Saving clears Ricardo Fox's pay of $35.00 for this leg."),
  ).toBeDefined();
});

test("a finished ride shows its driver and can't be changed", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen({ status: "completed" })]) });
  renderApp(URL);
  const list = await screen.findByRole("list", { name: "Legs" });
  expect(within(list).getByText("Ricardo Fox")).toBeDefined();
  expect(within(list).getByText("Done")).toBeDefined();
  expect(within(list).queryByRole("combobox")).toBeNull();
});

test("changing the day with unsaved choices asks first", async () => {
  api = fakeApi({ ...session, [DAY]: day([dayLegRecord()]) });
  const { router } = renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Next day" }));
  expect(await screen.findByText("Leave without saving?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryAllByRole("alertdialog").length).toBe(0));
  expect(router.state.location.search).toMatchObject({ date: "2027-03-14" });
  fireEvent.click(await screen.findByRole("button", { name: "Next day" }));
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ date: "2027-03-15" }));
});

test("a day someone else changed offers to load their version", async () => {
  api = fakeApi({
    ...session,
    [DAY]: day([dayLegRecord()]),
    [SAVE]: () => apiError(409, "VERSION_CONFLICT", "Someone else changed this record."),
  });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(saveButton());
  fireEvent.click(await screen.findByRole("button", { name: "Load their changes" }));
  await waitFor(() => expect(saveButton().disabled).toBe(true));
});

test("an empty day, no drivers and a failed load each say what to do", async () => {
  api = fakeApi({ ...session, [DAY]: day([]) });
  renderApp(URL);
  expect(await screen.findByText("No legs on this day")).toBeDefined();
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [DAY]: day([dayLegRecord()], []) });
  renderApp(URL);
  expect(await screen.findByText("No active drivers yet.")).toBeDefined();
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [DAY]: () => apiError(400, "BAD_REQUEST", "That didn't work.") });
  renderApp(URL);
  expect(await screen.findByText("This day didn't load")).toBeDefined();
});

test("a driver made inactive meanwhile is refused on the row, until another is chosen", async () => {
  api = fakeApi({
    ...session,
    [DAY]: day([dayLegRecord()]),
    [SAVE]: () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        l1: ["Choose an active driver."],
      }),
  });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(saveButton());
  expect(await within(row("Grace Albury")).findByText("Choose an active driver.")).toBeDefined();
  expect(screen.queryByRole("checkbox", { name: "Assign anyway" })).toBeNull();
  chooseOption(driverOf("Grace Albury"), "ricardo");
  await waitFor(() => expect(screen.queryAllByText("Choose an active driver.").length).toBe(0));
});

test("a background refresh doesn't let an older choice overwrite someone else's", async () => {
  let theirs = false;
  api = fakeApi({
    ...session,
    [DAY]: () =>
      day([
        dayLegRecord(
          theirs
            ? { version: 2, status: "assigned", driver: { id: "keno", name: "Keno Smith" } }
            : {},
        ),
      ])(),
    [SAVE]: () => apiError(409, "VERSION_CONFLICT", "Someone else changed this record."),
  });
  const { router } = renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "ricardo");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  theirs = true;
  await router.options.context.queryClient.refetchQueries({ queryKey: ["transport"] });
  fireEvent.click(saveButton());
  await waitFor(() => expect(posted()).toHaveLength(1));
  expect(posted()[0]?.body).toMatchObject({ legs: [{ id: "l1", version: 1 }] });
  fireEvent.click(await screen.findByRole("button", { name: "Load their changes" }));
  await waitFor(() => expect(driverOf("Grace Albury").textContent).toContain("Keno Smith"));
});
