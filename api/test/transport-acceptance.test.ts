import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import {
  auditEvents,
  transportBookings,
  transportQuotes,
  transportRequests,
} from "../src/db/schema";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { api, daysFromToday, json, submitRequest } from "./helpers";
import { accept, acceptedTransfer, quoteFields, sentQuote } from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const errorCode = async (res: Response) => (await res.json()).error.code;
const guestView = (token: string) => api(`/api/v1/public/transport/quotes/${token}`);
const guestDecline = (token: string) =>
  json("POST", `/api/v1/public/transport/quotes/${token}/decline`, {});
const expireQuote = (id: string) =>
  db
    .update(transportQuotes)
    .set({ validUntil: daysFromToday(-1) })
    .where(eq(transportQuotes.id, id));

test("recording acceptance creates one scheduled transfer and closes the request", async () => {
  const { requestId, quoteId } = await sentQuote(staff);
  const { id } = await dataOf(await accept(staff, quoteId), 201);

  const [transfer] = await db.select().from(transportBookings);
  expect(transfer).toMatchObject({
    id,
    quoteId,
    bookingId: null,
    status: "scheduled",
    acceptedBy: staff.id,
  });
  const request = await dataOf(await get(staff, `/api/v1/transport/requests/${requestId}`));
  expect(request).toMatchObject({
    status: "accepted",
    transportBookingId: id,
    quote: { status: "accepted" },
  });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "transport_quote.accepted"));
  expect(event).toMatchObject({
    actorUserId: staff.id,
    entityId: quoteId,
    metadata: { transportBookingId: id, quoteExpired: false },
  });
});

test("a quote is accepted once, also when two staff click together", async () => {
  const { quoteId } = await sentQuote(staff);
  const answers = await Promise.all([accept(staff, quoteId), accept(staff, quoteId)]);
  expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
  expect(await errorCode(await accept(staff, quoteId, 3))).toBe("QUOTE_ACCEPTED");
  expect(await db.select().from(transportBookings)).toHaveLength(1);
});

test("an expired quote can be accepted at its price, and the audit event says it had expired", async () => {
  const { quoteId } = await sentQuote(staff);
  await expireQuote(quoteId);
  expect((await accept(staff, quoteId)).status).toBe(201);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "transport_quote.accepted"));
  expect(event?.metadata).toMatchObject({ quoteExpired: true });
});

test("draft, declined, unknown and changed quotes can't be accepted", async () => {
  const requestId = await submitRequest();
  const draft = await dataOf(
    await send(staff, "POST", "/api/v1/transport/quotes", {
      requestId,
      ...quoteFields("round_trip"),
    }),
    201,
  );
  expect(await errorCode(await accept(staff, draft.id, 1))).toBe("QUOTE_NOT_SENT");

  const declined = await sentQuote(staff);
  await guestDecline(declined.token);
  expect(await errorCode(await accept(staff, declined.quoteId, 3))).toBe("QUOTE_DECLINED");

  const changed = await sentQuote(staff);
  expect(await errorCode(await accept(staff, changed.quoteId, 1))).toBe("VERSION_CONFLICT");
  expect((await accept(staff, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
  expect(await db.select().from(transportBookings)).toHaveLength(0);
});

test("an accepted quote can't be edited, sent or declined by anyone", async () => {
  const { requestId, quoteId, token } = await acceptedTransfer(staff);
  const edit = await send(staff, "PATCH", `/api/v1/transport/quotes/${quoteId}`, {
    ...quoteFields("round_trip", 19000),
    version: 3,
  });
  expect(await errorCode(edit)).toBe("QUOTE_ACCEPTED");
  const resend = await send(staff, "POST", `/api/v1/transport/quotes/${quoteId}/send`, {
    method: "link",
    version: 3,
  });
  expect(await errorCode(resend)).toBe("QUOTE_ACCEPTED");
  const decline = await send(staff, "PATCH", `/api/v1/transport/requests/${requestId}`, {
    status: "declined",
    version: 3,
  });
  expect(await errorCode(decline)).toBe("REQUEST_ACCEPTED");
  expect(await errorCode(await guestDecline(token))).toBe("QUOTE_CLOSED");
  const [quote] = await db.select().from(transportQuotes);
  expect(quote).toMatchObject({ status: "accepted", chargeMinor: 14000 });
});

test("a guest declining while staff accept leaves one winner", async () => {
  const { requestId, quoteId, token } = await sentQuote(staff);
  const [accepted, declined] = await Promise.all([accept(staff, quoteId), guestDecline(token)]);
  const won = accepted.status === 201;
  expect(won ? declined.status : accepted.status).toBe(409);
  const [request] = await db
    .select()
    .from(transportRequests)
    .where(eq(transportRequests.id, requestId));
  expect(request?.status).toBe(won ? "accepted" : "declined");
  expect(await db.select().from(transportBookings)).toHaveLength(won ? 1 : 0);
});

test("the guest's link says accepted, also after the valid-until date, and adds nothing else", async () => {
  const { quoteId, token } = await sentQuote(staff);
  const before = (await (await guestView(token)).json()).data;
  await accept(staff, quoteId);
  await expireQuote(quoteId);
  const after = (await (await guestView(token)).json()).data;
  expect(after.status).toBe("accepted");
  expect(Object.keys(after).sort()).toEqual(Object.keys(before).sort());
});

test("the request list shows accepted, completed and cancelled, and open leaves them out", async () => {
  const { id } = await acceptedTransfer(staff);
  const references = async (status: string) =>
    (await dataOf(await get(staff, `/api/v1/transport/requests?status=${status}`))).map(
      (row: { status: string }) => row.status,
    );
  expect(await references("accepted")).toEqual(["accepted"]);
  expect(await references("open")).toEqual([]);

  await db
    .update(transportBookings)
    .set({ status: "completed", completedOn: daysFromToday(0) })
    .where(eq(transportBookings.id, id));
  expect(await references("completed")).toEqual(["completed"]);
  expect(await references("accepted")).toEqual([]);

  await db
    .update(transportBookings)
    .set({
      status: "cancelled",
      completedOn: null,
      cancelledAt: new Date(),
      cancelledBy: staff.id,
      cancelReason: "Flight cancelled",
    })
    .where(eq(transportBookings.id, id));
  expect(await references("cancelled")).toEqual(["cancelled"]);
});
