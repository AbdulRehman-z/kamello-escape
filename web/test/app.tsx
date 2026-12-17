import { expect, spyOn } from "bun:test";
import { createMemoryHistory } from "@tanstack/react-router";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App } from "@/app";
import { createAppRouter } from "@/router";

export type FakeRequest = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  // Set for multipart uploads, which the typed client sends as FormData.
  form?: FormData;
};
type Handler = (request: FakeRequest) => Response | Promise<Response>;

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export const noContent = () => new Response(null, { status: 204 });

export const apiError = (status: number, code: string, message: string, fieldErrors = {}) =>
  json({ error: { code, message, fieldErrors, requestId: "test" } }, status);

// Answers fetch calls from a table like { "GET /api/v1/clients": () => json(...) }.
// Unknown requests fail the test loudly instead of hanging. Returns the list of requests made.
export function fakeApi(handlers: Record<string, Handler>) {
  const requests: FakeRequest[] = [];
  const fake = async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = input instanceof Request ? input.url : String(input);
    const url = new URL(raw, "http://localhost:5173");
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const text = typeof init?.body === "string" ? init.body : undefined;
    const request = {
      method,
      path: url.pathname,
      query: url.searchParams,
      body: text ? JSON.parse(text) : undefined,
      form: init?.body instanceof FormData ? init.body : undefined,
    };
    requests.push(request);
    const handler = handlers[`${method} ${url.pathname}`];
    if (!handler) throw new Error(`No fake for ${method} ${url.pathname}`);
    return handler(request);
  };
  // Bun's fetch type also carries preconnect(); the fake does not need it.
  const fetchSpy = spyOn(globalThis, "fetch").mockImplementation(
    Object.assign(fake, { preconnect: () => {} }),
  );
  return { requests, restore: () => fetchSpy.mockRestore() };
}

export const staffUser = {
  id: "u1",
  name: "Simone Knowles",
  email: "simone@example.com",
  role: "owner",
};
export const clientUser = {
  id: "u2",
  name: "Tamika Rolle",
  email: "tamika@example.com",
  role: "client",
};
export const signedInAs = (user: object | null) => () => json({ data: user ? { user } : null });

// Mounts the whole app at `path`, with real routes, guards and screens.
export function renderApp(path: string) {
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  const view = render(<App router={router} />);
  return { router, ...view };
}

// Opens the date picker labelled `label` and chooses `date` ("2027-03-14") from its calendar.
export async function pickDate(label: string, date: string) {
  const trigger = screen.getByLabelText(label);
  fireEvent.click(trigger);
  const [year, month, day] = date.split("-");
  fireEvent.change(await screen.findByRole("combobox", { name: "Choose the Year" }), {
    target: { value: String(Number(year)) },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "Choose the Month" }), {
    target: { value: String(Number(month) - 1) },
  });
  const monthName = new Date(`${date}T00:00:00`).toLocaleString("en-US", { month: "long" });
  const dayLabel = new RegExp(`${monthName} ${Number(day)}(st|nd|rd|th), ${year}`);
  fireEvent.click(screen.getByRole("button", { name: dayLabel }));
  // Choosing a day closes the calendar; wait so the next picker's calendar is the only one.
  // Watch this picker's own button: the picker may sit inside a sheet, and a toast is a dialog
  // too, so counting dialogs would not tell. Compare strings, because a failed check on an
  // element makes the test runner print the whole element on every retry.
  await waitFor(() => expect(trigger.getAttribute("aria-expanded")).toBe("false"));
}

// Chooses an option in a shadcn Select by its value. happy-dom can't drive the popup, so this
// uses the Select's own hidden input, which browsers use for autofill.
export function chooseOption(trigger: HTMLElement, value: string) {
  const input = trigger.parentElement?.querySelector("input[aria-hidden]");
  if (!(input instanceof HTMLInputElement)) throw new Error("This isn't a Select trigger");
  fireEvent.change(input, { target: { value } });
}
