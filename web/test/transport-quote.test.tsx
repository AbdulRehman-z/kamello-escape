import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, pickDate, renderApp, signedInAs, staffUser } from "./app";
import { listOf, transportQuoteRecord, transportRequestRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const DETAIL = "GET /api/v1/transport/requests/r1";
const detail =
  (overrides: Record<string, unknown> = {}) =>
  () =>
    json({ data: transportRequestRecord(overrides) });
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const group = (name: string) => screen.getByRole("group", { name });
const nextYear = new Date().getFullYear() + 1;
const sentLink = "http://localhost:5173/transfer/quote#token=abc";

test("a new quote starts from the request, and the preview follows what is typed", async () => {
  api = fakeApi({ ...session, [DETAIL]: detail() });
  renderApp("/admin/transport/r1/quote");
  expect(await screen.findByRole("heading", { name: "New quote" })).toBeDefined();
  const arrivalPickup = within(group("Arrival leg")).getByLabelText("Pickup") as HTMLInputElement;
  expect(arrivalPickup.value).toBe("Lynden Pindling International (LPIA)");
  // The return runs the other way.
  const returnPickup = within(group("Return leg")).getByLabelText("Pickup") as HTMLInputElement;
  expect(returnPickup.value).toBe("Westwind Villas, Cable Beach");
  fill("Client charge", "170");
  expect(screen.getByText("$170.00 USD")).toBeDefined();
  expect(screen.getByText("Driver pay and expenses are never shown on quotes.")).toBeDefined();
});

test("saving a draft posts the charge in cents with both legs", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail(),
    "POST /api/v1/transport/quotes": () => json({ data: transportQuoteRecord() }, 201),
  });
  renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "New quote" });
  fireEvent.change(within(group("Arrival leg")).getByLabelText("Pickup time"), {
    target: { value: "14:10" },
  });
  fireEvent.change(within(group("Return leg")).getByLabelText("Pickup time"), {
    target: { value: "11:00" },
  });
  fill("Client charge", "170.00");
  await pickDate("Quote valid until", `${nextYear}-03-01`);
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(
    await screen.findByText("Quote saved as a draft. The guest sees nothing until you send it."),
  ).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    requestId: "r1",
    chargeMinor: 17000,
    currency: "USD",
    validUntil: `${nextYear}-03-01`,
    noteToGuest: "",
    legs: [
      {
        direction: "arrival",
        serviceDate: "2027-03-14",
        pickupTime: "14:10",
        pickup: "Lynden Pindling International (LPIA)",
        dropoff: "Westwind Villas, Cable Beach",
      },
      {
        direction: "departure",
        serviceDate: "2027-03-19",
        pickupTime: "11:00",
        pickup: "Westwind Villas, Cable Beach",
        dropoff: "Lynden Pindling International (LPIA)",
      },
    ],
  });
});

test("a charge that isn't an amount is caught without a request", async () => {
  api = fakeApi({ ...session, [DETAIL]: detail() });
  renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "New quote" });
  fill("Client charge", "abc");
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(await screen.findByText("Enter the charge in dollars, like 170.00.")).toBeDefined();
  expect(api.requests.some((r) => r.method !== "GET")).toBe(false);
});

test("sending by link saves, sends with the new version, and shows the link once", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({ quote: transportQuoteRecord() }),
    "PATCH /api/v1/transport/quotes/q1": () => json({ data: transportQuoteRecord({ version: 2 }) }),
    "POST /api/v1/transport/quotes/q1/send": () =>
      json({ data: transportQuoteRecord({ status: "sent", version: 3 }), link: sentLink }),
  });
  renderApp("/admin/transport/r1/quote");
  expect(await screen.findByRole("heading", { name: "Edit quote" })).toBeDefined();
  fireEvent.click(screen.getByLabelText("Copy link"));
  fireEvent.click(screen.getByRole("button", { name: "Send quote" }));
  const field = (await screen.findByLabelText("Quote link")) as HTMLInputElement;
  expect(field.value).toBe(sentLink);
  expect(api.requests.find((r) => r.path.endsWith("/send"))?.body).toEqual({
    method: "link",
    version: 2,
  });
});

test("sending by email says so and goes back to the request", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({ quote: transportQuoteRecord() }),
    "GET /api/v1/transport/requests": () => json(listOf([])),
    "PATCH /api/v1/transport/quotes/q1": () => json({ data: transportQuoteRecord({ version: 2 }) }),
    "POST /api/v1/transport/quotes/q1/send": () =>
      json({ data: transportQuoteRecord({ status: "sent", version: 3 }), link: null }),
  });
  const { router } = renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "Edit quote" });
  fireEvent.click(screen.getByRole("button", { name: "Send quote" }));
  expect(await screen.findByText("Quote emailed to Grace Albury.")).toBeDefined();
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/transport/requests"));
  expect(router.state.location.search).toMatchObject({ request: "r1" });
  expect(api.requests.find((r) => r.path.endsWith("/send"))?.body).toEqual({
    method: "email",
    version: 2,
  });
});

test("when the send step fails, staff are told the quote is only a draft", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({ quote: transportQuoteRecord() }),
    "PATCH /api/v1/transport/quotes/q1": () => json({ data: transportQuoteRecord({ version: 2 }) }),
    "POST /api/v1/transport/quotes/q1/send": () =>
      apiError(409, "QUOTE_DECLINED", "This quote was declined, so it can't be changed or sent."),
  });
  renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "Edit quote" });
  fireEvent.click(screen.getByRole("button", { name: "Send quote" }));
  expect(
    await screen.findByText(
      "Saved as a draft, but not sent. This quote was declined, so it can't be changed or sent.",
    ),
  ).toBeDefined();
});

test("a sent quote warns that saving cancels the guest's link", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({
      status: "quoted",
      quote: transportQuoteRecord({ status: "sent", sentMethod: "link" }),
    }),
  });
  renderApp("/admin/transport/r1/quote");
  expect(
    await screen.findByText(
      "The guest's current link will stop working. Send the quote again after saving.",
    ),
  ).toBeDefined();
});

test("a declined request shows why the quote can't change", async () => {
  api = fakeApi({ ...session, [DETAIL]: detail({ status: "declined" }) });
  renderApp("/admin/transport/r1/quote");
  expect(
    await screen.findByText("This request was declined, so its quote can't be changed."),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
});

test("a double click on Save draft posts one quote", async () => {
  let finish: (response: Response) => void = () => {};
  api = fakeApi({
    ...session,
    [DETAIL]: detail(),
    "POST /api/v1/transport/quotes": () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  });
  renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "New quote" });
  fill("Client charge", "170");
  const button = screen.getByRole("button", { name: "Save draft" });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(api?.requests.filter((r) => r.method === "POST").length).toBe(1));
  finish(json({ data: transportQuoteRecord() }, 201));
  expect(
    await screen.findByText("Quote saved as a draft. The guest sees nothing until you send it."),
  ).toBeDefined();
  expect(api.requests.filter((r) => r.method === "POST").length).toBe(1);
});

test("an accepted quote is read only", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({
      status: "accepted",
      transportBookingId: "t1",
      quote: transportQuoteRecord({ status: "accepted" }),
    }),
  });
  renderApp("/admin/transport/r1/quote");
  expect(
    await screen.findByText("The guest accepted this quote, so it can't be changed."),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
});
