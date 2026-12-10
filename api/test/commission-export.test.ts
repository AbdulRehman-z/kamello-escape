import { beforeEach, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import { amountCell, percentText, ruleText, textCell } from "../src/commission/export";
import { todayInNassau } from "../src/dates";
import { db } from "../src/db/client";
import {
  addRecord,
  addRule,
  bookingWithSupplier,
  dataOf,
  get,
  makeBooking,
  makeSupplier,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

test("text cells are quoted, and cells that start like a formula are defused", () => {
  expect(textCell("Tamika Rolle")).toBe('"Tamika Rolle"');
  expect(textCell('The "Coral" line')).toBe('"The ""Coral"" line"');
  for (const start of ["=", "+", "-", "@", "\t", "\r"]) {
    expect(textCell(`${start}cmd`)).toBe(`"'${start}cmd"`);
  }
});

test("amounts are plain decimals and rules read like the screens", () => {
  expect(amountCell(71760)).toBe("717.60");
  expect(amountCell(5)).toBe("0.05");
  expect(amountCell(-30413)).toBe("-304.13");
  expect(percentText(1200)).toBe("12%");
  expect(percentText(1250)).toBe("12.5%");
  expect(percentText(1205)).toBe("12.05%");
  expect(
    ruleText({
      commissionType: "fixed",
      rateBps: null,
      fixedMinor: 1260000,
      hostShareType: "percentage",
      hostShareBps: 2000,
      hostShareMinor: null,
    }),
  ).toBe("Fixed $12,600.00");
});

test("the export is a UTF-8 CSV with a header row, one row per record and today's date", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff, {
    clientName: '=HYPERLINK("x")',
  });
  await addRule(staff, { rateBps: 1200 });
  const record = await addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
  const today = todayInNassau();
  await dataOf(
    await send(staff, "POST", "/api/v1/commissions/mark-received", {
      records: [{ id: record.id, version: 1 }],
      receivedOn: today,
      paymentReference: "REM-77",
    }),
  );
  await dataOf(
    await send(staff, "POST", `/api/v1/commissions/${record.id}/adjustments`, {
      grossDeltaMinor: -5000,
      reason: "Supplier promotion",
      version: 2,
    }),
    201,
  );

  const res = await get(staff, "/api/v1/commissions/export");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
  expect(res.headers.get("content-disposition")).toBe(
    `attachment; filename="commission-${today}.csv"`,
  );
  const bytes = new Uint8Array(await res.arrayBuffer());
  expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  // TextDecoder drops the byte order mark.
  const lines = new TextDecoder().decode(bytes).split("\r\n");
  expect(lines[0]).toBe(
    '"Booking","Client","Supplier","Trip type","Booking date","Rule","Base","Gross","Host share","Net","Currency","Status","Expected date","Received date","Payment reference","Adjustments"',
  );
  expect(lines[1]).toBe(
    `"${booking.reference}","'=HYPERLINK(""x"")","Coral Line Cruises","Cruise","${today}","12%",5980.00,667.60,133.52,534.08,"USD","Received","","${today}","REM-77",1`,
  );
  expect(lines[2]).toBe("");
});

test("more than 10,000 rows is refused", async () => {
  const rule = await addRule(staff);
  const supplierId = await makeSupplier(staff, "Coral Line Cruises");
  await makeBooking(staff);
  // 10,001 bookings with one record each, written straight to the database for speed.
  await db.execute(sql`
    INSERT INTO bookings (client_id, title, type, destination, start_date, end_date,
      passenger_count, total_minor, currency, created_by)
    SELECT client_id, title, type, destination, start_date, end_date, passenger_count,
      total_minor, currency, created_by
    FROM bookings, generate_series(1, 10000)`);
  await db.execute(sql`
    INSERT INTO commissions (booking_id, supplier_id, rule_id, commission_type, rate_bps,
      host_share_type, host_share_bps, base_minor, gross_minor, host_minor, net_minor, currency,
      created_by)
    SELECT id, ${supplierId}::uuid, ${rule.id}::uuid, 'percentage'::commission_value_type, 1000,
      'percentage'::commission_value_type, 2000, 100000, 10000, 2000, 8000, 'USD', created_by
    FROM bookings`);
  const res = await get(staff, "/api/v1/commissions/export");
  expect(res.status).toBe(422);
  expect((await res.json()).error.message).toBe("Too many rows to export. Narrow the dates.");
}, 30_000);
