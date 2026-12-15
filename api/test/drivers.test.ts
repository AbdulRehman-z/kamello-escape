import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { todayInNassau } from "../src/dates";
import { db } from "../src/db/client";
import { auditEvents, drivers, transportLegs } from "../src/db/schema";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday } from "./helpers";
import { acceptedTransfer, addDriver, giveLeg, legRows, moveLeg } from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const list = async (query = "") => dataOf(await get(staff, `/api/v1/drivers${query}`));
const patch = (id: string, body: Record<string, unknown>) =>
  send(staff, "PATCH", `/api/v1/drivers/${id}`, body);

test("staff add a driver; vehicle and plate are optional", async () => {
  const created = await dataOf(
    await send(staff, "POST", "/api/v1/drivers", {
      name: " Keno Smith ",
      phone: "+1 242 555 0203",
    }),
    201,
  );
  expect(created).toEqual({
    id: created.id,
    name: "Keno Smith",
    phone: "+1 242 555 0203",
    vehicle: null,
    plate: null,
    status: "active",
    legsThisMonth: 0,
    nextLegOn: null,
    version: 1,
  });
  const [event] = await db.select().from(auditEvents).where(eq(auditEvents.entityId, created.id));
  expect(event).toMatchObject({ action: "driver.added", entityType: "driver" });
});

test("a driver needs a name and a phone", async () => {
  const res = await send(staff, "POST", "/api/v1/drivers", { name: "", phone: " " });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors).toEqual({
    name: ["Enter the driver's name."],
    phone: ["Enter the driver's phone number."],
  });
  expect(await db.select().from(drivers)).toEqual([]);
});

test("the list is by name, searches name, phone and plate, and filters by status", async () => {
  await addDriver(staff, { name: "Ricardo Fox", phone: "+1 242 555 0201", plate: "NP 4821" });
  const dion = await addDriver(staff);
  await dataOf(await patch(dion.id, { status: "inactive", version: 1 }));
  const names = async (query = "") =>
    (await list(query)).map((driver: { name: string }) => driver.name);
  expect(await names()).toEqual(["Dion Clarke", "Ricardo Fox"]);
  expect(await names("?q=4821")).toEqual(["Ricardo Fox"]);
  expect(await names("?q=0202")).toEqual(["Dion Clarke"]);
  expect(await names("?status=active")).toEqual(["Ricardo Fox"]);
  expect(await names("?status=inactive")).toEqual(["Dion Clarke"]);
});

test("legs this month counts this Nassau month without cancelled legs", async () => {
  const dion = await addDriver(staff);
  const today = todayInNassau();
  // Three transfers with one ride each: one today, one cancelled today, one 40 days away.
  const [counted, cancelled, later] = await Promise.all(
    [1, 2, 3].map(async () => {
      const { quoteId } = await acceptedTransfer(staff, { transferType: "arrival" });
      const [leg] = await legRows(quoteId);
      if (!leg) throw new Error("the transfer has no leg");
      return leg.id;
    }),
  );
  if (!counted || !cancelled || !later) throw new Error("three legs expected");
  await giveLeg(counted, dion.id, { serviceDate: today });
  await giveLeg(cancelled, dion.id, { serviceDate: today, status: "cancelled" });
  await giveLeg(later, dion.id, { serviceDate: daysFromToday(40) });
  expect((await list())[0]).toMatchObject({ legsThisMonth: 1, nextLegOn: today });

  await giveLeg(counted, dion.id, { serviceDate: today, status: "completed" });
  expect((await list())[0]).toMatchObject({ legsThisMonth: 1, nextLegOn: daysFromToday(40) });
});

test("a driver with upcoming legs can't be made inactive; one with only past legs can", async () => {
  const dion = await addDriver(staff);
  const { quoteId } = await acceptedTransfer(staff);
  const legs = await legRows(quoteId);
  for (const leg of legs) await giveLeg(leg.id, dion.id);

  const refused = await patch(dion.id, { status: "inactive", version: 1 });
  expect(refused.status).toBe(409);
  expect((await refused.json()).error).toMatchObject({
    code: "DRIVER_HAS_LEGS",
    message: "Dion Clarke has 2 upcoming legs. Give them to another driver first.",
  });

  for (const leg of legs) await moveLeg(leg.id, { serviceDate: daysFromToday(-1) });
  expect(await dataOf(await patch(dion.id, { status: "inactive", version: 1 }))).toMatchObject({
    status: "inactive",
    version: 2,
  });
  expect(
    await db.select().from(transportLegs).where(eq(transportLegs.driverId, dion.id)),
  ).toHaveLength(2);
});

test("editing checks the version and can clear the vehicle", async () => {
  const dion = await addDriver(staff);
  const saved = await dataOf(
    await patch(dion.id, { vehicle: "", phone: "+1 242 555 0999", version: 1 }),
  );
  expect(saved).toMatchObject({ vehicle: null, phone: "+1 242 555 0999", plate: "NP 7710" });
  expect((await patch(dion.id, { name: "Dion C.", version: 1 })).status).toBe(409);
  expect((await patch("00000000-0000-4000-8000-000000000000", { version: 1 })).status).toBe(404);
});
