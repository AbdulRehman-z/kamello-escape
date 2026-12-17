import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const TOKEN = "a".repeat(43);
const QUOTE = `GET /api/v1/public/transport/quotes/${TOKEN}`;
const DECLINE = `POST /api/v1/public/transport/quotes/${TOKEN}/decline`;

const guestQuote = (overrides: Record<string, unknown> = {}) => ({
  reference: "TR-1030",
  guestName: "Mark Ellis",
  transferType: "arrival",
  passengers: 2,
  bags: 3,
  legs: [
    {
      direction: "arrival",
      serviceDate: "2027-03-12",
      pickupTime: "11:45",
      pickup: "LPIA arrivals",
      dropoff: "Paradise Island",
    },
  ],
  chargeMinor: 9500,
  currency: "USD",
  validUntil: "2027-03-01",
  noteToGuest: "Your driver meets you at arrivals.",
  status: "sent",
  replyEmail: "bookings@example.com",
  ...overrides,
});

test("the guest sees the transfer, the price and how to accept", async () => {
  api = fakeApi({ [QUOTE]: () => json({ data: guestQuote() }) });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(
    await screen.findByRole("heading", { name: "Your transfer quote, TR-1030" }),
  ).toBeDefined();
  expect(screen.getByText("$95.00 USD")).toBeDefined();
  expect(screen.getByText("Valid until Mar 1, 2027")).toBeDefined();
  expect(screen.getByText("Mar 12, 2027, pickup 11:45 AM")).toBeDefined();
  expect(screen.getByText("2 passengers · 3 bags")).toBeDefined();
  const accept = screen.getByRole("link", { name: "bookings@example.com" });
  expect(accept.getAttribute("href")).toBe(
    "mailto:bookings@example.com?subject=Accept%20transfer%20quote%20TR-1030",
  );
});

test("declining asks first, then shows the quote as declined", async () => {
  let declined = false;
  api = fakeApi({
    [QUOTE]: () => json({ data: guestQuote({ status: declined ? "declined" : "sent" }) }),
    [DECLINE]: () => {
      declined = true;
      return noContent();
    },
  });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
  fireEvent.click(await screen.findByRole("button", { name: "Decline quote" }));
  expect(await screen.findByText("You declined this quote")).toBeDefined();
});

test("an expired quote says so and offers a new request", async () => {
  api = fakeApi({ [QUOTE]: () => json({ data: guestQuote({ status: "expired" }) }) });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "This quote has expired" })).toBeDefined();
  expect(screen.getByText(/It was valid until Mar 1, 2027\./)).toBeDefined();
  expect(screen.getByRole("link", { name: "Request a new quote" }).getAttribute("href")).toBe(
    "/transfer",
  );
});

test("a replaced or unknown link explains itself", async () => {
  api = fakeApi({
    [QUOTE]: () =>
      apiError(
        404,
        "LINK_INVALID",
        "This link isn't valid. It may have been replaced by a newer quote.",
      ),
  });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByText("This link isn't valid")).toBeDefined();
});

test("a link without a token asks the server nothing", async () => {
  api = fakeApi({});
  renderApp("/transfer/quote");
  expect(await screen.findByText("This link isn't valid")).toBeDefined();
  expect(api.requests).toEqual([]);
});

test("a failed load offers a retry", async () => {
  api = fakeApi({ [QUOTE]: () => apiError(400, "BAD_REQUEST", "That didn't work.") });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByText("Your quote didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});

test("an accepted quote says so, keeps the details and can't be declined", async () => {
  api = fakeApi({ [QUOTE]: () => json({ data: guestQuote({ status: "accepted" }) }) });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "You accepted this quote" })).toBeDefined();
  expect(screen.getByText("$95.00 USD")).toBeDefined();
  expect(screen.getByText("Mar 12, 2027, pickup 11:45 AM")).toBeDefined();
  expect(screen.getByText(/Questions\? Email/)).toBeDefined();
  expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  expect(screen.queryByText(/To accept, email/)).toBeNull();
  expect(screen.queryByText(/Valid until/)).toBeNull();
});
