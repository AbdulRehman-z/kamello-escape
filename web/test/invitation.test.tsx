import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { clientRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };

const openInvitation = {
  id: "i1",
  status: "open",
  expiresAt: "2026-12-10T14:00:00.000Z",
  consumedAt: null,
  revokedAt: null,
  createdAt: "2026-12-07T14:00:00.000Z",
  createdByName: "Simone Knowles",
};

test("an open invitation can be revoked after confirming", async () => {
  let revoked = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () =>
      json({
        data: clientRecord(
          revoked ? {} : { portalStatus: "invited", invitationExpiresAt: openInvitation.expiresAt },
        ),
      }),
    "GET /api/v1/clients/c1/invitations": () =>
      json({
        data: [
          revoked
            ? { ...openInvitation, status: "revoked", revokedAt: "2026-12-08T09:00:00.000Z" }
            : openInvitation,
        ],
      }),
    "POST /api/v1/invitations/i1/revoke": () => {
      revoked = true;
      return noContent();
    },
  });
  renderApp("/admin/clients/c1/invitation");
  expect(
    await screen.findByText(/The link itself is shown only right after it's created/),
  ).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
  fireEvent.click(await screen.findByRole("button", { name: "Revoke invitation" }));
  expect(await screen.findByRole("button", { name: "Create and email invitation" })).toBeDefined();
  await waitFor(() => expect(screen.getByText("Revoked")).toBeDefined());
});

test("a client with portal access needs no invitation", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () => json({ data: clientRecord({ portalStatus: "active" }) }),
    "GET /api/v1/clients/c1/invitations": () =>
      json({
        data: [{ ...openInvitation, status: "used", consumedAt: "2026-12-08T09:00:00.000Z" }],
      }),
  });
  renderApp("/admin/clients/c1/invitation");
  expect(
    await screen.findByText("Marcus Pinder has activated their portal account."),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: /invitation|link/ })).toBeNull();
});
