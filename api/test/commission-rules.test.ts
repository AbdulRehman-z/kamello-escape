import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, commissionRules } from "../src/db/schema";
import {
  addComponent,
  addRule,
  bookingWithSupplier,
  dataOf,
  get,
  makeSupplier,
  ruleBody,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const rulesPath = "/api/v1/commission-rules";

type ListedRule = {
  id: string;
  level: string;
  supplier: { name: string } | null;
  booking: { reference: string } | null;
};
const listRules = async (query = ""): Promise<{ data: ListedRule[]; meta: { total: number } }> =>
  (await get(staff, `${rulesPath}${query}`)).json();

test("rules list the default first, then suppliers by name, then booking overrides", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  const azure = await makeSupplier(staff, "Azure Bay Resort", "resort");
  await addComponent(staff, booking.id, azure);
  await addRule(staff, {
    level: "booking",
    bookingId: booking.id,
    supplierId: azure,
    commissionType: "fixed",
    fixedMinor: 60000,
  });
  await addRule(staff, { level: "supplier", supplierId });
  await addRule(staff, { level: "supplier", supplierId: azure, rateBps: 1100 });
  await addRule(staff);

  const { data, meta } = await listRules();
  expect(meta.total).toBe(4);
  expect(
    data.map((r) => [r.level, r.supplier?.name ?? null, r.booking?.reference ?? null]),
  ).toEqual([
    ["default", null, null],
    ["supplier", "Azure Bay Resort", null],
    ["supplier", "Coral Line Cruises", null],
    ["booking", "Azure Bay Resort", booking.reference],
  ]);
  expect((await listRules(`?supplierId=${azure}`)).data.map((r) => r.level)).toEqual([
    "supplier",
    "booking",
  ]);
  expect((await listRules("?level=default")).data).toHaveLength(1);
});

test("a new rule comes back with its terms and host agency, and is audited", async () => {
  const host = await makeSupplier(staff, "Horizon Travel Network", "host_agency");
  const rule = await addRule(staff, { rateBps: 1250, hostAgencyId: host });
  expect(rule).toMatchObject({
    level: "default",
    supplier: null,
    booking: null,
    terms: {
      commissionType: "percentage",
      rateBps: 1250,
      fixedMinor: null,
      hostShareType: "percentage",
      hostShareBps: 2000,
      hostShareMinor: null,
    },
    hostAgency: { id: host, name: "Horizon Travel Network" },
    currency: "USD",
    version: 1,
  });
  expect(await dataOf(await get(staff, `${rulesPath}/${rule.id}`))).toEqual(rule);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission_rule.created"));
  expect(event?.entityId).toBe(rule.id);
});

test("only one active rule per level and target", async () => {
  const { supplierId } = await bookingWithSupplier(staff);
  await addRule(staff, { level: "supplier", supplierId });
  const again = await send(staff, "POST", rulesPath, ruleBody({ level: "supplier", supplierId }));
  expect(again.status).toBe(409);
  expect((await again.json()).error.code).toBe("RULE_EXISTS");
  await addRule(staff);
  expect((await send(staff, "POST", rulesPath, ruleBody())).status).toBe(409);
});

test("the level needs its target, and an override's supplier must be on the booking", async () => {
  const supplierLevel = await send(staff, "POST", rulesPath, ruleBody({ level: "supplier" }));
  expect(supplierLevel.status).toBe(422);
  expect((await supplierLevel.json()).error.fieldErrors.supplierId).toEqual(["Choose a supplier."]);
  const bookingLevel = await send(staff, "POST", rulesPath, ruleBody({ level: "booking" }));
  expect((await bookingLevel.json()).error.fieldErrors).toMatchObject({
    supplierId: ["Choose a supplier."],
    bookingId: ["Choose a booking."],
  });

  const { booking } = await bookingWithSupplier(staff);
  const elsewhere = await makeSupplier(staff, "Caribe Air", "airline");
  const notOnBooking = await send(
    staff,
    "POST",
    rulesPath,
    ruleBody({ level: "booking", bookingId: booking.id, supplierId: elsewhere }),
  );
  expect(notOnBooking.status).toBe(422);
  expect((await notOnBooking.json()).error.fieldErrors.supplierId).toEqual([
    "This supplier isn't on the booking. Choose one of the booking's suppliers.",
  ]);
  // A default rule ignores a target sent with it.
  expect((await addRule(staff, { supplierId: elsewhere })).supplier).toBeNull();
});

test("rates and amounts are checked, and each type needs its own value", async () => {
  const errorsOf = async (overrides: Record<string, unknown>) =>
    (await (await send(staff, "POST", rulesPath, ruleBody(overrides))).json()).error.fieldErrors;
  expect((await errorsOf({ rateBps: 10001 })).rateBps).toEqual(["Enter a rate from 0% to 100%."]);
  expect((await errorsOf({ rateBps: null })).rateBps).toEqual(["Enter the rate."]);
  expect((await errorsOf({ commissionType: "fixed", fixedMinor: 0 })).fixedMinor).toEqual([
    "Enter an amount from $0.01 to $100,000.00.",
  ]);
  expect((await errorsOf({ hostShareType: "fixed" })).hostShareMinor).toEqual([
    "Enter the host share.",
  ]);
  expect(
    (
      await errorsOf({
        commissionType: "fixed",
        fixedMinor: 60000,
        hostShareType: "fixed",
        hostShareMinor: 70000,
      })
    ).hostShareMinor,
  ).toEqual(["The fixed host share is more than the commission."]);
  // A supplier that pays no commission gets a 0% rule (plan decision 1).
  expect((await addRule(staff, { rateBps: 0 })).terms.rateBps).toBe(0);
});

test("the host agency must be an active supplier in the Host agency category", async () => {
  const cruise = await makeSupplier(staff, "Coral Line Cruises");
  const res = await send(staff, "POST", rulesPath, ruleBody({ hostAgencyId: cruise }));
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.hostAgencyId).toEqual([
    "Choose an active supplier in the Host agency category.",
  ]);
});

test("the applicable rule is the booking override, then the supplier's, then the default", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  const path = `${rulesPath}/applicable?bookingId=${booking.id}&supplierId=${supplierId}`;
  const none = await get(staff, path);
  expect(none.status).toBe(404);
  expect((await none.json()).error).toMatchObject({
    code: "NO_RULE",
    message: "No commission rule applies to this supplier. Add one in Commission rules.",
  });

  const fallback = await addRule(staff);
  expect((await dataOf(await get(staff, path))).id).toBe(fallback.id);
  const own = await addRule(staff, { level: "supplier", supplierId });
  expect((await dataOf(await get(staff, path))).id).toBe(own.id);
  const override = await addRule(staff, { level: "booking", bookingId: booking.id, supplierId });
  expect((await dataOf(await get(staff, path))).id).toBe(override.id);

  // Archiving the override falls back to the supplier's rule.
  expect((await send(staff, "POST", `${rulesPath}/${override.id}/archive`)).status).toBe(204);
  expect((await dataOf(await get(staff, path))).id).toBe(own.id);
});

test("editing a rule checks the version and logs the old and new terms", async () => {
  const rule = await addRule(staff);
  const edit = {
    commissionType: "percentage",
    rateBps: 1100,
    hostShareType: "percentage",
    hostShareBps: 2000,
    version: 1,
  };
  const saved = await dataOf(await send(staff, "PATCH", `${rulesPath}/${rule.id}`, edit));
  expect(saved).toMatchObject({ terms: { rateBps: 1100 }, version: 2 });
  expect((await send(staff, "PATCH", `${rulesPath}/${rule.id}`, edit)).status).toBe(409);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission_rule.updated"));
  expect(event?.metadata).toMatchObject({ from: { rateBps: 1000 }, to: { rateBps: 1100 } });
});

test("an archived rule leaves the list and can't be read or archived again", async () => {
  const rule = await addRule(staff);
  expect((await send(staff, "POST", `${rulesPath}/${rule.id}/archive`)).status).toBe(204);
  expect((await listRules()).data).toHaveLength(0);
  expect((await get(staff, `${rulesPath}/${rule.id}`)).status).toBe(404);
  expect((await send(staff, "POST", `${rulesPath}/${rule.id}/archive`)).status).toBe(404);
  const [row] = await db.select().from(commissionRules).where(eq(commissionRules.id, rule.id));
  expect(row?.archivedAt).not.toBeNull();
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("commission_rule.archived");
});
