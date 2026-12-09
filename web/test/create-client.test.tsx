import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { clientRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("the list offers New client in the header and in the empty state", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/clients");
  await screen.findByText("No clients yet");
  const links = screen.getAllByRole("link", { name: "New client" });
  expect(links).toHaveLength(2);
  for (const link of links) expect(link.getAttribute("href")).toBe("/admin/clients/new");
});

test("create shows the API's field errors under the fields and moves focus there", async () => {
  api = fakeApi({
    ...session,
    "POST /api/v1/clients": () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        phone: ["Enter a phone number with country code, like +1 242 555 0142."],
      }),
  });
  renderApp("/admin/clients/new");
  await screen.findByLabelText("Full name");
  fill("Full name", "Marcus Pinder");
  fill("Email", "m.pinder@example.com");
  fill("Phone", "242");
  fireEvent.click(screen.getByRole("button", { name: "Create client" }));
  expect(
    await screen.findByText("Enter a phone number with country code, like +1 242 555 0142."),
  ).toBeDefined();
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Phone")));
  // A screen reader reads the reason with the field, not just "invalid".
  const describedBy = screen.getByLabelText("Phone").getAttribute("aria-describedby") ?? "";
  expect(document.getElementById(describedBy)?.textContent).toBe(
    "Enter a phone number with country code, like +1 242 555 0142.",
  );
});

test("create with an invitation opens the invitation page with the link ready to share", async () => {
  const created = clientRecord();
  const invited = {
    ...created,
    portalStatus: "invited",
    invitationExpiresAt: "2026-12-10T14:00:00.000Z",
  };
  const invitation = {
    id: "i1",
    url: "http://localhost:5173/activate#token=abc",
    expiresAt: "2026-12-10T14:00:00.000Z",
  };
  let invitationSent = false;
  api = fakeApi({
    ...session,
    "POST /api/v1/clients": () => json({ data: created }, 201),
    "POST /api/v1/clients/c1/invitations": () => {
      invitationSent = true;
      return json({ data: invitation }, 201);
    },
    "GET /api/v1/clients/c1": () => json({ data: invitationSent ? invited : created }),
    "GET /api/v1/clients/c1/invitations": () =>
      json({
        data: [
          {
            id: "i1",
            status: "open",
            expiresAt: invitation.expiresAt,
            consumedAt: null,
            revokedAt: null,
            createdAt: "2026-12-07T14:00:00.000Z",
            createdByName: "Simone Knowles",
          },
        ],
      }),
    "GET /api/v1/clients": () => json({ data: [], meta: { page: 1, limit: 25, total: 0 } }),
  });
  const { router } = renderApp("/admin/clients/new");
  await screen.findByLabelText("Full name");
  fill("Full name", "Marcus Pinder");
  fill("Email", "m.pinder@example.com");
  fill("Phone", "+1 242 555 0190");
  fireEvent.click(screen.getByRole("button", { name: "Create client" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/clients/c1/invitation"));
  expect(await screen.findByLabelText("Invitation link")).toHaveProperty("value", invitation.url);
  const message = screen.getByLabelText("Message for WhatsApp") as HTMLTextAreaElement;
  expect(message.value).toContain("Hi Marcus, here is your secure link");
  expect(message.value).toContain(invitation.url);
});
