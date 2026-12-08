import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { fakeApi, json, renderApp, staffUser } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

test("empty fields are flagged without contacting the server", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": () => json({ data: null }) });
  renderApp("/admin/login");
  await screen.findByRole("heading", { name: "Sign in" });
  submit();
  expect(await screen.findByText("Enter your email.")).toBeDefined();
  expect(screen.getByText("Enter your password.")).toBeDefined();
  expect(api.requests.filter((r) => r.path.includes("sign-in"))).toHaveLength(0);
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Work email")));
});

test("a wrong password says so in plain words", async () => {
  api = fakeApi({
    "GET /api/v1/auth/session": () => json({ data: null }),
    "POST /api/v1/auth/sign-in/email": () =>
      json({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }, 401),
  });
  renderApp("/admin/login");
  await screen.findByRole("heading", { name: "Sign in" });
  fill("Work email", "simone@example.com");
  fill("Password", "wrong-password");
  submit();
  expect(await screen.findByText("Email or password is incorrect.")).toBeDefined();
});

test("a locked account shows the API's explanation", async () => {
  api = fakeApi({
    "GET /api/v1/auth/session": () => json({ data: null }),
    "POST /api/v1/auth/sign-in/email": () =>
      json(
        {
          code: "ACCOUNT_LOCKED",
          message: "Too many failed sign-in attempts. Try again in 15 minutes.",
        },
        429,
      ),
  });
  renderApp("/login");
  await screen.findByRole("heading", { name: "Sign in to your trips" });
  fill("Email", "tamika@example.com");
  fill("Password", "whatever-password");
  submit();
  expect(
    await screen.findByText("Too many failed sign-in attempts. Try again in 15 minutes."),
  ).toBeDefined();
});

test("signing in sends staff back to the page they asked for, and a second click does nothing", async () => {
  let signedIn = false;
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  api = fakeApi({
    "GET /api/v1/auth/session": () => json({ data: signedIn ? { user: staffUser } : null }),
    "POST /api/v1/auth/sign-in/email": async () => {
      await held;
      signedIn = true;
      return json({ redirect: false, user: staffUser });
    },
    "GET /api/v1/clients/c1": () =>
      json({ error: { code: "NOT_FOUND", message: "x", fieldErrors: {} } }, 404),
  });
  const { router } = renderApp("/admin/login?redirect=%2Fadmin%2Fclients%2Fc1");
  await screen.findByRole("heading", { name: "Sign in" });
  fill("Work email", "simone@example.com");
  fill("Password", "a-long-password");
  submit();
  expect(await screen.findByRole("button", { name: /Signing in/ })).toHaveProperty(
    "disabled",
    true,
  );
  fireEvent.submit(screen.getByLabelText("Password").closest("form") as HTMLFormElement);
  release();
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/clients/c1"));
  expect(api.requests.filter((r) => r.path.endsWith("/sign-in/email"))).toHaveLength(1);
});

test("the eye button shows and hides the password", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": () => json({ data: null }) });
  renderApp("/admin/login");
  const password = await screen.findByLabelText("Password");
  const toggle = screen.getByRole("button", { name: "Show password" });
  expect(password.getAttribute("type")).toBe("password");
  fireEvent.click(toggle);
  expect(password.getAttribute("type")).toBe("text");
  expect(toggle.getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(toggle);
  expect(password.getAttribute("type")).toBe("password");
});
