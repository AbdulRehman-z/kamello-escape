// A client as GET /api/v1/clients/:id returns it.
export function clientRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "c1",
    name: "Marcus Pinder",
    email: "m.pinder@example.com",
    phone: "+1 242 555 0190",
    address: null,
    status: "active",
    portalStatus: "not_invited",
    invitationExpiresAt: null,
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

export const listOf = (rows: object[], total = rows.length) => ({
  data: rows,
  meta: { page: 1, limit: 25, total },
});
