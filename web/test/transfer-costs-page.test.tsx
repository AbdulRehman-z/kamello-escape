import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { todayInNassau } from "@/lib/format";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { transferLegRecord, transferRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const DETAIL = "GET /api/v1/transport/bookings/t1";
const PATCH = "PATCH /api/v1/transport/bookings/t1";
const COMPLETE = "POST /api/v1/transport/bookings/t1/complete";
const URL = "/admin/transport/bookings/t1/costs";

const keno = { id: "dr2", name: "Keno Smith", vehicle: null, plate: null };
const legs = (arrival: number | null = null, back: number | null = null) => [
  transferLegRecord({ driverPayableMinor: arrival }),
  transferLegRecord({
    id: "l2",
    version: 4,
    direction: "departure",
    serviceDate: "2026-03-19",
    driver: keno,
    driverPayableMinor: back,
  }),
];
const fuel = { id: "e1", category: "fuel", amountMinor: 1200, note: "Both legs" };
const parking = { id: "e2", category: "parking", amountMinor: 500, note: null };
const transfer =
  (overrides: Record<string, unknown> = {}) =>
  () =>
    json({ data: transferRecord({ legs: legs(), expenses: [fuel, parking], ...overrides }) });

const ARRIVAL = "Arrival · Dion Clarke";
const RETURN = "Return · Keno Smith";
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const profit = () => screen.getByRole("region", { name: "Estimated profit" });
const sent = (method: string) => api?.requests.filter((r) => r.method === method) ?? [];

test("profit follows the driver pay as staff type, and says what is missing", async () => {
  api = fakeApi({ ...session, [DETAIL]: transfer() });
  renderApp(URL);
  expect(await screen.findByRole("heading", { name: "Expenses and completion" })).toBeDefined();
  expect(screen.getByRole("heading", { name: "Expenses", level: 2 })).toBeDefined();
  expect(within(profit()).getByText("Internal")).toBeDefined();
  expect(
    within(profit()).getByText("Driver payable is missing for 2 legs, so this will drop."),
  ).toBeDefined();

  type(ARRIVAL, "35");
  type(RETURN, "35.00");
  expect(within(profit()).getByText("−$70.00")).toBeDefined();
  expect(within(profit()).getByText("−$17.00")).toBeDefined();
  expect(within(profit()).getByText("$53.00")).toBeDefined();
  expect(within(profit()).getByText(/38% margin/)).toBeDefined();
  expect(within(profit()).queryByText(/is missing/)).toBeNull();
});

test("saving sends only what changed, with each leg's version", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer(),
    [PATCH]: transfer({ legs: legs(null, 0), version: 2 }),
  });
  renderApp(URL);
  await screen.findByLabelText(RETURN);
  const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  type(RETURN, "0");
  type("Completion notes", "Waited at arrivals.");
  fireEvent.click(save);
  fireEvent.click(save);
  expect(
    await screen.findByText("Costs saved. The trip stays open until you mark it completed."),
  ).toBeDefined();
  expect(sent("PATCH").map((r) => r.body)).toEqual([
    {
      version: 1,
      driverPayables: [{ legId: "l2", version: 4, amountMinor: 0 }],
      completionNotes: "Waited at arrivals.",
    },
  ]);
});

test("an amount that isn't money is caught without a request", async () => {
  api = fakeApi({ ...session, [DETAIL]: transfer() });
  renderApp(URL);
  await screen.findByLabelText(ARRIVAL);
  type(ARRIVAL, "abc");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Enter the driver's pay in dollars, like 35.00.")).toBeDefined();
  expect(sent("PATCH")).toHaveLength(0);
});

test("a leg without a driver has no pay field, only a way to assign one", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({
      legs: [transferLegRecord({ status: "pending", driver: null })],
    }),
  });
  renderApp(URL);
  const link = await screen.findByRole("link", { name: "Assign a driver first" });
  expect(link.getAttribute("href")).toBe("/admin/transport/assignment?date=2026-03-14");
  expect(screen.queryByLabelText(/^Arrival ·/)).toBeNull();
});

test("marking completed sends the whole form, then the page shows it completed", async () => {
  let completed = false;
  const done = {
    status: "completed",
    version: 2,
    completedOn: todayInNassau(),
    legs: legs(3500, 3500),
  };
  api = fakeApi({
    ...session,
    [DETAIL]: () => (completed ? transfer(done)() : transfer()()),
    [COMPLETE]: () => {
      completed = true;
      return transfer(done)();
    },
  });
  renderApp(URL);
  await screen.findByLabelText(ARRIVAL);
  type(ARRIVAL, "35");
  type(RETURN, "35");
  fireEvent.click(screen.getByRole("button", { name: "Mark completed" }));
  expect(await screen.findByText("Trip completed.")).toBeDefined();
  expect(sent("POST")[0]?.body).toEqual({
    version: 1,
    completedOn: todayInNassau(),
    driverPayables: [
      { legId: "l1", version: 1, amountMinor: 3500 },
      { legId: "l2", version: 4, amountMinor: 3500 },
    ],
  });
  expect(await screen.findByRole("button", { name: "Reopen trip" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Mark completed" })).toBeNull();
});

test("what is missing shows on its own field", async () => {
  const message = "Enter what the driver is owed, even if it's 0.00.";
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({ legs: legs(3500) }),
    [COMPLETE]: () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        "payable.l2": [message],
        completedOn: ["The completed date can't be in the future."],
      }),
  });
  renderApp(URL);
  await screen.findByLabelText(RETURN);
  fireEvent.click(screen.getByRole("button", { name: "Mark completed" }));
  expect(await screen.findByText(message)).toBeDefined();
  expect(screen.getByText("The completed date can't be in the future.")).toBeDefined();
  expect(screen.getByLabelText(RETURN).getAttribute("aria-invalid")).toBe("true");
});

test("an expense is added from the dialog and removed after a question", async () => {
  let expenses: object[] = [];
  let version = 1;
  const current = () => transfer({ expenses, version })();
  api = fakeApi({
    ...session,
    [DETAIL]: current,
    "POST /api/v1/transport/bookings/t1/expenses": () => {
      expenses = [fuel];
      version = 2;
      return current();
    },
    "DELETE /api/v1/transport/expenses/e1": () => {
      expenses = [];
      version = 3;
      return noContent();
    },
  });
  renderApp(URL);
  expect(await screen.findByText("No expenses yet.")).toBeDefined();
  // Typed, not saved: adding an expense must not lose it.
  type(ARRIVAL, "35");
  fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Add expense" }));
  expect(await within(dialog).findByText("Enter the amount in dollars, like 12.00.")).toBeDefined();
  fireEvent.change(within(dialog).getByLabelText("Amount"), { target: { value: "12" } });
  fireEvent.change(within(dialog).getByLabelText("Note"), {
    target: { value: "Both legs\nShell, Cable Beach" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Add expense" }));
  expect(await screen.findByRole("cell", { name: "Fuel" })).toBeDefined();
  expect(sent("POST")[0]?.body).toEqual({
    version: 1,
    category: "fuel",
    amountMinor: 1200,
    note: "Both legs\nShell, Cable Beach",
  });
  expect((screen.getByLabelText(ARRIVAL) as HTMLInputElement).value).toBe("35");

  fireEvent.click(await screen.findByRole("button", { name: "Remove Fuel, $12.00" }));
  fireEvent.click(await screen.findByRole("button", { name: "Remove expense" }));
  expect(await screen.findByText("No expenses yet.")).toBeDefined();
});

test("a file uploads as soon as it is chosen, and a refused one says why", async () => {
  const receipt = {
    id: "a1",
    fileName: "parking-receipt.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 131072,
    uploadedByName: "Simone Knowles",
    createdAt: "2026-03-19T20:00:00.000Z",
  };
  let uploads = 0;
  api = fakeApi({
    ...session,
    [DETAIL]: () => transfer({ attachments: uploads > 1 ? [receipt] : [] })(),
    "POST /api/v1/transport/bookings/t1/attachments": () => {
      uploads += 1;
      return uploads === 1
        ? apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
            file: ["Upload a PDF, JPG or PNG file."],
          })
        : transfer({ attachments: [receipt] })();
    },
  });
  renderApp(URL);
  const input = await screen.findByLabelText("Attachments");
  const choose = (name: string) =>
    fireEvent.change(input, { target: { files: [new File(["x"], name)] } });
  choose("notes.txt");
  expect(await screen.findByText("Upload a PDF, JPG or PNG file.")).toBeDefined();
  choose("parking-receipt.jpg");
  expect(await screen.findByText("parking-receipt.jpg")).toBeDefined();
  const sentFile = sent("POST")[1]?.form?.get("file");
  expect(sentFile instanceof File && sentFile.name).toBe("parking-receipt.jpg");
});

test("someone else's change is announced instead of overwritten", async () => {
  let theirs = false;
  api = fakeApi({
    ...session,
    [DETAIL]: () => transfer(theirs ? { completionNotes: "Keno was early.", version: 2 } : {})(),
  });
  const { router } = renderApp(URL);
  await screen.findByLabelText(ARRIVAL);
  type("Completion notes", "Waited at arrivals.");
  theirs = true;
  await router.options.context.queryClient.refetchQueries({ queryKey: ["transport"] });
  expect(
    await screen.findByText("Someone else changed this trip while you were editing."),
  ).toBeDefined();
  expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Load their changes" }));
  await waitFor(() =>
    expect((screen.getByLabelText("Completion notes") as HTMLTextAreaElement).value).toBe(
      "Keno was early.",
    ),
  );
});

test("a cancelled trip is read only and gives the reason", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({
      status: "cancelled",
      cancelReason: "Flight cancelled",
      cancelledByName: "Simone Knowles",
      cancelledAt: "2026-03-10T14:00:00.000Z",
      legs: [transferLegRecord({ status: "cancelled" })],
    }),
  });
  renderApp(URL);
  expect(await screen.findByText("This transfer was cancelled: Flight cancelled")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Add expense" })).toBeNull();
  expect((screen.getByLabelText(ARRIVAL) as HTMLInputElement).disabled).toBe(true);
  // Nothing can be filled in, so nothing asks for it.
  expect(screen.queryByText(/only if the driver is owed/)).toBeNull();
});

test("downloading a file leaves the page and its unsaved costs alone", async () => {
  const receipt = {
    id: "a1",
    fileName: "parking-receipt.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 131072,
    uploadedByName: "Simone Knowles",
    createdAt: "2026-03-19T20:00:00.000Z",
  };
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({ attachments: [receipt] }),
    "GET /api/v1/transport/attachments/a1/download": () => json({ data: { url: "about:blank" } }),
  });
  renderApp(URL);
  await screen.findByLabelText(ARRIVAL);
  type(ARRIVAL, "35");
  fireEvent.click(screen.getByRole("button", { name: "Download parking-receipt.jpg" }));
  const frame = await screen.findByTitle("Download of parking-receipt.jpg");
  expect(frame.getAttribute("src")).toBe("about:blank");
  expect((screen.getByLabelText(ARRIVAL) as HTMLInputElement).value).toBe("35");
});
