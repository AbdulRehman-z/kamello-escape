import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, pickDate, renderApp } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const nextYear = new Date().getFullYear() + 1;
const SUBMIT = "POST /api/v1/public/transport/requests";

async function openForm() {
  renderApp("/transfer");
  await screen.findByRole("heading", { name: "Book an airport transfer" });
}

test("the form shows the fields for the chosen transfer type and asks for nothing", async () => {
  api = fakeApi({});
  await openForm();
  expect(screen.getByLabelText("Arrival flight")).toBeDefined();
  expect(screen.queryByLabelText("Return flight")).toBeNull();
  fireEvent.click(screen.getByLabelText("Round trip"));
  expect(screen.getByLabelText("Return flight")).toBeDefined();
  expect(screen.getByLabelText("Arrival flight")).toBeDefined();
  fireEvent.click(screen.getByLabelText("Departure"));
  expect(screen.queryByLabelText("Arrival flight")).toBeNull();
  expect(screen.getByLabelText("Departure flight")).toBeDefined();
  expect(
    screen.getByText("No payment now. We email you a quote. You pay only if you accept it."),
  ).toBeDefined();
  expect(api.requests).toEqual([]);
});

test("sending a round trip posts its fields and shows the reference", async () => {
  api = fakeApi({ [SUBMIT]: () => json({ data: { reference: "TR-1001" } }, 201) });
  await openForm();
  fireEvent.click(screen.getByLabelText("Round trip"));
  fill("Full name", "Grace Albury");
  fill("Email", "grace@example.com");
  fill("Arrival flight", "CB 214 from Miami");
  await pickDate("Arrival date", `${nextYear}-03-14`);
  fill("Landing time", "14:10");
  fill("Return flight", "CB 219 to Miami");
  await pickDate("Return date", `${nextYear}-03-19`);
  fill("Departure time", "16:40");
  fill("Pickup", "LPIA");
  fill("Drop-off", "Westwind Villas");
  fill("Passengers", "4");
  fill("Bags", "6");
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));

  const heading = await screen.findByRole("heading", { name: "Request sent" });
  expect(document.activeElement).toBe(heading);
  expect(screen.getByText("TR-1001")).toBeDefined();
  expect(screen.getByText("grace@example.com")).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    transferType: "round_trip",
    guestName: "Grace Albury",
    guestEmail: "grace@example.com",
    guestPhone: "",
    pickup: "LPIA",
    dropoff: "Westwind Villas",
    passengers: 4,
    bags: 6,
    notes: "",
    arrivalFlight: "CB 214 from Miami",
    arrivalDate: `${nextYear}-03-14`,
    arrivalTime: "14:10",
    departureFlight: "CB 219 to Miami",
    departureDate: `${nextYear}-03-19`,
    departureTime: "16:40",
  });
});

test("field errors show under their fields and everything typed stays", async () => {
  api = fakeApi({
    [SUBMIT]: () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        arrivalFlight: ["Enter the arrival flight, like CB 214 from Miami."],
      }),
  });
  await openForm();
  fill("Full name", "Grace Albury");
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  expect(
    await screen.findByText("Enter the arrival flight, like CB 214 from Miami."),
  ).toBeDefined();
  expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe("Grace Albury");
  expect(document.activeElement).toBe(screen.getByLabelText("Arrival flight"));
});

test("too many requests says when to try again", async () => {
  api = fakeApi({
    [SUBMIT]: () =>
      apiError(
        429,
        "RATE_LIMITED",
        "Too many requests from this connection. Try again in 15 minutes.",
      ),
  });
  await openForm();
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  expect(
    await screen.findByText("Too many requests from this connection. Try again in 15 minutes."),
  ).toBeDefined();
});

test("a double click sends one request", async () => {
  let finish: (response: Response) => void = () => {};
  api = fakeApi({
    [SUBMIT]: () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  });
  await openForm();
  const button = screen.getByRole("button", { name: "Send request" });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(api?.requests.filter((r) => r.method === "POST").length).toBe(1));
  expect((await screen.findByRole("button", { name: /Sending…/ })).hasAttribute("disabled")).toBe(
    true,
  );
  finish(json({ data: { reference: "TR-1002" } }, 201));
  expect(await screen.findByText("TR-1002")).toBeDefined();
});
