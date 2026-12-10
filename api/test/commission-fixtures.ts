import { expect } from "bun:test";
import { api, json, makeUser, signIn } from "./helpers";

export type Staff = { id: string; cookie: string };

export async function signInStaff(): Promise<Staff> {
  const user = await makeUser("admin");
  return { id: user.id, cookie: await signIn(user.email, user.password) };
}

export const get = (staff: Staff, path: string) => api(path, { headers: { cookie: staff.cookie } });

// A write as staff. Without a body none is sent, as the archive routes expect.
export const send = (staff: Staff, method: string, path: string, body?: unknown) =>
  body === undefined
    ? api(path, { method, headers: { cookie: staff.cookie } })
    : json(method, path, body, staff.cookie);

// The response's data, after checking its status.
export async function dataOf(res: Response, status = 200) {
  expect(res.status).toBe(status);
  return (await res.json()).data;
}

let clientCount = 0;

export async function makeBooking(
  staff: Staff,
  options: { clientName?: string; type?: string } = {},
): Promise<{ id: string; reference: string }> {
  clientCount += 1;
  const client = await dataOf(
    await send(staff, "POST", "/api/v1/clients", {
      name: options.clientName ?? "Tamika Rolle",
      email: `client${clientCount}@example.com`,
      phone: "+1 242 555 0100",
    }),
    201,
  );
  const booking = await dataOf(
    await send(staff, "POST", "/api/v1/bookings", {
      clientId: client.id,
      title: "Western Caribbean cruise",
      type: options.type ?? "cruise",
      destination: "Cozumel",
      startDate: "2027-03-14",
      endDate: "2027-03-21",
      passengerCount: 2,
      totalMinor: 684000,
      currency: "USD",
      status: "pending",
    }),
    201,
  );
  return { id: booking.id, reference: booking.reference };
}

export async function makeSupplier(staff: Staff, name: string, category = "cruise_line") {
  const supplier = await dataOf(
    await send(staff, "POST", "/api/v1/suppliers", { name, category }),
    201,
  );
  return String(supplier.id);
}

export async function addComponent(staff: Staff, bookingId: string, supplierId: string) {
  const component = await dataOf(
    await send(staff, "POST", `/api/v1/bookings/${bookingId}/components`, {
      supplierId,
      type: "cruise",
      details: "Coral Serenade, 7 nights, balcony cabin",
      startDate: "2027-03-14",
      status: "booked",
    }),
    201,
  );
  return String(component.id);
}

// A booking with one supplier on it, through one component.
export async function bookingWithSupplier(
  staff: Staff,
  options: { supplierName?: string; clientName?: string; type?: string } = {},
) {
  const booking = await makeBooking(staff, options);
  const supplierId = await makeSupplier(staff, options.supplierName ?? "Coral Line Cruises");
  await addComponent(staff, booking.id, supplierId);
  return { booking, supplierId };
}

// A default rule of 10% with a 20% host share, unless overridden.
export const ruleBody = (overrides: Record<string, unknown> = {}) => ({
  level: "default",
  commissionType: "percentage",
  rateBps: 1000,
  hostShareType: "percentage",
  hostShareBps: 2000,
  ...overrides,
});

export async function addRule(staff: Staff, overrides: Record<string, unknown> = {}) {
  return dataOf(await send(staff, "POST", "/api/v1/commission-rules", ruleBody(overrides)), 201);
}

export async function addRecord(
  staff: Staff,
  body: { bookingId: string; supplierId: string; baseMinor: number; expectedOn?: string },
) {
  return dataOf(await send(staff, "POST", "/api/v1/commissions", body), 201);
}
