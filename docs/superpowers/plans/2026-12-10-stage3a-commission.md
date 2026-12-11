# Stage 3a: Commission Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff set commission rules (A26), record the commission each booking earns from each supplier (A27, and from the A15 panel), mark it received, correct it only through logged adjustments, see it on a dashboard (A25) and on the supplier page (A23), and export it as an Excel-compatible CSV. Clients never see any of it.

**Architecture:** Three new tables (`commission_rules`, `commissions`, `commission_adjustments`) and an `api/src/commission/` module: one pure arithmetic file shared by every route, one queries file that works out each record's current values (original plus its adjustments) in SQL, a rules router, a records router, and separate files for the dashboard summary and the CSV. The web app adds `web/src/features/commission/` with the same arithmetic for live previews, three pages under `/admin/commission`, a panel on A15 and a card on A23. Charts use shadcn's Chart component (recharts).

**Tech Stack:** Bun, Hono, Drizzle ORM, PostgreSQL, Zod 4, React 19, TanStack Router and Query, shadcn/ui on Base UI, recharts 3 (through `shadcn add chart`), Bun test with happy-dom.

**Spec:** `docs/superpowers/specs/2026-12-10-stage3a-commission-design.md`

## Global Constraints

- Money is integer minor units (cents) plus a currency code. Every rule and record is `USD`. Percentages are basis points: an integer where `1250` means 12.50%. No floating point touches a stored amount; `formatMoneyCompact` (display only) is the one place a division by 100 happens.
- Rounding: `amount × bps / 10000` to the nearest cent, halves away from zero (`shareOf` in `math.ts`, the same in API and web).
- Rate: 0% to 100% (0 to 10000 bps). Fixed commission: $0.01 to $100,000.00 (1 to 10,000,000 cents). Host share: 0% to 100%, or a fixed $0.00 to $100,000.00. Eligible base: $0.01 to $1,000,000,000.00 (`MAX_MINOR`).
- A fixed host share can never be more than the gross: refused when a rule or record is created, and capped at the gross after an adjustment (decision 3 below).
- Rule levels: `default`, `supplier`, `booking`. Lookup order: booking override, then supplier, then default. One active rule per level and target.
- One commission record per booking and supplier. Statuses `pending` and `received`. Received date is today or earlier in Nassau.
- Time zone is `America/Nassau`. "Booking date" is the booking's `created_at` as a Nassau calendar date; A25 months and the A25/A27 date filters use it.
- Export: CSV, UTF-8 with a byte order mark, CRLF line ends, every text cell quoted, text cells starting with `=`, `+`, `-`, `@`, tab or carriage return get a leading `'`. At most 10,000 rows, else 422 "Too many rows to export. Narrow the dates."
- Owner and admin only on every commission route; clients get 403. Commission never appears in a client-facing shape.
- TypeScript: `type` only, no `interface`, no `any`. Validate every request body and query with Zod at the boundary.
- Every list, detail and panel handles loading, empty, error and not-found states. Every date input uses the shared `DatePicker`. Double submits on create and adjustment forms are guarded with a ref, not `mutation.isPending` (decision log, 9 Dec).
- Tests that fake a failed load use a 4xx status: the query client retries 5xx and network errors with a delay (decision log, 8 Dec). Every fetch a page makes must have a fake, or it becomes a retried network error.
- The code in this plan follows Biome's style, but line wrapping may differ. If `bun run lint` reports only formatting, run `bunx biome check --write .` and lint again.
- Commands: API tests `bun run --cwd api test`, web tests `bun run --cwd web test`, lint `bun run lint`, typecheck `bun run typecheck`, migration check `bun run --cwd api db:check`. The database must be up (`bun run db:up`). After adding or renaming a route file, run `bun run build:web` so the router plugin regenerates `web/src/routeTree.gen.ts`.
- Work on a feature branch `feat/stage3a-commission`. Commit after each task. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisions this plan makes beyond the spec

Each is recorded in `DECISIONS.local.md` (10 Dec 2026, "Stage 3a plan written") and the spec is updated to match.

1. **A rate of 0% is allowed** (range 0% to 100%). The spec says both "0.01% to 100%" and "A supplier with no commission gets a supplier rule of 0%"; the 0% rule needs the wider range.
2. **Rules are archived with `POST /commission-rules/{id}/archive`, not `PATCH {archived: true}`, and `GET /commission-rules/{id}` is added.** Bookings and suppliers already archive through `POST /:id/archive`; one `PATCH` shape keeps validation errors on their fields. The A26 editor opens from `?rule=<id>`, so it needs the single-rule read.
3. **A fixed host share is capped at the gross after an adjustment: host change = min(fixed share, new gross) − current host share.** The spec's "zero for a fixed host share" would refuse every full reversal of a fixed-host-share record ("host share above the gross"). With the cap, a full reversal ends at zero for gross, host and net, as the spec requires of reversals. **Needs the user's confirmation; see the end of this plan.**
4. **`GET /commissions/summary` takes optional dates.** Without both dates there is no prior period (`previous: null`). A23 asks for one supplier's all-time pending net this way. The summary also returns `recordCount` and `hasAnyRecords`, which A25 needs to tell "nothing recorded yet" from "nothing in these dates".
5. **The A25 comparison reads "+22% vs previous period".** The prior period has the same number of days (spec), which is not "6 months" unless both periods happen to have equal days.
6. **"Pending net commission by supplier" is a list with a bar under each row**, as the design draws it, not a recharts chart: every number stays visible text.
7. **"Mark received" in the record sheet uses `POST /commissions/mark-received` with one record**, so single and bulk share one dialog and one endpoint. `PATCH /commissions/{id}` still accepts `status` and is used for "Undo received" and the expected date.
8. **The supplier filter on A25 and A27 lists the first 100 suppliers by name** (a `ponytail:` comment marks the ceiling).
9. **A27's row selection belongs to the page on screen** and clears when the page or a filter changes.
10. **Export downloads through `fetch` and a blob**, so a refused export (422, expired session) shows a toast instead of saving an error file.
11. **Creating a record on an archived booking answers 409 `BOOKING_ARCHIVED`**, the same as components, passengers and documents.
12. **The expected date in the record sheet saves as soon as a date is picked or cleared.**
13. **Chart colours are four new tokens, `--chart-1` to `--chart-4`** (gold, light gold, dark grey, neutral grey) in `web/src/styles.css`.

## File map

API (`api/`):

- Modify `src/db/schema.ts`: enums `commission_rule_level`, `commission_value_type`, `commission_status`; constants `MAX_BPS`, `MAX_RULE_FIXED_MINOR`; tables `commissionRules`, `commissions`, `commissionAdjustments`.
- Create `drizzle/0009_commission.sql` (generated) and `drizzle/0010_commission_triggers.sql` (custom), with their `drizzle/meta` snapshots.
- Modify `src/dates.ts`: `nassauDateOf`, `addDays`, `daysBetween`.
- Modify `src/bookings/queries.ts`: export `fieldProblem`.
- Create `src/commission/math.ts`: `shareOf`, `commissionAmounts`, `adjustmentAmounts`, `termValue`, `RuleTerms`.
- Create `src/commission/queries.ts`: rule and record selections, DTO mappers, finders, filters, shared checks.
- Create `src/commission/rule-routes.ts`: `/api/v1/commission-rules`.
- Create `src/commission/record-routes.ts`: `/api/v1/commissions`.
- Create `src/commission/summary.ts`: `commissionSummary()`.
- Create `src/commission/export.ts`: `commissionCsv()` and its cell helpers.
- Modify `src/app.ts`: mount both routers.
- Modify `test/setup.ts` (truncate the new tables) and `test/helpers.ts` (`daysFromToday` uses `addDays`).
- Create tests: `test/commission-fixtures.ts`, `test/commission-math.test.ts`, `test/commission-access.test.ts`, `test/commission-rules.test.ts`, `test/commission-records.test.ts`, `test/commission-adjustments.test.ts`, `test/commission-received.test.ts`, `test/commission-summary.test.ts`, `test/commission-export.test.ts`; extend `test/schema.test.ts`.

Web (`web/`):

- Modify `src/lib/money.ts`: `parseMoneyChange`, `formatMoneyCompact`. Modify `src/lib/format.ts`: `sixMonthsStart`.
- Modify `src/lib/api.ts`: `readFile`. Create `src/lib/download.ts`: `saveFile`.
- Modify `src/components/radio-choices.tsx`: optional `disabled` per option.
- Create `src/components/detail-list.tsx` (`DetailSection`, `DetailList`), moved out of `src/features/transport/request-panel.tsx`, which then imports them.
- Modify `src/features/bookings/queries.ts`: `bookingOptionsQuery`, `BookingOption`.
- Create `src/features/commission/`: `math.ts`, `queries.ts`, `labels.tsx`, `amount-figures.tsx`, `filters.tsx`, `rule-terms-fields.tsx`, `booking-supplier-fields.tsx`, `rule-editor.tsx`, `add-rule-dialog.tsx`, `add-commission-dialog.tsx`, `export-button.tsx`, `record-sheet.tsx`, `mark-received-dialog.tsx`, `adjustment-dialog.tsx`, `commission-panel.tsx`, `supplier-commission-card.tsx`, `dashboard-charts.tsx`, `commission-nav.tsx`.
- Create routes `src/routes/admin/_staff/commission/rules.tsx` (A26), `records.tsx` (A27), `index.tsx` (A25).
- Modify `src/routes/admin/_staff/bookings/$bookingId/index.tsx` (A15 panel), `src/routes/admin/_staff/suppliers/$supplierId.tsx` (A23 card), `src/components/admin-shell.tsx` (sidebar), `src/styles.css` (chart tokens).
- Create `src/components/ui/chart.tsx` with `bunx shadcn@latest add chart` (adds `recharts` to `web/package.json`).
- `src/routeTree.gen.ts` regenerates; commit it.
- Create tests: `test/commission-math.test.ts`, `test/commission-rules.test.tsx`, `test/commission-records.test.tsx`, `test/commission-record-sheet.test.tsx`, `test/commission-panel.test.tsx`, `test/commission-dashboard.test.tsx`; add fixtures to `test/fixtures.ts`; add commission fakes to the existing A15 and A23 tests; extend `test/money.test.ts`; `test/app.tsx`'s `pickDate` waits for its own calendar to close.

Docs: `docs/ROADMAP.md` (Stage 3 commission checkboxes), `DECISIONS.local.md`, the spec.

---

### Task 1: Commission tables and database rules

**Files:**
- Modify: `api/src/db/schema.ts` (import `uniqueIndex`; append after `transportLegs`)
- Create: `api/drizzle/0009_commission.sql` (generated), `api/drizzle/0010_commission_triggers.sql` (custom)
- Modify: `api/test/setup.ts`
- Test: `api/test/schema.test.ts`

**Interfaces:**
- Produces: tables `commissionRules`, `commissions`, `commissionAdjustments`; enums `commissionRuleLevel`, `commissionValueType`, `commissionStatus`; types `CommissionRuleLevel`, `CommissionValueType`; constants `MAX_BPS = 10_000`, `MAX_RULE_FIXED_MINOR = 10_000_000`. Constraint names used by tests: `commission_rules_one_default`, `commission_rules_one_per_supplier`, `commission_rules_one_per_booking_supplier`, `commission_rules_level_target`, `commission_rules_commission_value`, `commission_rules_host_share_value`, `commissions_booking_supplier`, `commissions_net_matches`, `commissions_received_on`, `commission_adjustments_net_matches`, `commission_adjustments_gross_not_zero`. Trigger message for snapshot changes contains `add an adjustment`; append-only tables answer `append-only`.

- [ ] **Step 1: Create the feature branch**

```bash
git switch -c feat/stage3a-commission
```

- [ ] **Step 2: Write the failing schema tests**

In `api/test/schema.test.ts`, add `commissionAdjustments, commissionRules, commissions, suppliers` to the import from `../src/db/schema`, then append:

```ts
async function seedCommission() {
  const { staff, booking } = await seedBooking();
  const [supplier] = await db
    .insert(suppliers)
    .values({ name: "Coral Line Cruises", category: "cruise_line" })
    .returning();
  if (!supplier) throw new Error("supplier insert returned nothing");
  const [rule] = await db
    .insert(commissionRules)
    .values({
      level: "default",
      commissionType: "percentage",
      rateBps: 1200,
      hostShareType: "percentage",
      hostShareBps: 2000,
      currency: "USD",
      createdBy: staff.id,
    })
    .returning();
  if (!rule) throw new Error("rule insert returned nothing");
  const record = {
    bookingId: booking.id,
    supplierId: supplier.id,
    ruleId: rule.id,
    commissionType: "percentage" as const,
    rateBps: 1200,
    hostShareType: "percentage" as const,
    hostShareBps: 2000,
    baseMinor: 598000,
    grossMinor: 71760,
    hostMinor: 14352,
    netMinor: 57408,
    currency: "USD",
    createdBy: staff.id,
  };
  return { staff, booking, supplier, rule, record };
}

test("only one default commission rule is active at a time", async () => {
  const { staff, rule } = await seedCommission();
  const second = {
    level: "default" as const,
    commissionType: "percentage" as const,
    rateBps: 1000,
    hostShareType: "percentage" as const,
    hostShareBps: 0,
    currency: "USD",
    createdBy: staff.id,
  };
  await expect(db.insert(commissionRules).values(second).execute()).rejects.toMatchObject(
    rejectedBy(/commission_rules_one_default/),
  );
  await db
    .update(commissionRules)
    .set({ archivedAt: new Date() })
    .where(eq(commissionRules.id, rule.id));
  await db.insert(commissionRules).values(second);
});

test("a rule's level matches its target, and each type has only its own value", async () => {
  const { staff } = await seedCommission();
  const base = {
    commissionType: "percentage" as const,
    rateBps: 1000,
    hostShareType: "percentage" as const,
    hostShareBps: 0,
    currency: "USD",
    createdBy: staff.id,
  };
  await expect(
    db
      .insert(commissionRules)
      .values({ ...base, level: "supplier" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_rules_level_target/));
  await expect(
    db
      .insert(commissionRules)
      .values({ ...base, level: "default", rateBps: null })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_rules_commission_value/));
  await expect(
    db
      .insert(commissionRules)
      .values({ ...base, level: "default", fixedMinor: 60000 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_rules_commission_value/));
  await expect(
    db
      .insert(commissionRules)
      .values({ ...base, level: "default", hostShareBps: 10001 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_rules_host_share_value/));
});

test("one commission record per booking and supplier, and net is gross minus host", async () => {
  const { record } = await seedCommission();
  await db.insert(commissions).values(record);
  await expect(db.insert(commissions).values(record).execute()).rejects.toMatchObject(
    rejectedBy(/commissions_booking_supplier/),
  );
  await db.delete(commissions);
  await expect(
    db
      .insert(commissions)
      .values({ ...record, netMinor: 57000 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commissions_net_matches/));
});

test("a received record has a received date, and a pending one has none", async () => {
  const { record } = await seedCommission();
  await expect(
    db
      .insert(commissions)
      .values({ ...record, status: "received" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commissions_received_on/));
  await expect(
    db
      .insert(commissions)
      .values({ ...record, receivedOn: "2026-12-01" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commissions_received_on/));
});

test("a record's rule copy and amounts can't change, but its status can", async () => {
  const { record } = await seedCommission();
  const [row] = await db.insert(commissions).values(record).returning();
  if (!row) throw new Error("insert returned nothing");
  await expect(
    db
      .update(commissions)
      .set({ grossMinor: 80000, netMinor: 65648 })
      .where(eq(commissions.id, row.id))
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/add an adjustment/));
  await expect(
    db.update(commissions).set({ rateBps: 1300 }).where(eq(commissions.id, row.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/add an adjustment/));
  await db
    .update(commissions)
    .set({ status: "received", receivedOn: "2026-12-01", version: 2 })
    .where(eq(commissions.id, row.id));
});

test("commission adjustments are append-only and must add up", async () => {
  const { record, staff } = await seedCommission();
  const [row] = await db.insert(commissions).values(record).returning();
  if (!row) throw new Error("insert returned nothing");
  const adjustment = {
    commissionId: row.id,
    grossDeltaMinor: -5000,
    hostDeltaMinor: -1000,
    netDeltaMinor: -4000,
    currency: "USD",
    reason: "Supplier promotion reduced commission",
    actorUserId: staff.id,
  };
  const [saved] = await db.insert(commissionAdjustments).values(adjustment).returning();
  if (!saved) throw new Error("insert returned nothing");
  await expect(
    db
      .update(commissionAdjustments)
      .set({ reason: "changed" })
      .where(eq(commissionAdjustments.id, saved.id))
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db.delete(commissionAdjustments).where(eq(commissionAdjustments.id, saved.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db
      .insert(commissionAdjustments)
      .values({ ...adjustment, netDeltaMinor: -3000 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_adjustments_net_matches/));
  await expect(
    db
      .insert(commissionAdjustments)
      .values({ ...adjustment, grossDeltaMinor: 0, hostDeltaMinor: 0, netDeltaMinor: 0 })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/commission_adjustments_gross_not_zero/));
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `bun run --cwd api test test/schema.test.ts`
Expected: FAIL with `SyntaxError: Export named 'commissionAdjustments' not found` (the new tables are not in the schema yet).

- [ ] **Step 4: Add the tables to the schema**

In `api/src/db/schema.ts`, add `uniqueIndex` to the `drizzle-orm/pg-core` import list (alphabetical, after `unique`). Append at the end of the file:

```ts
// Commission (Stage 3a). Percentages are basis points: an integer where 1250 means 12.50%,
// so no floating point touches a rate.
export const MAX_BPS = 10_000;
// $100,000.00. The largest fixed commission or fixed host share a rule takes.
export const MAX_RULE_FIXED_MINOR = 10_000_000;

export const commissionRuleLevel = pgEnum("commission_rule_level", [
  "default",
  "supplier",
  "booking",
]);
export type CommissionRuleLevel = (typeof commissionRuleLevel.enumValues)[number];
// How a commission, or a host share, is worked out.
export const commissionValueType = pgEnum("commission_value_type", ["percentage", "fixed"]);
export type CommissionValueType = (typeof commissionValueType.enumValues)[number];
export const commissionStatus = pgEnum("commission_status", ["pending", "received"]);

// The value column for the chosen type is set and in range, and the other one is empty.
// A check that comes out NULL passes, so every comparison is guarded with IS NOT NULL.
const valueForType = (
  type: AnyPgColumn,
  bps: AnyPgColumn,
  minor: AnyPgColumn,
  minMinor: number,
) =>
  sql`CASE WHEN ${type} = 'percentage' THEN ${bps} IS NOT NULL AND ${bps} BETWEEN 0 AND ${sql.raw(String(MAX_BPS))} AND ${minor} IS NULL ELSE ${minor} IS NOT NULL AND ${minor} BETWEEN ${sql.raw(String(minMinor))} AND ${sql.raw(String(MAX_RULE_FIXED_MINOR))} AND ${bps} IS NULL END`;

// A26 rules. Never deleted: records point at them. Archived rules stop applying.
export const commissionRules = pgTable(
  "commission_rules",
  {
    id: id(),
    level: commissionRuleLevel().notNull(),
    // Set for supplier rules and booking overrides.
    supplierId: uuid().references(() => suppliers.id),
    // Set only for booking overrides.
    bookingId: uuid().references(() => bookings.id),
    commissionType: commissionValueType().notNull(),
    rateBps: integer(),
    fixedMinor: minor(),
    hostShareType: commissionValueType().notNull(),
    hostShareBps: integer(),
    hostShareMinor: minor(),
    // Who the host share goes to: a supplier in the host_agency category.
    hostAgencyId: uuid().references(() => suppliers.id),
    currency: char({ length: 3 }).notNull(),
    archivedAt: timestamp({ withTimezone: true }),
    archivedBy: uuid().references(() => users.id),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check(
      "commission_rules_level_target",
      sql`CASE ${t.level} WHEN 'default' THEN ${t.supplierId} IS NULL AND ${t.bookingId} IS NULL WHEN 'supplier' THEN ${t.supplierId} IS NOT NULL AND ${t.bookingId} IS NULL ELSE ${t.supplierId} IS NOT NULL AND ${t.bookingId} IS NOT NULL END`,
    ),
    check(
      "commission_rules_commission_value",
      valueForType(t.commissionType, t.rateBps, t.fixedMinor, 1),
    ),
    check(
      "commission_rules_host_share_value",
      valueForType(t.hostShareType, t.hostShareBps, t.hostShareMinor, 0),
    ),
    // One active rule per level and target (spec, "Rules").
    uniqueIndex("commission_rules_one_default")
      .on(t.level)
      .where(sql`${t.level} = 'default' AND ${t.archivedAt} IS NULL`),
    uniqueIndex("commission_rules_one_per_supplier")
      .on(t.supplierId)
      .where(sql`${t.level} = 'supplier' AND ${t.archivedAt} IS NULL`),
    uniqueIndex("commission_rules_one_per_booking_supplier")
      .on(t.bookingId, t.supplierId)
      .where(sql`${t.level} = 'booking' AND ${t.archivedAt} IS NULL`),
  ],
);

// A27 records: one per booking and supplier. The rule's terms are copied here when the record
// is created, and a trigger (migration 0010) keeps the copy and the amounts from changing.
// Corrections are commission_adjustments; current values are the original plus those.
export const commissions = pgTable(
  "commissions",
  {
    id: id(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id),
    ruleId: uuid()
      .notNull()
      .references(() => commissionRules.id),
    commissionType: commissionValueType().notNull(),
    rateBps: integer(),
    fixedMinor: minor(),
    hostShareType: commissionValueType().notNull(),
    hostShareBps: integer(),
    hostShareMinor: minor(),
    hostAgencyId: uuid().references(() => suppliers.id),
    // The eligible base staff typed: usually the fare without taxes and port fees.
    baseMinor: minor().notNull(),
    grossMinor: minor().notNull(),
    hostMinor: minor().notNull(),
    netMinor: minor().notNull(),
    currency: char({ length: 3 }).notNull(),
    status: commissionStatus().notNull().default("pending"),
    expectedOn: calendarDate(),
    receivedOn: calendarDate(),
    // The supplier's remittance number or similar. Received status is recorded by hand.
    paymentReference: text(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    unique("commissions_booking_supplier").on(t.bookingId, t.supplierId),
    check("commissions_net_matches", sql`${t.netMinor} = ${t.grossMinor} - ${t.hostMinor}`),
    check(
      "commissions_amounts_range",
      sql`${minorInRange(t.baseMinor)} AND ${minorInRange(t.grossMinor)} AND ${t.hostMinor} BETWEEN 0 AND ${t.grossMinor}`,
    ),
    check(
      "commissions_received_on",
      sql`(${t.status} = 'received') = (${t.receivedOn} IS NOT NULL)`,
    ),
    check(
      "commissions_commission_value",
      valueForType(t.commissionType, t.rateBps, t.fixedMinor, 1),
    ),
    check(
      "commissions_host_share_value",
      valueForType(t.hostShareType, t.hostShareBps, t.hostShareMinor, 0),
    ),
    index().on(t.supplierId),
    index().on(t.status),
  ],
);

// Append-only. A trigger (migration 0010) rejects UPDATE and DELETE.
export const commissionAdjustments = pgTable(
  "commission_adjustments",
  {
    id: id(),
    commissionId: uuid()
      .notNull()
      .references(() => commissions.id),
    grossDeltaMinor: minor().notNull(),
    hostDeltaMinor: minor().notNull(),
    netDeltaMinor: minor().notNull(),
    currency: char({ length: 3 }).notNull(),
    reason: text().notNull(),
    actorUserId: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "commission_adjustments_net_matches",
      sql`${t.netDeltaMinor} = ${t.grossDeltaMinor} - ${t.hostDeltaMinor}`,
    ),
    check("commission_adjustments_gross_not_zero", sql`${t.grossDeltaMinor} <> 0`),
    index().on(t.commissionId),
  ],
);
```

- [ ] **Step 5: Generate the table migration and check its order**

Run: `bun run --cwd api db:generate --name commission`
Expected: `api/drizzle/0009_commission.sql` and `api/drizzle/meta/0009_snapshot.json` are created. Open the SQL: the three `CREATE TYPE` statements come first, `CREATE TABLE "commission_rules"` comes before `"commissions"`, and the three `CREATE UNIQUE INDEX ... WHERE` statements carry their `WHERE` clauses. drizzle-kit writes foreign keys as separate `ALTER TABLE` statements after the tables, so table order does not break them.

- [ ] **Step 6: Write the trigger migration**

Run: `bun run --cwd api db:generate --custom --name commission_triggers`
It creates an empty `api/drizzle/0010_commission_triggers.sql`. Replace its content with:

```sql
-- A record's copy of its rule and its amounts never change after it is created (Handover §4:
-- "Snapshot rule/base/currency at record creation; changes use adjustments").
CREATE FUNCTION reject_commission_snapshot_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.booking_id, NEW.supplier_id, NEW.rule_id, NEW.commission_type, NEW.rate_bps,
      NEW.fixed_minor, NEW.host_share_type, NEW.host_share_bps, NEW.host_share_minor,
      NEW.host_agency_id, NEW.base_minor, NEW.gross_minor, NEW.host_minor, NEW.net_minor,
      NEW.currency, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM
     (OLD.booking_id, OLD.supplier_id, OLD.rule_id, OLD.commission_type, OLD.rate_bps,
      OLD.fixed_minor, OLD.host_share_type, OLD.host_share_bps, OLD.host_share_minor,
      OLD.host_agency_id, OLD.base_minor, OLD.gross_minor, OLD.host_minor, OLD.net_minor,
      OLD.currency, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'A commission record''s rule and amounts can''t change: add an adjustment';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER commissions_snapshot_fixed
  BEFORE UPDATE ON commissions
  FOR EACH ROW EXECUTE FUNCTION reject_commission_snapshot_change();
--> statement-breakpoint
CREATE TRIGGER commission_adjustments_append_only
  BEFORE UPDATE OR DELETE ON commission_adjustments
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

`reject_change()` already exists (migration 0001).

- [ ] **Step 7: Clear the new tables between tests**

In `api/test/setup.ts`, start the `TRUNCATE` list with the three new tables:

```ts
    sql`TRUNCATE commission_adjustments, commissions, commission_rules, transport_legs, transport_quotes, transport_requests, documents, passengers, booking_components, booking_adjustments, bookings, suppliers, audit_events, invitations, clients, verifications, accounts, sessions, users CASCADE`,
```

- [ ] **Step 8: Run the tests and the migration check**

Run: `bun run --cwd api test test/schema.test.ts && bun run --cwd api db:check`
Expected: all schema tests PASS (the test setup applies both migrations); `db:check` prints "Everything's fine".

Note on `db.delete(commissions)` in the third test: there is no delete trigger on `commissions` (the app has no delete route; the spec only protects the snapshot), so the test can clear the row it inserted.

- [ ] **Step 9: Commit**

```bash
git add api/src/db/schema.ts api/drizzle api/test/setup.ts api/test/schema.test.ts
git commit -m "feat(api): add commission rule, record and adjustment tables

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Commission arithmetic and calendar helpers

**Files:**
- Create: `api/src/commission/math.ts`
- Modify: `api/src/dates.ts`, `api/test/helpers.ts`
- Test: `api/test/commission-math.test.ts`

**Interfaces:**
- Consumes: `CommissionValueType` (Task 1).
- Produces:
  - `type RuleTerms = { commissionType: CommissionValueType; rateBps: number | null; fixedMinor: number | null; hostShareType: CommissionValueType; hostShareBps: number | null; hostShareMinor: number | null }`
  - `type CommissionAmounts = { grossMinor: number; hostMinor: number; netMinor: number }`
  - `shareOf(amountMinor: number, bps: number): number`
  - `termValue(column: number | null, name: string): number`
  - `commissionAmounts(baseMinor: number, terms: RuleTerms): CommissionAmounts`
  - `adjustmentAmounts(grossDeltaMinor: number, terms: RuleTerms, current: { grossMinor: number; hostMinor: number }): CommissionAmounts`
  - `dates.ts`: `nassauDateOf(moment: Date): string`, `addDays(date: string, days: number): string`, `daysBetween(from: string, to: string): number`

- [ ] **Step 1: Write the failing tests**

Create `api/test/commission-math.test.ts`:

```ts
import { expect, test } from "bun:test";
import {
  adjustmentAmounts,
  commissionAmounts,
  type RuleTerms,
  shareOf,
} from "../src/commission/math";
import { addDays, daysBetween, nassauDateOf } from "../src/dates";

const percent = (rateBps: number, hostShareBps: number): RuleTerms => ({
  commissionType: "percentage",
  rateBps,
  fixedMinor: null,
  hostShareType: "percentage",
  hostShareBps,
  hostShareMinor: null,
});

// The spec's examples table (spec, "Arithmetic").
test.each([
  ["design p.36", 598000, percent(1200, 2000), [71760, 14352, 57408]],
  ["Handover §4", 500000, percent(1000, 2000), [50000, 10000, 40000]],
  [
    "fixed $600 (data.js line 118)",
    745000,
    { ...percent(1000, 2000), commissionType: "fixed", rateBps: null, fixedMinor: 60000 },
    [60000, 12000, 48000],
  ],
  [
    "fixed host share",
    598000,
    { ...percent(1200, 0), hostShareType: "fixed", hostShareBps: null, hostShareMinor: 10000 },
    [71760, 10000, 61760],
  ],
  ["half a cent rounds up", 5, percent(1000, 2000), [1, 0, 1]],
] as const)("%s", (_, base, terms, [gross, host, net]) => {
  expect(commissionAmounts(base, terms)).toEqual({
    grossMinor: gross,
    hostMinor: host,
    netMinor: net,
  });
});

test("halves round away from zero in both directions, never to -0", () => {
  expect(shareOf(5, 1000)).toBe(1);
  expect(shareOf(-5, 1000)).toBe(-1);
  expect(shareOf(4, 1000)).toBe(0);
  expect(Object.is(shareOf(-4, 1000), 0)).toBe(true);
  expect(shareOf(-71760, 2000)).toBe(-14352);
});

test("the largest base at 100% stays exact", () => {
  expect(shareOf(100_000_000_000, 10_000)).toBe(100_000_000_000);
});

test("a full reversal ends at zero for gross, host and net", () => {
  // 5 cents at 10% is 0.5 cents, rounded up to 1; the 50% host share of 1 is 0.5, also 1.
  const original = commissionAmounts(5, percent(1000, 5000));
  expect(original).toEqual({ grossMinor: 1, hostMinor: 1, netMinor: 0 });
  const reversal = adjustmentAmounts(-original.grossMinor, percent(1000, 5000), original);
  expect(original.grossMinor + reversal.grossMinor).toBe(0);
  expect(original.hostMinor + reversal.hostMinor).toBe(0);
  expect(original.netMinor + reversal.netMinor).toBe(0);
});

test("a fixed host share stays fixed, but never above the gross", () => {
  const terms: RuleTerms = {
    ...percent(1200, 0),
    hostShareType: "fixed",
    hostShareBps: null,
    hostShareMinor: 10000,
  };
  const current = { grossMinor: 71760, hostMinor: 10000 };
  expect(adjustmentAmounts(5000, terms, current)).toEqual({
    grossMinor: 5000,
    hostMinor: 0,
    netMinor: 5000,
  });
  expect(adjustmentAmounts(-65000, terms, current)).toEqual({
    grossMinor: -65000,
    hostMinor: -3240,
    netMinor: -61760,
  });
  expect(adjustmentAmounts(-71760, terms, current)).toEqual({
    grossMinor: -71760,
    hostMinor: -10000,
    netMinor: -61760,
  });
});

test("a percentage host share follows the gross change", () => {
  expect(adjustmentAmounts(-5000, percent(1200, 2000), { grossMinor: 71760, hostMinor: 14352 }))
    .toEqual({ grossMinor: -5000, hostMinor: -1000, netMinor: -4000 });
});

test("calendar helpers count whole Nassau days", () => {
  expect(addDays("2026-06-01", -61)).toBe("2026-04-01");
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  expect(daysBetween("2026-06-01", "2026-07-31")).toBe(60);
  // 03:30 UTC on 1 July is 23:30 on 30 June in Nassau (UTC-4 in summer).
  expect(nassauDateOf(new Date("2026-07-01T03:30:00Z"))).toBe("2026-06-30");
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd api test test/commission-math.test.ts`
Expected: FAIL with "Cannot find module '../src/commission/math'".

- [ ] **Step 3: Write the arithmetic**

Create `api/src/commission/math.ts`:

```ts
import type { CommissionValueType } from "../db/schema";

// Basis points: 10000 means 100%.
const BPS_PER_WHOLE = 10_000;

// What a rule says, and what a record copies from it. For each type only its own value is set.
export type RuleTerms = {
  commissionType: CommissionValueType;
  rateBps: number | null;
  fixedMinor: number | null;
  hostShareType: CommissionValueType;
  hostShareBps: number | null;
  hostShareMinor: number | null;
};

export type CommissionAmounts = { grossMinor: number; hostMinor: number; netMinor: number };

// amount × bps / 10000, to the nearest cent, halves away from zero. Rounding away from zero
// makes the share of a negative amount exactly the negative of the positive one, so a full
// reversal ends at zero. amount × bps stays below 10^15, inside JavaScript's exact integers.
export function shareOf(amountMinor: number, bps: number) {
  const rounded = Math.round(Math.abs(amountMinor * bps) / BPS_PER_WHOLE);
  // "0 - rounded" rather than "-rounded", which gives -0 for a zero share.
  return amountMinor < 0 ? 0 - rounded : rounded;
}

// The database checks guarantee the value column of each type is set.
export function termValue(column: number | null, name: string) {
  if (column === null) throw new Error(`Commission terms are missing ${name}`);
  return column;
}

// Handover §4: "Gross = eligible base × rate or fixed amount; host share = gross × agreed share
// rate or recorded fixed share; net = gross − host share."
export function commissionAmounts(baseMinor: number, terms: RuleTerms): CommissionAmounts {
  const grossMinor =
    terms.commissionType === "percentage"
      ? shareOf(baseMinor, termValue(terms.rateBps, "rateBps"))
      : termValue(terms.fixedMinor, "fixedMinor");
  const hostMinor =
    terms.hostShareType === "percentage"
      ? shareOf(grossMinor, termValue(terms.hostShareBps, "hostShareBps"))
      : termValue(terms.hostShareMinor, "hostShareMinor");
  return { grossMinor, hostMinor, netMinor: grossMinor - hostMinor };
}

// The host share and net change that go with a gross change, following the record's copy of
// the rule. A percentage host share moves with the gross. A fixed host share stays fixed but
// never above the gross, so a full reversal ends at zero (plan decision 3).
export function adjustmentAmounts(
  grossDeltaMinor: number,
  terms: RuleTerms,
  current: { grossMinor: number; hostMinor: number },
): CommissionAmounts {
  const hostMinor =
    terms.hostShareType === "percentage"
      ? shareOf(grossDeltaMinor, termValue(terms.hostShareBps, "hostShareBps"))
      : Math.min(
          termValue(terms.hostShareMinor, "hostShareMinor"),
          Math.max(0, current.grossMinor + grossDeltaMinor),
        ) - current.hostMinor;
  return { grossMinor: grossDeltaMinor, hostMinor, netMinor: grossDeltaMinor - hostMinor };
}
```

- [ ] **Step 4: Add the calendar helpers**

Replace `api/src/dates.ts` with:

```ts
// The agency's time zone (Handover §4: "Use agreed timezone"). Dates people type are Nassau dates.
export const AGENCY_TIME_ZONE = "America/Nassau";

// en-CA formats dates as YYYY-MM-DD.
const nassauDate = new Intl.DateTimeFormat("en-CA", { timeZone: AGENCY_TIME_ZONE });

// The Nassau calendar date of a moment, like "2026-12-09".
export const nassauDateOf = (moment: Date) => nassauDate.format(moment);

// Today's date in Nassau, like "2026-12-09".
export const todayInNassau = (now = new Date()) => nassauDateOf(now);

// Calendar dates have no time zone; count them in UTC so no day is lost to a clock change.
const utcDay = (date: string) => new Date(`${date}T00:00:00Z`);
const DAY_MS = 86_400_000;

// The calendar date `days` after `date`: "2026-12-31" plus 1 is "2027-01-01". Negative goes back.
export function addDays(date: string, days: number) {
  const day = utcDay(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

// Whole days from `from` to `to`: 0 for the same day.
export const daysBetween = (from: string, to: string) =>
  Math.round((utcDay(to).getTime() - utcDay(from).getTime()) / DAY_MS);
```

In `api/test/helpers.ts`, replace the body of `daysFromToday` so the tests use the same helper, and import `addDays` next to `todayInNassau`:

```ts
import { addDays, todayInNassau } from "../src/dates";
```

```ts
// A Nassau calendar date `days` after today, like "2026-12-12".
export const daysFromToday = (days: number) => addDays(todayInNassau(), days);
```

- [ ] **Step 5: Run the tests**

Run: `bun run --cwd api test test/commission-math.test.ts && bun run --cwd api test`
Expected: the math tests PASS, and the full API suite still passes (`daysFromToday` callers are unchanged).

- [ ] **Step 6: Commit**

```bash
git add api/src/commission/math.ts api/src/dates.ts api/test/helpers.ts api/test/commission-math.test.ts
git commit -m "feat(api): add commission arithmetic with halves-away-from-zero rounding

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Commission rules API (for A26 and A23)

**Files:**
- Modify: `api/src/bookings/queries.ts` (export `fieldProblem`)
- Create: `api/src/commission/queries.ts`, `api/src/commission/rule-routes.ts`
- Modify: `api/src/app.ts`
- Create tests: `api/test/commission-fixtures.ts`, `api/test/commission-rules.test.ts`, `api/test/commission-access.test.ts`

**Interfaces:**
- Consumes: Task 1 tables and constants; `RuleTerms` (Task 2); `bookingArchived`, `optionalText` from `bookings/queries.ts`; `requireActiveSupplier` from `suppliers/queries.ts`.
- Produces (in `commission/queries.ts`):
  - `hostAgencies` (alias of `suppliers`), `termsOf(row: RuleTerms): RuleTerms`, `named(id, name)`
  - `selectRules(handle?)`, `toRuleDto(row)`, `findRule(id, handle?)`, `findApplicableRule(handle, bookingId, supplierId)`
  - `noRuleApplies(status: 404 | 422)`, `requireOpenBooking(tx, bookingId)`, `requireSupplierOnBooking(tx, bookingId, supplierId)`
- Produces routes under `/api/v1/commission-rules`:
  - `GET /` (`page`, `limit`, `level`, `supplierId`, `bookingId`) → `{ data: RuleDto[], meta }`
  - `GET /applicable?bookingId&supplierId` → `{ data: RuleDto }` or 404 `NO_RULE`
  - `GET /:id` → `{ data: RuleDto }`
  - `POST /` → 201 `{ data: RuleDto }`; 409 `RULE_EXISTS`
  - `PATCH /:id` (terms + `version`) → `{ data: RuleDto }`
  - `POST /:id/archive` → 204
  - `RuleDto = { id, level, supplier: { id, name } | null, booking: { id, reference } | null, terms: RuleTerms, hostAgency: { id, name } | null, currency, updatedAt, version }`
- Produces test helpers (in `commission-fixtures.ts`): `Staff`, `signInStaff()`, `get(staff, path)`, `send(staff, method, path, body?)`, `dataOf(res, status = 200)`, `makeBooking(staff, { clientName?, type? })`, `makeSupplier(staff, name, category?)`, `addComponent(staff, bookingId, supplierId)`, `bookingWithSupplier(staff, { supplierName?, clientName?, type? })`, `ruleBody(overrides?)`, `addRule(staff, overrides?)`, `addRecord(staff, body)`.

- [ ] **Step 1: Write the test helpers**

Create `api/test/commission-fixtures.ts`:

```ts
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
```

- [ ] **Step 2: Write the failing rule tests**

Create `api/test/commission-rules.test.ts`:

```ts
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
  expect(data.map((r) => [r.level, r.supplier?.name ?? null, r.booking?.reference ?? null])).toEqual(
    [
      ["default", null, null],
      ["supplier", "Azure Bay Resort", null],
      ["supplier", "Coral Line Cruises", null],
      ["booking", "Azure Bay Resort", booking.reference],
    ],
  );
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
```

Create `api/test/commission-access.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { api, json, makeUser, signIn } from "./helpers";

// Any id will do: the role check runs before anything is looked up.
const id = "00000000-0000-4000-8000-000000000000";

// Every commission route (spec, "Access"). Each task that adds routes adds them here.
const routes: [string, string][] = [
  ["GET", "/api/v1/commission-rules"],
  ["GET", `/api/v1/commission-rules/applicable?bookingId=${id}&supplierId=${id}`],
  ["GET", `/api/v1/commission-rules/${id}`],
  ["POST", "/api/v1/commission-rules"],
  ["PATCH", `/api/v1/commission-rules/${id}`],
  ["POST", `/api/v1/commission-rules/${id}/archive`],
];

let clientCookie = "";
beforeEach(async () => {
  const client = await makeUser("client");
  clientCookie = await signIn(client.email, client.password);
});

test.each(routes)("%s %s is for staff only", async (method, path) => {
  const call = (cookie?: string) =>
    method === "GET"
      ? api(path, cookie ? { headers: { cookie } } : {})
      : json(method, path, {}, cookie);
  expect((await call()).status).toBe(401);
  expect((await call(clientCookie)).status).toBe(403);
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `bun run --cwd api test test/commission-rules.test.ts test/commission-access.test.ts`
Expected: FAIL. Every request answers 404 "That address does not exist." because the router is not mounted.

- [ ] **Step 4: Export `fieldProblem`**

In `api/src/bookings/queries.ts`, change `const fieldProblem = ` to `export const fieldProblem = `. Add this comment above it:

```ts
// A 422 for one form field. Commission routes use it too.
```

- [ ] **Step 5: Write the shared commission queries (rule part)**

Create `api/src/commission/queries.ts`:

```ts
import { and, desc, eq, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { bookingArchived, fieldProblem } from "../bookings/queries";
import { db, type Tx } from "../db/client";
import { bookingComponents, bookings, commissionRules, suppliers } from "../db/schema";
import { AppError, notFound } from "../http/errors";
import type { RuleTerms } from "./math";

type Handle = Tx | typeof db;

// The host agency a rule or record names: a second join on suppliers.
export const hostAgencies = alias(suppliers, "host_agencies");

// The terms of a rule row or a record row. Records copy them into columns of the same names.
export const termsOf = (row: RuleTerms): RuleTerms => ({
  commissionType: row.commissionType,
  rateBps: row.rateBps,
  fixedMinor: row.fixedMinor,
  hostShareType: row.hostShareType,
  hostShareBps: row.hostShareBps,
  hostShareMinor: row.hostShareMinor,
});

// { id, name } for an optional link to another record, or null when there is none.
export const named = (id: string | null, name: string | null) => (id && name ? { id, name } : null);

const ruleSelection = {
  rule: commissionRules,
  supplierName: suppliers.name,
  bookingReference: bookings.reference,
  hostAgencyName: hostAgencies.name,
};

type RuleRow = {
  rule: typeof commissionRules.$inferSelect;
  supplierName: string | null;
  bookingReference: string | null;
  hostAgencyName: string | null;
};

export const selectRules = (handle: Handle = db) =>
  handle
    .select(ruleSelection)
    .from(commissionRules)
    .leftJoin(suppliers, eq(suppliers.id, commissionRules.supplierId))
    .leftJoin(bookings, eq(bookings.id, commissionRules.bookingId))
    .leftJoin(hostAgencies, eq(hostAgencies.id, commissionRules.hostAgencyId))
    .$dynamic();

export function toRuleDto({ rule, supplierName, bookingReference, hostAgencyName }: RuleRow) {
  return {
    id: rule.id,
    level: rule.level,
    supplier: named(rule.supplierId, supplierName),
    booking:
      rule.bookingId && bookingReference ? { id: rule.bookingId, reference: bookingReference } : null,
    terms: termsOf(rule),
    hostAgency: named(rule.hostAgencyId, hostAgencyName),
    currency: rule.currency,
    updatedAt: rule.updatedAt,
    version: rule.version,
  };
}

// Active rules only: to staff, an archived rule no longer exists.
export async function findRule(id: string, handle: Handle = db) {
  const [row] = await selectRules(handle).where(
    and(eq(commissionRules.id, id), isNull(commissionRules.archivedAt)),
  );
  if (!row) throw notFound();
  return row;
}

// The rule a new record uses: the booking override, else the supplier's rule, else the default.
// The level enum is declared default, supplier, booking, so descending order puts the most
// specific first.
export async function findApplicableRule(handle: Handle, bookingId: string, supplierId: string) {
  const [row] = await selectRules(handle)
    .where(
      and(
        isNull(commissionRules.archivedAt),
        or(
          eq(commissionRules.level, "default"),
          and(eq(commissionRules.level, "supplier"), eq(commissionRules.supplierId, supplierId)),
          and(
            eq(commissionRules.level, "booking"),
            eq(commissionRules.bookingId, bookingId),
            eq(commissionRules.supplierId, supplierId),
          ),
        ),
      ),
    )
    .orderBy(desc(commissionRules.level))
    .limit(1);
  return row;
}

export const noRuleApplies = (status: 404 | 422) =>
  new AppError(
    status,
    "NO_RULE",
    "No commission rule applies to this supplier. Add one in Commission rules.",
  );

// The booking comes from a form field, so a missing one is a field problem. An archived one is
// closed to changes, as it is for components and passengers.
export async function requireOpenBooking(tx: Tx, bookingId: string) {
  const [row] = await tx
    .select({ archivedAt: bookings.archivedAt })
    .from(bookings)
    .where(eq(bookings.id, bookingId));
  if (!row) throw fieldProblem("bookingId", "Choose a booking.");
  if (row.archivedAt) throw bookingArchived();
}

// Commission comes from a supplier the booking uses: one of its current components names it.
export async function requireSupplierOnBooking(tx: Tx, bookingId: string, supplierId: string) {
  const [row] = await tx
    .select({ id: bookingComponents.id })
    .from(bookingComponents)
    .where(
      and(
        eq(bookingComponents.bookingId, bookingId),
        eq(bookingComponents.supplierId, supplierId),
        isNull(bookingComponents.removedAt),
      ),
    )
    .limit(1);
  if (!row) {
    throw fieldProblem(
      "supplierId",
      "This supplier isn't on the booking. Choose one of the booking's suppliers.",
    );
  }
}
```

- [ ] **Step 6: Write the rules router**

Create `api/src/commission/rule-routes.ts`:

```ts
import { and, asc, count, eq, isNull, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { fieldProblem } from "../bookings/queries";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import {
  bookings,
  commissionRuleLevel,
  commissionRules,
  commissionValueType,
  MAX_BPS,
  MAX_RULE_FIXED_MINOR,
  suppliers,
} from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { requireActiveSupplier } from "../suppliers/queries";
import {
  findApplicableRule,
  findRule,
  noRuleApplies,
  requireOpenBooking,
  requireSupplierOnBooking,
  selectRules,
  termsOf,
  toRuleDto,
} from "./queries";

const bps = (message: string) =>
  z.number({ error: message }).int(message).min(0, message).max(MAX_BPS, message);
const ruleAmount = (min: number, message: string) =>
  z.number({ error: message }).int(message).min(min, message).max(MAX_RULE_FIXED_MINOR, message);

const termsFields = z.object({
  commissionType: z.enum(commissionValueType.enumValues, {
    error: "Choose percentage or fixed amount.",
  }),
  rateBps: bps("Enter a rate from 0% to 100%.").nullish(),
  fixedMinor: ruleAmount(1, "Enter an amount from $0.01 to $100,000.00.").nullish(),
  hostShareType: z.enum(commissionValueType.enumValues, {
    error: "Choose a percentage or a fixed host share.",
  }),
  hostShareBps: bps("Enter a host share from 0% to 100%.").nullish(),
  hostShareMinor: ruleAmount(0, "Enter a host share from $0.00 to $100,000.00.").nullish(),
  hostAgencyId: z.uuid({ error: "Choose a host agency." }).nullish(),
});
type TermsInput = z.infer<typeof termsFields>;

// Each type needs its own value. Runs once every field on its own is valid.
function checkTerms(terms: TermsInput, ctx: z.RefinementCtx) {
  const problem = (path: string, message: string) =>
    ctx.addIssue({ code: "custom", path: [path], message });
  if (terms.commissionType === "percentage" && terms.rateBps == null) {
    problem("rateBps", "Enter the rate.");
  }
  if (terms.commissionType === "fixed" && terms.fixedMinor == null) {
    problem("fixedMinor", "Enter the amount.");
  }
  if (terms.hostShareType === "percentage" && terms.hostShareBps == null) {
    problem("hostShareBps", "Enter the host share.");
  }
  if (terms.hostShareType === "fixed" && terms.hostShareMinor == null) {
    problem("hostShareMinor", "Enter the host share.");
  }
  // With both fixed the gross is known now. Otherwise each record checks it (spec, "Arithmetic").
  if (
    terms.commissionType === "fixed" &&
    terms.hostShareType === "fixed" &&
    terms.fixedMinor != null &&
    terms.hostShareMinor != null &&
    terms.hostShareMinor > terms.fixedMinor
  ) {
    problem("hostShareMinor", "The fixed host share is more than the commission.");
  }
}

// The columns a rule stores. The value column of the type not chosen is always empty.
function ruleColumns(terms: TermsInput) {
  const percentage = terms.commissionType === "percentage";
  const hostPercentage = terms.hostShareType === "percentage";
  return {
    commissionType: terms.commissionType,
    rateBps: percentage ? (terms.rateBps ?? null) : null,
    fixedMinor: percentage ? null : (terms.fixedMinor ?? null),
    hostShareType: terms.hostShareType,
    hostShareBps: hostPercentage ? (terms.hostShareBps ?? null) : null,
    hostShareMinor: hostPercentage ? null : (terms.hostShareMinor ?? null),
    hostAgencyId: terms.hostAgencyId ?? null,
  };
}

const createBody = termsFields
  .extend({
    level: z.enum(commissionRuleLevel.enumValues, { error: "Choose who the rule applies to." }),
    supplierId: z.uuid({ error: "Choose a supplier." }).optional(),
    bookingId: z.uuid({ error: "Choose a booking." }).optional(),
  })
  .superRefine((body, ctx) => {
    checkTerms(body, ctx);
    if (body.level !== "default" && !body.supplierId) {
      ctx.addIssue({ code: "custom", path: ["supplierId"], message: "Choose a supplier." });
    }
    if (body.level === "booking" && !body.bookingId) {
      ctx.addIssue({ code: "custom", path: ["bookingId"], message: "Choose a booking." });
    }
  });

const editBody = termsFields
  .extend({ version: z.number().int().positive() })
  .superRefine(checkTerms);

const listParams = listQuery.omit({ q: true }).extend({
  level: z.enum(commissionRuleLevel.enumValues).optional(),
  supplierId: z.uuid().optional(),
  bookingId: z.uuid().optional(),
});

const applicableParams = z.object({
  bookingId: z.uuid({ error: "Choose a booking." }),
  supplierId: z.uuid({ error: "Choose a supplier." }),
});

const ruleExists = () =>
  new AppError(409, "RULE_EXISTS", "There is already a rule for this. Edit it instead.");

async function requireHostAgency(tx: Tx, id: string) {
  const [row] = await tx
    .select({ category: suppliers.category, status: suppliers.status })
    .from(suppliers)
    .where(eq(suppliers.id, id));
  if (!row || row.category !== "host_agency" || row.status !== "active") {
    throw fieldProblem("hostAgencyId", "Choose an active supplier in the Host agency category.");
  }
}

export const commissionRuleRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, level, supplierId, bookingId } = c.req.valid("query");
    const filters: SQL[] = [isNull(commissionRules.archivedAt)];
    if (level) filters.push(eq(commissionRules.level, level));
    if (supplierId) filters.push(eq(commissionRules.supplierId, supplierId));
    if (bookingId) filters.push(eq(commissionRules.bookingId, bookingId));
    const where = and(...filters);
    const [rows, [totalRow]] = await Promise.all([
      selectRules()
        .where(where)
        // Default first, then supplier rules by name, then overrides by booking reference: the
        // level enum is declared in that order.
        .orderBy(
          asc(commissionRules.level),
          asc(bookings.reference),
          asc(suppliers.name),
          asc(commissionRules.id),
        )
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(commissionRules).where(where),
    ]);
    return c.json({
      data: rows.map(toRuleDto),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  // Before "/:id", so "applicable" is never read as an id. Used by the add-commission preview.
  .get("/applicable", validate("query", applicableParams), async (c) => {
    const { bookingId, supplierId } = c.req.valid("query");
    const row = await findApplicableRule(db, bookingId, supplierId);
    if (!row) throw noRuleApplies(404);
    return c.json({ data: toRuleDto(row) });
  })
  .get("/:id", async (c) => {
    return c.json({ data: toRuleDto(await findRule(parseId(c.req.param("id")))) });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    // The target columns follow the level; a target sent for another level is ignored.
    const supplierId = body.level === "default" ? null : (body.supplierId ?? null);
    const bookingId = body.level === "booking" ? (body.bookingId ?? null) : null;
    const columns = ruleColumns(body);
    const id = await db
      .transaction(async (tx) => {
        if (body.level === "supplier" && supplierId) await requireActiveSupplier(tx, supplierId);
        if (bookingId && supplierId) {
          await requireOpenBooking(tx, bookingId);
          await requireSupplierOnBooking(tx, bookingId, supplierId);
        }
        if (columns.hostAgencyId) await requireHostAgency(tx, columns.hostAgencyId);
        const [created] = await tx
          .insert(commissionRules)
          .values({
            level: body.level,
            supplierId,
            bookingId,
            ...columns,
            currency: "USD",
            createdBy: actor.id,
          })
          .returning({ id: commissionRules.id });
        if (!created) throw new Error("Commission rule insert returned no row");
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "commission_rule.created",
          entityType: "commission_rule",
          entityId: created.id,
          metadata: { level: body.level, supplierId, bookingId, ...columns },
          requestId: c.get("requestId"),
        });
        return created.id;
      })
      .catch((err: unknown) => {
        // The partial unique indexes allow one active rule per level and target.
        if (isUniqueViolation(err)) throw ruleExists();
        throw err;
      });
    return c.json({ data: toRuleDto(await findRule(id)) }, 201);
  })
  .patch("/:id", validate("json", editBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...terms } = c.req.valid("json");
    const actor = c.get("user");
    const columns = ruleColumns(terms);
    await db.transaction(async (tx) => {
      const { rule } = await findRule(id, tx);
      if (rule.version !== version) throw versionConflict();
      if (columns.hostAgencyId) await requireHostAgency(tx, columns.hostAgencyId);
      const [updated] = await tx
        .update(commissionRules)
        .set({ ...columns, version: version + 1 })
        .where(and(eq(commissionRules.id, id), eq(commissionRules.version, version)))
        .returning({ id: commissionRules.id });
      if (!updated) throw versionConflict();
      // Existing records keep their own copy of the terms; only new records see this change.
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "commission_rule.updated",
        entityType: "commission_rule",
        entityId: id,
        metadata: { from: { ...termsOf(rule), hostAgencyId: rule.hostAgencyId }, to: columns },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: toRuleDto(await findRule(id)) });
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [archived] = await tx
        .update(commissionRules)
        // Bump version so an edit opened before the archive can't go through.
        .set({
          archivedAt: new Date(),
          archivedBy: actor.id,
          version: sql`${commissionRules.version} + 1`,
        })
        .where(and(eq(commissionRules.id, id), isNull(commissionRules.archivedAt)))
        .returning({
          level: commissionRules.level,
          supplierId: commissionRules.supplierId,
          bookingId: commissionRules.bookingId,
        });
      if (!archived) throw notFound();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "commission_rule.archived",
        entityType: "commission_rule",
        entityId: id,
        metadata: archived,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [ ] **Step 7: Mount the router**

In `api/src/app.ts`, import it with the other routers:

```ts
import { commissionRuleRoutes } from "./commission/rule-routes";
```

and add after `.route("/api/v1/admin-users", adminUserRoutes)`:

```ts
  .route("/api/v1/commission-rules", commissionRuleRoutes)
```

- [ ] **Step 8: Run the tests**

Run: `bun run --cwd api test test/commission-rules.test.ts test/commission-access.test.ts && bun run --cwd api typecheck`
Expected: all PASS; typecheck clean.

- [ ] **Step 9: Commit**

```bash
git add api/src/bookings/queries.ts api/src/commission api/src/app.ts api/test/commission-fixtures.ts api/test/commission-rules.test.ts api/test/commission-access.test.ts
git commit -m "feat(api): add commission rules with lookup order and archive

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Commission records API: create, list, detail, received and expected date

**Files:**
- Modify: `api/src/commission/queries.ts` (append the record part)
- Create: `api/src/commission/record-routes.ts`
- Modify: `api/src/app.ts`
- Create tests: `api/test/commission-records.test.ts`, `api/test/commission-received.test.ts`; extend `api/test/commission-access.test.ts`

**Interfaces:**
- Consumes: Task 3 queries; `commissionAmounts` (Task 2); `optionalText`, `fieldProblem` from `bookings/queries.ts`.
- Produces (in `commission/queries.ts`): `adjustmentTotals`, `currentGross`, `currentHost`, `currentNet`, `bookingDate`, `selectRecords(handle?)`, `recordOrder`, `toRecordListItem(row)`, type `CommissionListItem`, `recordDetail(id)`, type `RecordFilters`, `recordWhere(filters)`, `countRecords(where)`.
- Produces routes under `/api/v1/commissions`:
  - `GET /` (`page`, `limit`, `q`, `status`, `supplierId`, `bookingId`, `from`, `to`) → `{ data: CommissionListItem[], meta }`
  - `GET /:id` → `{ data: CommissionDetail }`
  - `POST /` `{ bookingId, supplierId, baseMinor, expectedOn? }` → 201 `{ data: CommissionDetail }`; 409 `COMMISSION_EXISTS` or `BOOKING_ARCHIVED`; 422 `NO_RULE` or field errors
  - `PATCH /:id` `{ status?, receivedOn?, paymentReference?, expectedOn?, version }` → `{ data: CommissionDetail }`
  - `CommissionListItem = { id, booking: { id, reference, type, createdAt }, client: { id, name }, supplier: { id, name }, terms: RuleTerms, hostAgency: { id, name } | null, baseMinor, grossMinor, hostMinor, netMinor, currency, status, expectedOn, receivedOn, paymentReference, adjustmentCount, version }` (gross, host and net are current values)
  - `CommissionDetail = CommissionListItem & { ruleId, original: { grossMinor, hostMinor, netMinor }, adjustments: { id, grossDeltaMinor, hostDeltaMinor, netDeltaMinor, currency, reason, actorName, createdAt }[], createdAt }`
  - Audit actions: `commission.created`, `commission.marked_received`, `commission.received_undone`, `commission.expected_date_changed`.

- [ ] **Step 1: Write the failing record tests**

Create `api/test/commission-records.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, bookings } from "../src/db/schema";
import {
  addComponent,
  addRecord,
  addRule,
  bookingWithSupplier,
  dataOf,
  get,
  makeSupplier,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";
import { daysFromToday } from "./helpers";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const recordsPath = "/api/v1/commissions";

test("a record copies the applicable rule and works out gross, host share and net", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  const host = await makeSupplier(staff, "Horizon Travel Network", "host_agency");
  const rule = await addRule(staff, {
    level: "supplier",
    supplierId,
    rateBps: 1200,
    hostAgencyId: host,
  });
  const record = await addRecord(staff, {
    bookingId: booking.id,
    supplierId,
    baseMinor: 598000,
    expectedOn: "2027-04-05",
  });
  expect(record).toMatchObject({
    booking: { id: booking.id, reference: booking.reference, type: "cruise" },
    client: { name: "Tamika Rolle" },
    supplier: { id: supplierId, name: "Coral Line Cruises" },
    ruleId: rule.id,
    terms: {
      commissionType: "percentage",
      rateBps: 1200,
      hostShareType: "percentage",
      hostShareBps: 2000,
    },
    hostAgency: { id: host, name: "Horizon Travel Network" },
    baseMinor: 598000,
    grossMinor: 71760,
    hostMinor: 14352,
    netMinor: 57408,
    original: { grossMinor: 71760, hostMinor: 14352, netMinor: 57408 },
    currency: "USD",
    status: "pending",
    expectedOn: "2027-04-05",
    receivedOn: null,
    adjustmentCount: 0,
    adjustments: [],
    version: 1,
  });
  expect(await dataOf(await get(staff, `${recordsPath}/${record.id}`))).toEqual(record);
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("commission.created");
});

test("one record per booking and supplier; a second supplier on the booking gets its own", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff);
  await addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
  const again = await send(staff, "POST", recordsPath, {
    bookingId: booking.id,
    supplierId,
    baseMinor: 100000,
  });
  expect(again.status).toBe(409);
  expect((await again.json()).error.code).toBe("COMMISSION_EXISTS");

  const hotel = await makeSupplier(staff, "Harbourline Suites", "hotel");
  await addComponent(staff, booking.id, hotel);
  const second = await addRecord(staff, {
    bookingId: booking.id,
    supplierId: hotel,
    baseMinor: 52000,
  });
  expect(second.grossMinor).toBe(5200);
});

test("the supplier must be on the booking through a component that wasn't removed", async () => {
  const { booking } = await bookingWithSupplier(staff);
  await addRule(staff);
  const other = await makeSupplier(staff, "Azure Bay Resort", "resort");
  const body = { bookingId: booking.id, supplierId: other, baseMinor: 100000 };
  const missing = await send(staff, "POST", recordsPath, body);
  expect(missing.status).toBe(422);
  expect((await missing.json()).error.fieldErrors.supplierId).toEqual([
    "This supplier isn't on the booking. Choose one of the booking's suppliers.",
  ]);
  const componentId = await addComponent(staff, booking.id, other);
  expect((await send(staff, "DELETE", `/api/v1/components/${componentId}`)).status).toBe(204);
  expect((await send(staff, "POST", recordsPath, body)).status).toBe(422);
});

test("a supplier with no rule and an archived booking are refused", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  const body = { bookingId: booking.id, supplierId, baseMinor: 100000 };
  const noRule = await send(staff, "POST", recordsPath, body);
  expect(noRule.status).toBe(422);
  expect((await noRule.json()).error.code).toBe("NO_RULE");

  await addRule(staff);
  expect((await send(staff, "POST", `/api/v1/bookings/${booking.id}/archive`)).status).toBe(204);
  const archived = await send(staff, "POST", recordsPath, body);
  expect(archived.status).toBe(409);
  expect((await archived.json()).error.code).toBe("BOOKING_ARCHIVED");
});

test("a fixed host share above the gross is refused", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff, { rateBps: 100, hostShareType: "fixed", hostShareMinor: 10000 });
  const res = await send(staff, "POST", recordsPath, {
    bookingId: booking.id,
    supplierId,
    baseMinor: 500000,
  });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.baseMinor).toEqual([
    "The fixed host share is more than the commission.",
  ]);
});

test("editing a rule changes only the records created afterwards", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  const rule = await addRule(staff, { rateBps: 1200 });
  const first = await addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
  await dataOf(
    await send(staff, "PATCH", `/api/v1/commission-rules/${rule.id}`, {
      commissionType: "fixed",
      fixedMinor: 60000,
      hostShareType: "percentage",
      hostShareBps: 2000,
      version: 1,
    }),
  );
  expect((await dataOf(await get(staff, `${recordsPath}/${first.id}`))).grossMinor).toBe(71760);

  const hotel = await makeSupplier(staff, "Harbourline Suites", "hotel");
  await addComponent(staff, booking.id, hotel);
  const second = await addRecord(staff, {
    bookingId: booking.id,
    supplierId: hotel,
    baseMinor: 52000,
  });
  expect(second).toMatchObject({
    terms: { commissionType: "fixed", fixedMinor: 60000 },
    grossMinor: 60000,
  });
});

test("PATCH refuses amount fields", async () => {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff);
  const record = await addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
  const res = await send(staff, "PATCH", `${recordsPath}/${record.id}`, {
    baseMinor: 1,
    version: 1,
  });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors._form).toEqual([
    "Only the status, received date, payment reference and expected date can change. Amounts change through adjustments.",
  ]);
});

test("the list searches, filters by status, supplier and booking date, newest booking first", async () => {
  await addRule(staff);
  const older = await bookingWithSupplier(staff, {
    clientName: "Nadia Johnson",
    supplierName: "Atlas Rail & Tours",
  });
  const newer = await bookingWithSupplier(staff, { clientName: "Kendra Knowles" });
  // 03:30 UTC on 1 July is 30 June in Nassau.
  await db
    .update(bookings)
    .set({ createdAt: new Date("2026-07-01T03:30:00Z") })
    .where(eq(bookings.id, older.booking.id));
  const a = await addRecord(staff, {
    bookingId: older.booking.id,
    supplierId: older.supplierId,
    baseMinor: 1380000,
  });
  const b = await addRecord(staff, {
    bookingId: newer.booking.id,
    supplierId: newer.supplierId,
    baseMinor: 790000,
  });
  await dataOf(
    await send(staff, "PATCH", `${recordsPath}/${a.id}`, {
      status: "received",
      receivedOn: daysFromToday(0),
      version: 1,
    }),
  );

  const ids = async (query: string): Promise<string[]> =>
    (await (await get(staff, `${recordsPath}${query}`)).json()).data.map(
      (row: { id: string }) => row.id,
    );
  expect(await ids("")).toEqual([b.id, a.id]);
  expect(await ids("?q=nadia")).toEqual([a.id]);
  expect(await ids(`?q=${older.booking.reference}`)).toEqual([a.id]);
  expect(await ids("?q=coral")).toEqual([b.id]);
  expect(await ids("?status=received")).toEqual([a.id]);
  expect(await ids(`?supplierId=${newer.supplierId}`)).toEqual([b.id]);
  expect(await ids(`?bookingId=${newer.booking.id}`)).toEqual([b.id]);
  expect(await ids("?from=2026-06-30&to=2026-06-30")).toEqual([a.id]);
  expect(await ids("?from=2026-07-01&to=2026-07-31")).toEqual([]);
});
```

Create `api/test/commission-received.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents } from "../src/db/schema";
import {
  addRecord,
  addRule,
  bookingWithSupplier,
  dataOf,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";
import { daysFromToday } from "./helpers";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

async function pendingRecord() {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff);
  return addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
}

const patch = (id: string, body: Record<string, unknown>) =>
  send(staff, "PATCH", `/api/v1/commissions/${id}`, body);

test("marking received needs a date that isn't in the future", async () => {
  const record = await pendingRecord();
  const noDate = await patch(record.id, { status: "received", version: 1 });
  expect((await noDate.json()).error.fieldErrors.receivedOn).toEqual([
    "Enter the date the supplier paid.",
  ]);
  const future = await patch(record.id, {
    status: "received",
    receivedOn: daysFromToday(1),
    version: 1,
  });
  expect((await future.json()).error.fieldErrors.receivedOn).toEqual([
    "The received date can't be in the future.",
  ]);

  const today = daysFromToday(0);
  const saved = await dataOf(
    await patch(record.id, {
      status: "received",
      receivedOn: today,
      paymentReference: "CL-REM-2291",
      version: 1,
    }),
  );
  expect(saved).toMatchObject({
    status: "received",
    receivedOn: today,
    paymentReference: "CL-REM-2291",
    version: 2,
  });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission.marked_received"));
  expect(event?.metadata).toEqual({ receivedOn: today, paymentReference: "CL-REM-2291" });
});

test("undo puts the record back to pending and clears the receipt", async () => {
  const record = await pendingRecord();
  await dataOf(
    await patch(record.id, {
      status: "received",
      receivedOn: daysFromToday(0),
      paymentReference: "CL-REM-2291",
      version: 1,
    }),
  );
  const undone = await dataOf(await patch(record.id, { status: "pending", version: 2 }));
  expect(undone).toMatchObject({
    status: "pending",
    receivedOn: null,
    paymentReference: null,
    version: 3,
  });
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("commission.received_undone");
});

test("a stale version is refused", async () => {
  const record = await pendingRecord();
  await dataOf(await patch(record.id, { expectedOn: "2027-04-05", version: 1 }));
  expect((await patch(record.id, { expectedOn: "2027-04-06", version: 1 })).status).toBe(409);
});

test("the expected date changes only while pending, and the change is logged", async () => {
  const record = await pendingRecord();
  const saved = await dataOf(await patch(record.id, { expectedOn: "2027-04-05", version: 1 }));
  expect(saved.expectedOn).toBe("2027-04-05");
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission.expected_date_changed"));
  expect(event?.metadata).toEqual({ from: null, to: "2027-04-05" });

  await dataOf(
    await patch(record.id, { status: "received", receivedOn: daysFromToday(0), version: 2 }),
  );
  const refused = await patch(record.id, { expectedOn: null, version: 3 });
  expect((await refused.json()).error.fieldErrors.expectedOn).toEqual([
    "The expected date can only change while the commission is pending.",
  ]);
});
```

In `api/test/commission-access.test.ts`, add to the `routes` array:

```ts
  ["GET", "/api/v1/commissions"],
  ["GET", `/api/v1/commissions/${id}`],
  ["POST", "/api/v1/commissions"],
  ["PATCH", `/api/v1/commissions/${id}`],
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd api test test/commission-records.test.ts test/commission-received.test.ts`
Expected: FAIL with 404 "That address does not exist." on every `/api/v1/commissions` call.

- [ ] **Step 3: Append the record queries**

In `api/src/commission/queries.ts`, extend the imports:

```ts
import { and, asc, count, desc, eq, ilike, isNull, or, type SQL, sql } from "drizzle-orm";
```

```ts
import {
  bookingComponents,
  bookings,
  clients,
  commissionAdjustments,
  commissionRules,
  commissions,
  suppliers,
  users,
} from "../db/schema";
import { likePattern } from "../http/list";
```

Append at the end of the file:

```ts
// Each record's adjustments added up. Joined onto records to give their current values.
export const adjustmentTotals = db
  .select({
    commissionId: commissionAdjustments.commissionId,
    gross: sql<string>`sum(${commissionAdjustments.grossDeltaMinor})`.as("gross_delta"),
    host: sql<string>`sum(${commissionAdjustments.hostDeltaMinor})`.as("host_delta"),
    net: sql<string>`sum(${commissionAdjustments.netDeltaMinor})`.as("net_delta"),
    count: sql<string>`count(*)`.as("adjustment_count"),
  })
  .from(commissionAdjustments)
  .groupBy(commissionAdjustments.commissionId)
  .as("adjustment_totals");

// A record's current values: what it was created with plus all its adjustments. They are worked
// out here, never stored twice (spec, "Data model"). Postgres adds bigints up as numeric, which
// the driver returns as text, hence mapWith(Number); every total stays an exact integer.
export const currentGross = sql<number>`(${commissions.grossMinor} + coalesce(${adjustmentTotals.gross}, 0))`.mapWith(
  Number,
);
export const currentHost = sql<number>`(${commissions.hostMinor} + coalesce(${adjustmentTotals.host}, 0))`.mapWith(
  Number,
);
export const currentNet = sql<number>`(${commissions.netMinor} + coalesce(${adjustmentTotals.net}, 0))`.mapWith(
  Number,
);

// A booking's created date in Nassau. A25 months and the A25 and A27 date filters use it.
export const bookingDate = sql`(${bookings.createdAt} AT TIME ZONE 'America/Nassau')::date`;

const recordSelection = {
  commission: commissions,
  bookingReference: bookings.reference,
  bookingType: bookings.type,
  bookingCreatedAt: bookings.createdAt,
  clientId: clients.id,
  clientName: clients.name,
  supplierName: suppliers.name,
  hostAgencyName: hostAgencies.name,
  grossMinor: currentGross,
  hostMinor: currentHost,
  netMinor: currentNet,
  adjustmentCount: sql<number>`coalesce(${adjustmentTotals.count}, 0)`.mapWith(Number),
};

type RecordRow = {
  commission: typeof commissions.$inferSelect;
  bookingReference: string;
  bookingType: (typeof bookings.$inferSelect)["type"];
  bookingCreatedAt: Date;
  clientId: string;
  clientName: string;
  supplierName: string;
  hostAgencyName: string | null;
  grossMinor: number;
  hostMinor: number;
  netMinor: number;
  adjustmentCount: number;
};

export const selectRecords = (handle: Handle = db) =>
  handle
    .select(recordSelection)
    .from(commissions)
    .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(suppliers, eq(suppliers.id, commissions.supplierId))
    .leftJoin(hostAgencies, eq(hostAgencies.id, commissions.hostAgencyId))
    .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
    .$dynamic();

// Newest booking first; a booking's records by supplier name.
export const recordOrder = [desc(bookings.createdAt), asc(suppliers.name), asc(commissions.id)];

export function toRecordListItem(row: RecordRow) {
  const { commission } = row;
  return {
    id: commission.id,
    booking: {
      id: commission.bookingId,
      reference: row.bookingReference,
      type: row.bookingType,
      createdAt: row.bookingCreatedAt,
    },
    client: { id: row.clientId, name: row.clientName },
    supplier: { id: commission.supplierId, name: row.supplierName },
    terms: termsOf(commission),
    hostAgency: named(commission.hostAgencyId, row.hostAgencyName),
    baseMinor: commission.baseMinor,
    grossMinor: row.grossMinor,
    hostMinor: row.hostMinor,
    netMinor: row.netMinor,
    currency: commission.currency,
    status: commission.status,
    expectedOn: commission.expectedOn,
    receivedOn: commission.receivedOn,
    paymentReference: commission.paymentReference,
    adjustmentCount: row.adjustmentCount,
    version: commission.version,
  };
}

export type CommissionListItem = ReturnType<typeof toRecordListItem>;

// A27 record sheet: current values, the values it was created with, and every adjustment.
export async function recordDetail(id: string) {
  const [row] = await selectRecords().where(eq(commissions.id, id));
  if (!row) throw notFound();
  const adjustments = await db
    .select({ adjustment: commissionAdjustments, actorName: users.name })
    .from(commissionAdjustments)
    .innerJoin(users, eq(users.id, commissionAdjustments.actorUserId))
    .where(eq(commissionAdjustments.commissionId, id))
    .orderBy(asc(commissionAdjustments.createdAt), asc(commissionAdjustments.id));
  return {
    ...toRecordListItem(row),
    ruleId: row.commission.ruleId,
    original: {
      grossMinor: row.commission.grossMinor,
      hostMinor: row.commission.hostMinor,
      netMinor: row.commission.netMinor,
    },
    adjustments: adjustments.map(({ adjustment, actorName }) => ({
      id: adjustment.id,
      grossDeltaMinor: adjustment.grossDeltaMinor,
      hostDeltaMinor: adjustment.hostDeltaMinor,
      netDeltaMinor: adjustment.netDeltaMinor,
      currency: adjustment.currency,
      reason: adjustment.reason,
      actorName,
      createdAt: adjustment.createdAt,
    })),
    createdAt: row.commission.createdAt,
  };
}

export type RecordFilters = {
  q?: string;
  status?: "pending" | "received";
  supplierId?: string;
  bookingId?: string;
  from?: string;
  to?: string;
};

// The A27 filters, shared by the list and the export so both show the same records.
export function recordWhere(filters: RecordFilters) {
  const conditions: SQL[] = [];
  if (filters.q) {
    const pattern = likePattern(filters.q);
    const match = or(
      ilike(bookings.reference, pattern),
      ilike(clients.name, pattern),
      ilike(suppliers.name, pattern),
    );
    if (match) conditions.push(match);
  }
  if (filters.status) conditions.push(eq(commissions.status, filters.status));
  if (filters.supplierId) conditions.push(eq(commissions.supplierId, filters.supplierId));
  if (filters.bookingId) conditions.push(eq(commissions.bookingId, filters.bookingId));
  if (filters.from) conditions.push(sql`${bookingDate} >= ${filters.from}`);
  if (filters.to) conditions.push(sql`${bookingDate} <= ${filters.to}`);
  return and(...conditions);
}

export async function countRecords(where: SQL | undefined) {
  const [row] = await db
    .select({ total: count() })
    .from(commissions)
    .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .innerJoin(suppliers, eq(suppliers.id, commissions.supplierId))
    .where(where);
  return row?.total ?? 0;
}
```

`isNull` and `or` were already imported for the rule part; keep a single import line.

- [ ] **Step 4: Write the records router**

Create `api/src/commission/record-routes.ts`:

```ts
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { fieldProblem, optionalText } from "../bookings/queries";
import { parseId } from "../clients/queries";
import { todayInNassau } from "../dates";
import { db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { commissionStatus, commissions, MAX_MINOR } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { commissionAmounts } from "./math";
import {
  countRecords,
  findApplicableRule,
  noRuleApplies,
  recordDetail,
  recordOrder,
  recordWhere,
  requireOpenBooking,
  requireSupplierOnBooking,
  selectRecords,
  termsOf,
  toRecordListItem,
} from "./queries";

const listParams = listQuery.extend({
  status: z.enum(commissionStatus.enumValues).optional(),
  supplierId: z.uuid().optional(),
  bookingId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

const createBody = z.object({
  bookingId: z.uuid({ error: "Choose a booking." }),
  supplierId: z.uuid({ error: "Choose a supplier." }),
  baseMinor: z
    .number({ error: "Enter the eligible base." })
    .int("Enter the base in whole cents.")
    .min(1, "Enter an eligible base of at least $0.01.")
    .max(MAX_MINOR, "Enter an eligible base of $1,000,000,000.00 or less."),
  expectedOn: z.iso.date({ error: "Enter a valid date." }).nullish(),
});

// The day the supplier paid: today or earlier in Nassau.
const receivedOn = z.iso
  .date({ error: "Enter the date the supplier paid." })
  .refine((value) => value <= todayInNassau(), "The received date can't be in the future.");
const paymentReference = optionalText(200, "Keep the payment reference under 200 characters.");

// Strict: the rule copy and the amounts change only through adjustments (spec, "Records").
const patchBody = z.strictObject(
  {
    status: z.enum(commissionStatus.enumValues, { error: "Choose pending or received." }).optional(),
    receivedOn: receivedOn.optional(),
    paymentReference,
    expectedOn: z.iso.date({ error: "Enter a valid date." }).nullish(),
    version: z.number().int().positive(),
  },
  {
    error:
      "Only the status, received date, payment reference and expected date can change. Amounts change through adjustments.",
  },
);

const recordExists = () =>
  new AppError(
    409,
    "COMMISSION_EXISTS",
    "This booking already has a commission record for this supplier.",
  );

export const commissionRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, ...filters } = c.req.valid("query");
    const where = recordWhere(filters);
    const [rows, total] = await Promise.all([
      selectRecords()
        .where(where)
        .orderBy(...recordOrder)
        .limit(limit)
        .offset(offset(page, limit)),
      countRecords(where),
    ]);
    return c.json({ data: rows.map(toRecordListItem), meta: pageMeta(page, limit, total) });
  })
  .get("/:id", async (c) => {
    return c.json({ data: await recordDetail(parseId(c.req.param("id"))) });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const id = await db
      .transaction(async (tx) => {
        await requireOpenBooking(tx, body.bookingId);
        await requireSupplierOnBooking(tx, body.bookingId, body.supplierId);
        const applicable = await findApplicableRule(tx, body.bookingId, body.supplierId);
        if (!applicable) throw noRuleApplies(422);
        const { rule } = applicable;
        // The snapshot: the rule's terms, copied, so later rule edits never change this record.
        const terms = termsOf(rule);
        const amounts = commissionAmounts(body.baseMinor, terms);
        if (amounts.hostMinor > amounts.grossMinor) {
          throw fieldProblem("baseMinor", "The fixed host share is more than the commission.");
        }
        const [created] = await tx
          .insert(commissions)
          .values({
            bookingId: body.bookingId,
            supplierId: body.supplierId,
            ruleId: rule.id,
            ...terms,
            hostAgencyId: rule.hostAgencyId,
            baseMinor: body.baseMinor,
            ...amounts,
            currency: rule.currency,
            expectedOn: body.expectedOn ?? null,
            createdBy: actor.id,
          })
          .returning({ id: commissions.id });
        if (!created) throw new Error("Commission insert returned no row");
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "commission.created",
          entityType: "commission",
          entityId: created.id,
          metadata: {
            bookingId: body.bookingId,
            supplierId: body.supplierId,
            ruleId: rule.id,
            baseMinor: body.baseMinor,
            ...amounts,
          },
          requestId: c.get("requestId"),
        });
        return created.id;
      })
      .catch((err: unknown) => {
        // One record per booking and supplier: the unique key lets one of two saves win.
        if (isUniqueViolation(err)) throw recordExists();
        throw err;
      });
    return c.json({ data: await recordDetail(id) }, 201);
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [current] = await tx.select().from(commissions).where(eq(commissions.id, id));
      if (!current) throw notFound();
      if (current.version !== version) throw versionConflict();
      const received = (changes.status ?? current.status) === "received";
      if (received && changes.expectedOn !== undefined) {
        throw fieldProblem(
          "expectedOn",
          "The expected date can only change while the commission is pending.",
        );
      }
      // Going back to pending clears the receipt (spec, "Undo received").
      const receipt = received
        ? {
            receivedOn: changes.receivedOn ?? current.receivedOn,
            paymentReference:
              changes.paymentReference === undefined
                ? current.paymentReference
                : changes.paymentReference,
          }
        : { receivedOn: null, paymentReference: null };
      if (received && !receipt.receivedOn) {
        throw fieldProblem("receivedOn", "Enter the date the supplier paid.");
      }
      const expectedOn = changes.expectedOn === undefined ? current.expectedOn : changes.expectedOn;
      const [updated] = await tx
        .update(commissions)
        .set({
          status: received ? "received" : "pending",
          ...receipt,
          expectedOn,
          version: version + 1,
        })
        .where(and(eq(commissions.id, id), eq(commissions.version, version)))
        .returning({ id: commissions.id });
      if (!updated) throw versionConflict();

      const audit = (action: string, metadata: Record<string, unknown>) =>
        writeAudit(tx, {
          actorUserId: actor.id,
          action,
          entityType: "commission",
          entityId: id,
          metadata,
          requestId: c.get("requestId"),
        });
      const receiptChanged =
        receipt.receivedOn !== current.receivedOn ||
        receipt.paymentReference !== current.paymentReference;
      if (received && receiptChanged) await audit("commission.marked_received", receipt);
      if (!received && current.status === "received") {
        await audit("commission.received_undone", {
          receivedOn: current.receivedOn,
          paymentReference: current.paymentReference,
        });
      }
      if (expectedOn !== current.expectedOn) {
        await audit("commission.expected_date_changed", {
          from: current.expectedOn,
          to: expectedOn,
        });
      }
    });
    return c.json({ data: await recordDetail(id) });
  });
```

- [ ] **Step 5: Mount the router**

In `api/src/app.ts`:

```ts
import { commissionRoutes } from "./commission/record-routes";
```

and after the `commission-rules` line:

```ts
  .route("/api/v1/commissions", commissionRoutes)
```

- [ ] **Step 6: Run the tests**

Run: `bun run --cwd api test test/commission-records.test.ts test/commission-received.test.ts test/commission-access.test.ts && bun run --cwd api typecheck`
Expected: all PASS; typecheck clean.

- [ ] **Step 7: Commit**

```bash
git add api/src/commission api/src/app.ts api/test/commission-records.test.ts api/test/commission-received.test.ts api/test/commission-access.test.ts
git commit -m "feat(api): record commission per booking and supplier, with received status

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Adjustments and bulk "Mark received" API

**Files:**
- Modify: `api/src/commission/record-routes.ts`
- Create test: `api/test/commission-adjustments.test.ts`; extend `api/test/commission-received.test.ts` and `api/test/commission-access.test.ts`

**Interfaces:**
- Consumes: `adjustmentAmounts` (Task 2), Task 4 routes and queries.
- Produces routes:
  - `POST /api/v1/commissions/:id/adjustments` `{ grossDeltaMinor, reason, version }` → 201 `{ data: CommissionDetail }`; audit `commission.adjusted`
  - `POST /api/v1/commissions/mark-received` `{ records: { id, version }[], receivedOn, paymentReference? }` → 200 `{ data: { count } }`; 409 `RECORDS_CHANGED`; one `commission.marked_received` audit per record

- [ ] **Step 1: Write the failing tests**

Create `api/test/commission-adjustments.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, commissionAdjustments } from "../src/db/schema";
import {
  addRecord,
  addRule,
  bookingWithSupplier,
  dataOf,
  get,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";
import { daysFromToday } from "./helpers";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

// $5,980.00 at 12% with the given host share: gross $717.60.
async function record(overrides: Record<string, unknown> = {}) {
  const { booking, supplierId } = await bookingWithSupplier(staff);
  await addRule(staff, { rateBps: 1200, ...overrides });
  return addRecord(staff, { bookingId: booking.id, supplierId, baseMinor: 598000 });
}

const adjust = (id: string, body: Record<string, unknown>) =>
  send(staff, "POST", `/api/v1/commissions/${id}/adjustments`, body);

test("a percentage host share follows the change, and current values include it", async () => {
  const r = await record();
  const reason = "Supplier promotion reduced commission";
  const saved = await dataOf(
    await adjust(r.id, { grossDeltaMinor: -5000, reason, version: 1 }),
    201,
  );
  expect(saved).toMatchObject({
    grossMinor: 66760,
    hostMinor: 13352,
    netMinor: 53408,
    original: { grossMinor: 71760, hostMinor: 14352, netMinor: 57408 },
    adjustmentCount: 1,
    version: 2,
  });
  expect(saved.adjustments).toEqual([
    expect.objectContaining({
      grossDeltaMinor: -5000,
      hostDeltaMinor: -1000,
      netDeltaMinor: -4000,
      reason,
      actorName: "Test admin",
    }),
  ]);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission.adjusted"));
  expect(event?.metadata).toEqual({
    grossDeltaMinor: -5000,
    hostDeltaMinor: -1000,
    netDeltaMinor: -4000,
    reason,
  });
  const list = await (await get(staff, "/api/v1/commissions")).json();
  expect(list.data[0]).toMatchObject({ grossMinor: 66760, netMinor: 53408, adjustmentCount: 1 });
});

test("a fixed host share stays the same when the gross goes up", async () => {
  const r = await record({ hostShareType: "fixed", hostShareMinor: 10000 });
  expect(r).toMatchObject({ grossMinor: 71760, hostMinor: 10000 });
  const up = await dataOf(
    await adjust(r.id, { grossDeltaMinor: 5000, reason: "Cabin upgrade", version: 1 }),
    201,
  );
  expect(up).toMatchObject({ grossMinor: 76760, hostMinor: 10000, netMinor: 66760 });
});

test("a full reversal ends at zero with a percentage host share", async () => {
  const r = await record();
  const reversed = await dataOf(
    await adjust(r.id, {
      grossDeltaMinor: -71760,
      reason: "Booking cancelled, commission reversed",
      version: 1,
    }),
    201,
  );
  expect(reversed).toMatchObject({ grossMinor: 0, hostMinor: 0, netMinor: 0 });
});

test("a full reversal ends at zero with a fixed host share", async () => {
  const r = await record({ hostShareType: "fixed", hostShareMinor: 10000 });
  const reversed = await dataOf(
    await adjust(r.id, {
      grossDeltaMinor: -71760,
      reason: "Booking cancelled, commission reversed",
      version: 1,
    }),
    201,
  );
  expect(reversed).toMatchObject({ grossMinor: 0, hostMinor: 0, netMinor: 0 });
});

test("zero, a blank reason and going below zero are refused", async () => {
  const r = await record();
  const zero = await adjust(r.id, { grossDeltaMinor: 0, reason: "Nothing", version: 1 });
  expect((await zero.json()).error.fieldErrors.grossDeltaMinor).toEqual([
    "Enter a change other than zero.",
  ]);
  const blank = await adjust(r.id, { grossDeltaMinor: -100, reason: " ", version: 1 });
  expect((await blank.json()).error.fieldErrors.reason).toEqual([
    "Give a reason for the adjustment.",
  ]);
  const below = await adjust(r.id, { grossDeltaMinor: -71761, reason: "Too much", version: 1 });
  expect(below.status).toBe(422);
  expect((await below.json()).error.fieldErrors.grossDeltaMinor).toEqual([
    "This would take the commission below zero.",
  ]);
  expect(await db.$count(commissionAdjustments)).toBe(0);
});

test("an adjustment that would leave the host share above the gross is refused", async () => {
  const r = await record();
  // Only data written outside the API can get here; the check guards it anyway.
  await db.insert(commissionAdjustments).values({
    commissionId: r.id,
    grossDeltaMinor: -60000,
    hostDeltaMinor: 0,
    netDeltaMinor: -60000,
    currency: "USD",
    reason: "Written directly",
    actorUserId: staff.id,
  });
  const res = await adjust(r.id, { grossDeltaMinor: 100, reason: "Small fix", version: 1 });
  expect((await res.json()).error.fieldErrors.grossDeltaMinor).toEqual([
    "This would leave the host share above the commission.",
  ]);
});

test("two adjustments sent at once with the same version: one is saved", async () => {
  const r = await record();
  const body = { grossDeltaMinor: -5000, reason: "Supplier promotion", version: 1 };
  const results = await Promise.all([adjust(r.id, body), adjust(r.id, body)]);
  expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  expect(await db.$count(commissionAdjustments)).toBe(1);
});

test("received records can still be adjusted", async () => {
  const r = await record();
  await dataOf(
    await send(staff, "PATCH", `/api/v1/commissions/${r.id}`, {
      status: "received",
      receivedOn: daysFromToday(0),
      version: 1,
    }),
  );
  const res = await adjust(r.id, { grossDeltaMinor: -1000, reason: "Supplier paid less", version: 2 });
  expect(res.status).toBe(201);
});
```

Append to `api/test/commission-received.test.ts` (add `commissions` to its schema import):

```ts
async function twoPendingRecords() {
  await addRule(staff);
  const first = await bookingWithSupplier(staff, { supplierName: "Coral Line Cruises" });
  const second = await bookingWithSupplier(staff, { supplierName: "Azure Bay Resort" });
  return [
    await addRecord(staff, {
      bookingId: first.booking.id,
      supplierId: first.supplierId,
      baseMinor: 598000,
    }),
    await addRecord(staff, {
      bookingId: second.booking.id,
      supplierId: second.supplierId,
      baseMinor: 745000,
    }),
  ];
}

const markReceived = (body: Record<string, unknown>) =>
  send(staff, "POST", "/api/v1/commissions/mark-received", body);

test("bulk mark received saves every record, with one audit event each", async () => {
  const [a, b] = await twoPendingRecords();
  const today = daysFromToday(0);
  const res = await markReceived({
    records: [
      { id: a.id, version: 1 },
      { id: b.id, version: 1 },
    ],
    receivedOn: today,
    paymentReference: "REM-77",
  });
  expect(await dataOf(res)).toEqual({ count: 2 });
  const rows = await db.select().from(commissions);
  expect(rows.map((r) => [r.status, r.receivedOn, r.paymentReference, r.version])).toEqual([
    ["received", today, "REM-77", 2],
    ["received", today, "REM-77", 2],
  ]);
  const events = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "commission.marked_received"));
  expect(events.map((e) => e.entityId).sort()).toEqual([a.id, b.id].sort());
});

test("bulk mark received is all or nothing", async () => {
  const [a, b] = await twoPendingRecords();
  await dataOf(await patch(b.id, { expectedOn: "2027-04-05", version: 1 }));
  const stale = await markReceived({
    records: [
      { id: a.id, version: 1 },
      { id: b.id, version: 1 },
    ],
    receivedOn: daysFromToday(0),
  });
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.message).toBe(
    `These records were changed by someone else or are already received: ${b.booking.reference} · Azure Bay Resort. Reload, then try again.`,
  );
  expect((await db.select().from(commissions)).every((r) => r.status === "pending")).toBe(true);

  // An already received record blocks the batch too.
  await dataOf(
    await patch(a.id, { status: "received", receivedOn: daysFromToday(0), version: 1 }),
  );
  const received = await markReceived({
    records: [
      { id: a.id, version: 2 },
      { id: b.id, version: 2 },
    ],
    receivedOn: daysFromToday(0),
  });
  expect(received.status).toBe(409);
  const [bRow] = await db.select().from(commissions).where(eq(commissions.id, b.id));
  expect(bRow?.status).toBe("pending");
});

test("bulk mark received takes 1 to 100 different records", async () => {
  const [a] = await twoPendingRecords();
  const errors = async (records: unknown[]) =>
    (await (await markReceived({ records, receivedOn: daysFromToday(0) })).json()).error
      .fieldErrors.records;
  expect(await errors([])).toEqual(["Choose at least one record."]);
  expect(
    await errors([
      { id: a?.id, version: 1 },
      { id: a?.id, version: 1 },
    ]),
  ).toEqual(["Each record can only be listed once."]);
  const many = Array.from({ length: 101 }, () => ({ id: crypto.randomUUID(), version: 1 }));
  expect(await errors(many)).toEqual(["Mark up to 100 records at a time."]);
});
```

In `api/test/commission-access.test.ts`, add to `routes`:

```ts
  ["POST", `/api/v1/commissions/${id}/adjustments`],
  ["POST", "/api/v1/commissions/mark-received"],
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd api test test/commission-adjustments.test.ts test/commission-received.test.ts`
Expected: FAIL. The adjustment calls answer 404 (no route); `mark-received` answers 404 "That address does not exist."

- [ ] **Step 3: Add the two routes**

In `api/src/commission/record-routes.ts`, extend the imports:

```ts
import { and, asc, eq, inArray, sql } from "drizzle-orm";
```

```ts
import {
  bookings,
  commissionAdjustments,
  commissionStatus,
  commissions,
  MAX_MINOR,
  suppliers,
} from "../db/schema";
```

```ts
import { adjustmentAmounts, commissionAmounts } from "./math";
```

Add these schemas and errors below `recordExists`:

```ts
const adjustmentBody = z.object({
  grossDeltaMinor: z
    .number({ error: "Enter the change to the gross commission." })
    .int("Enter the change in whole cents.")
    .min(-MAX_MINOR, "Enter a change of $1,000,000,000.00 or less.")
    .max(MAX_MINOR, "Enter a change of $1,000,000,000.00 or less.")
    .refine((value) => value !== 0, "Enter a change other than zero."),
  reason: z
    .string({ error: "Give a reason for the adjustment." })
    .trim()
    .min(1, "Give a reason for the adjustment.")
    .max(500, "Keep the reason under 500 characters."),
  version: z.number().int().positive(),
});

const markReceivedBody = z.object({
  records: z
    .array(z.object({ id: z.uuid(), version: z.number().int().positive() }), {
      error: "Choose the records to mark received.",
    })
    .min(1, "Choose at least one record.")
    .max(100, "Mark up to 100 records at a time.")
    .refine(
      (records) => new Set(records.map((record) => record.id)).size === records.length,
      "Each record can only be listed once.",
    ),
  receivedOn,
  paymentReference,
});

const recordsChanged = (names: string[]) =>
  new AppError(
    409,
    "RECORDS_CHANGED",
    `These records were changed by someone else or are already received: ${names.join(", ")}. Reload, then try again.`,
  );
```

Insert the bulk route between `.get("/", ...)` and `.get("/:id", ...)` (a POST does not clash with `/:id`, but keeping the fixed paths together makes the order rule easy to follow):

```ts
  // One supplier remittance often pays several records (spec, "Received status").
  .post("/mark-received", validate("json", markReceivedBody), async (c) => {
    const { records, receivedOn: day, paymentReference: reference } = c.req.valid("json");
    const actor = c.get("user");
    const ids = records.map((record) => record.id);
    await db.transaction(async (tx) => {
      // Locked in id order, so two bulk actions over the same records wait for each other
      // instead of deadlocking. Only the commission rows are locked.
      const rows = await tx
        .select({
          id: commissions.id,
          version: commissions.version,
          status: commissions.status,
          bookingReference: bookings.reference,
          supplierName: suppliers.name,
        })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .innerJoin(suppliers, eq(suppliers.id, commissions.supplierId))
        .where(inArray(commissions.id, ids))
        .orderBy(asc(commissions.id))
        .for("update", { of: commissions });
      if (rows.length !== ids.length) throw notFound();
      const sent = new Map(records.map((record) => [record.id, record.version]));
      const blocked = rows.filter(
        (row) => row.status === "received" || row.version !== sent.get(row.id),
      );
      if (blocked.length > 0) {
        throw recordsChanged(blocked.map((row) => `${row.bookingReference} · ${row.supplierName}`));
      }
      await tx
        .update(commissions)
        .set({
          status: "received",
          receivedOn: day,
          paymentReference: reference ?? null,
          version: sql`${commissions.version} + 1`,
        })
        .where(inArray(commissions.id, ids));
      for (const row of rows) {
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "commission.marked_received",
          entityType: "commission",
          entityId: row.id,
          metadata: { receivedOn: day, paymentReference: reference ?? null },
          requestId: c.get("requestId"),
        });
      }
    });
    return c.json({ data: { count: records.length } });
  })
```

Append the adjustment route after `.patch("/:id", ...)` (before the final `;`):

```ts
  .post("/:id/adjustments", validate("json", adjustmentBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { grossDeltaMinor, reason, version } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      // The record row stays locked until the transaction ends, so two adjustments sent at once
      // are checked one after the other and the second meets the new version.
      const [record] = await tx
        .select()
        .from(commissions)
        .where(eq(commissions.id, id))
        .for("update");
      if (!record) throw notFound();
      if (record.version !== version) throw versionConflict();
      const [sums] = await tx
        .select({
          gross: sql<number>`coalesce(sum(${commissionAdjustments.grossDeltaMinor}), 0)`.mapWith(
            Number,
          ),
          host: sql<number>`coalesce(sum(${commissionAdjustments.hostDeltaMinor}), 0)`.mapWith(
            Number,
          ),
        })
        .from(commissionAdjustments)
        .where(eq(commissionAdjustments.commissionId, id));
      const current = {
        grossMinor: record.grossMinor + (sums?.gross ?? 0),
        hostMinor: record.hostMinor + (sums?.host ?? 0),
      };
      const change = adjustmentAmounts(grossDeltaMinor, termsOf(record), current);
      const gross = current.grossMinor + change.grossMinor;
      const host = current.hostMinor + change.hostMinor;
      if (gross < 0) {
        throw fieldProblem("grossDeltaMinor", "This would take the commission below zero.");
      }
      if (host > gross) {
        throw fieldProblem(
          "grossDeltaMinor",
          "This would leave the host share above the commission.",
        );
      }
      await tx.insert(commissionAdjustments).values({
        commissionId: id,
        grossDeltaMinor: change.grossMinor,
        hostDeltaMinor: change.hostMinor,
        netDeltaMinor: change.netMinor,
        currency: record.currency,
        reason,
        actorUserId: actor.id,
      });
      // A new version, so a second submit of the same form answers 409.
      await tx
        .update(commissions)
        .set({ version: version + 1 })
        .where(eq(commissions.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "commission.adjusted",
        entityType: "commission",
        entityId: id,
        metadata: {
          grossDeltaMinor: change.grossMinor,
          hostDeltaMinor: change.hostMinor,
          netDeltaMinor: change.netMinor,
          reason,
        },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: await recordDetail(id) }, 201);
  })
```

`receivedOn` and `paymentReference` are renamed to `day` and `reference` in the bulk handler because the module already has schemas with those names.

- [ ] **Step 4: Run the tests**

Run: `bun run --cwd api test test/commission-adjustments.test.ts test/commission-received.test.ts test/commission-access.test.ts && bun run --cwd api typecheck`
Expected: all PASS; typecheck clean.

- [ ] **Step 5: Commit**

```bash
git add api/src/commission/record-routes.ts api/test/commission-adjustments.test.ts api/test/commission-received.test.ts api/test/commission-access.test.ts
git commit -m "feat(api): add commission adjustments and bulk mark received

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Commission summary and CSV export API

**Files:**
- Create: `api/src/commission/summary.ts`, `api/src/commission/export.ts`
- Modify: `api/src/commission/record-routes.ts`
- Create tests: `api/test/commission-summary.test.ts`, `api/test/commission-export.test.ts`; extend `api/test/commission-access.test.ts`

**Interfaces:**
- Consumes: `adjustmentTotals`, `currentGross`, `currentHost`, `currentNet`, `bookingDate`, `hostAgencies`, `recordWhere`, `countRecords`, `selectRecords`, `recordOrder`, `toRecordListItem`, `CommissionListItem` (Task 4); `addDays`, `daysBetween`, `nassauDateOf`, `todayInNassau` (Task 2); `termValue`, `RuleTerms` (Task 2).
- Produces:
  - `commissionSummary(filters: { from?: string; to?: string; supplierId?: string })` returning `{ currency: "USD", hasAnyRecords: boolean, totals: Totals, previous: { from, to, totals: Totals } | null, months: { month, grossMinor, hostMinor, netMinor }[], tripTypes: { type, netMinor }[], pendingBySupplier: { supplier: { id, name }, netMinor, bookings }[], hostAgency: { id, name } | null }` where `Totals = { grossMinor, hostMinor, netMinor, netReceivedMinor, netPendingMinor, pendingBookings, recordCount }`
  - `export.ts`: `textCell(value: string)`, `amountCell(minor: number)`, `percentText(bps: number)`, `ruleText(terms: RuleTerms)`, `commissionCsv(rows: CommissionListItem[])`
  - Routes `GET /api/v1/commissions/summary` → `{ data: Summary }`; `GET /api/v1/commissions/export` → `text/csv` file, 422 `TOO_MANY_ROWS` above 10,000 rows

- [ ] **Step 1: Write the failing tests**

Create `api/test/commission-summary.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { bookings } from "../src/db/schema";
import {
  addRecord,
  addRule,
  bookingWithSupplier,
  dataOf,
  get,
  makeSupplier,
  type Staff,
  send,
  signInStaff,
} from "./commission-fixtures";
import { daysFromToday } from "./helpers";

let staff: Staff;
let horizon = "";
beforeEach(async () => {
  staff = await signInStaff();
  horizon = await makeSupplier(staff, "Horizon Travel Network", "host_agency");
  // 10% with a 20% host share to Horizon, for every supplier.
  await addRule(staff, { hostAgencyId: horizon });
});

// A record on a booking made at `createdAt` (UTC).
async function recordOn(createdAt: string, supplierName: string, type: string, baseMinor: number) {
  const { booking, supplierId } = await bookingWithSupplier(staff, { supplierName, type });
  await db
    .update(bookings)
    .set({ createdAt: new Date(createdAt) })
    .where(eq(bookings.id, booking.id));
  return addRecord(staff, { bookingId: booking.id, supplierId, baseMinor });
}

// June and July 2026 hold three records; May holds one, for the prior period.
async function scenario() {
  const cruise = await recordOn("2026-06-10T15:00:00Z", "Coral Line Cruises", "cruise", 500000);
  await dataOf(
    await send(staff, "PATCH", `/api/v1/commissions/${cruise.id}`, {
      status: "received",
      receivedOn: daysFromToday(0),
      version: 1,
    }),
  );
  // 03:30 UTC on 1 July is 30 June in Nassau, so this counts in June.
  const resort = await recordOn("2026-07-01T03:30:00Z", "Azure Bay Resort", "resort", 300000);
  const pack = await recordOn("2026-07-20T15:00:00Z", "Sunstate Vacations", "package", 200000);
  await dataOf(
    await send(staff, "POST", `/api/v1/commissions/${pack.id}/adjustments`, {
      grossDeltaMinor: -5000,
      reason: "Supplier promotion",
      version: 1,
    }),
    201,
  );
  await recordOn("2026-05-15T15:00:00Z", "Harbourline Suites", "hotel", 100000);
  return { resort };
}

const range = "?from=2026-06-01&to=2026-07-31";
const summary = async (query: string) =>
  dataOf(await get(staff, `/api/v1/commissions/summary${query}`));

test("totals, Nassau booking months, trip types, pending by supplier and the prior period", async () => {
  await scenario();
  const data = await summary(range);
  expect(data.totals).toEqual({
    grossMinor: 95000,
    hostMinor: 19000,
    netMinor: 76000,
    netReceivedMinor: 40000,
    netPendingMinor: 36000,
    pendingBookings: 2,
    recordCount: 3,
  });
  expect(data.previous).toEqual({
    from: "2026-04-01",
    to: "2026-05-31",
    totals: {
      grossMinor: 10000,
      hostMinor: 2000,
      netMinor: 8000,
      netReceivedMinor: 0,
      netPendingMinor: 8000,
      pendingBookings: 1,
      recordCount: 1,
    },
  });
  expect(data.months).toEqual([
    { month: "2026-06", grossMinor: 80000, hostMinor: 16000, netMinor: 64000 },
    { month: "2026-07", grossMinor: 15000, hostMinor: 3000, netMinor: 12000 },
  ]);
  expect(data.tripTypes).toEqual([
    { type: "cruise", netMinor: 40000 },
    { type: "resort", netMinor: 24000 },
    { type: "package", netMinor: 12000 },
  ]);
  expect(data.pendingBySupplier).toEqual([
    { supplier: expect.objectContaining({ name: "Azure Bay Resort" }), netMinor: 24000, bookings: 1 },
    {
      supplier: expect.objectContaining({ name: "Sunstate Vacations" }),
      netMinor: 12000,
      bookings: 1,
    },
  ]);
  expect(data.hostAgency).toEqual({ id: horizon, name: "Horizon Travel Network" });
  expect(data.hasAnyRecords).toBe(true);
});

test("a supplier filter narrows everything, and empty months show as zero", async () => {
  const { resort } = await scenario();
  const data = await summary(`${range}&supplierId=${resort.supplier.id}`);
  expect(data.totals).toMatchObject({ grossMinor: 30000, netMinor: 24000, recordCount: 1 });
  expect(data.months).toEqual([
    { month: "2026-06", grossMinor: 30000, hostMinor: 6000, netMinor: 24000 },
    { month: "2026-07", grossMinor: 0, hostMinor: 0, netMinor: 0 },
  ]);
  expect(data.previous.totals.recordCount).toBe(0);
});

test("without dates there is no prior period; an empty database says so", async () => {
  expect(await summary("")).toMatchObject({
    hasAnyRecords: false,
    previous: null,
    months: [],
    totals: { grossMinor: 0, recordCount: 0 },
  });
  await scenario();
  const all = await summary("");
  expect(all.totals.recordCount).toBe(4);
  expect(all.months.map((m: { month: string }) => m.month)).toEqual([
    "2026-05",
    "2026-06",
    "2026-07",
  ]);
});

test("the host agency is named only when every record in range names the same one", async () => {
  await scenario();
  const other = await bookingWithSupplier(staff, { supplierName: "Atlas Rail & Tours" });
  await addRule(staff, { level: "supplier", supplierId: other.supplierId });
  await db
    .update(bookings)
    .set({ createdAt: new Date("2026-06-15T15:00:00Z") })
    .where(eq(bookings.id, other.booking.id));
  await addRecord(staff, {
    bookingId: other.booking.id,
    supplierId: other.supplierId,
    baseMinor: 100000,
  });
  expect((await summary(range)).hostAgency).toBeNull();
});

test("the end date can't come before the start date", async () => {
  const res = await get(staff, "/api/v1/commissions/summary?from=2026-07-01&to=2026-06-01");
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.to).toEqual([
    "The end date can't be before the start date.",
  ]);
});

test("the export's net column adds up to the summary's net for the same filters", async () => {
  await scenario();
  const csv = await (await get(staff, `/api/v1/commissions/export${range}`)).text();
  const rows = csv.trim().split("\r\n").slice(1);
  // Net is the tenth column; "640.00" becomes 64000 cents.
  const netCents = rows.map((row) => Number(row.split(",")[9]?.replace(".", "")));
  expect(rows).toHaveLength(3);
  expect(netCents.reduce((sum, cents) => sum + cents, 0)).toBe(
    (await summary(range)).totals.netMinor,
  );
});
```

Create `api/test/commission-export.test.ts`:

```ts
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
```

In `api/test/commission-access.test.ts`, add to `routes`:

```ts
  ["GET", "/api/v1/commissions/summary"],
  ["GET", "/api/v1/commissions/export"],
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd api test test/commission-summary.test.ts test/commission-export.test.ts`
Expected: FAIL with "Cannot find module '../src/commission/export'".

- [ ] **Step 3: Write the summary**

Create `api/src/commission/summary.ts`:

```ts
import { and, count, eq, type SQL, sql } from "drizzle-orm";
import { addDays, daysBetween } from "../dates";
import { db } from "../db/client";
import { bookings, commissions, suppliers } from "../db/schema";
import {
  adjustmentTotals,
  bookingDate,
  currentGross,
  currentHost,
  currentNet,
  hostAgencies,
} from "./queries";

export type SummaryFilters = { from?: string; to?: string; supplierId?: string };

const sumOf = (amount: SQL) => sql<number>`coalesce(sum(${amount}), 0)`.mapWith(Number);
const sumWhen = (amount: SQL, status: "pending" | "received") =>
  sql<number>`coalesce(sum(${amount}) FILTER (WHERE ${commissions.status} = ${status}), 0)`.mapWith(
    Number,
  );

// The Nassau month a booking was made in, like "2026-07".
const bookingMonth = sql<string>`to_char(${bookings.createdAt} AT TIME ZONE 'America/Nassau', 'YYYY-MM')`;

// "2026-07" becomes "2026-08". Day 1 plus 32 days always lands in the next month.
const nextMonth = (month: string) => addDays(`${month}-01`, 32).slice(0, 7);

// Every month from `from` to `to`, so a month with no commission still gets a bar.
function monthsBetween(from: string, to: string) {
  const months: string[] = [];
  for (let month = from.slice(0, 7); month <= to.slice(0, 7); month = nextMonth(month)) {
    months.push(month);
  }
  return months;
}

function summaryWhere({ from, to, supplierId }: SummaryFilters) {
  const conditions: SQL[] = [];
  if (supplierId) conditions.push(eq(commissions.supplierId, supplierId));
  if (from) conditions.push(sql`${bookingDate} >= ${from}`);
  if (to) conditions.push(sql`${bookingDate} <= ${to}`);
  return and(...conditions);
}

async function totalsFor(where: SQL | undefined) {
  const [row] = await db
    .select({
      grossMinor: sumOf(currentGross),
      hostMinor: sumOf(currentHost),
      netMinor: sumOf(currentNet),
      netReceivedMinor: sumWhen(currentNet, "received"),
      netPendingMinor: sumWhen(currentNet, "pending"),
      // Bookings with at least one record still waiting on the supplier.
      pendingBookings: sql<number>`count(DISTINCT ${commissions.bookingId}) FILTER (WHERE ${commissions.status} = 'pending')`.mapWith(
        Number,
      ),
      recordCount: count(),
    })
    .from(commissions)
    .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
    .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
    .where(where);
  if (!row) throw new Error("A totals query returned no row");
  return row;
}

// A25 figures and charts, and A23's pending net (spec, "A25 Commission dashboard").
export async function commissionSummary(filters: SummaryFilters) {
  const where = summaryWhere(filters);
  const { from, to } = filters;
  // The period of equal length just before, for the "vs previous period" change.
  const previousRange =
    from && to ? { from: addDays(from, -(daysBetween(from, to) + 1)), to: addDays(from, -1) } : null;
  const [totals, previousTotals, monthRows, tripTypes, pending, agencies, anyRecord] =
    await Promise.all([
      totalsFor(where),
      previousRange ? totalsFor(summaryWhere({ ...filters, ...previousRange })) : null,
      db
        .select({
          month: bookingMonth,
          grossMinor: sumOf(currentGross),
          hostMinor: sumOf(currentHost),
          netMinor: sumOf(currentNet),
        })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
        .where(where)
        .groupBy(bookingMonth)
        .orderBy(bookingMonth),
      db
        .select({ type: bookings.type, netMinor: sumOf(currentNet) })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
        .where(where)
        .groupBy(bookings.type),
      db
        .select({
          supplierId: commissions.supplierId,
          supplierName: suppliers.name,
          netMinor: sumOf(currentNet),
          bookings: sql<number>`count(DISTINCT ${commissions.bookingId})`.mapWith(Number),
        })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .innerJoin(suppliers, eq(suppliers.id, commissions.supplierId))
        .leftJoin(adjustmentTotals, eq(adjustmentTotals.commissionId, commissions.id))
        .where(and(where, eq(commissions.status, "pending")))
        .groupBy(commissions.supplierId, suppliers.name),
      // Two rows are enough to know the agencies differ.
      db
        .selectDistinct({ id: commissions.hostAgencyId, name: hostAgencies.name })
        .from(commissions)
        .innerJoin(bookings, eq(bookings.id, commissions.bookingId))
        .leftJoin(hostAgencies, eq(hostAgencies.id, commissions.hostAgencyId))
        .where(where)
        .limit(2),
      db.select({ id: commissions.id }).from(commissions).limit(1),
    ]);

  const byMonth = new Map(monthRows.map((row) => [row.month, row]));
  const months = (from && to ? monthsBetween(from, to) : monthRows.map((row) => row.month)).map(
    (month) => byMonth.get(month) ?? { month, grossMinor: 0, hostMinor: 0, netMinor: 0 },
  );
  const [agency] = agencies;
  return {
    currency: "USD",
    hasAnyRecords: anyRecord.length > 0,
    totals,
    previous: previousRange && previousTotals ? { ...previousRange, totals: previousTotals } : null,
    months,
    tripTypes: tripTypes.sort((a, b) => b.netMinor - a.netMinor),
    pendingBySupplier: pending
      .map((row) => ({
        supplier: { id: row.supplierId, name: row.supplierName },
        netMinor: row.netMinor,
        bookings: row.bookings,
      }))
      .sort((a, b) => b.netMinor - a.netMinor || a.supplier.name.localeCompare(b.supplier.name)),
    // "20% to Horizon Travel Network" only when every record in range names the same agency.
    hostAgency:
      agencies.length === 1 && agency?.id && agency.name
        ? { id: agency.id, name: agency.name }
        : null,
  };
}
```

- [ ] **Step 4: Write the CSV builder**

Create `api/src/commission/export.ts`:

```ts
import { nassauDateOf } from "../dates";
import { type RuleTerms, termValue } from "./math";
import type { CommissionListItem } from "./queries";

// Excel runs a cell that starts with one of these as a formula. A leading ' shows it as text.
const FORMULA_START = /^[=+\-@\t\r]/;

// Every text cell is quoted; quotes inside are doubled (RFC 4180).
export function textCell(value: string) {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

// 71760 becomes 717.60, a plain decimal Excel can add up. Written from integers, never text a
// person typed, so it skips the formula guard.
export function amountCell(minor: number) {
  const sign = minor < 0 ? "-" : "";
  const absolute = Math.abs(minor);
  return `${sign}${Math.floor(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

// 1200 becomes "12%", 1250 "12.5%", 1205 "12.05%".
export function percentText(bps: number) {
  const fraction = bps % 100;
  if (fraction === 0) return `${bps / 100}%`;
  return `${Math.floor(bps / 100)}.${String(fraction).padStart(2, "0").replace(/0$/, "")}%`;
}

const dollars = (minor: number) =>
  `$${Math.floor(minor / 100).toLocaleString("en-US")}.${String(minor % 100).padStart(2, "0")}`;

// "12%" or "Fixed $600.00", as A27's Rule column shows it.
export const ruleText = (terms: RuleTerms) =>
  terms.commissionType === "percentage"
    ? percentText(termValue(terms.rateBps, "rateBps"))
    : `Fixed ${dollars(termValue(terms.fixedMinor, "fixedMinor"))}`;

const tripTypeLabel = { hotel: "Hotel", resort: "Resort", cruise: "Cruise", package: "Package" };
const statusLabel = { pending: "Pending", received: "Received" };

const HEADER = [
  "Booking",
  "Client",
  "Supplier",
  "Trip type",
  "Booking date",
  "Rule",
  "Base",
  "Gross",
  "Host share",
  "Net",
  "Currency",
  "Status",
  "Expected date",
  "Received date",
  "Payment reference",
  "Adjustments",
];

// One row per record, with current values (spec, "Export").
export function commissionCsv(rows: CommissionListItem[]) {
  const lines = [
    HEADER.map(textCell),
    ...rows.map((row) => [
      textCell(row.booking.reference),
      textCell(row.client.name),
      textCell(row.supplier.name),
      textCell(tripTypeLabel[row.booking.type]),
      textCell(nassauDateOf(row.booking.createdAt)),
      textCell(ruleText(row.terms)),
      amountCell(row.baseMinor),
      amountCell(row.grossMinor),
      amountCell(row.hostMinor),
      amountCell(row.netMinor),
      textCell(row.currency),
      textCell(statusLabel[row.status]),
      textCell(row.expectedOn ?? ""),
      textCell(row.receivedOn ?? ""),
      textCell(row.paymentReference ?? ""),
      String(row.adjustmentCount),
    ]),
  ];
  // The byte order mark tells Excel the file is UTF-8, so accented names show correctly.
  return `﻿${lines.map((cells) => cells.join(",")).join("\r\n")}\r\n`;
}
```

- [ ] **Step 5: Add the two routes**

In `api/src/commission/record-routes.ts`, import:

```ts
import { commissionCsv } from "./export";
import { commissionSummary } from "./summary";
```

Add below `listParams`:

```ts
const exportParams = listParams.omit({ page: true, limit: true });

const summaryParams = z
  .object({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    supplierId: z.uuid().optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    message: "The end date can't be before the start date.",
    path: ["to"],
  });

// One row per booking and supplier stays small, so the file is built on the request.
const EXPORT_MAX_ROWS = 10_000;
```

Insert both routes right after `.get("/", ...)`, before `.post("/mark-received", ...)` and `.get("/:id", ...)` (Hono tries routes in the order they are added, and `/:id` would otherwise read "summary" as an id):

```ts
  .get("/summary", validate("query", summaryParams), async (c) => {
    return c.json({ data: await commissionSummary(c.req.valid("query")) });
  })
  .get("/export", validate("query", exportParams), async (c) => {
    const where = recordWhere(c.req.valid("query"));
    if ((await countRecords(where)) > EXPORT_MAX_ROWS) {
      throw new AppError(422, "TOO_MANY_ROWS", "Too many rows to export. Narrow the dates.");
    }
    const rows = await selectRecords()
      .where(where)
      .orderBy(...recordOrder);
    return c.body(commissionCsv(rows.map(toRecordListItem)), 200, {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="commission-${todayInNassau()}.csv"`,
    });
  })
```

- [ ] **Step 6: Run the API checks**

Run: `bun run --cwd api test && bun run --cwd api typecheck && bun run lint`
Expected: the whole API suite PASSES (the 10,001-row test takes a few seconds); typecheck and lint clean.

- [ ] **Step 7: Commit**

```bash
git add api/src/commission api/test/commission-summary.test.ts api/test/commission-export.test.ts api/test/commission-access.test.ts
git commit -m "feat(api): add the commission summary and Excel-compatible CSV export

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: Web commission arithmetic, labels and queries

**Files:**
- Modify: `web/src/lib/money.ts`, `web/src/lib/api.ts`, `web/src/features/bookings/queries.ts`
- Create: `web/src/lib/download.ts`, `web/src/features/commission/math.ts`, `web/src/features/commission/queries.ts`, `web/src/features/commission/labels.tsx`, `web/src/features/commission/amount-figures.tsx`
- Test: `web/test/commission-math.test.ts`; extend `web/test/money.test.ts`; add fixtures to `web/test/fixtures.ts`

**Interfaces:**
- Consumes: the API routes of Tasks 3 to 6 through the typed client.
- Produces:
  - `lib/money.ts`: `parseMoneyChange(text: string): number | null`, `formatMoneyCompact(minor: number): string`
  - `lib/api.ts`: `readFile(request): Promise<Blob>`; `lib/download.ts`: `saveFile(blob: Blob, fileName: string): void`
  - `features/bookings/queries.ts`: `type BookingOption = { id, reference, title, clientName }`, `bookingOptionsQuery(q)`
  - `features/commission/queries.ts`: types `CommissionRule`, `RuleLevel`, `RuleTerms`, `ValueType`, `CommissionListItem`, `CommissionDetail`, `CommissionStatus`, `CommissionSummary`, `CommissionFilters`, `SummaryFilters`; constants `RULES_PAGE_SIZE = 25`, `COMMISSION_PAGE_SIZE = 25`; `commissionRulesQuery(filters)`, `commissionRuleQuery(id)`, `applicableRuleQuery(bookingId, supplierId)`, `commissionListQuery(search)`, `commissionQuery(id)`, `commissionSummaryQuery(filters)`, `supplierChoicesQuery`, `hostAgencyChoicesQuery`, `refreshCommission(queryClient)`, `downloadCommissionExport(filters)`
  - `features/commission/math.ts`: `MAX_RULE_FIXED_MINOR`, `type Amounts`, `shareOf`, `commissionAmounts(baseMinor, terms): Amounts | null`, `adjustmentAmounts(grossDeltaMinor, terms, current): Amounts | null`, `parsePercent(text): number | null`, `percentInput(bps): string`
  - `features/commission/labels.tsx`: `percentText`, `rateText`, `ruleText`, `hostShareText`, `ruleSummary`, `appliesToText`, `valueTypeLabel`, `CommissionStatusBadge`, `InternalBadge`
  - `features/commission/amount-figures.tsx`: `AmountFigures({ amounts })`
  - Test fixtures: `commissionRuleRecord`, `commissionListRecord`, `commissionDetailRecord`

- [ ] **Step 1: Write the failing tests**

Create `web/test/commission-math.test.ts`:

```ts
import { expect, test } from "bun:test";
import {
  appliesToText,
  hostShareText,
  percentText,
  rateText,
  ruleSummary,
  ruleText,
} from "@/features/commission/labels";
import {
  adjustmentAmounts,
  commissionAmounts,
  parsePercent,
  shareOf,
} from "@/features/commission/math";
import type { RuleTerms } from "@/features/commission/queries";
import { commissionRuleRecord } from "./fixtures";

const percent = (rateBps: number, hostShareBps: number): RuleTerms => ({
  commissionType: "percentage",
  rateBps,
  fixedMinor: null,
  hostShareType: "percentage",
  hostShareBps,
  hostShareMinor: null,
});
const fixedHost = (rateBps: number, hostShareMinor: number): RuleTerms => ({
  ...percent(rateBps, 0),
  hostShareType: "fixed",
  hostShareBps: null,
  hostShareMinor,
});

// The same examples as the API's tests (spec, "Arithmetic").
test("the preview arithmetic matches the spec's examples", () => {
  expect(commissionAmounts(598000, percent(1200, 2000))).toEqual({
    grossMinor: 71760,
    hostMinor: 14352,
    netMinor: 57408,
  });
  expect(commissionAmounts(500000, percent(1000, 2000))).toEqual({
    grossMinor: 50000,
    hostMinor: 10000,
    netMinor: 40000,
  });
  expect(
    commissionAmounts(745000, {
      ...percent(1000, 2000),
      commissionType: "fixed",
      rateBps: null,
      fixedMinor: 60000,
    }),
  ).toEqual({ grossMinor: 60000, hostMinor: 12000, netMinor: 48000 });
  expect(commissionAmounts(598000, fixedHost(1200, 10000))).toEqual({
    grossMinor: 71760,
    hostMinor: 10000,
    netMinor: 61760,
  });
  expect(commissionAmounts(5, percent(1000, 2000))).toEqual({
    grossMinor: 1,
    hostMinor: 0,
    netMinor: 1,
  });
});

test("halves round away from zero, and missing terms give no numbers", () => {
  expect(shareOf(5, 1000)).toBe(1);
  expect(shareOf(-5, 1000)).toBe(-1);
  expect(Object.is(shareOf(-4, 1000), 0)).toBe(true);
  expect(commissionAmounts(598000, { ...percent(1200, 2000), rateBps: null })).toBeNull();
});

test("adjustments follow the record's host share", () => {
  const current = { grossMinor: 71760, hostMinor: 14352 };
  expect(adjustmentAmounts(-5000, percent(1200, 2000), current)).toEqual({
    grossMinor: -5000,
    hostMinor: -1000,
    netMinor: -4000,
  });
  expect(
    adjustmentAmounts(-71760, fixedHost(1200, 10000), { grossMinor: 71760, hostMinor: 10000 }),
  ).toEqual({ grossMinor: -71760, hostMinor: -10000, netMinor: -61760 });
});

test("percent text is read and written in basis points", () => {
  expect(parsePercent("12")).toBe(1200);
  expect(parsePercent(" 12.5% ")).toBe(1250);
  expect(parsePercent("0")).toBe(0);
  expect(parsePercent("100")).toBe(10000);
  for (const bad of ["", "abc", "100.01", "12.345", "-1"]) expect(parsePercent(bad)).toBeNull();
  expect(percentText(1250)).toBe("12.5%");
  expect(percentText(1205)).toBe("12.05%");
});

test("rules read the way the screens show them", () => {
  const coral = commissionRuleRecord();
  expect(ruleText(coral.terms)).toBe("12%");
  expect(rateText(coral.terms)).toBe("12%");
  expect(hostShareText(coral.terms)).toBe("20%");
  expect(ruleSummary(coral)).toBe("12%, host share 20% to Horizon Travel Network");
  const fixed = { ...percent(1000, 2000), commissionType: "fixed" as const, rateBps: null, fixedMinor: 60000 };
  expect(ruleText(fixed)).toBe("Fixed $600.00");
  expect(rateText(fixed)).toBe("$600.00");
  expect(hostShareText(fixedHost(1200, 10000))).toBe("$100.00");
  expect(appliesToText(coral)).toBe("Coral Line Cruises");
  expect(appliesToText(commissionRuleRecord({ level: "default", supplier: null }))).toBe(
    "All suppliers (default)",
  );
  expect(
    appliesToText(
      commissionRuleRecord({
        level: "booking",
        supplier: { id: "s2", name: "Azure Bay Resort" },
        booking: { id: "b2", reference: "BK-1044" },
      }),
    ),
  ).toBe("BK-1044 · Azure Bay Resort (booking override)");
});
```

In `web/test/money.test.ts`, add `formatMoneyCompact, parseMoneyChange` to the import and append:

```ts
test("parseMoneyChange keeps the sign of a typed change", () => {
  expect(parseMoneyChange("-120.00")).toBe(-12000);
  expect(parseMoneyChange("−50")).toBe(-5000);
  expect(parseMoneyChange("+45.5")).toBe(4550);
  expect(parseMoneyChange("$1,000")).toBe(100000);
  for (const bad of ["", "-", "--5", "abc"]) expect(parseMoneyChange(bad)).toBeNull();
});

test("formatMoneyCompact shortens large amounts for charts", () => {
  expect(formatMoneyCompact(3260000)).toBe("$32.6K");
  expect(formatMoneyCompact(45000)).toBe("$450");
});
```

Append to `web/test/fixtures.ts`:

```ts
// A commission rule as GET /api/v1/commission-rules returns it: Coral Line Cruises, 12% with a
// 20% host share to Horizon.
export function commissionRuleRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "rule1",
    level: "supplier" as "default" | "supplier" | "booking",
    supplier: { id: "s1", name: "Coral Line Cruises" } as { id: string; name: string } | null,
    booking: null as { id: string; reference: string } | null,
    terms: {
      commissionType: "percentage" as "percentage" | "fixed",
      rateBps: 1200 as number | null,
      fixedMinor: null as number | null,
      hostShareType: "percentage" as "percentage" | "fixed",
      hostShareBps: 2000 as number | null,
      hostShareMinor: null as number | null,
    },
    hostAgency: { id: "h1", name: "Horizon Travel Network" } as { id: string; name: string } | null,
    currency: "USD",
    updatedAt: "2026-12-10T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}

// A commission record as GET /api/v1/commissions lists it: design p.36's $5,980.00 at 12%.
export function commissionListRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "cm1",
    booking: {
      id: "b1",
      reference: "BK-1048",
      type: "cruise",
      createdAt: "2026-12-07T14:00:00.000Z",
    },
    client: { id: "c1", name: "Tamika Rolle" },
    supplier: { id: "s1", name: "Coral Line Cruises" },
    terms: commissionRuleRecord().terms,
    hostAgency: { id: "h1", name: "Horizon Travel Network" },
    baseMinor: 598000,
    grossMinor: 71760,
    hostMinor: 14352,
    netMinor: 57408,
    currency: "USD",
    status: "pending",
    expectedOn: "2027-04-05",
    receivedOn: null,
    paymentReference: null,
    adjustmentCount: 0,
    version: 1,
    ...overrides,
  };
}

// GET /api/v1/commissions/:id: the list record plus its original values and adjustments.
export function commissionDetailRecord(overrides: Record<string, unknown> = {}) {
  return {
    ...commissionListRecord(),
    ruleId: "rule1",
    original: { grossMinor: 71760, hostMinor: 14352, netMinor: 57408 },
    adjustments: [] as object[],
    createdAt: "2026-12-08T15:00:00.000Z",
    ...overrides,
  };
}
```

The rule fixture spells out its nullable types because the label helpers take the API's types; the other fixtures only travel as fake JSON.

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/commission-math.test.ts test/money.test.ts`
Expected: FAIL with "Cannot find module '@/features/commission/labels'"; the money tests fail on the missing exports.

- [ ] **Step 3: Add the money helpers**

Append to `web/src/lib/money.ts`:

```ts
// A typed change, like "-120.00", "−50" or "+45.5". Keeps the sign; null when the rest is not
// an amount.
export function parseMoneyChange(text: string): number | null {
  const trimmed = text.trim();
  const amount = parseMoney(trimmed.replace(/^[-−+]/, ""));
  if (amount === null) return null;
  return /^[-−]/.test(trimmed) ? 0 - amount : amount;
}

const compactDollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

// 3260000 becomes "$32.6K", for chart labels and figure cards. Display only: the division is
// never stored, and every chart has the exact amounts beside it.
export const formatMoneyCompact = (minor: number) => compactDollars.format(minor / 100);
```

- [ ] **Step 4: Add file downloads**

In `web/src/lib/api.ts`, add after `expectOk`:

```ts
// For endpoints that answer with a file, like the commission CSV.
export async function readFile(
  request: Promise<{
    ok: boolean;
    status: number;
    json(): Promise<unknown>;
    blob(): Promise<Blob>;
  }>,
): Promise<Blob> {
  const res = await request.catch(() => {
    throw networkError();
  });
  if (!res.ok) throw await toApiError(res);
  return res.blob();
}
```

Create `web/src/lib/download.ts`:

```ts
// Hands a downloaded file to the browser to save as `fileName`.
export function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Released once the click has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
```

- [ ] **Step 5: Add the booking search**

Append to `web/src/features/bookings/queries.ts`:

```ts
export type BookingOption = { id: string; reference: string; title: string; clientName: string };

// Commission forms' booking search: up to 8 open bookings matching the search, newest first.
// Only the fields the picker shows are kept.
export const bookingOptionsQuery = (q: string) =>
  queryOptions({
    queryKey: ["bookings", "options", q],
    queryFn: async (): Promise<BookingOption[]> => {
      const page = await readJson(client.bookings.$get({ query: { q, limit: "8" } }));
      return page.data.map(({ id, reference, title, client }) => ({
        id,
        reference,
        title,
        clientName: client.name,
      }));
    },
    placeholderData: keepPreviousData,
  });
```

- [ ] **Step 6: Write the commission queries**

Create `web/src/features/commission/queries.ts`:

```ts
import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readFile, readJson } from "@/lib/api";
import { saveFile } from "@/lib/download";
import { todayInNassau } from "@/lib/format";

const rules = client["commission-rules"];

export type CommissionRuleList = InferResponseType<typeof rules.$get>;
export type CommissionRule = CommissionRuleList["data"][number];
export type RuleLevel = CommissionRule["level"];
export type RuleTerms = CommissionRule["terms"];
export type ValueType = RuleTerms["commissionType"];
export type CommissionList = InferResponseType<typeof client.commissions.$get>;
export type CommissionListItem = CommissionList["data"][number];
export type CommissionStatus = CommissionListItem["status"];
export type CommissionDetail = InferResponseType<
  (typeof client.commissions)[":id"]["$get"]
>["data"];
export type CommissionSummary = InferResponseType<
  typeof client.commissions.summary.$get
>["data"];

export const RULES_PAGE_SIZE = 25;
export const COMMISSION_PAGE_SIZE = 25;

export type RuleListFilters = {
  page: number;
  limit?: number;
  level?: RuleLevel;
  supplierId?: string;
  bookingId?: string;
};

export const commissionRulesQuery = (filters: RuleListFilters) =>
  queryOptions({
    queryKey: ["commission", "rules", "list", filters],
    queryFn: () =>
      readJson(
        rules.$get({
          query: {
            page: String(filters.page),
            limit: String(filters.limit ?? RULES_PAGE_SIZE),
            level: filters.level,
            supplierId: filters.supplierId,
            bookingId: filters.bookingId,
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const commissionRuleQuery = (id: string) =>
  queryOptions({
    queryKey: ["commission", "rules", "detail", id],
    queryFn: async () => (await readJson(rules[":id"].$get({ param: { id } }))).data,
  });

// The rule a new record would use. 404 NO_RULE when none applies.
export const applicableRuleQuery = (bookingId: string, supplierId: string) =>
  queryOptions({
    queryKey: ["commission", "rules", "applicable", bookingId, supplierId],
    queryFn: async () =>
      (await readJson(rules.applicable.$get({ query: { bookingId, supplierId } }))).data,
  });

export type CommissionFilters = {
  q?: string;
  status?: CommissionStatus;
  supplierId?: string;
  bookingId?: string;
  from?: string;
  to?: string;
};

const filterQuery = (filters: CommissionFilters) => ({
  q: filters.q,
  status: filters.status,
  supplierId: filters.supplierId,
  bookingId: filters.bookingId,
  from: filters.from,
  to: filters.to,
});

export const commissionListQuery = (
  search: CommissionFilters & { page: number; limit?: number },
) =>
  queryOptions({
    queryKey: ["commission", "records", "list", search],
    queryFn: () =>
      readJson(
        client.commissions.$get({
          query: {
            page: String(search.page),
            limit: String(search.limit ?? COMMISSION_PAGE_SIZE),
            ...filterQuery(search),
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const commissionQuery = (id: string) =>
  queryOptions({
    queryKey: ["commission", "records", "detail", id],
    queryFn: async () =>
      (await readJson(client.commissions[":id"].$get({ param: { id } }))).data,
  });

export type SummaryFilters = { from?: string; to?: string; supplierId?: string };

export const commissionSummaryQuery = (filters: SummaryFilters) =>
  queryOptions({
    queryKey: ["commission", "summary", filters],
    queryFn: async () =>
      (await readJson(client.commissions.summary.$get({ query: filters }))).data,
    placeholderData: keepPreviousData,
  });

// Rules, records, the summary and the panels on A15 and A23.
export const refreshCommission = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["commission"] });

// The supplier filter's choices on A25 and A27.
// ponytail: the first 100 suppliers by name; switch to a search picker if Ka'Mello passes 100.
export const supplierChoicesQuery = queryOptions({
  queryKey: ["suppliers", "choices"],
  queryFn: async () => {
    const page = await readJson(client.suppliers.$get({ query: { limit: "100" } }));
    return page.data.map(({ id, name }) => ({ id, name }));
  },
});

// Who a host share can go to: active suppliers in the Host agency category.
export const hostAgencyChoicesQuery = queryOptions({
  queryKey: ["suppliers", "host-agencies"],
  queryFn: async () => {
    const page = await readJson(
      client.suppliers.$get({
        query: { category: "host_agency", status: "active", limit: "100" },
      }),
    );
    return page.data.map(({ id, name }) => ({ id, name }));
  },
});

// Saves the CSV the API builds for these filters.
export async function downloadCommissionExport(filters: CommissionFilters) {
  const blob = await readFile(client.commissions.export.$get({ query: filterQuery(filters) }));
  saveFile(blob, `commission-${todayInNassau()}.csv`);
}
```

- [ ] **Step 7: Write the arithmetic and labels**

Create `web/src/features/commission/math.ts`:

```ts
import type { RuleTerms } from "./queries";

// The same arithmetic as the API (api/src/commission/math.ts), so a preview shows exactly what
// is saved. Both have tests with the spec's examples.
const BPS_PER_WHOLE = 10_000;
// $100,000.00, the API's MAX_RULE_FIXED_MINOR.
export const MAX_RULE_FIXED_MINOR = 10_000_000;

export type Amounts = { grossMinor: number; hostMinor: number; netMinor: number };

// amount × bps / 10000, to the nearest cent, halves away from zero.
export function shareOf(amountMinor: number, bps: number) {
  const rounded = Math.round(Math.abs(amountMinor * bps) / BPS_PER_WHOLE);
  // "0 - rounded" rather than "-rounded", which gives -0 for a zero share.
  return amountMinor < 0 ? 0 - rounded : rounded;
}

// What the rule takes before the host share. Null while a form is half filled in.
function grossOf(baseMinor: number, terms: RuleTerms) {
  if (terms.commissionType === "fixed") return terms.fixedMinor;
  return terms.rateBps === null ? null : shareOf(baseMinor, terms.rateBps);
}

function hostOf(grossMinor: number, terms: RuleTerms) {
  if (terms.hostShareType === "fixed") return terms.hostShareMinor;
  return terms.hostShareBps === null ? null : shareOf(grossMinor, terms.hostShareBps);
}

// Null while a form is half filled in and a value is missing.
export function commissionAmounts(baseMinor: number, terms: RuleTerms): Amounts | null {
  const grossMinor = grossOf(baseMinor, terms);
  if (grossMinor === null) return null;
  const hostMinor = hostOf(grossMinor, terms);
  if (hostMinor === null) return null;
  return { grossMinor, hostMinor, netMinor: grossMinor - hostMinor };
}

// The host share and net change that go with a gross change. A fixed host share stays fixed
// but never above the gross (plan decision 3).
export function adjustmentAmounts(
  grossDeltaMinor: number,
  terms: RuleTerms,
  current: { grossMinor: number; hostMinor: number },
): Amounts | null {
  let hostMinor: number;
  if (terms.hostShareType === "percentage") {
    if (terms.hostShareBps === null) return null;
    hostMinor = shareOf(grossDeltaMinor, terms.hostShareBps);
  } else {
    if (terms.hostShareMinor === null) return null;
    const newGross = Math.max(0, current.grossMinor + grossDeltaMinor);
    hostMinor = Math.min(terms.hostShareMinor, newGross) - current.hostMinor;
  }
  return { grossMinor: grossDeltaMinor, hostMinor, netMinor: grossDeltaMinor - hostMinor };
}

// "12", "12.5" or "12.50%" becomes 1200 or 1250 basis points. Null for anything else,
// including more than 100%.
export function parsePercent(text: string): number | null {
  const match = /^(\d{1,3})(?:\.(\d{1,2}))?$/.exec(text.trim().replace(/\s*%$/, ""));
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return bps <= BPS_PER_WHOLE ? bps : null;
}

// 1250 becomes "12.5": the value a percent field starts with.
export function percentInput(bps: number) {
  const fraction = bps % 100;
  if (fraction === 0) return String(bps / 100);
  return `${Math.floor(bps / 100)}.${String(fraction).padStart(2, "0").replace(/0$/, "")}`;
}
```

Create `web/src/features/commission/labels.tsx`:

```tsx
import { Badge } from "@/components/ui/badge";
import { formatMoney } from "@/lib/money";
import { percentInput } from "./math";
import type { CommissionRule, CommissionStatus, RuleTerms, ValueType } from "./queries";

export const percentText = (bps: number) => `${percentInput(bps)}%`;

// The API's database checks guarantee each type's value; "?? 0" only satisfies the nullable type.

// "12%" or "$600.00": A26's Rate column.
export const rateText = (terms: RuleTerms) =>
  terms.commissionType === "percentage"
    ? percentText(terms.rateBps ?? 0)
    : formatMoney(terms.fixedMinor ?? 0, "USD");

// "12%" or "Fixed $600.00": A27's Rule column.
export const ruleText = (terms: RuleTerms) =>
  terms.commissionType === "percentage" ? rateText(terms) : `Fixed ${rateText(terms)}`;

// "20%" or "$100.00".
export const hostShareText = (terms: RuleTerms) =>
  terms.hostShareType === "percentage"
    ? percentText(terms.hostShareBps ?? 0)
    : formatMoney(terms.hostShareMinor ?? 0, "USD");

// "12%, host share 20% to Horizon Travel Network"
export const ruleSummary = (rule: { terms: RuleTerms; hostAgency: { name: string } | null }) =>
  `${ruleText(rule.terms)}, host share ${hostShareText(rule.terms)}${rule.hostAgency ? ` to ${rule.hostAgency.name}` : ""}`;

export const valueTypeLabel: Record<ValueType, string> = {
  percentage: "Percentage",
  fixed: "Fixed amount",
};

// A26's "Applies to" column.
export function appliesToText(rule: Pick<CommissionRule, "level" | "supplier" | "booking">) {
  if (rule.level === "default") return "All suppliers (default)";
  if (rule.level === "supplier") return rule.supplier?.name ?? "";
  return `${rule.booking?.reference ?? ""} · ${rule.supplier?.name ?? ""} (booking override)`;
}

const statusBadge: Record<
  CommissionStatus,
  { label: string; variant: "warning" | "success" }
> = {
  pending: { label: "Pending", variant: "warning" },
  received: { label: "Received", variant: "success" },
};

export function CommissionStatusBadge({ value }: { value: CommissionStatus }) {
  return <Badge variant={statusBadge[value].variant}>{statusBadge[value].label}</Badge>;
}

// Commission is money the client never sees; panels on client-related pages say so.
export function InternalBadge() {
  return <Badge variant="highlight">Internal</Badge>;
}
```

Create `web/src/features/commission/amount-figures.tsx`:

```tsx
import { formatMoney } from "@/lib/money";
import type { Amounts } from "./math";

// Gross, host share and net, as the previews and the A15 panel show them.
export function AmountFigures({ amounts }: { amounts: Amounts }) {
  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 tabular-nums">
        <dt className="text-muted-foreground">Gross commission</dt>
        <dd className="text-right">{formatMoney(amounts.grossMinor, "USD")}</dd>
        <dt className="text-muted-foreground">Host share</dt>
        <dd className="text-right">{formatMoney(-amounts.hostMinor, "USD")}</dd>
        <dt className="border-t pt-2 font-medium">Net to Ka'Mello</dt>
        <dd className="border-t pt-2 text-right font-semibold">
          {formatMoney(amounts.netMinor, "USD")}
        </dd>
      </dl>
      {amounts.hostMinor > amounts.grossMinor && (
        <p className="text-destructive">The fixed host share is more than the commission.</p>
      )}
    </div>
  );
}
```

- [ ] **Step 8: Run the tests**

Run: `bun run --cwd web test test/commission-math.test.ts test/money.test.ts`
Expected: PASS.

- [ ] **Step 9: Typecheck, lint and commit**

Run: `bun run typecheck && bun run lint`
Expected: clean.

```bash
git add web/src/lib web/src/features/bookings/queries.ts web/src/features/commission web/test/commission-math.test.ts web/test/money.test.ts web/test/fixtures.ts
git commit -m "feat(web): add commission arithmetic, labels and queries

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: A26 Commission rules page

**Files:**
- Create: `web/src/features/commission/rule-terms-fields.tsx`, `booking-supplier-fields.tsx`, `rule-editor.tsx`, `add-rule-dialog.tsx`
- Create: `web/src/routes/admin/_staff/commission/rules.tsx`
- Regenerate: `web/src/routeTree.gen.ts`
- Test: `web/test/commission-rules.test.tsx`

**Interfaces:**
- Consumes: Task 7 queries, math, labels and `AmountFigures`; `SearchPicker`, `RadioChoices`, `FormAlert`, `ErrorState`, `Pager`, `PageHeader`; `supplierOptionsQuery` and `SupplierOption` from `features/suppliers/queries.ts`; `supplierCategoryLabel`; `componentsQuery`, `bookingOptionsQuery`, `BookingOption` from `features/bookings/queries.ts`.
- Produces:
  - `rule-terms-fields.tsx`: `type TermsInput`, `blankTerms`, `termsInput(terms, hostAgencyId)`, `parseTerms(input): { body: TermsBody; problems: FieldErrors }`, `RuleTermsFields({ idPrefix, value, onChange, error, currentAgency? })`
  - `booking-supplier-fields.tsx`: `BookingSupplierFields({ idPrefix, fixedBooking?, booking, onBookingChange, supplierId, onSupplierChange, errors })` (Task 9 adds `taken`)
  - `rule-editor.tsx`: `RuleEditor({ ruleId, onClose })`
  - `add-rule-dialog.tsx`: `AddRuleDialog({ onAdded(id) })`
  - Route `/admin/commission/rules` with search `{ page, rule? }`

- [ ] **Step 1: Write the failing page tests**

Create `web/test/commission-rules.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, type FakeRequest, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { commissionRuleRecord, listOf, supplierRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const defaultRule = commissionRuleRecord({
  id: "rule0",
  level: "default",
  supplier: null,
  terms: { ...commissionRuleRecord().terms, rateBps: 1000 },
  hostAgency: null,
});
const coral = commissionRuleRecord();
const override = commissionRuleRecord({
  id: "rule2",
  level: "booking",
  supplier: { id: "s2", name: "Azure Bay Resort" },
  booking: { id: "b2", reference: "BK-1044" },
  terms: { ...commissionRuleRecord().terms, commissionType: "fixed", rateBps: null, fixedMinor: 60000 },
});
const horizon = supplierRecord({ id: "h1", name: "Horizon Travel Network", category: "host_agency" });

// The list answers filtered lookups (level and supplier) with just Coral's rule.
const rulesList = (request: FakeRequest) =>
  json(listOf(request.query.get("level") === "supplier" ? [coral] : [defaultRule, coral, override]));
const fakes = {
  ...session,
  "GET /api/v1/commission-rules": rulesList,
  "GET /api/v1/suppliers": () => json(listOf([horizon])),
  "GET /api/v1/commission-rules/rule1": () => json({ data: coral }),
  "GET /api/v1/commission-rules/rule2": () => json({ data: override }),
};

test("the table lists the default, supplier rules and booking overrides", async () => {
  api = fakeApi(fakes);
  renderApp("/admin/commission/rules");
  const table = await screen.findByRole("region", { name: "Rules" });
  expect(await within(table).findByRole("link", { name: "All suppliers (default)" })).toBeDefined();
  expect(
    within(table).getByRole("link", { name: "BK-1044 · Azure Bay Resort (booking override)" }),
  ).toBeDefined();
  expect(within(table).getByText("Fixed amount")).toBeDefined();
  expect(within(table).getByText("$600.00")).toBeDefined();
  expect(within(table).getByText("10%")).toBeDefined();
});

test("choosing a rule opens its editor, and the preview follows typing", async () => {
  api = fakeApi(fakes);
  const { router } = renderApp("/admin/commission/rules");
  fireEvent.click(await screen.findByRole("link", { name: "Coral Line Cruises" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ rule: "rule1" }));
  const editor = await screen.findByRole("region", { name: "Coral Line Cruises" });
  expect(
    within(editor).getByText(
      "Changes apply to new commission records only. Existing ones keep their rule.",
    ),
  ).toBeDefined();
  fireEvent.change(within(editor).getByLabelText("Preview with a base amount"), {
    target: { value: "5,980.00" },
  });
  expect(within(editor).getByText("$717.60")).toBeDefined();
  expect(within(editor).getByText("−$143.52")).toBeDefined();
  expect(within(editor).getByText("$574.08")).toBeDefined();
  fireEvent.change(within(editor).getByLabelText("Rate (%)"), { target: { value: "10" } });
  expect(within(editor).getByText("$598.00")).toBeDefined();
});

test("saving sends the terms in basis points with the version", async () => {
  api = fakeApi({
    ...fakes,
    "PATCH /api/v1/commission-rules/rule1": () => json({ data: { ...coral, version: 2 } }),
  });
  renderApp("/admin/commission/rules?rule=rule1");
  const editor = await screen.findByRole("region", { name: "Coral Line Cruises" });
  fireEvent.change(within(editor).getByLabelText("Rate (%)"), { target: { value: "12.5" } });
  fireEvent.click(within(editor).getByRole("button", { name: "Save rule" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    commissionType: "percentage",
    rateBps: 1250,
    fixedMinor: null,
    hostShareType: "percentage",
    hostShareBps: 2000,
    hostShareMinor: null,
    hostAgencyId: "h1",
    version: 1,
  });
  expect(await screen.findByText("Rule saved. It applies to new commission records.")).toBeDefined();
});

test("a rate over 100% is caught without a request", async () => {
  api = fakeApi(fakes);
  renderApp("/admin/commission/rules?rule=rule1");
  const editor = await screen.findByRole("region", { name: "Coral Line Cruises" });
  fireEvent.change(within(editor).getByLabelText("Rate (%)"), { target: { value: "120" } });
  fireEvent.click(within(editor).getByRole("button", { name: "Save rule" }));
  expect(
    await within(editor).findByText("Enter a rate from 0% to 100%, like 12 or 12.5."),
  ).toBeDefined();
  expect(api.requests.some((r) => r.method === "PATCH")).toBe(false);
});

test("archiving asks first and says what the booking falls back to", async () => {
  api = fakeApi({ ...fakes, "POST /api/v1/commission-rules/rule2/archive": () => noContent() });
  const { router } = renderApp("/admin/commission/rules?rule=rule2");
  const editor = await screen.findByRole("region", {
    name: "BK-1044 · Azure Bay Resort (booking override)",
  });
  fireEvent.click(within(editor).getByRole("button", { name: "Archive rule" }));
  const confirm = await screen.findByRole("alertdialog");
  expect(within(confirm).getByText(/This booking goes back to its supplier's rule\./)).toBeDefined();
  fireEvent.click(within(confirm).getByRole("button", { name: "Archive rule" }));
  expect(await screen.findByText("Rule archived.")).toBeDefined();
  expect(api.requests.some((r) => r.path === "/api/v1/commission-rules/rule2/archive")).toBe(true);
  await waitFor(() => expect(router.state.location.searchStr).not.toContain("rule="));
});

test("adding a rule that already exists offers to edit it instead", async () => {
  api = fakeApi({
    ...fakes,
    "GET /api/v1/suppliers/options": () =>
      json({ data: [{ id: "s1", name: "Coral Line Cruises", category: "cruise_line" }] }),
    "POST /api/v1/commission-rules": () =>
      apiError(409, "RULE_EXISTS", "There is already a rule for this. Edit it instead."),
  });
  const { router } = renderApp("/admin/commission/rules");
  fireEvent.click(await screen.findByRole("button", { name: "Add rule" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Supplier"), { target: { value: "coral" } });
  fireEvent.click(await within(dialog).findByRole("radio", { name: /Coral Line Cruises/ }));
  fireEvent.change(within(dialog).getByLabelText("Rate (%)"), { target: { value: "12" } });
  fireEvent.change(within(dialog).getByLabelText("Host share (%)"), { target: { value: "20" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Add rule" }));
  expect(
    await within(dialog).findByText("Coral Line Cruises already has a rule. Edit it instead."),
  ).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    commissionType: "percentage",
    rateBps: 1200,
    fixedMinor: null,
    hostShareType: "percentage",
    hostShareBps: 2000,
    hostShareMinor: null,
    hostAgencyId: null,
    level: "supplier",
    supplierId: "s1",
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Edit it instead" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ rule: "rule1" }));
});

test("no rules explains what to add first; a failed load offers a retry", async () => {
  api = fakeApi({ ...session, "GET /api/v1/commission-rules": () => json(listOf([])) });
  renderApp("/admin/commission/rules");
  expect(await screen.findByText("No commission rules yet")).toBeDefined();
  api.restore();
  api = fakeApi({
    ...session,
    "GET /api/v1/commission-rules": () => apiError(400, "BAD_REQUEST", "That didn't work."),
  });
  renderApp("/admin/commission/rules");
  expect(await screen.findByText("Rules didn't load")).toBeDefined();
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/commission-rules.test.tsx`
Expected: FAIL. The app shows "Page not found" at `/admin/commission/rules`, so the first `findBy` times out.

- [ ] **Step 3: Write the terms fields with their preview**

Create `web/src/features/commission/rule-terms-fields.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { RadioChoices } from "@/components/radio-choices";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { FieldErrors } from "@/lib/api";
import { parseMoney, toMoneyInput } from "@/lib/money";
import { AmountFigures } from "./amount-figures";
import { valueTypeLabel } from "./labels";
import { commissionAmounts, MAX_RULE_FIXED_MINOR, parsePercent, percentInput } from "./math";
import { hostAgencyChoicesQuery, type RuleTerms, type ValueType } from "./queries";

// What the fields hold while staff type: text, turned into basis points and cents on save.
export type TermsInput = {
  commissionType: ValueType;
  rate: string;
  amount: string;
  hostShareType: ValueType;
  hostRate: string;
  hostAmount: string;
  hostAgencyId: string | null;
};

export type TermsBody = RuleTerms & { hostAgencyId: string | null };

export const blankTerms: TermsInput = {
  commissionType: "percentage",
  rate: "",
  amount: "",
  hostShareType: "percentage",
  hostRate: "",
  hostAmount: "",
  hostAgencyId: null,
};

export function termsInput(terms: RuleTerms, hostAgencyId: string | null): TermsInput {
  return {
    commissionType: terms.commissionType,
    rate: terms.rateBps === null ? "" : percentInput(terms.rateBps),
    amount: terms.fixedMinor === null ? "" : toMoneyInput(terms.fixedMinor),
    hostShareType: terms.hostShareType,
    hostRate: terms.hostShareBps === null ? "" : percentInput(terms.hostShareBps),
    hostAmount: terms.hostShareMinor === null ? "" : toMoneyInput(terms.hostShareMinor),
    hostAgencyId,
  };
}

// The terms as the API takes them, and the same field problems the API would report, found
// without a request. The value of the type not chosen is always sent as null.
export function parseTerms(input: TermsInput): { body: TermsBody; problems: FieldErrors } {
  const percentage = input.commissionType === "percentage";
  const hostPercentage = input.hostShareType === "percentage";
  const rateBps = percentage ? parsePercent(input.rate) : null;
  const fixedMinor = percentage ? null : parseMoney(input.amount);
  const hostShareBps = hostPercentage ? parsePercent(input.hostRate) : null;
  const hostShareMinor = hostPercentage ? null : parseMoney(input.hostAmount);
  const problems: FieldErrors = {};
  if (percentage && rateBps === null) {
    problems.rateBps = ["Enter a rate from 0% to 100%, like 12 or 12.5."];
  }
  if (!percentage && (fixedMinor === null || fixedMinor < 1 || fixedMinor > MAX_RULE_FIXED_MINOR)) {
    problems.fixedMinor = ["Enter an amount from $0.01 to $100,000.00."];
  }
  if (hostPercentage && hostShareBps === null) {
    problems.hostShareBps = ["Enter a host share from 0% to 100%, like 20."];
  }
  if (!hostPercentage && (hostShareMinor === null || hostShareMinor > MAX_RULE_FIXED_MINOR)) {
    problems.hostShareMinor = ["Enter a host share from $0.00 to $100,000.00."];
  }
  if (
    !percentage &&
    !hostPercentage &&
    fixedMinor !== null &&
    hostShareMinor !== null &&
    hostShareMinor > fixedMinor
  ) {
    problems.hostShareMinor = ["The fixed host share is more than the commission."];
  }
  return {
    body: {
      commissionType: input.commissionType,
      rateBps,
      fixedMinor,
      hostShareType: input.hostShareType,
      hostShareBps,
      hostShareMinor,
      hostAgencyId: input.hostAgencyId,
    },
    problems,
  };
}

const typeOptions = [
  { value: "percentage", label: valueTypeLabel.percentage },
  { value: "fixed", label: valueTypeLabel.fixed },
] as const satisfies readonly { value: ValueType; label: string }[];

type RuleTermsFieldsProps = {
  // Keeps ids and radio names apart when an editor and a dialog are on one page.
  idPrefix: string;
  value: TermsInput;
  onChange: (next: TermsInput) => void;
  error: (field: string) => string | undefined;
  // The agency the saved rule names, listed even if it was archived since.
  currentAgency?: { id: string; name: string } | null;
};

// A26's editor and Add rule dialog: type, rate or amount, host share, host agency and a preview.
export function RuleTermsFields({
  idPrefix,
  value,
  onChange,
  error,
  currentAgency,
}: RuleTermsFieldsProps) {
  const set = (patch: Partial<TermsInput>) => onChange({ ...value, ...patch });
  const percentage = value.commissionType === "percentage";
  const hostPercentage = value.hostShareType === "percentage";
  const rateField = percentage ? "rateBps" : "fixedMinor";
  const hostField = hostPercentage ? "hostShareBps" : "hostShareMinor";
  const { body, problems } = parseTerms(value);
  const previewTerms = Object.keys(problems).length === 0 ? body : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <RadioChoices
          legend="Commission type"
          name={`${idPrefix}-commission-type`}
          options={typeOptions}
          value={value.commissionType}
          onChange={(commissionType) => set({ commissionType })}
        />
        <RadioChoices
          legend="Host share type"
          name={`${idPrefix}-host-type`}
          options={typeOptions}
          value={value.hostShareType}
          onChange={(hostShareType) => set({ hostShareType })}
        />
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={Boolean(error(rateField))}>
          <FieldLabel htmlFor={`${idPrefix}-rate`}>
            {percentage ? "Rate (%)" : "Amount (USD)"}
          </FieldLabel>
          <Input
            id={`${idPrefix}-rate`}
            inputMode="decimal"
            autoComplete="off"
            value={percentage ? value.rate : value.amount}
            onChange={(event) =>
              set(percentage ? { rate: event.target.value } : { amount: event.target.value })
            }
            aria-invalid={Boolean(error(rateField))}
          />
          {error(rateField) ? (
            <FieldError>{error(rateField)}</FieldError>
          ) : (
            <FieldDescription>
              {percentage
                ? "Of the eligible base. 0 means the supplier pays no commission."
                : "The same amount on every booking."}
            </FieldDescription>
          )}
        </Field>
        <Field data-invalid={Boolean(error(hostField))}>
          <FieldLabel htmlFor={`${idPrefix}-host`}>
            {hostPercentage ? "Host share (%)" : "Host share (USD)"}
          </FieldLabel>
          <Input
            id={`${idPrefix}-host`}
            inputMode="decimal"
            autoComplete="off"
            value={hostPercentage ? value.hostRate : value.hostAmount}
            onChange={(event) =>
              set(
                hostPercentage
                  ? { hostRate: event.target.value }
                  : { hostAmount: event.target.value },
              )
            }
            aria-invalid={Boolean(error(hostField))}
          />
          {error(hostField) ? (
            <FieldError>{error(hostField)}</FieldError>
          ) : (
            <FieldDescription>
              {hostPercentage
                ? "Of the gross commission. 0 when no host agency takes a share."
                : "Taken from each record's commission."}
            </FieldDescription>
          )}
        </Field>
      </div>
      <HostAgencySelect
        id={`${idPrefix}-host-agency`}
        value={value.hostAgencyId}
        current={currentAgency ?? null}
        onChange={(hostAgencyId) => set({ hostAgencyId })}
        error={error("hostAgencyId")}
      />
      <RulePreview idPrefix={idPrefix} terms={previewTerms} />
    </div>
  );
}

type HostAgencySelectProps = {
  id: string;
  value: string | null;
  current: { id: string; name: string } | null;
  onChange: (id: string | null) => void;
  error?: string;
};

function HostAgencySelect({ id, value, current, onChange, error }: HostAgencySelectProps) {
  const agencies = useQuery(hostAgencyChoicesQuery);
  const choices = agencies.data ?? [];
  // The saved agency stays listed even if it was archived since.
  const saved = current && !choices.some((agency) => agency.id === current.id) ? [current] : [];
  const items: { label: string; value: string | null }[] = [
    { label: "No host agency", value: null },
    ...[...saved, ...choices].map((agency) => ({ label: agency.name, value: agency.id })),
  ];
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>Host agency</FieldLabel>
      <Select
        items={items}
        value={value}
        onValueChange={(next) => onChange(typeof next === "string" ? next : null)}
      >
        <SelectTrigger id={id} className="w-full" aria-invalid={Boolean(error)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {items.map((item) => (
              <SelectItem key={item.value ?? "none"} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        <FieldDescription>
          {agencies.isError
            ? "Host agencies didn't load. Reload the page to choose one."
            : "Who the host share goes to: a supplier in the Host agency category."}
        </FieldDescription>
      )}
    </Field>
  );
}

// The worked numbers for a base amount staff type. Runs in the browser on every keystroke.
function RulePreview({ idPrefix, terms }: { idPrefix: string; terms: RuleTerms | null }) {
  const [base, setBase] = useState("");
  const baseMinor = parseMoney(base);
  const amounts = terms && baseMinor !== null ? commissionAmounts(baseMinor, terms) : null;
  return (
    <div className="flex flex-col gap-4 border-t pt-5">
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-preview-base`}>Preview with a base amount</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>USD</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            id={`${idPrefix}-preview-base`}
            inputMode="decimal"
            autoComplete="off"
            placeholder="5,980.00"
            value={base}
            onChange={(event) => setBase(event.target.value)}
          />
        </InputGroup>
        <FieldDescription>Eligible base: fare without taxes and port fees.</FieldDescription>
      </Field>
      {amounts ? (
        <AmountFigures amounts={amounts} />
      ) : (
        <p className="text-muted-foreground">
          Fill in the rule and a base amount to see the numbers.
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Write the booking and supplier fields**

Create `web/src/features/commission/booking-supplier-fields.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { RadioChoices } from "@/components/radio-choices";
import { SearchPicker } from "@/components/search-picker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  type BookingOption,
  bookingOptionsQuery,
  componentsQuery,
} from "@/features/bookings/queries";

type Supplier = { id: string; name: string };

type BookingSupplierFieldsProps = {
  idPrefix: string;
  // Set when the booking is already known, as on A15. Then only the supplier is chosen.
  fixedBooking?: BookingOption;
  booking: BookingOption | null;
  onBookingChange: (booking: BookingOption) => void;
  supplierId: string | null;
  onSupplierChange: (supplier: Supplier) => void;
  errors: { bookingId?: string; supplierId?: string };
};

// A booking, then one of the suppliers its components name. Used by booking overrides on A26
// and by new commission records.
export function BookingSupplierFields({
  idPrefix,
  fixedBooking,
  booking,
  onBookingChange,
  supplierId,
  onSupplierChange,
  errors,
}: BookingSupplierFieldsProps) {
  return (
    <div className="flex flex-col gap-5">
      {fixedBooking ? (
        <div className="flex flex-col gap-1">
          <span className="font-medium">Booking</span>
          <span>
            {fixedBooking.reference} · {fixedBooking.title}
          </span>
        </div>
      ) : (
        <SearchPicker
          name={`${idPrefix}-booking`}
          label="Booking"
          placeholder="Search reference, trip or client"
          hint="Type a booking reference, trip or client name to find it."
          noMatches="No open booking matches. Archived bookings can't take commission."
          loadErrorText="Bookings didn't load."
          search={bookingOptionsQuery}
          renderOption={(option) => ({
            title: `${option.reference} · ${option.title}`,
            detail: option.clientName,
          })}
          onPick={onBookingChange}
          error={errors.bookingId}
        />
      )}
      {booking && (
        <SupplierChoices
          key={booking.id}
          name={`${idPrefix}-supplier`}
          bookingId={booking.id}
          value={supplierId}
          onChange={onSupplierChange}
          error={errors.supplierId}
        />
      )}
    </div>
  );
}

type SupplierChoicesProps = {
  name: string;
  bookingId: string;
  value: string | null;
  onChange: (supplier: Supplier) => void;
  error?: string;
};

function SupplierChoices({ name, bookingId, value, onChange, error }: SupplierChoicesProps) {
  const components = useQuery(componentsQuery(bookingId));
  if (components.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Loading the booking's suppliers</span>
        <Skeleton className="h-16" />
      </div>
    );
  }
  if (components.isError) {
    return (
      <p className="flex items-center gap-3 text-destructive">
        The booking's suppliers didn't load.
        <Button variant="outline" size="sm" onClick={() => components.refetch()}>
          Try again
        </Button>
      </p>
    );
  }
  // One choice per supplier, however many components it has on the booking.
  const suppliers = [
    ...new Map(components.data.map((component) => [component.supplier.id, component.supplier]))
      .values(),
  ];
  if (suppliers.length === 0) {
    return (
      <p className="text-muted-foreground">
        This booking has no suppliers yet.{" "}
        <Link
          to="/admin/bookings/$bookingId/components"
          params={{ bookingId }}
          className="font-medium text-foreground underline underline-offset-4"
        >
          Add its components
        </Link>{" "}
        first.
      </p>
    );
  }
  return (
    <RadioChoices
      legend="Supplier"
      name={name}
      options={suppliers.map((supplier) => ({ value: supplier.id, label: supplier.name }))}
      value={value}
      onChange={(id) => {
        const supplier = suppliers.find((item) => item.id === id);
        if (supplier) onChange({ id: supplier.id, name: supplier.name });
      }}
      error={error}
    />
  );
}
```

- [ ] **Step 5: Write the rule editor**

Create `web/src/features/commission/rule-editor.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SearchXIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { ErrorState } from "@/components/query-states";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, expectOk, fieldError, isGone, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { appliesToText } from "./labels";
import {
  type CommissionRule,
  commissionRuleQuery,
  type RuleLevel,
  refreshCommission,
} from "./queries";
import { parseTerms, RuleTermsFields, termsInput } from "./rule-terms-fields";

type RuleEditorProps = { ruleId: string; onClose: () => void };

// A26's editor beside the rules table (stacked below it on narrow screens).
export function RuleEditor({ ruleId, onClose }: RuleEditorProps) {
  const query = useQuery(commissionRuleQuery(ruleId));
  if (query.isPending) {
    return (
      <Card className="h-fit" role="status">
        <span className="sr-only">Loading the rule</span>
        <CardContent className="flex flex-col gap-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-48" />
        </CardContent>
      </Card>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <Card className="h-fit">
        <ErrorState
          error={query.error}
          title="This rule didn't load"
          onRetry={() => query.refetch()}
          notFound={
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchXIcon />
                </EmptyMedia>
                <EmptyTitle>This rule no longer exists</EmptyTitle>
                <EmptyDescription>It may have been archived. Choose another rule.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
              </EmptyContent>
            </Empty>
          }
        />
      </Card>
    );
  }
  // A new version, after a save or "Load their changes", starts the form from the saved terms.
  return (
    <RuleEditorForm
      key={query.data.version}
      rule={query.data}
      onClose={onClose}
      onReload={() => query.refetch()}
    />
  );
}

type RuleEditorFormProps = {
  rule: CommissionRule;
  onClose: () => void;
  onReload: () => void;
};

function RuleEditorForm({ rule, onClose, onReload }: RuleEditorFormProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [input, setInput] = useState(() => termsInput(rule.terms, rule.hostAgency?.id ?? null));
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  // Keyboard and screen reader users land in the editor they just opened.
  useEffect(() => headingRef.current?.focus(), []);
  const mutation = useMutation({
    mutationFn: async () => {
      const { body, problems } = parseTerms(input);
      if (Object.keys(problems).length > 0) throw validationError(problems);
      return readJson(
        client["commission-rules"][":id"].$patch({
          param: { id: rule.id },
          json: { ...body, version: rule.version },
        }),
      );
    },
    onSuccess: async () => {
      await refreshCommission(queryClient);
      toast.add({ type: "success", title: "Rule saved. It applies to new commission records." });
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);

  return (
    <Card className="h-fit" role="region" aria-labelledby="rule-editor-title">
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (saving.current) return;
          saving.current = true;
          mutation.mutate();
        }}
      >
        <CardHeader>
          <CardTitle>
            <h2 id="rule-editor-title" ref={headingRef} tabIndex={-1} className="outline-none">
              {appliesToText(rule)}
            </h2>
          </CardTitle>
          <CardDescription>
            Changes apply to new commission records only. Existing ones keep their rule.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <FormAlert error={mutation.error} conflict={{ subject: "rule", onReload }} />
          <RuleTermsFields
            idPrefix="edit-rule"
            value={input}
            onChange={setInput}
            error={error}
            currentAgency={rule.hostAgency}
          />
        </CardContent>
        <CardFooter className="flex-wrap justify-between gap-2 border-t">
          <ArchiveRuleButton rule={rule} onArchived={onClose} />
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Spinner data-icon="inline-start" />}
              Save rule
            </Button>
          </div>
        </CardFooter>
      </form>
    </Card>
  );
}

// What new records use once this rule is gone.
const fallbackText: Record<RuleLevel, string> = {
  booking: "This booking goes back to its supplier's rule.",
  supplier: "This supplier goes back to the default rule.",
  default: "Suppliers without a rule of their own have no rule until you add a new default.",
};

function ArchiveRuleButton({ rule, onArchived }: { rule: CommissionRule; onArchived: () => void }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () =>
      expectOk(client["commission-rules"][":id"].archive.$post({ param: { id: rule.id } })),
    onSuccess: async () => {
      await refreshCommission(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: "Rule archived." });
      onArchived();
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The rule wasn't archived", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button type="button" variant="outline" />}>
        Archive rule
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive the rule for {appliesToText(rule)}?</AlertDialogTitle>
          <AlertDialogDescription>
            {fallbackText[rule.level]} Existing commission records keep their numbers.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={archive.isPending}
            onClick={() => archive.mutate()}
          >
            {archive.isPending && <Spinner data-icon="inline-start" />}
            Archive rule
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 6: Write the Add rule dialog**

Create `web/src/features/commission/add-rule-dialog.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleAlertIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { SearchPicker } from "@/components/search-picker";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import type { BookingOption } from "@/features/bookings/queries";
import { supplierCategoryLabel } from "@/features/suppliers/labels";
import { type SupplierOption, supplierOptionsQuery } from "@/features/suppliers/queries";
import { ApiError, client, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { BookingSupplierFields } from "./booking-supplier-fields";
import { type RuleLevel, refreshCommission } from "./queries";
import { blankTerms, parseTerms, RuleTermsFields } from "./rule-terms-fields";

const levelOptions = [
  { value: "default", label: "All suppliers (default)" },
  { value: "supplier", label: "One supplier" },
  { value: "booking", label: "One booking (override)" },
] as const satisfies readonly { value: RuleLevel; label: string }[];

export function AddRuleDialog({ onAdded }: { onAdded: (ruleId: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" />
        Add rule
      </DialogTrigger>
      {/* The form scrolls between a fixed header and footer when the screen is short. */}
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-xl">
        {open && (
          <AddRuleForm
            onDone={(ruleId) => {
              setOpen(false);
              if (ruleId) onAdded(ruleId);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddRuleForm({ onDone }: { onDone: (ruleId?: string) => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [level, setLevel] = useState<RuleLevel>("supplier");
  const [supplier, setSupplier] = useState<SupplierOption | null>(null);
  const [booking, setBooking] = useState<BookingOption | null>(null);
  const [bookingSupplier, setBookingSupplier] = useState<{ id: string; name: string } | null>(
    null,
  );
  const [terms, setTerms] = useState(blankTerms);
  const saving = useRef(false);

  // The rule's target, as the API takes it. A default rule has none.
  const target = () => {
    if (level === "supplier") return { supplierId: supplier?.id };
    if (level === "booking") return { supplierId: bookingSupplier?.id, bookingId: booking?.id };
    return {};
  };
  // Names the rule that already exists, from what staff picked.
  const existingMessage = () => {
    if (level === "default") return "There is already a default rule. Edit it instead.";
    if (level === "supplier") return `${supplier?.name ?? ""} already has a rule. Edit it instead.`;
    return `${booking?.reference ?? ""} · ${bookingSupplier?.name ?? ""} already has a booking override. Edit it instead.`;
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const { body, problems } = parseTerms(terms);
      if (level === "supplier" && !supplier) problems.supplierId = ["Choose a supplier."];
      if (level === "booking" && !booking) problems.bookingId = ["Choose a booking."];
      if (level === "booking" && booking && !bookingSupplier) {
        problems.supplierId = ["Choose one of the booking's suppliers."];
      }
      if (Object.keys(problems).length > 0) throw validationError(problems);
      return (
        await readJson(client["commission-rules"].$post({ json: { ...body, level, ...target() } }))
      ).data;
    },
    onSuccess: async (rule) => {
      await refreshCommission(queryClient);
      toast.add({ type: "success", title: "Rule added." });
      onDone(rule.id);
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  // "Edit it instead": find the active rule for the same target and open it.
  const openExisting = useMutation({
    mutationFn: async () => {
      const page = await readJson(
        client["commission-rules"].$get({ query: { level, limit: "1", ...target() } }),
      );
      return page.data[0]?.id;
    },
    onSuccess: (ruleId) => onDone(ruleId),
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);
  const exists = mutation.error instanceof ApiError && mutation.error.code === "RULE_EXISTS";

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate();
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>Add a commission rule</DialogTitle>
        <DialogDescription>
          Rules apply to new commission records only. Existing records keep the rule they were
          created with.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        {exists ? (
          <Alert variant="destructive">
            <CircleAlertIcon />
            <AlertTitle>{existingMessage()}</AlertTitle>
            <AlertDescription className="flex flex-col items-start">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={openExisting.isPending}
                onClick={() => openExisting.mutate()}
              >
                Edit it instead
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <FormAlert error={mutation.error} />
        )}
        <RadioChoices
          legend="Applies to"
          name="new-rule-level"
          options={levelOptions}
          value={level}
          onChange={(next) => {
            setLevel(next);
            mutation.reset();
          }}
        />
        {level === "supplier" && (
          <SearchPicker
            name="new-rule-supplier"
            label="Supplier"
            placeholder="Search suppliers"
            hint="Type a supplier's name to find it."
            noMatches="No active supplier matches."
            loadErrorText="Suppliers didn't load."
            search={supplierOptionsQuery}
            renderOption={(option) => ({
              title: option.name,
              detail: supplierCategoryLabel[option.category],
            })}
            onPick={setSupplier}
            error={error("supplierId")}
          />
        )}
        {level === "booking" && (
          <BookingSupplierFields
            idPrefix="new-rule"
            booking={booking}
            onBookingChange={(next) => {
              setBooking(next);
              setBookingSupplier(null);
            }}
            supplierId={bookingSupplier?.id ?? null}
            onSupplierChange={setBookingSupplier}
            errors={{ bookingId: error("bookingId"), supplierId: error("supplierId") }}
          />
        )}
        <RuleTermsFields idPrefix="new-rule" value={terms} onChange={setTerms} error={error} />
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Add rule
        </Button>
      </DialogFooter>
    </form>
  );
}
```

- [ ] **Step 7: Write the A26 page**

Create `web/src/routes/admin/_staff/commission/rules.tsx`:

```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PercentIcon } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AddRuleDialog } from "@/features/commission/add-rule-dialog";
import {
  appliesToText,
  hostShareText,
  rateText,
  valueTypeLabel,
} from "@/features/commission/labels";
import {
  type CommissionRule,
  type CommissionRuleList,
  commissionRulesQuery,
  RULES_PAGE_SIZE,
} from "@/features/commission/queries";
import { RuleEditor } from "@/features/commission/rule-editor";
import { isGone } from "@/lib/api";

// A26 Commission configuration (design p.36). ?rule=<id> opens a rule in the editor.
export const Route = createFileRoute("/admin/_staff/commission/rules")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    rule: z.string().optional().catch(undefined),
  }),
  component: CommissionRulesPage,
});

function CommissionRulesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const rules = useQuery(commissionRulesQuery({ page: search.page }));
  const select = (rule: string | undefined) =>
    navigate({ search: (previous) => ({ ...previous, rule }), replace: true });
  return (
    <>
      <PageHeader
        title="Commission rules"
        description="A default for all suppliers, a rule per supplier, and overrides for single bookings."
        actions={<AddRuleDialog onAdded={select} />}
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <Card className="gap-0 py-0" role="region" aria-labelledby="rules-title">
          <CardHeader className="py-4">
            <CardTitle id="rules-title">Rules</CardTitle>
          </CardHeader>
          <RulesArea query={rules} selectedId={search.rule} />
          {rules.data && rules.data.meta.total > 0 && (
            <Pager
              page={search.page}
              pageSize={RULES_PAGE_SIZE}
              total={rules.data.meta.total}
              onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
            />
          )}
        </Card>
        <EditorArea
          ruleId={search.rule}
          hasRules={(rules.data?.meta.total ?? 0) > 0}
          onClose={() => select(undefined)}
        />
      </div>
    </>
  );
}

type EditorAreaProps = { ruleId: string | undefined; hasRules: boolean; onClose: () => void };

function EditorArea({ ruleId, hasRules, onClose }: EditorAreaProps) {
  // Keyed on the id, so choosing another rule starts a fresh form.
  if (ruleId) return <RuleEditor key={ruleId} ruleId={ruleId} onClose={onClose} />;
  if (!hasRules) return null;
  return (
    <Card className="h-fit">
      <CardContent>
        <p className="text-muted-foreground">
          Choose a rule to edit it and preview its numbers.
        </p>
      </CardContent>
    </Card>
  );
}

type RulesAreaProps = {
  query: UseQueryResult<CommissionRuleList>;
  selectedId: string | undefined;
};

function RulesArea({ query, selectedId }: RulesAreaProps) {
  if (query.isPending) return <RulesTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState error={query.error} title="Rules didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <PercentIcon />
          </EmptyMedia>
          <EmptyTitle>No commission rules yet</EmptyTitle>
          <EmptyDescription>Add a default rule for all suppliers first.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <RulesTable rows={query.data.data} selectedId={selectedId} />;
}

// rows = null draws skeleton rows while the first page loads.
function RulesTable({
  rows,
  selectedId,
}: {
  rows: CommissionRule[] | null;
  selectedId?: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Applies to</TableHead>
          <TableHead>Type</TableHead>
          <TableHead className="text-right">Rate</TableHead>
          <TableHead className="pr-6 text-right">Host share</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 4 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={4}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((rule) => {
              const selected = rule.id === selectedId;
              return (
                <TableRow key={rule.id} data-state={selected ? "selected" : undefined}>
                  <TableCell className="max-w-[320px] pl-6">
                    <Link
                      from={Route.fullPath}
                      to="."
                      search={(previous) => ({ ...previous, rule: rule.id })}
                      aria-current={selected ? "true" : undefined}
                      title={appliesToText(rule)}
                      className="block truncate font-medium underline-offset-4 hover:underline"
                    >
                      {appliesToText(rule)}
                    </Link>
                  </TableCell>
                  <TableCell>{valueTypeLabel[rule.terms.commissionType]}</TableCell>
                  <TableCell className="text-right tabular-nums">{rateText(rule.terms)}</TableCell>
                  <TableCell className="pr-6 text-right tabular-nums">
                    {hostShareText(rule.terms)}
                  </TableCell>
                </TableRow>
              );
            })}
      </TableBody>
    </Table>
  );
}
```

- [ ] **Step 8: Regenerate the route tree and run the tests**

Run: `bun run build:web && bun run --cwd web test test/commission-rules.test.tsx`
Expected: the build regenerates `web/src/routeTree.gen.ts` with `/admin/_staff/commission/rules`; all A26 tests PASS.

- [ ] **Step 9: Typecheck, lint and commit**

Run: `bun run typecheck && bun run lint && bun run --cwd web test`
Expected: clean, and every web test still passes.

```bash
git add web/src/features/commission web/src/routes/admin/_staff/commission web/src/routeTree.gen.ts web/test/commission-rules.test.tsx
git commit -m "feat(web): add A26 commission rules with live preview

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 9: A27 Commission records list, Add commission, bulk "Mark received" and Export

**Files:**
- Modify: `web/src/components/radio-choices.tsx` (optional `disabled` per option)
- Modify: `web/src/features/commission/booking-supplier-fields.tsx` (`taken`)
- Create: `web/src/features/commission/filters.tsx`, `export-button.tsx`, `mark-received-dialog.tsx`, `add-commission-dialog.tsx`
- Create: `web/src/routes/admin/_staff/commission/records.tsx`
- Regenerate: `web/src/routeTree.gen.ts`
- Test: `web/test/commission-records.test.tsx`

**Interfaces:**
- Consumes: Task 7 and Task 8 modules.
- Produces:
  - `RadioChoices` options: `{ value; label; disabled?: boolean }`
  - `BookingSupplierFields` gains `taken?: Map<string, string>` (supplier id → record id)
  - `filters.tsx`: `SupplierFilter({ value, onChange })`, `BookingDateRange({ from, to, onChange })`
  - `export-button.tsx`: `ExportButton({ filters: CommissionFilters })`
  - `mark-received-dialog.tsx`: `type ReceivableRecord`, `toReceivable(record: CommissionListItem)`, `MarkReceivedDialog({ records, onDone? })`
  - `add-commission-dialog.tsx`: `AddCommissionDialog({ booking?: BookingOption })`
  - Route `/admin/commission/records` with search `{ page, q?, status: "all" | "pending" | "received", supplierId?, from?, to?, record? }`

- [ ] **Step 1: Write the failing page tests**

Create `web/test/commission-records.test.tsx`:

```tsx
import { afterEach, expect, spyOn, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { todayInNassau } from "@/lib/format";
import {
  apiError,
  type FakeRequest,
  fakeApi,
  json,
  renderApp,
  signedInAs,
  staffUser,
} from "./app";
import {
  bookingRecord,
  commissionDetailRecord,
  commissionListRecord,
  commissionRuleRecord,
  componentRecord,
  listOf,
  supplierRecord,
} from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const listFakes = (rows: object[]) => ({
  ...session,
  "GET /api/v1/commissions": () => json(listOf(rows)),
  "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
});
const atlas = commissionListRecord({
  id: "cm2",
  booking: { id: "b2", reference: "BK-1036", type: "package", createdAt: "2026-12-06T14:00:00.000Z" },
  client: { id: "c2", name: "Nadia Johnson" },
  supplier: { id: "s3", name: "Atlas Rail & Tours" },
  netMinor: 110400,
});
const received = commissionListRecord({
  id: "cm3",
  booking: { id: "b3", reference: "BK-1044", type: "resort", createdAt: "2026-12-05T14:00:00.000Z" },
  terms: { ...commissionRuleRecord().terms, commissionType: "fixed", rateBps: null, fixedMinor: 60000 },
  baseMinor: 745000,
  grossMinor: 60000,
  hostMinor: 12000,
  netMinor: 48000,
  status: "received",
  receivedOn: "2026-11-30",
  adjustmentCount: 1,
});

test("the list shows each record's rule, amounts, status and dates", async () => {
  api = fakeApi(listFakes([commissionListRecord(), received]));
  renderApp("/admin/commission/records");
  expect(await screen.findByRole("link", { name: "BK-1048" })).toBeDefined();
  expect(screen.getByText("$5,980.00")).toBeDefined();
  expect(screen.getAllByText("−$143.52").length).toBeGreaterThan(0);
  expect(screen.getByText("Apr 5, 2027")).toBeDefined();
  expect(screen.getByText("Fixed $600.00")).toBeDefined();
  expect(screen.getByText("Adjusted")).toBeDefined();
  expect(screen.getByText("Nov 30, 2026")).toBeDefined();
});

test("filters in the address go to the API", async () => {
  api = fakeApi(listFakes([]));
  renderApp("/admin/commission/records?status=pending&supplierId=s1&from=2026-06-01&q=coral");
  await screen.findByText("No records match");
  const request = api.requests.find((r) => r.path === "/api/v1/commissions");
  expect(Object.fromEntries(request?.query ?? [])).toMatchObject({
    page: "1",
    status: "pending",
    supplierId: "s1",
    from: "2026-06-01",
    q: "coral",
  });
});

test("an empty list says how to start, and a filtered one offers to clear", async () => {
  api = fakeApi(listFakes([]));
  renderApp("/admin/commission/records");
  expect(await screen.findByText("No commission records yet")).toBeDefined();
  api.restore();
  api = fakeApi(listFakes([]));
  const { router } = renderApp("/admin/commission/records?status=received");
  fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(router.state.location.searchStr).not.toContain("received"));
});

test("received rows can't be ticked; ticked rows are marked received together", async () => {
  api = fakeApi({
    ...listFakes([commissionListRecord(), atlas, received]),
    "POST /api/v1/commissions/mark-received": () => json({ data: { count: 2 } }),
  });
  renderApp("/admin/commission/records");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Already received" }));
  expect(screen.queryByText("1 selected")).toBeNull();
  fireEvent.click(
    screen.getByRole("checkbox", { name: "Select all pending records on this page" }),
  );
  expect(await screen.findByText("2 selected")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Mark received" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("BK-1036 · Atlas Rail & Tours")).toBeDefined();
  // $574.08 + $1,104.00
  expect(within(dialog).getByText("$1,678.08")).toBeDefined();
  fireEvent.change(within(dialog).getByLabelText("Payment reference"), {
    target: { value: "REM-77" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Mark received" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "POST")).toBe(true));
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    records: [
      { id: "cm1", version: 1 },
      { id: "cm2", version: 1 },
    ],
    receivedOn: todayInNassau(),
    paymentReference: "REM-77",
  });
  expect(await screen.findByText("2 commission records marked received.")).toBeDefined();
});

test("a batch someone else changed is refused with the bookings to reload", async () => {
  const message =
    "These records were changed by someone else or are already received: BK-1036 · Atlas Rail & Tours. Reload, then try again.";
  api = fakeApi({
    ...listFakes([commissionListRecord(), atlas]),
    "POST /api/v1/commissions/mark-received": () => apiError(409, "RECORDS_CHANGED", message),
  });
  renderApp("/admin/commission/records");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "Select all pending records on this page" }),
  );
  fireEvent.click(await screen.findByRole("button", { name: "Mark received" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Mark received" }));
  expect(await within(dialog).findByText(message)).toBeDefined();
});

// The add dialog asks for the booking's existing records with ?bookingId=; Harbourline has one.
const recordsWithTaken = (request: FakeRequest) =>
  json(
    listOf(
      request.query.get("bookingId")
        ? [commissionListRecord({ id: "cm9", supplier: { id: "s2", name: "Harbourline Suites" } })]
        : [atlas],
    ),
  );
const addFakes = {
  ...listFakes([]),
  "GET /api/v1/commissions": recordsWithTaken,
  "GET /api/v1/bookings": () => json(listOf([bookingRecord()])),
  "GET /api/v1/bookings/b1/components": () =>
    json({
      data: [
        componentRecord(),
        componentRecord({
          id: "k2",
          supplier: { id: "s2", name: "Harbourline Suites", category: "hotel" },
        }),
      ],
    }),
};

async function pickBookingAndCoral() {
  fireEvent.click(await screen.findByRole("button", { name: "Add commission" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Booking"), { target: { value: "1048" } });
  fireEvent.click(await within(dialog).findByRole("radio", { name: /BK-1048/ }));
  fireEvent.click(await within(dialog).findByRole("radio", { name: "Coral Line Cruises" }));
  return dialog;
}

test("adding commission picks a booking and a free supplier, then previews the rule", async () => {
  api = fakeApi({
    ...addFakes,
    "GET /api/v1/commission-rules/applicable": () => json({ data: commissionRuleRecord() }),
    "POST /api/v1/commissions": () => json({ data: commissionDetailRecord() }, 201),
  });
  renderApp("/admin/commission/records");
  const dialog = await pickBookingAndCoral();
  // The booking's existing records arrive separately, so wait for the mark.
  const taken = (await within(dialog).findByRole("radio", {
    name: "Harbourline Suites (already recorded)",
  })) as HTMLInputElement;
  expect(taken.disabled).toBe(true);
  fireEvent.change(within(dialog).getByLabelText("Eligible base"), {
    target: { value: "5,980.00" },
  });
  expect(await within(dialog).findByText("$717.60")).toBeDefined();
  expect(
    within(dialog).getByText(/12%, host share 20% to Horizon Travel Network/),
  ).toBeDefined();
  fireEvent.click(within(dialog).getByRole("button", { name: "Add commission" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "POST")).toBe(true));
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    bookingId: "b1",
    supplierId: "s1",
    baseMinor: 598000,
    expectedOn: null,
  });
  expect(
    await screen.findByText("Commission recorded for BK-1048 · Coral Line Cruises."),
  ).toBeDefined();
});

test("a supplier with no rule says so and links to the rules", async () => {
  api = fakeApi({
    ...addFakes,
    "GET /api/v1/commission-rules/applicable": () =>
      apiError(
        404,
        "NO_RULE",
        "No commission rule applies to this supplier. Add one in Commission rules.",
      ),
  });
  renderApp("/admin/commission/records");
  const dialog = await pickBookingAndCoral();
  expect(await within(dialog).findByText("No commission rule applies to this supplier.")).toBeDefined();
  expect(
    within(dialog).getByRole("link", { name: "Add one in Commission rules" }).getAttribute("href"),
  ).toBe("/admin/commission/rules");
});

test("export downloads the filtered file, and a refused export says why", async () => {
  const click = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  let refuse = false;
  api = fakeApi({
    ...listFakes([commissionListRecord()]),
    "GET /api/v1/commissions/export": () =>
      refuse
        ? apiError(422, "TOO_MANY_ROWS", "Too many rows to export. Narrow the dates.")
        : new Response("﻿\"Booking\"\r\n", {
            headers: { "content-type": "text/csv; charset=utf-8" },
          }),
  });
  renderApp("/admin/commission/records?status=pending");
  fireEvent.click(await screen.findByRole("button", { name: "Export" }));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  expect(
    api.requests.find((r) => r.path === "/api/v1/commissions/export")?.query.get("status"),
  ).toBe("pending");
  refuse = true;
  fireEvent.click(await screen.findByRole("button", { name: "Export" }));
  expect(await screen.findByText("Too many rows to export. Narrow the dates.")).toBeDefined();
  click.mockRestore();
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/commission-records.test.tsx`
Expected: FAIL. `/admin/commission/records` shows "Page not found".

- [ ] **Step 3: Let a radio choice be disabled**

In `web/src/components/radio-choices.tsx`, change the options type:

```tsx
  options: readonly { value: Value; label: string; disabled?: boolean }[];
```

add `has-disabled:cursor-not-allowed has-disabled:text-muted-foreground` to the `<label>` class list, and pass `disabled={option.disabled}` to the `<input>`:

```tsx
          <label
            key={option.value}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:text-muted-foreground"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              disabled={option.disabled}
```

(the rest of the `<input>` props stay as they are).

- [ ] **Step 4: Mark suppliers that already have a record**

In `web/src/features/commission/booking-supplier-fields.tsx`:

Add to `BookingSupplierFieldsProps` and `SupplierChoicesProps`:

```tsx
  // Suppliers that already have a record on this booking, with that record's id.
  taken?: Map<string, string>;
```

Destructure `taken` in `BookingSupplierFields` and pass it on: `<SupplierChoices ... taken={taken} />`.

In `SupplierChoices`, destructure `taken` and replace its final `return (...)` with:

```tsx
  const recorded = suppliers.filter((supplier) => taken?.has(supplier.id));
  return (
    <div className="flex flex-col gap-2">
      <RadioChoices
        legend="Supplier"
        name={name}
        options={suppliers.map((supplier) => ({
          value: supplier.id,
          label: taken?.has(supplier.id) ? `${supplier.name} (already recorded)` : supplier.name,
          disabled: taken?.has(supplier.id),
        }))}
        value={value}
        onChange={(id) => {
          const supplier = suppliers.find((item) => item.id === id);
          if (supplier) onChange({ id: supplier.id, name: supplier.name });
        }}
        error={error}
      />
      {recorded.map((supplier) => (
        <Link
          key={supplier.id}
          to="/admin/commission/records"
          search={{ record: taken?.get(supplier.id) }}
          className="w-fit text-sm font-medium underline underline-offset-4"
        >
          Open the {supplier.name} record
        </Link>
      ))}
    </div>
  );
```

- [ ] **Step 5: Write the filters and the export button**

Create `web/src/features/commission/filters.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { DatePicker } from "@/components/date-picker";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supplierChoicesQuery } from "./queries";

type SupplierFilterProps = {
  value: string | undefined;
  onChange: (supplierId: string | undefined) => void;
};

// A25 and A27's supplier filter.
export function SupplierFilter({ value, onChange }: SupplierFilterProps) {
  const suppliers = useQuery(supplierChoicesQuery);
  // Until the names arrive the trigger says so, rather than showing a raw id.
  const items: { label: string; value: string | null }[] = suppliers.data
    ? [
        { label: "All suppliers", value: null },
        ...suppliers.data.map((supplier) => ({ label: supplier.name, value: supplier.id })),
      ]
    : [
        {
          label: suppliers.isError ? "Suppliers didn't load" : "Loading suppliers…",
          value: value ?? null,
        },
      ];
  return (
    <Select
      items={items}
      value={value ?? null}
      onValueChange={(next) => onChange(typeof next === "string" ? next : undefined)}
    >
      <SelectTrigger aria-label="Supplier" className="w-52" disabled={!suppliers.data}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {items.map((item) => (
            <SelectItem key={item.value ?? "all"} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

type BookingDateRangeProps = {
  from: string;
  to: string;
  onChange: (range: { from?: string; to?: string }) => void;
};

// Filters on the booking's created date in Nassau, the date A25's months use.
export function BookingDateRange({ from, to, onChange }: BookingDateRangeProps) {
  return (
    // Wraps on phones, where the two date fields don't fit beside each other.
    <div className="flex flex-wrap items-center gap-2">
      <Label htmlFor="booked-from" className="whitespace-nowrap text-muted-foreground">
        Booked from
      </Label>
      <DatePicker
        id="booked-from"
        className="w-40"
        placeholder="Any date"
        value={from}
        max={to || undefined}
        onChange={(value) => onChange({ from: value || undefined })}
      />
      <Label htmlFor="booked-to" className="text-muted-foreground">
        to
      </Label>
      <DatePicker
        id="booked-to"
        className="w-40"
        placeholder="Any date"
        value={to}
        min={from || undefined}
        onChange={(value) => onChange({ to: value || undefined })}
      />
    </div>
  );
}
```

Create `web/src/features/commission/export-button.tsx`:

```tsx
import { useMutation } from "@tanstack/react-query";
import { DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { type CommissionFilters, downloadCommissionExport } from "./queries";

// A25 and A27: the records behind the page's current filters, as an Excel-compatible CSV.
export function ExportButton({ filters }: { filters: CommissionFilters }) {
  const download = useMutation({
    mutationFn: () => downloadCommissionExport(filters),
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The export didn't download",
        description: error.message,
      }),
  });
  return (
    <Button variant="outline" disabled={download.isPending} onClick={() => download.mutate()}>
      {download.isPending ? (
        <Spinner data-icon="inline-start" />
      ) : (
        <DownloadIcon data-icon="inline-start" />
      )}
      Export
    </Button>
  );
}
```

- [ ] **Step 6: Write the Mark received dialog**

Create `web/src/features/commission/mark-received-dialog.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { todayInNassau } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { type CommissionListItem, refreshCommission } from "./queries";

export type ReceivableRecord = {
  id: string;
  version: number;
  reference: string;
  supplierName: string;
  netMinor: number;
};

export const toReceivable = (record: CommissionListItem): ReceivableRecord => ({
  id: record.id,
  version: record.version,
  reference: record.booking.reference,
  supplierName: record.supplier.name,
  netMinor: record.netMinor,
});

type MarkReceivedDialogProps = { records: ReceivableRecord[]; onDone?: () => void };

// One received date and payment reference for one record or several (spec, "Received status").
export function MarkReceivedDialog({ records, onDone }: MarkReceivedDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Mark received</DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        {open && (
          <MarkReceivedForm
            records={records}
            onDone={() => {
              setOpen(false);
              onDone?.();
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MarkReceivedForm({ records, onDone }: { records: ReceivableRecord[]; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const today = todayInNassau();
  const [receivedOn, setReceivedOn] = useState(today);
  const [paymentReference, setPaymentReference] = useState("");
  const saving = useRef(false);
  const mutation = useMutation({
    mutationFn: async () => {
      if (!receivedOn) throw validationError({ receivedOn: ["Enter the date the supplier paid."] });
      return readJson(
        client.commissions["mark-received"].$post({
          json: {
            records: records.map(({ id, version }) => ({ id, version })),
            receivedOn,
            paymentReference,
          },
        }),
      );
    },
    onSuccess: async () => {
      await refreshCommission(queryClient);
      toast.add({
        type: "success",
        title:
          records.length === 1
            ? "Commission marked received."
            : `${records.length} commission records marked received.`,
      });
      onDone();
    },
    // A refused batch means someone else changed a record: reload so the list shows it.
    onError: () => refreshCommission(queryClient),
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);
  const totalNet = records.reduce((sum, record) => sum + record.netMinor, 0);

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate();
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>
          {records.length === 1
            ? "Mark commission received"
            : `Mark ${records.length} records received`}
        </DialogTitle>
        <DialogDescription>
          Record the supplier's payment. No money moves through the system.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        <FormAlert error={mutation.error} />
        <ul aria-label="Records to mark received" className="flex flex-col divide-y rounded-md border">
          {records.map((record) => (
            <li key={record.id} className="flex justify-between gap-4 px-3 py-2">
              <span className="min-w-0 break-words">
                {record.reference} · {record.supplierName}
              </span>
              <span className="tabular-nums">{formatMoney(record.netMinor, "USD")}</span>
            </li>
          ))}
          <li className="flex justify-between gap-4 px-3 py-2 font-medium">
            <span>Total net</span>
            <span className="tabular-nums">{formatMoney(totalNet, "USD")}</span>
          </li>
        </ul>
        <Field data-invalid={Boolean(error("receivedOn"))}>
          <FieldLabel htmlFor="received-on">Received date</FieldLabel>
          <DatePicker
            id="received-on"
            value={receivedOn}
            max={today}
            onChange={setReceivedOn}
            aria-invalid={Boolean(error("receivedOn"))}
          />
          <FieldError>{error("receivedOn")}</FieldError>
        </Field>
        <Field data-invalid={Boolean(error("paymentReference"))}>
          <FieldLabel htmlFor="payment-reference">Payment reference</FieldLabel>
          <Input
            id="payment-reference"
            maxLength={200}
            autoComplete="off"
            value={paymentReference}
            onChange={(event) => setPaymentReference(event.target.value)}
            aria-invalid={Boolean(error("paymentReference"))}
          />
          {error("paymentReference") ? (
            <FieldError>{error("paymentReference")}</FieldError>
          ) : (
            <FieldDescription>Optional. The supplier's remittance number, for example.</FieldDescription>
          )}
        </Field>
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Mark received
        </Button>
      </DialogFooter>
    </form>
  );
}
```

Every record is USD (Global Constraints), so the totals are formatted in USD.

- [ ] **Step 7: Write the Add commission dialog**

Create `web/src/features/commission/add-commission-dialog.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { InfoIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import type { BookingOption } from "@/features/bookings/queries";
import {
  ApiError,
  client,
  type FieldErrors,
  fieldError,
  readJson,
  validationError,
} from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { parseMoney } from "@/lib/money";
import { AmountFigures } from "./amount-figures";
import { BookingSupplierFields } from "./booking-supplier-fields";
import { appliesToText, ruleSummary } from "./labels";
import { commissionAmounts } from "./math";
import { applicableRuleQuery, commissionListQuery, refreshCommission } from "./queries";

// A27's "Add commission", and A15's with the booking filled in.
export function AddCommissionDialog({ booking }: { booking?: BookingOption }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" />
        Add commission
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-xl">
        {open && <AddCommissionForm fixedBooking={booking} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

type AddCommissionFormProps = { fixedBooking?: BookingOption; onDone: () => void };

function AddCommissionForm({ fixedBooking, onDone }: AddCommissionFormProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [booking, setBooking] = useState<BookingOption | null>(fixedBooking ?? null);
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const [base, setBase] = useState("");
  const [expectedOn, setExpectedOn] = useState("");
  const saving = useRef(false);
  // The booking's records so far: their suppliers can't be picked again.
  const existing = useQuery({
    ...commissionListQuery({ page: 1, limit: 100, bookingId: booking?.id }),
    enabled: booking !== null,
  });
  const taken = new Map(
    (existing.data?.data ?? []).map((record) => [record.supplier.id, record.id]),
  );
  const baseMinor = parseMoney(base);

  const mutation = useMutation({
    mutationFn: async () => {
      const problems: FieldErrors = {};
      if (!booking) problems.bookingId = ["Choose a booking."];
      else if (!supplierId) problems.supplierId = ["Choose the supplier that pays this commission."];
      if (baseMinor === null || baseMinor < 1) {
        problems.baseMinor = ["Enter the eligible base in dollars, like 5980.00."];
      }
      if (!booking || !supplierId || baseMinor === null || Object.keys(problems).length > 0) {
        throw validationError(problems);
      }
      return (
        await readJson(
          client.commissions.$post({
            json: { bookingId: booking.id, supplierId, baseMinor, expectedOn: expectedOn || null },
          }),
        )
      ).data;
    },
    onSuccess: async (record) => {
      await refreshCommission(queryClient);
      toast.add({
        type: "success",
        title: `Commission recorded for ${record.booking.reference} · ${record.supplier.name}.`,
      });
      onDone();
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate();
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>Add commission</DialogTitle>
        <DialogDescription>
          The rule that applies is copied onto the record. Later corrections go through
          adjustments.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        <FormAlert error={mutation.error} />
        <BookingSupplierFields
          idPrefix="new-commission"
          fixedBooking={fixedBooking}
          booking={booking}
          onBookingChange={(next) => {
            setBooking(next);
            setSupplierId(null);
          }}
          supplierId={supplierId}
          onSupplierChange={(supplier) => setSupplierId(supplier.id)}
          taken={taken}
          errors={{ bookingId: error("bookingId"), supplierId: error("supplierId") }}
        />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={Boolean(error("baseMinor"))}>
            <FieldLabel htmlFor="commission-base">Eligible base</FieldLabel>
            <InputGroup>
              <InputGroupAddon>
                <InputGroupText>USD</InputGroupText>
              </InputGroupAddon>
              <InputGroupInput
                id="commission-base"
                inputMode="decimal"
                autoComplete="off"
                placeholder="5,980.00"
                value={base}
                onChange={(event) => setBase(event.target.value)}
                aria-invalid={Boolean(error("baseMinor"))}
              />
            </InputGroup>
            {error("baseMinor") ? (
              <FieldError>{error("baseMinor")}</FieldError>
            ) : (
              <FieldDescription>
                From the supplier's invoice: usually the fare without taxes and port fees.
              </FieldDescription>
            )}
          </Field>
          <Field data-invalid={Boolean(error("expectedOn"))}>
            <FieldLabel htmlFor="commission-expected">Expected payment</FieldLabel>
            <DatePicker
              id="commission-expected"
              placeholder="Not set"
              value={expectedOn}
              onChange={setExpectedOn}
              aria-invalid={Boolean(error("expectedOn"))}
            />
            {error("expectedOn") ? (
              <FieldError>{error("expectedOn")}</FieldError>
            ) : (
              <FieldDescription>Optional. When the supplier should pay.</FieldDescription>
            )}
          </Field>
        </div>
        <section aria-label="Preview" className="flex flex-col gap-3 border-t pt-5">
          {booking && supplierId ? (
            <RulePreview bookingId={booking.id} supplierId={supplierId} baseMinor={baseMinor} />
          ) : (
            <p className="text-muted-foreground">
              Choose the booking and supplier to see the rule that applies.
            </p>
          )}
        </section>
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Add commission
        </Button>
      </DialogFooter>
    </form>
  );
}

type RulePreviewProps = { bookingId: string; supplierId: string; baseMinor: number | null };

// The rule the API will copy, and the numbers it gives for the base typed so far.
function RulePreview({ bookingId, supplierId, baseMinor }: RulePreviewProps) {
  const rule = useQuery(applicableRuleQuery(bookingId, supplierId));
  if (rule.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Finding the rule that applies</span>
        <Skeleton className="h-20" />
      </div>
    );
  }
  if (rule.isError) {
    if (rule.error instanceof ApiError && rule.error.code === "NO_RULE") {
      return (
        <Alert variant="warning">
          <InfoIcon />
          <AlertTitle>No commission rule applies to this supplier.</AlertTitle>
          <AlertDescription>
            <Link to="/admin/commission/rules" className="font-medium underline underline-offset-4">
              Add one in Commission rules
            </Link>
          </AlertDescription>
        </Alert>
      );
    }
    return (
      <p className="flex items-center gap-3 text-destructive">
        The rule didn't load.
        <Button type="button" variant="outline" size="sm" onClick={() => rule.refetch()}>
          Try again
        </Button>
      </p>
    );
  }
  const amounts = baseMinor === null ? null : commissionAmounts(baseMinor, rule.data.terms);
  return (
    <>
      <p>
        <span className="text-muted-foreground">Rule: </span>
        {ruleSummary(rule.data)}{" "}
        <span className="text-muted-foreground">({appliesToText(rule.data)})</span>
      </p>
      {amounts ? (
        <AmountFigures amounts={amounts} />
      ) : (
        <p className="text-muted-foreground">Enter the eligible base to see the numbers.</p>
      )}
    </>
  );
}
```

- [ ] **Step 8: Write the A27 page**

Create `web/src/routes/admin/_staff/commission/records.tsx`:

```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PercentIcon, SearchXIcon } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AddCommissionDialog } from "@/features/commission/add-commission-dialog";
import { ExportButton } from "@/features/commission/export-button";
import { BookingDateRange, SupplierFilter } from "@/features/commission/filters";
import { CommissionStatusBadge, ruleText } from "@/features/commission/labels";
import { MarkReceivedDialog, toReceivable } from "@/features/commission/mark-received-dialog";
import {
  COMMISSION_PAGE_SIZE,
  type CommissionFilters,
  type CommissionList,
  type CommissionListItem,
  commissionListQuery,
} from "@/features/commission/queries";
import { isGone } from "@/lib/api";
import { formatCalendarDate } from "@/lib/format";
import { formatMoney } from "@/lib/money";

const statusFilters = ["all", "pending", "received"] as const;

// A27 Commission transactions (design p.37). ?record=<id> opens a record's sheet (Task 10).
export const Route = createFileRoute("/admin/_staff/commission/records")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statusFilters).catch("all").default("all"),
    supplierId: z.string().optional().catch(undefined),
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    record: z.string().optional().catch(undefined),
  }),
  component: CommissionRecordsPage,
});

const statusItems = [
  { label: "All statuses", value: "all" },
  { label: "Pending", value: "pending" },
  { label: "Received", value: "received" },
];

type ListSearch = {
  q?: string;
  status: (typeof statusFilters)[number];
  supplierId?: string;
  from?: string;
  to?: string;
};

function CommissionRecordsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const filters: CommissionFilters = {
    q: search.q,
    status: search.status === "all" ? undefined : search.status,
    supplierId: search.supplierId,
    from: search.from,
    to: search.to,
  };
  const records = useQuery(commissionListQuery({ ...filters, page: search.page }));
  const setSearch = (next: Partial<ListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });
  const filtered = Boolean(
    search.q || search.status !== "all" || search.supplierId || search.from || search.to,
  );

  return (
    <>
      <PageHeader
        title="Commission records"
        description="One record per booking and supplier. The rule, base and currency are fixed when the record is created; changes go through adjustments."
        actions={
          <>
            <ExportButton filters={filters} />
            <AddCommissionDialog />
          </>
        }
      />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search commission by booking, client or supplier"
            placeholder="Search booking, client or supplier"
          />
          <Select
            items={statusItems}
            value={search.status}
            onValueChange={(value) =>
              setSearch({ status: statusFilters.find((status) => status === value) ?? "all" })
            }
          >
            <SelectTrigger aria-label="Status" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {statusItems.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <SupplierFilter
            value={search.supplierId}
            onChange={(supplierId) => setSearch({ supplierId })}
          />
          <BookingDateRange
            from={search.from ?? ""}
            to={search.to ?? ""}
            onChange={(range) => setSearch(range)}
          />
        </div>
        {/* Keyed on the page and filters, so a selection never carries over to other rows. */}
        <RecordsArea
          key={JSON.stringify({ ...filters, page: search.page })}
          query={records}
          filtered={filtered}
          onClearFilters={() =>
            setSearch({
              q: undefined,
              status: "all",
              supplierId: undefined,
              from: undefined,
              to: undefined,
            })
          }
        />
        {records.data && records.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={COMMISSION_PAGE_SIZE}
            total={records.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

type RecordsAreaProps = {
  query: UseQueryResult<CommissionList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function RecordsArea({ query, filtered, onClearFilters }: RecordsAreaProps) {
  if (query.isPending) return <RecordsTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Commission records didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.data.length > 0) return <RecordsTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>No records match</EmptyTitle>
          <EmptyDescription>Try another search, or clear the filters.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={onClearFilters}>
            Clear filters
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <PercentIcon />
        </EmptyMedia>
        <EmptyTitle>No commission records yet</EmptyTitle>
        <EmptyDescription>Add one for a booking whose supplier pays commission.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <AddCommissionDialog />
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function RecordsTable({ rows }: { rows: CommissionListItem[] | null }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const pending = (rows ?? []).filter((row) => row.status === "pending");
  // Rows that were received since they were ticked drop out of the selection by themselves.
  const chosen = pending.filter((row) => selected.has(row.id));
  const allChosen = pending.length > 0 && chosen.length === pending.length;
  const toggle = (id: string, on: boolean) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <>
      {chosen.length > 0 && (
        <section
          aria-label="Selected records"
          className="flex flex-wrap items-center gap-3 border-y bg-muted/50 px-6 py-3"
        >
          <span className="font-medium">{chosen.length} selected</span>
          <MarkReceivedDialog
            records={chosen.map(toReceivable)}
            onDone={() => setSelected(new Set())}
          />
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </section>
      )}
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10 pl-6">
              <Checkbox
                aria-label="Select all pending records on this page"
                checked={allChosen}
                indeterminate={chosen.length > 0 && !allChosen}
                disabled={pending.length === 0}
                onCheckedChange={(on) =>
                  setSelected(on ? new Set(pending.map((row) => row.id)) : new Set())
                }
              />
            </TableHead>
            <TableHead>Booking</TableHead>
            <TableHead>Supplier</TableHead>
            <TableHead>Rule</TableHead>
            <TableHead className="text-right">Base</TableHead>
            <TableHead className="text-right">Gross</TableHead>
            <TableHead className="text-right">Host share</TableHead>
            <TableHead className="text-right">Net</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="pr-6">Expected / received</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows === null
            ? Array.from({ length: 6 }, (_, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
                <TableRow key={index}>
                  <TableCell className="pl-6" colSpan={10}>
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              ))
            : rows.map((row) => (
                <RecordRow
                  key={row.id}
                  row={row}
                  checked={selected.has(row.id)}
                  onCheck={(on) => toggle(row.id, on)}
                />
              ))}
        </TableBody>
      </Table>
    </>
  );
}

// Received records show when the supplier paid; pending ones when payment is expected.
function paymentDate(row: CommissionListItem) {
  if (row.status === "received") return row.receivedOn ? formatCalendarDate(row.receivedOn) : "";
  return row.expectedOn ? formatCalendarDate(row.expectedOn) : "Not set";
}

type RecordRowProps = {
  row: CommissionListItem;
  checked: boolean;
  onCheck: (on: boolean) => void;
};

function RecordRow({ row, checked, onCheck }: RecordRowProps) {
  const received = row.status === "received";
  return (
    <TableRow data-state={checked ? "selected" : undefined}>
      <TableCell className="pl-6">
        <Checkbox
          checked={checked && !received}
          disabled={received}
          onCheckedChange={onCheck}
          aria-label={
            received ? "Already received" : `Select ${row.booking.reference} · ${row.supplier.name}`
          }
        />
      </TableCell>
      <TableCell className="max-w-[220px]">
        <Link
          from={Route.fullPath}
          to="."
          search={(previous) => ({ ...previous, record: row.id })}
          className="block font-medium tabular-nums underline-offset-4 hover:underline"
        >
          {row.booking.reference}
        </Link>
        <span className="block truncate text-xs text-muted-foreground">{row.client.name}</span>
      </TableCell>
      <TableCell className="max-w-[200px] truncate">{row.supplier.name}</TableCell>
      <TableCell className="whitespace-nowrap">{ruleText(row.terms)}</TableCell>
      <TableCell className="text-right tabular-nums">
        {formatMoney(row.baseMinor, row.currency)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatMoney(row.grossMinor, row.currency)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        {formatMoney(-row.hostMinor, row.currency)}
      </TableCell>
      <TableCell className="text-right tabular-nums">
        <span className="font-semibold">{formatMoney(row.netMinor, row.currency)}</span>
        {row.adjustmentCount > 0 && (
          <span className="block text-xs text-muted-foreground">Adjusted</span>
        )}
      </TableCell>
      <TableCell>
        <CommissionStatusBadge value={row.status} />
      </TableCell>
      <TableCell className="whitespace-nowrap pr-6">{paymentDate(row)}</TableCell>
    </TableRow>
  );
}
```

- [ ] **Step 9: Regenerate the route tree and run the tests**

Run: `bun run build:web && bun run --cwd web test test/commission-records.test.tsx`
Expected: PASS.

- [ ] **Step 10: Typecheck, lint, full web suite and commit**

Run: `bun run typecheck && bun run lint && bun run --cwd web test`
Expected: clean and green.

```bash
git add web/src/components/radio-choices.tsx web/src/features/commission web/src/routes/admin/_staff/commission web/src/routeTree.gen.ts web/test/commission-records.test.tsx
git commit -m "feat(web): add A27 commission records with add, bulk mark received and export

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 10: A27 record sheet: history, received status, expected date and adjustments

**Files:**
- Create: `web/src/components/detail-list.tsx` (moved out of the A30 panel)
- Modify: `web/src/features/transport/request-panel.tsx` (use it)
- Create: `web/src/features/commission/record-sheet.tsx`, `web/src/features/commission/adjustment-dialog.tsx`
- Modify: `web/src/routes/admin/_staff/commission/records.tsx` (render the sheet)
- Modify: `web/test/app.tsx` (`pickDate` works inside a sheet)
- Test: `web/test/commission-record-sheet.test.tsx`

**Interfaces:**
- Consumes: `commissionQuery`, `refreshCommission`, `MarkReceivedDialog`, `toReceivable`, `adjustmentAmounts`, labels (Tasks 7 and 9); `parseMoneyChange`, `formatMoneyChange`.
- Produces: `DetailSection({ title, children })`, `DetailList({ rows })`; `RecordSheet({ recordId, onClose })`; `AdjustmentDialog({ record })`.

- [ ] **Step 1: Write the failing sheet tests**

In `web/test/app.tsx`, make `pickDate` wait for its own calendar to close rather than for no dialog at all, because a record sheet is itself a dialog:

```tsx
// Opens the date picker labelled `label` and chooses `date` ("2027-03-14") from its calendar.
export async function pickDate(label: string, date: string) {
  const openBefore = screen.queryAllByRole("dialog").length;
  fireEvent.click(screen.getByLabelText(label));
```

and change its last line to:

```tsx
  // Choosing a day closes the calendar; wait so the next picker's calendar is the only one.
  await waitFor(() => expect(screen.queryAllByRole("dialog").length).toBe(openBefore));
```

Create `web/test/commission-record-sheet.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { todayInNassau } from "@/lib/format";
import { apiError, fakeApi, json, pickDate, renderApp, signedInAs, staffUser } from "./app";
import { commissionDetailRecord, commissionListRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const fakes = (detail = commissionDetailRecord()) => ({
  "GET /api/v1/auth/session": signedInAs(staffUser),
  "GET /api/v1/commissions": () => json(listOf([commissionListRecord()])),
  "GET /api/v1/suppliers": () => json(listOf([])),
  "GET /api/v1/commissions/cm1": () => json({ data: detail }),
});
const page = "/admin/commission/records?record=cm1";
const openSheet = () => screen.findByRole("dialog", { name: "BK-1048 · Coral Line Cruises" });

test("the sheet opens from the address with original and current values and the history", async () => {
  api = fakeApi(
    fakes(
      commissionDetailRecord({
        grossMinor: 66760,
        hostMinor: 13352,
        netMinor: 53408,
        adjustmentCount: 1,
        version: 2,
        adjustments: [
          {
            id: "a1",
            grossDeltaMinor: -5000,
            hostDeltaMinor: -1000,
            netDeltaMinor: -4000,
            currency: "USD",
            reason: "Supplier promotion reduced commission",
            actorName: "Simone Knowles",
            createdAt: "2026-12-09T15:00:00.000Z",
          },
        ],
      }),
    ),
  );
  renderApp(page);
  const sheet = await openSheet();
  const amounts = within(sheet).getByRole("table", { name: "Amounts" });
  expect(within(amounts).getByText("$717.60")).toBeDefined();
  expect(within(amounts).getByText("$667.60")).toBeDefined();
  expect(within(amounts).getByText("$534.08")).toBeDefined();
  expect(within(sheet).getByText("Supplier promotion reduced commission")).toBeDefined();
  expect(within(sheet).getByText(/Simone Knowles/)).toBeDefined();
  expect(within(sheet).getByText("−$50.00 gross")).toBeDefined();
  expect(
    within(sheet).getByRole("link", { name: "Open booking BK-1048" }).getAttribute("href"),
  ).toBe("/admin/bookings/b1");
});

test("marking one record received sends its id and version", async () => {
  api = fakeApi({
    ...fakes(),
    "POST /api/v1/commissions/mark-received": () => json({ data: { count: 1 } }),
  });
  renderApp(page);
  const sheet = await openSheet();
  fireEvent.click(within(sheet).getByRole("button", { name: "Mark received" }));
  const form = await screen.findByRole("dialog", { name: "Mark commission received" });
  fireEvent.change(within(form).getByLabelText("Payment reference"), {
    target: { value: "CL-REM-2291" },
  });
  fireEvent.click(within(form).getByRole("button", { name: "Mark received" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "POST")).toBe(true));
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    records: [{ id: "cm1", version: 1 }],
    receivedOn: todayInNassau(),
    paymentReference: "CL-REM-2291",
  });
  expect(await screen.findByText("Commission marked received.")).toBeDefined();
});

test("undo received asks first, then puts the record back to pending", async () => {
  api = fakeApi({
    ...fakes(
      commissionDetailRecord({
        status: "received",
        receivedOn: "2026-12-01",
        paymentReference: "CL-REM-2291",
        version: 2,
      }),
    ),
    "PATCH /api/v1/commissions/cm1": () => json({ data: commissionDetailRecord({ version: 3 }) }),
  });
  renderApp(page);
  const sheet = await openSheet();
  expect(within(sheet).getByText("CL-REM-2291")).toBeDefined();
  fireEvent.click(within(sheet).getByRole("button", { name: "Undo received" }));
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "Undo received" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    status: "pending",
    version: 2,
  });
  expect(await screen.findByText("Marked as pending again.")).toBeDefined();
});

test("picking an expected date saves it at once", async () => {
  api = fakeApi({
    ...fakes(),
    "PATCH /api/v1/commissions/cm1": () =>
      json({ data: commissionDetailRecord({ expectedOn: "2027-04-20", version: 2 }) }),
  });
  renderApp(page);
  await openSheet();
  await pickDate("Expected payment", "2027-04-20");
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    expectedOn: "2027-04-20",
    version: 1,
  });
  expect(await screen.findByText("Expected date saved.")).toBeDefined();
});

test("the adjustment preview follows the host share, and a double click saves once", async () => {
  api = fakeApi({
    ...fakes(),
    "POST /api/v1/commissions/cm1/adjustments": () =>
      json({ data: commissionDetailRecord({ netMinor: 53408, version: 2 }) }, 201),
  });
  renderApp(page);
  const sheet = await openSheet();
  fireEvent.click(within(sheet).getByRole("button", { name: "Add adjustment" }));
  const form = await screen.findByRole("dialog", { name: "Add a commission adjustment" });
  fireEvent.change(within(form).getByLabelText("Gross change"), {
    target: { value: "-50.00" },
  });
  // 20% host share: the host share falls by $10.00 and the net by $40.00.
  expect(within(form).getByText("−$10.00")).toBeDefined();
  expect(within(form).getByText("−$40.00")).toBeDefined();
  expect(within(form).getByText("$534.08")).toBeDefined();
  fireEvent.change(within(form).getByLabelText("Reason"), {
    target: { value: "Supplier promotion reduced commission" },
  });
  const submit = within(form).getByRole("button", { name: "Add adjustment" });
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(await screen.findByText("Adjustment added. Net commission is now $534.08.")).toBeDefined();
  expect(api.requests.filter((r) => r.method === "POST")).toHaveLength(1);
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    grossDeltaMinor: -5000,
    reason: "Supplier promotion reduced commission",
    version: 1,
  });
});

test("an adjustment without a reason or a change is caught without a request", async () => {
  api = fakeApi(fakes());
  renderApp(page);
  const sheet = await openSheet();
  fireEvent.click(within(sheet).getByRole("button", { name: "Add adjustment" }));
  const form = await screen.findByRole("dialog", { name: "Add a commission adjustment" });
  fireEvent.click(within(form).getByRole("button", { name: "Add adjustment" }));
  expect(
    await within(form).findByText(
      "Enter the change in dollars, like -120.00 to reduce the commission.",
    ),
  ).toBeDefined();
  expect(within(form).getByText("Give a reason for the adjustment.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("a missing record says so", async () => {
  api = fakeApi({
    ...fakes(),
    "GET /api/v1/commissions/cm1": () =>
      apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp(page);
  expect(await screen.findByText("We couldn't find this record")).toBeDefined();
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/commission-record-sheet.test.tsx`
Expected: FAIL. No sheet opens, so `findByRole("dialog", { name: "BK-1048 · Coral Line Cruises" })` times out.

- [ ] **Step 3: Share the detail list with the A30 panel**

Create `web/src/components/detail-list.tsx` with the two helpers that `request-panel.tsx` defined for itself:

```tsx
import type { ReactNode } from "react";

// A titled block in a side panel.
export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

// Label and value pairs, labels in a column of their own.
export function DetailList({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words text-pretty">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
```

In `web/src/features/transport/request-panel.tsx`: delete the local `Section` and `Details` functions, change `import { type ReactNode, useState } from "react";` to `import { useState } from "react";`, add `import { DetailList, DetailSection } from "@/components/detail-list";`, and rename the uses:

```bash
sed -i 's/<Section\b/<DetailSection/g; s/<\/Section>/<\/DetailSection>/g; s/<Details\b/<DetailList/g' web/src/features/transport/request-panel.tsx
```

Run: `bun run --cwd web test test/transport-requests.test.tsx`
Expected: PASS, unchanged.

- [ ] **Step 4: Write the adjustment dialog**

Create `web/src/features/commission/adjustment-dialog.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { formatMoney, formatMoneyChange, parseMoneyChange } from "@/lib/money";
import { adjustmentAmounts } from "./math";
import { type CommissionDetail, refreshCommission } from "./queries";

// Records are never edited; a correction is an adjustment with a reason (Handover §4).
export function AdjustmentDialog({ record }: { record: CommissionDetail }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        <PlusIcon data-icon="inline-start" />
        Add adjustment
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        {open && <AdjustmentForm record={record} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AdjustmentForm({ record, onDone }: { record: CommissionDetail; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [change, setChange] = useState("");
  const [reason, setReason] = useState("");
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  const grossDeltaMinor = parseMoneyChange(change);
  const amounts =
    grossDeltaMinor === null || grossDeltaMinor === 0
      ? null
      : adjustmentAmounts(grossDeltaMinor, record.terms, {
          grossMinor: record.grossMinor,
          hostMinor: record.hostMinor,
        });

  const mutation = useMutation({
    mutationFn: async () => {
      const problems: FieldErrors = {};
      if (grossDeltaMinor === null || grossDeltaMinor === 0) {
        problems.grossDeltaMinor = [
          "Enter the change in dollars, like -120.00 to reduce the commission.",
        ];
      }
      if (!reason.trim()) problems.reason = ["Give a reason for the adjustment."];
      if (grossDeltaMinor === null || Object.keys(problems).length > 0) {
        throw validationError(problems);
      }
      return (
        await readJson(
          client.commissions[":id"].adjustments.$post({
            param: { id: record.id },
            json: { grossDeltaMinor, reason, version: record.version },
          }),
        )
      ).data;
    },
    onSuccess: async (saved) => {
      await refreshCommission(queryClient);
      toast.add({
        type: "success",
        title: `Adjustment added. Net commission is now ${formatMoney(saved.netMinor, saved.currency)}.`,
      });
      onDone();
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (field: string) => fieldError(mutation.error, field);
  const newGross = amounts ? record.grossMinor + amounts.grossMinor : null;

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate();
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>Add a commission adjustment</DialogTitle>
        <DialogDescription>
          {record.booking.reference} · {record.supplier.name}. The record itself is never edited;
          the adjustment is kept beside it with your name and the date.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        <FormAlert
          error={mutation.error}
          conflict={{ subject: "record", onReload: () => refreshCommission(queryClient) }}
        />
        <Field data-invalid={Boolean(error("grossDeltaMinor"))}>
          <FieldLabel htmlFor="adjustment-change">Gross change</FieldLabel>
          <InputGroup>
            <InputGroupAddon>
              <InputGroupText>USD</InputGroupText>
            </InputGroupAddon>
            <InputGroupInput
              id="adjustment-change"
              autoComplete="off"
              placeholder="-120.00"
              value={change}
              onChange={(event) => setChange(event.target.value)}
              aria-invalid={Boolean(error("grossDeltaMinor"))}
            />
          </InputGroup>
          {error("grossDeltaMinor") ? (
            <FieldError>{error("grossDeltaMinor")}</FieldError>
          ) : (
            <FieldDescription>
              Use a minus sign to reduce commission. To reverse it all, enter{" "}
              {formatMoney(-record.grossMinor, record.currency)}.
            </FieldDescription>
          )}
        </Field>
        <Field data-invalid={Boolean(error("reason"))}>
          <FieldLabel htmlFor="adjustment-reason">Reason</FieldLabel>
          <Textarea
            id="adjustment-reason"
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-invalid={Boolean(error("reason"))}
          />
          <FieldError>{error("reason")}</FieldError>
        </Field>
        {amounts && newGross !== null && (
          <section aria-label="Preview" className="flex flex-col gap-2 border-t pt-5">
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 tabular-nums">
              <dt className="text-muted-foreground">Gross change</dt>
              <dd className="text-right">{formatMoneyChange(amounts.grossMinor, record.currency)}</dd>
              <dt className="text-muted-foreground">Host share change</dt>
              <dd className="text-right">{formatMoneyChange(amounts.hostMinor, record.currency)}</dd>
              <dt className="text-muted-foreground">Net change</dt>
              <dd className="text-right">{formatMoneyChange(amounts.netMinor, record.currency)}</dd>
              <dt className="border-t pt-2 font-medium">Net to Ka'Mello after</dt>
              <dd className="border-t pt-2 text-right font-semibold">
                {formatMoney(record.netMinor + amounts.netMinor, record.currency)}
              </dd>
            </dl>
            {newGross < 0 && (
              <p className="text-destructive">This would take the commission below zero.</p>
            )}
          </section>
        )}
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Add adjustment
        </Button>
      </DialogFooter>
    </form>
  );
}
```

- [ ] **Step 5: Write the record sheet**

Create `web/src/features/commission/record-sheet.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import { useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { DetailList, DetailSection } from "@/components/detail-list";
import { FormAlert } from "@/components/form-alert";
import { ErrorState } from "@/components/query-states";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { client, fieldError, isGone, readJson } from "@/lib/api";
import { formatCalendarDate, formatDateTime } from "@/lib/format";
import { formatMoney, formatMoneyChange } from "@/lib/money";
import { AdjustmentDialog } from "./adjustment-dialog";
import { CommissionStatusBadge, hostShareText, ruleText } from "./labels";
import { MarkReceivedDialog, toReceivable } from "./mark-received-dialog";
import { type CommissionDetail, commissionQuery, refreshCommission } from "./queries";

type RecordSheetProps = { recordId: string | undefined; onClose: () => void };

// A27's record sheet, opened by ?record=<id>: the rule copy, original and current amounts,
// received status and every adjustment (spec, review question 4).
export function RecordSheet({ recordId, onClose }: RecordSheetProps) {
  return (
    <Sheet
      open={recordId !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {recordId && <SheetBody recordId={recordId} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function SheetBody({ recordId, onClose }: { recordId: string; onClose: () => void }) {
  const query = useQuery(commissionQuery(recordId));
  if (query.isPending) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>Commission record</SheetTitle>
          <SheetDescription>Loading the record…</SheetDescription>
        </SheetHeader>
        <div className="flex flex-col gap-4 px-4">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>Commission record</SheetTitle>
        </SheetHeader>
        <ErrorState
          error={query.error}
          title="This record didn't load"
          onRetry={() => query.refetch()}
          notFound={
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <SearchXIcon />
                </EmptyMedia>
                <EmptyTitle>We couldn't find this record</EmptyTitle>
                <EmptyDescription>Close this panel to go back to the list.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={onClose}>
                  Close
                </Button>
              </EmptyContent>
            </Empty>
          }
        />
      </>
    );
  }
  return <RecordDetails record={query.data} />;
}

function RecordDetails({ record }: { record: CommissionDetail }) {
  const received = record.status === "received";
  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {record.booking.reference} · {record.supplier.name}
        </SheetTitle>
        <SheetDescription className="flex flex-wrap items-center gap-2">
          {record.client.name}
          <CommissionStatusBadge value={record.status} />
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-6 px-4 pb-4">
        <DetailSection title="Rule">
          <DetailList
            rows={[
              ["Rule", ruleText(record.terms)],
              [
                "Host share",
                `${hostShareText(record.terms)}${record.hostAgency ? ` to ${record.hostAgency.name}` : ""}`,
              ],
              ["Eligible base", formatMoney(record.baseMinor, record.currency)],
              ["Recorded", formatDateTime(record.createdAt)],
            ]}
          />
          <Link
            to="/admin/bookings/$bookingId"
            params={{ bookingId: record.booking.id }}
            className="w-fit text-sm font-medium underline underline-offset-4"
          >
            Open booking {record.booking.reference}
          </Link>
        </DetailSection>
        <DetailSection title="Amounts">
          <AmountsTable record={record} />
        </DetailSection>
        <DetailSection title="Payment">
          {received ? (
            <DetailList
              rows={[
                ["Received", record.receivedOn ? formatCalendarDate(record.receivedOn) : ""],
                ["Payment reference", record.paymentReference ?? "None"],
              ]}
            />
          ) : (
            <ExpectedDateField record={record} />
          )}
          <div className="flex gap-2">
            {received ? (
              <UndoReceivedButton record={record} />
            ) : (
              <MarkReceivedDialog records={[toReceivable(record)]} />
            )}
          </div>
        </DetailSection>
        <DetailSection title="Adjustments">
          {record.adjustments.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No adjustments. The record has its original amounts.
            </p>
          ) : (
            <ol className="flex flex-col gap-3 text-sm">
              {record.adjustments.map((adjustment) => (
                <li
                  key={adjustment.id}
                  className="flex flex-col gap-1 border-b pb-3 last:border-b-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium tabular-nums">
                      {formatMoneyChange(adjustment.grossDeltaMinor, adjustment.currency)} gross
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Net {formatMoneyChange(adjustment.netDeltaMinor, adjustment.currency)}
                    </span>
                  </div>
                  <p className="break-words">{adjustment.reason}</p>
                  <p className="text-xs text-muted-foreground">
                    {adjustment.actorName}, {formatDateTime(adjustment.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          )}
          <div>
            <AdjustmentDialog record={record} />
          </div>
        </DetailSection>
      </div>
    </>
  );
}

// What the record was created with beside what it is now, after adjustments.
function AmountsTable({ record }: { record: CommissionDetail }) {
  const rows: [string, number, number][] = [
    ["Gross", record.original.grossMinor, record.grossMinor],
    ["Host share", -record.original.hostMinor, -record.hostMinor],
    ["Net to Ka'Mello", record.original.netMinor, record.netMinor],
  ];
  return (
    <Table>
      <TableCaption className="sr-only">Amounts</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>
            <span className="sr-only">Amount</span>
          </TableHead>
          <TableHead className="text-right">Original</TableHead>
          <TableHead className="text-right">Current</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(([label, original, current]) => (
          <TableRow key={label}>
            <TableHead scope="row" className="font-normal text-muted-foreground">
              {label}
            </TableHead>
            <TableCell className="text-right tabular-nums">
              {formatMoney(original, record.currency)}
            </TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {formatMoney(current, record.currency)}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// Saved as soon as a date is picked or cleared (plan decision 12).
function ExpectedDateField({ record }: { record: CommissionDetail }) {
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (expectedOn: string) =>
      readJson(
        client.commissions[":id"].$patch({
          param: { id: record.id },
          json: { expectedOn: expectedOn || null, version: record.version },
        }),
      ),
    onSuccess: async () => {
      await refreshCommission(queryClient);
      toast.add({ type: "success", title: "Expected date saved." });
    },
  });
  const reload = async () => {
    await refreshCommission(queryClient);
    save.reset();
  };
  return (
    <Field data-invalid={Boolean(save.error)}>
      <FieldLabel htmlFor="expected-on">Expected payment</FieldLabel>
      <DatePicker
        id="expected-on"
        placeholder="Not set"
        // While saving, show the date just picked rather than the old one.
        value={save.isPending ? (save.variables ?? "") : (record.expectedOn ?? "")}
        onChange={(value) => save.mutate(value)}
        aria-invalid={Boolean(save.error)}
      />
      {save.error ? (
        <>
          <FieldError>{fieldError(save.error, "expectedOn")}</FieldError>
          <FormAlert error={save.error} conflict={{ subject: "record", onReload: reload }} />
        </>
      ) : (
        <FieldDescription>Saved as soon as you pick a date.</FieldDescription>
      )}
    </Field>
  );
}

function UndoReceivedButton({ record }: { record: CommissionDetail }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const undo = useMutation({
    mutationFn: () =>
      readJson(
        client.commissions[":id"].$patch({
          param: { id: record.id },
          json: { status: "pending", version: record.version },
        }),
      ),
    onSuccess: async () => {
      await refreshCommission(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: "Marked as pending again." });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The record wasn't changed", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" size="sm" />}>
        Undo received
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Undo received?</AlertDialogTitle>
          <AlertDialogDescription>
            {record.booking.reference} · {record.supplier.name} goes back to pending. Its received
            date and payment reference are cleared.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button disabled={undo.isPending} onClick={() => undo.mutate()}>
            {undo.isPending && <Spinner data-icon="inline-start" />}
            Undo received
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

`toReceivable` takes a `CommissionListItem`; a `CommissionDetail` has every field of one, so the sheet passes its record straight in.

- [ ] **Step 6: Open the sheet from A27**

In `web/src/routes/admin/_staff/commission/records.tsx`, import `RecordSheet` from `@/features/commission/record-sheet` and render it after the `</Card>` that closes the list, inside the page's fragment:

```tsx
      <RecordSheet
        recordId={search.record}
        onClose={() =>
          navigate({ search: (previous) => ({ ...previous, record: undefined }), replace: true })
        }
      />
```

Change the route comment to `// A27 Commission transactions (design p.37). ?record=<id> opens a record's sheet.`

- [ ] **Step 7: Run the tests**

Run: `bun run --cwd web test test/commission-record-sheet.test.tsx test/commission-records.test.tsx test/transport-requests.test.tsx`
Expected: PASS.

- [ ] **Step 8: Typecheck, lint, full web suite and commit**

Run: `bun run typecheck && bun run lint && bun run --cwd web test`
Expected: clean and green (the `pickDate` change keeps every older date test passing: they start with no dialog open).

```bash
git add web/src/components/detail-list.tsx web/src/features/transport/request-panel.tsx web/src/features/commission web/src/routes/admin/_staff/commission/records.tsx web/test/app.tsx web/test/commission-record-sheet.test.tsx
git commit -m "feat(web): add the A27 record sheet with adjustments and received status

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 11: Commission panel on A15 and commission rules card on A23

**Files:**
- Create: `web/src/features/commission/commission-panel.tsx`, `web/src/features/commission/supplier-commission-card.tsx`
- Modify: `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx`, `web/src/routes/admin/_staff/suppliers/$supplierId.tsx`
- Modify tests: `web/test/fixtures.ts` (`commissionSummaryRecord`), `web/test/bookings.test.tsx`, `booking-edit.test.tsx`, `components.test.tsx`, `passengers.test.tsx`, `documents.test.tsx`, `guards.test.tsx`, `suppliers.test.tsx`
- Test: `web/test/commission-panel.test.tsx`

**Interfaces:**
- Consumes: `commissionListQuery`, `commissionRulesQuery`, `commissionSummaryQuery`, `AddCommissionDialog`, labels (Tasks 7 to 9); `componentsQuery`, `BookingDto`.
- Produces: `CommissionPanel({ booking: BookingDto })`, `SupplierCommissionCard({ supplierId })`; fixture `commissionSummaryRecord(overrides?)`.

- [ ] **Step 1: Add the summary fixture**

Append to `web/test/fixtures.ts`:

```ts
// GET /api/v1/commissions/summary for June and July 2026. Gross is up 22% on the period before.
export function commissionSummaryRecord(overrides: Record<string, unknown> = {}) {
  return {
    currency: "USD",
    hasAnyRecords: true,
    totals: {
      grossMinor: 95000,
      hostMinor: 19000,
      netMinor: 76000,
      netReceivedMinor: 40000,
      netPendingMinor: 36000,
      pendingBookings: 2,
      recordCount: 3,
    },
    previous: {
      from: "2026-04-01",
      to: "2026-05-31",
      totals: {
        grossMinor: 78000,
        hostMinor: 15600,
        netMinor: 62400,
        netReceivedMinor: 62400,
        netPendingMinor: 0,
        pendingBookings: 0,
        recordCount: 2,
      },
    },
    months: [
      { month: "2026-06", grossMinor: 80000, hostMinor: 16000, netMinor: 64000 },
      { month: "2026-07", grossMinor: 15000, hostMinor: 3000, netMinor: 12000 },
    ],
    tripTypes: [
      { type: "cruise", netMinor: 40000 },
      { type: "resort", netMinor: 24000 },
      { type: "package", netMinor: 12000 },
    ],
    pendingBySupplier: [
      { supplier: { id: "s2", name: "Azure Bay Resort" }, netMinor: 24000, bookings: 1 },
      { supplier: { id: "s4", name: "Sunstate Vacations" }, netMinor: 12000, bookings: 1 },
    ],
    hostAgency: { id: "h1", name: "Horizon Travel Network" },
    ...overrides,
  };
}
```

- [ ] **Step 2: Give the existing A15 and A23 tests their commission answers**

Every test that shows A15 fakes `GET /api/v1/bookings/b1/adjustments`, a card only A15 loads. Add the commission list next to it in five files:

```bash
sed -i -E 's|^( *)"GET /api/v1/bookings/b1/adjustments": .*$|&\n\1"GET /api/v1/commissions": () => json(listOf([])),|' web/test/bookings.test.tsx web/test/booking-edit.test.tsx web/test/components.test.tsx web/test/passengers.test.tsx web/test/documents.test.tsx
```

Then add `listOf` to the `./fixtures` import in `booking-edit.test.tsx`, `components.test.tsx`, `passengers.test.tsx` and `documents.test.tsx` (`bookings.test.tsx` already imports it).

In `web/test/guards.test.tsx`, the session-ended test makes every A15 card fail. Add after its `adjustments` line:

```tsx
    "GET /api/v1/commissions": ended,
```

and change the comment above that block to `// The details page's five cards load at once, and all five fail.`

Every A23 test fakes `GET /api/v1/suppliers/s1/bookings`. Add the commission card's two requests next to it:

```bash
sed -i -E 's|^( *)"GET /api/v1/suppliers/s1/bookings": .*$|&\n\1"GET /api/v1/commission-rules": () => json(listOf([])),\n\1"GET /api/v1/commissions/summary": () => json({ data: commissionSummaryRecord() }),|' web/test/suppliers.test.tsx
```

and add `commissionSummaryRecord` to that file's `./fixtures` import.

Run: `bun run --cwd web test`
Expected: PASS. The fakes answer requests nothing makes yet, which `fakeApi` allows.

- [ ] **Step 3: Write the failing panel and card tests**

Create `web/test/commission-panel.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { screen, within } from "@testing-library/react";
import { type FakeRequest, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import {
  bookingRecord,
  commissionListRecord,
  commissionRuleRecord,
  commissionSummaryRecord,
  componentRecord,
  listOf,
  supplierRecord,
} from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };

const bookingFakes = (records: object[], booking: Record<string, unknown> = {}) => ({
  ...session,
  "GET /api/v1/bookings/b1": () => json({ data: bookingRecord(booking) }),
  "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
  "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
  "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
  "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
  "GET /api/v1/commissions": () => json(listOf(records)),
});
const openPanel = () => screen.findByRole("region", { name: "Commission" });

test("a booking without commission says so, marked internal, and offers to add it", async () => {
  api = fakeApi(bookingFakes([]));
  renderApp("/admin/bookings/b1");
  const panel = await openPanel();
  expect(await within(panel).findByText("No commission recorded for this booking.")).toBeDefined();
  expect(within(panel).getByText("Internal")).toBeDefined();
  expect(await within(panel).findByRole("button", { name: "Add commission" })).toBeDefined();
  expect(
    api.requests.find((r) => r.path === "/api/v1/commissions")?.query.get("bookingId"),
  ).toBe("b1");
});

test("one record shows its rule, amounts and status, with a link to the record", async () => {
  api = fakeApi(bookingFakes([commissionListRecord()]));
  renderApp("/admin/bookings/b1");
  const panel = await openPanel();
  expect(await within(panel).findByText("12% of $5,980.00")).toBeDefined();
  expect(within(panel).getByText("−$143.52")).toBeDefined();
  expect(within(panel).getByText("$574.08")).toBeDefined();
  expect(within(panel).getByText("Pending")).toBeDefined();
  expect(
    within(panel)
      .getByRole("link", { name: "Open record for Coral Line Cruises" })
      .getAttribute("href"),
  ).toMatch(/^\/admin\/commission\/records\?.*record=cm1/);
  // The booking's only supplier has a record, so there is nothing left to add.
  expect(within(panel).queryByRole("button", { name: "Add commission" })).toBeNull();
  expect(within(panel).queryByText("Total net to Ka'Mello")).toBeNull();
});

test("two suppliers' records add up to a total net line", async () => {
  api = fakeApi(
    bookingFakes([
      commissionListRecord(),
      commissionListRecord({
        id: "cm2",
        supplier: { id: "s2", name: "Harbourline Suites" },
        baseMinor: 124000,
        grossMinor: 9000,
        hostMinor: 1800,
        netMinor: 7200,
      }),
    ]),
  );
  renderApp("/admin/bookings/b1");
  const panel = await openPanel();
  expect(await within(panel).findByText("Total net to Ka'Mello")).toBeDefined();
  // $574.08 + $72.00
  expect(within(panel).getByText("$646.08")).toBeDefined();
});

test("an archived booking shows its commission but no Add button", async () => {
  api = fakeApi(bookingFakes([], { archivedAt: "2026-12-08T16:00:00.000Z" }));
  renderApp("/admin/bookings/b1");
  const panel = await openPanel();
  expect(await within(panel).findByText("No commission recorded for this booking.")).toBeDefined();
  expect(within(panel).queryByRole("button", { name: "Add commission" })).toBeNull();
});

const supplierFakes = (own: object[], defaults: object[]) => ({
  ...session,
  "GET /api/v1/suppliers/s1": () => json({ data: supplierRecord() }),
  "GET /api/v1/suppliers/s1/bookings": () => json(listOf([])),
  "GET /api/v1/commission-rules": (request: FakeRequest) =>
    json(listOf(request.query.get("level") === "default" ? defaults : own)),
  "GET /api/v1/commissions/summary": () => json({ data: commissionSummaryRecord() }),
});
const openCard = () => screen.findByRole("region", { name: "Commission rules" });

test("the supplier card shows its own rule, its booking overrides and pending net", async () => {
  api = fakeApi(
    supplierFakes(
      [
        commissionRuleRecord(),
        commissionRuleRecord({
          id: "rule2",
          level: "booking",
          booking: { id: "b2", reference: "BK-1044" },
          terms: {
            ...commissionRuleRecord().terms,
            commissionType: "fixed",
            rateBps: null,
            fixedMinor: 60000,
          },
        }),
      ],
      [],
    ),
  );
  renderApp("/admin/suppliers/s1");
  const card = await openCard();
  expect(
    await within(card).findByText("12%, host share 20% to Horizon Travel Network"),
  ).toBeDefined();
  expect(
    within(card).getByRole("link", { name: "BK-1044: Fixed $600.00" }).getAttribute("href"),
  ).toMatch(/rule=rule2/);
  expect(within(card).getByText("$360.00")).toBeDefined();
  expect(
    within(card).getByRole("link", { name: "Edit in Commission rules" }).getAttribute("href"),
  ).toMatch(/rule=rule1/);
  expect(
    api.requests.find((r) => r.path === "/api/v1/commissions/summary")?.query.get("supplierId"),
  ).toBe("s1");
});

test("a supplier without a rule of its own says which rule applies, or that none does", async () => {
  const defaultRule = commissionRuleRecord({
    id: "rule0",
    level: "default",
    supplier: null,
    terms: { ...commissionRuleRecord().terms, rateBps: 1000 },
    hostAgency: null,
  });
  api = fakeApi(supplierFakes([], [defaultRule]));
  renderApp("/admin/suppliers/s1");
  const card = await openCard();
  expect(await within(card).findByText("Uses the default rule: 10%, host share 20%")).toBeDefined();
  expect(within(card).getByText("None")).toBeDefined();
  api.restore();

  api = fakeApi(supplierFakes([], []));
  renderApp("/admin/suppliers/s1");
  expect(await screen.findByText("No rule applies")).toBeDefined();
});
```

- [ ] **Step 4: Run them to see them fail**

Run: `bun run --cwd web test test/commission-panel.test.tsx`
Expected: FAIL. Neither page has a "Commission" or "Commission rules" region yet.

- [ ] **Step 5: Write the A15 panel**

Create `web/src/features/commission/commission-panel.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { type BookingDto, componentsQuery } from "@/features/bookings/queries";
import { isGone } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { AddCommissionDialog } from "./add-commission-dialog";
import { CommissionStatusBadge, hostShareText, InternalBadge, ruleText } from "./labels";
import { type CommissionListItem, commissionListQuery } from "./queries";

// A15's commission panel (design p.25): staff only, marked internal, never shown to the client.
// It loads on its own, so the rest of the page never waits for it.
export function CommissionPanel({ booking }: { booking: BookingDto }) {
  const records = useQuery(commissionListQuery({ page: 1, limit: 100, bookingId: booking.id }));
  const components = useQuery(componentsQuery(booking.id));
  const recorded = new Set((records.data?.data ?? []).map((record) => record.supplier.id));
  // "Add commission" stays while a supplier on the booking has no record yet.
  const canAdd =
    booking.archivedAt === null &&
    records.isSuccess &&
    (components.data ?? []).some((component) => !recorded.has(component.supplier.id));

  return (
    <Card className="h-fit" role="region" aria-labelledby="commission-title">
      <CardHeader>
        <CardTitle id="commission-title">Commission</CardTitle>
        <CardAction>
          <InternalBadge />
        </CardAction>
      </CardHeader>
      <CardContent>
        {records.isPending ? (
          <Skeleton className="h-24" />
        ) : records.isLoadingError || (records.isRefetchError && isGone(records.error)) ? (
          <ErrorState
            error={records.error}
            title="Commission didn't load"
            onRetry={() => records.refetch()}
          />
        ) : records.data.data.length === 0 ? (
          <p className="text-muted-foreground">No commission recorded for this booking.</p>
        ) : (
          <RecordList records={records.data.data} />
        )}
      </CardContent>
      {canAdd && (
        <CardFooter>
          <AddCommissionDialog
            booking={{
              id: booking.id,
              reference: booking.reference,
              title: booking.title,
              clientName: booking.client.name,
            }}
          />
        </CardFooter>
      )}
    </Card>
  );
}

// "12% of $5,980.00", or "Fixed $600.00" when the base doesn't change the amount.
const ruleWithBase = (record: CommissionListItem) =>
  record.terms.commissionType === "percentage"
    ? `${ruleText(record.terms)} of ${formatMoney(record.baseMinor, record.currency)}`
    : ruleText(record.terms);

function RecordList({ records }: { records: CommissionListItem[] }) {
  const totalNet = records.reduce((sum, record) => sum + record.netMinor, 0);
  return (
    <div className="flex flex-col gap-4">
      {records.map((record) => (
        <section
          key={record.id}
          aria-label={record.supplier.name}
          className="flex flex-col gap-2 border-b pb-4 last:border-b-0 last:pb-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 font-medium break-words">{record.supplier.name}</h3>
            <CommissionStatusBadge value={record.status} />
          </div>
          <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-1 tabular-nums">
            <dt className="text-muted-foreground">Rule</dt>
            <dd>{ruleWithBase(record)}</dd>
            <dt className="text-muted-foreground">Gross</dt>
            <dd>{formatMoney(record.grossMinor, record.currency)}</dd>
            <dt className="text-muted-foreground">Host share ({hostShareText(record.terms)})</dt>
            <dd>{formatMoney(-record.hostMinor, record.currency)}</dd>
            <dt className="font-medium">Net to Ka'Mello</dt>
            <dd className="font-semibold">{formatMoney(record.netMinor, record.currency)}</dd>
          </dl>
          <Link
            to="/admin/commission/records"
            search={{ record: record.id }}
            className="w-fit text-sm font-medium underline underline-offset-4"
          >
            Open record<span className="sr-only"> for {record.supplier.name}</span>
          </Link>
        </section>
      ))}
      {records.length > 1 && (
        <p className="flex justify-between gap-4 font-medium">
          <span>Total net to Ka'Mello</span>
          <span className="tabular-nums">{formatMoney(totalNet, "USD")}</span>
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 6: Write the A23 card**

Create `web/src/features/commission/supplier-commission-card.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMoney } from "@/lib/money";
import { ruleSummary, ruleText } from "./labels";
import {
  type CommissionRule,
  commissionRulesQuery,
  commissionSummaryQuery,
} from "./queries";

// A23's commission rules card (design p.33, prototype screens.js line 441).
export function SupplierCommissionCard({ supplierId }: { supplierId: string }) {
  // The supplier's own rule and its booking overrides come back together.
  const own = useQuery(commissionRulesQuery({ page: 1, limit: 100, supplierId }));
  const defaults = useQuery(commissionRulesQuery({ page: 1, limit: 1, level: "default" }));
  // No dates: all of this supplier's pending net, however old.
  const summary = useQuery(commissionSummaryQuery({ supplierId }));
  const failed = [own, defaults, summary].find((query) => query.isError && !query.data);

  return (
    <Card className="h-fit" role="region" aria-labelledby="supplier-commission-title">
      <CardHeader>
        <CardTitle id="supplier-commission-title">Commission rules</CardTitle>
      </CardHeader>
      <CardContent>
        {own.data && defaults.data && summary.data ? (
          <RulesSummary
            rules={own.data.data}
            defaultRule={defaults.data.data[0]}
            pendingNetMinor={summary.data.totals.netPendingMinor}
          />
        ) : failed ? (
          <ErrorState
            error={failed.error}
            title="Commission rules didn't load"
            onRetry={() => {
              own.refetch();
              defaults.refetch();
              summary.refetch();
            }}
          />
        ) : (
          <Skeleton className="h-24" />
        )}
      </CardContent>
    </Card>
  );
}

type RulesSummaryProps = {
  rules: CommissionRule[];
  defaultRule: CommissionRule | undefined;
  pendingNetMinor: number;
};

function RulesSummary({ rules, defaultRule, pendingNetMinor }: RulesSummaryProps) {
  const supplierRule = rules.find((rule) => rule.level === "supplier");
  const overrides = rules.filter((rule) => rule.level === "booking");
  let ruleLine = "No rule applies";
  if (supplierRule) ruleLine = ruleSummary(supplierRule);
  else if (defaultRule) ruleLine = `Uses the default rule: ${ruleSummary(defaultRule)}`;

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-[minmax(8rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3">
        <dt className="text-muted-foreground">Rule</dt>
        <dd className="font-medium">{ruleLine}</dd>
        <dt className="text-muted-foreground">Booking overrides</dt>
        <dd className="font-medium">
          {overrides.length === 0 ? (
            "None"
          ) : (
            <ul className="flex flex-col gap-1">
              {overrides.map((rule) => (
                <li key={rule.id}>
                  <Link
                    to="/admin/commission/rules"
                    search={{ rule: rule.id }}
                    className="underline underline-offset-4"
                  >
                    {rule.booking?.reference}: {ruleText(rule.terms)}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt className="text-muted-foreground">Pending net</dt>
        <dd className="font-medium tabular-nums">{formatMoney(pendingNetMinor, "USD")}</dd>
      </dl>
      <Link
        to="/admin/commission/rules"
        search={{ rule: supplierRule?.id }}
        className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
      >
        Edit in Commission rules
      </Link>
    </div>
  );
}
```

- [ ] **Step 7: Put them on their pages**

In `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx`: import `CommissionPanel` from `@/features/commission/commission-panel`, render it in the right-hand column between the passengers and the total changes:

```tsx
        <div className="flex flex-col gap-6">
          <PassengersCard booking={booking} />
          <CommissionPanel booking={booking} />
          <AdjustmentsCard bookingId={booking.id} />
        </div>
```

and update the comment above the route to:

```tsx
// A15 Booking details. The payment plan (Stage 3c) and cancellation (Stage 4) join this page
// in the stages that build them.
```

In `web/src/routes/admin/_staff/suppliers/$supplierId.tsx`: import `SupplierCommissionCard` from `@/features/commission/supplier-commission-card`, wrap the left column so the card sits under the related bookings, as on design p.33:

```tsx
      <div className="grid gap-6 2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <RelatedBookings supplierId={supplier.id} />
          <SupplierCommissionCard supplierId={supplier.id} />
        </div>
        <div className="flex flex-col gap-6">
```

(the right-hand column is unchanged), and update the comment above the route to:

```tsx
// A23 Supplier details, with its commission rules. A payment summary only if A24 is confirmed.
```

- [ ] **Step 8: Run the tests**

Run: `bun run --cwd web test`
Expected: PASS, including every older A15 and A23 test.

- [ ] **Step 9: Typecheck, lint and commit**

Run: `bun run typecheck && bun run lint`
Expected: clean.

```bash
git add web/src/features/commission web/src/routes/admin/_staff/bookings web/src/routes/admin/_staff/suppliers web/test
git commit -m "feat(web): show commission on A15 and commission rules on A23

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 12: A25 Commission dashboard, page links and the sidebar

**Files:**
- Create with the shadcn CLI: `web/src/components/ui/chart.tsx` (adds `recharts` to `web/package.json` and `bun.lock`)
- Modify: `web/src/styles.css` (chart colour tokens), `web/src/lib/format.ts` (`sixMonthsStart`)
- Create: `web/src/features/commission/dashboard-charts.tsx`, `web/src/features/commission/commission-nav.tsx`
- Create: `web/src/routes/admin/_staff/commission/index.tsx`
- Modify: `web/src/routes/admin/_staff/commission/rules.tsx`, `records.tsx` (page links), `web/src/components/admin-shell.tsx` (sidebar)
- Regenerate: `web/src/routeTree.gen.ts`
- Test: `web/test/commission-dashboard.test.tsx`; extend `web/test/commission-math.test.ts`

**Interfaces:**
- Consumes: `commissionSummaryQuery`, `CommissionSummary`, `ExportButton`, `SupplierFilter`, `BookingDateRange` (Tasks 7 and 9); `bookingTypeLabel`.
- Produces: `sixMonthsStart(today: string): string`; `MonthBars({ data })`, `Sparkline({ values })`, `TripTypeDonut({ data, centerValue })`, `tripTypeSwatch`; `CommissionNav()`; route `/admin/commission` with search `{ from?, to?, supplierId? }`.

- [ ] **Step 1: Add the chart component**

Run, from the repository root:

```bash
cd web && bunx --bun shadcn@latest add chart --yes && cd ..
git status --short
```

Expected changes: `web/package.json` and `bun.lock` (recharts 3.8) and the new `web/src/components/ui/chart.tsx`. The registry item (`bunx shadcn@latest view chart`) carries no CSS variables, so `styles.css` is untouched; Step 2 adds the colours. The item also lists `card`, which is already installed: `git status` must not show `card.tsx`, and if it does, restore it with `git checkout -- web/src/components/ui/card.tsx`.

- [ ] **Step 2: Add the chart colour tokens**

In `web/src/styles.css`, add inside `@theme inline` after `--color-highlight-foreground`:

```css
  --color-chart-1: var(--chart-1);
  --color-chart-2: var(--chart-2);
  --color-chart-3: var(--chart-3);
  --color-chart-4: var(--chart-4);
```

and inside `:root` after `--highlight-foreground`:

```css
  /* Charts: gold is net to Ka'Mello (the single accent), neutral grey the host share. */
  --chart-1: #b8913a; /* logo gold */
  --chart-2: #d9c58f; /* light gold */
  --chart-3: #6b6a66; /* dark grey */
  --chart-4: #b5b3ad; /* neutral grey */
```

- [ ] **Step 3: Write the failing tests**

In `web/test/commission-math.test.ts`, add `import { sixMonthsStart } from "@/lib/format";` and append:

```ts
test("the dashboard's default range starts on the 1st, five months back", () => {
  expect(sixMonthsStart("2026-12-10")).toBe("2026-07-01");
  expect(sixMonthsStart("2027-03-05")).toBe("2026-10-01");
});
```

Create `web/test/commission-dashboard.test.tsx`:

```tsx
import { afterEach, expect, spyOn, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { sixMonthsStart, todayInNassau } from "@/lib/format";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { commissionSummaryRecord, listOf, supplierRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const fakes = (summary: object = commissionSummaryRecord()) => ({
  "GET /api/v1/auth/session": signedInAs(staffUser),
  "GET /api/v1/commissions/summary": () => json({ data: summary }),
  "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
});
const zeros = {
  grossMinor: 0,
  hostMinor: 0,
  netMinor: 0,
  netReceivedMinor: 0,
  netPendingMinor: 0,
  pendingBookings: 0,
  recordCount: 0,
};

test("the dashboard shows the four figures, the months, trip types and pending suppliers", async () => {
  api = fakeApi(fakes());
  renderApp("/admin/commission");
  expect(await screen.findByText("+22% vs previous period")).toBeDefined();
  // Figures show rounded; the exact amount is there for screen readers.
  expect(screen.getByText("$950.00")).toBeDefined();
  expect(screen.getByText("20% to Horizon Travel Network")).toBeDefined();
  expect(screen.getByText("$400.00 received")).toBeDefined();
  expect(screen.getByText("$360.00")).toBeDefined();
  expect(screen.getByText("2 bookings awaiting supplier payment")).toBeDefined();

  const months = screen.getByRole("table", { name: "Commission by month" });
  expect(within(months).getByText("June 2026")).toBeDefined();
  expect(within(months).getByText("$640.00")).toBeDefined();
  expect(screen.getByText("Net commission peaked in Jun at $640.")).toBeDefined();

  const types = screen.getByRole("region", { name: "Net commission by trip type" });
  expect(within(types).getByText("Cruise bookings earn the most net commission.")).toBeDefined();
  expect(within(types).getByText("53%")).toBeDefined();

  const pending = screen.getByRole("region", { name: "Pending net commission by supplier" });
  expect(within(pending).getByText("Azure Bay Resort")).toBeDefined();
  expect(
    within(pending).getByRole("link", { name: "All commission" }).getAttribute("href"),
  ).toContain("status=pending");

  const request = api.requests.find((r) => r.path === "/api/v1/commissions/summary");
  expect(request?.query.get("from")).toBe(sixMonthsStart(todayInNassau()));
  expect(request?.query.get("to")).toBe(todayInNassau());
});

test("an empty prior period and mixed host agencies read plainly", async () => {
  api = fakeApi(
    fakes(
      commissionSummaryRecord({
        previous: { from: "2026-04-01", to: "2026-05-31", totals: zeros },
        hostAgency: null,
      }),
    ),
  );
  renderApp("/admin/commission");
  expect(await screen.findByText("No earlier commission")).toBeDefined();
  expect(screen.getByText("20% of gross")).toBeDefined();
});

test("nothing recorded yet points to the records; empty dates offer to clear", async () => {
  const empty = {
    totals: zeros,
    months: [],
    tripTypes: [],
    pendingBySupplier: [],
    hostAgency: null,
    previous: null,
  };
  api = fakeApi(fakes(commissionSummaryRecord({ ...empty, hasAnyRecords: false })));
  renderApp("/admin/commission");
  expect(await screen.findByText("No commission recorded yet")).toBeDefined();
  expect(
    screen.getByRole("link", { name: "Go to commission records" }).getAttribute("href"),
  ).toBe("/admin/commission/records");
  api.restore();

  api = fakeApi(fakes(commissionSummaryRecord(empty)));
  const { router } = renderApp("/admin/commission?from=2025-01-01&to=2025-03-31");
  expect(await screen.findByText("No commission in these dates")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(router.state.location.searchStr).toBe(""));
});

test("a failed load offers a retry", async () => {
  api = fakeApi({
    ...fakes(),
    "GET /api/v1/commissions/summary": () => apiError(400, "BAD_REQUEST", "That didn't work."),
  });
  renderApp("/admin/commission");
  expect(await screen.findByText("Commission figures didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});

test("export downloads with the dashboard's dates and supplier", async () => {
  const click = spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  api = fakeApi({
    ...fakes(),
    "GET /api/v1/commissions/export": () =>
      new Response("﻿", { headers: { "content-type": "text/csv; charset=utf-8" } }),
  });
  renderApp("/admin/commission?from=2026-06-01&to=2026-07-31&supplierId=s1");
  fireEvent.click(await screen.findByRole("button", { name: "Export" }));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
  const request = api.requests.find((r) => r.path === "/api/v1/commissions/export");
  expect(Object.fromEntries(request?.query ?? [])).toEqual({
    from: "2026-06-01",
    to: "2026-07-31",
    supplierId: "s1",
  });
  click.mockRestore();
});

test("the sidebar and the page links move between the commission pages", async () => {
  api = fakeApi(fakes());
  renderApp("/admin/commission");
  expect((await screen.findByRole("link", { name: "Commission" })).getAttribute("href")).toBe(
    "/admin/commission",
  );
  const nav = screen.getByRole("navigation", { name: "Commission pages" });
  expect(within(nav).getByRole("link", { name: "Dashboard" }).getAttribute("aria-current")).toBe(
    "page",
  );
  expect(within(nav).getByRole("link", { name: "Records" }).getAttribute("href")).toBe(
    "/admin/commission/records",
  );
  expect(within(nav).getByRole("link", { name: "Rules" }).getAttribute("href")).toBe(
    "/admin/commission/rules",
  );
});
```

The cruise share is 40000 of 76000 net, which rounds to 53%.

- [ ] **Step 4: Run them to see them fail**

Run: `bun run --cwd web test test/commission-dashboard.test.tsx test/commission-math.test.ts`
Expected: FAIL. `sixMonthsStart` is not exported, and `/admin/commission` shows "Page not found".

- [ ] **Step 5: Add the default range helper**

Append to `web/src/lib/format.ts`:

```ts
// The 1st of the month five months before `today`'s month: "2026-12-10" gives "2026-07-01".
// With `today` it spans six months, this one included. Date.UTC rolls a month below January
// back into the previous year.
export function sixMonthsStart(today: string) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return new Date(Date.UTC(year, month - 6, 1)).toISOString().slice(0, 10);
}
```

- [ ] **Step 6: Write the charts**

Create `web/src/features/commission/dashboard-charts.tsx`:

```tsx
import { Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, Pie, PieChart, XAxis, YAxis } from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { formatMoney, formatMoneyCompact } from "@/lib/money";

// The charts are for sighted mouse users. Every number they draw is also on the page as text,
// in a table or a legend, so each chart is hidden from screen readers and from keyboard focus
// (accessibilityLayer off). Animation is off: the numbers matter, not the motion.

const moneyTooltip = (config: ChartConfig) => (value: unknown, name: unknown) => (
  <div className="flex w-full items-center justify-between gap-4">
    <span className="text-muted-foreground">{config[String(name)]?.label}</span>
    <span className="font-medium tabular-nums">{formatMoney(Number(value), "USD")}</span>
  </div>
);

const monthConfig = {
  netMinor: { label: "Net to Ka'Mello", color: "var(--chart-1)" },
  hostMinor: { label: "Host share", color: "var(--chart-4)" },
} satisfies ChartConfig;

export type MonthPoint = { label: string; grossMinor: number; hostMinor: number; netMinor: number };

// Stacked bars per month: net to Ka'Mello, with the host share on top and the gross above.
export function MonthBars({ data }: { data: MonthPoint[] }) {
  return (
    <ChartContainer config={monthConfig} className="aspect-auto h-64 w-full" aria-hidden="true">
      <BarChart data={data} accessibilityLayer={false} margin={{ top: 24 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(value: number) => formatMoneyCompact(value)}
        />
        <ChartTooltip content={<ChartTooltipContent formatter={moneyTooltip(monthConfig)} />} />
        <Bar
          dataKey="netMinor"
          stackId="commission"
          fill="var(--color-netMinor)"
          isAnimationActive={false}
        />
        <Bar
          dataKey="hostMinor"
          stackId="commission"
          fill="var(--color-hostMinor)"
          radius={[4, 4, 0, 0]}
          isAnimationActive={false}
        >
          <LabelList
            dataKey="grossMinor"
            position="top"
            className="fill-foreground"
            formatter={(value: unknown) => formatMoneyCompact(Number(value))}
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

const sparkConfig = { value: { label: "Amount", color: "var(--chart-1)" } } satisfies ChartConfig;

// The small trend line on a figure card.
export function Sparkline({ values }: { values: number[] }) {
  const data = values.map((value, index) => ({ index, value }));
  return (
    <ChartContainer
      config={sparkConfig}
      className="aspect-auto h-10 w-24"
      initialDimension={{ width: 96, height: 40 }}
      aria-hidden="true"
    >
      <AreaChart data={data} accessibilityLayer={false} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
        <Area
          dataKey="value"
          type="monotone"
          stroke="var(--color-value)"
          strokeWidth={1.5}
          fill="var(--color-value)"
          fillOpacity={0.15}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartContainer>
  );
}

const typeConfig = {
  package: { label: "Package", color: "var(--chart-1)" },
  resort: { label: "Resort", color: "var(--chart-2)" },
  cruise: { label: "Cruise", color: "var(--chart-3)" },
  hotel: { label: "Hotel", color: "var(--chart-4)" },
} satisfies ChartConfig;

type TripType = keyof typeof typeConfig;

// The legend's colour swatches, matching the donut's slices.
export const tripTypeSwatch: Record<TripType, string> = {
  package: "bg-chart-1",
  resort: "bg-chart-2",
  cruise: "bg-chart-3",
  hotel: "bg-chart-4",
};

type TripTypeDonutProps = {
  data: { type: TripType; netMinor: number }[];
  // The net total, written in the middle.
  centerValue: string;
};

export function TripTypeDonut({ data, centerValue }: TripTypeDonutProps) {
  const slices = data.map((slice) => ({ ...slice, fill: `var(--color-${slice.type})` }));
  return (
    <div className="relative mx-auto size-48">
      <ChartContainer
        config={typeConfig}
        className="aspect-square size-48"
        initialDimension={{ width: 192, height: 192 }}
        aria-hidden="true"
      >
        <PieChart accessibilityLayer={false}>
          <ChartTooltip
            content={
              <ChartTooltipContent nameKey="type" hideLabel formatter={moneyTooltip(typeConfig)} />
            }
          />
          <Pie
            data={slices}
            dataKey="netMinor"
            nameKey="type"
            innerRadius="62%"
            strokeWidth={2}
            isAnimationActive={false}
          />
        </PieChart>
      </ChartContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-semibold tabular-nums">{centerValue}</span>
        <span className="text-xs text-muted-foreground">net total</span>
      </div>
    </div>
  );
}
```

- [ ] **Step 7: Write the page links**

Create `web/src/features/commission/commission-nav.tsx`:

```tsx
import { Link } from "@tanstack/react-router";

const pages = [
  { to: "/admin/commission", label: "Dashboard" },
  { to: "/admin/commission/records", label: "Records" },
  { to: "/admin/commission/rules", label: "Rules" },
] as const;

// Under the header of A25, A27 and A26, so staff can move between the three.
export function CommissionNav() {
  return (
    <nav aria-label="Commission pages" className="-mt-2 mb-6 flex gap-1 border-b">
      {pages.map((page) => (
        <Link
          key={page.to}
          to={page.to}
          activeOptions={{ exact: true, includeSearch: false }}
          className="-mb-px border-b-2 border-transparent px-3 py-2 font-medium text-muted-foreground hover:text-foreground data-[status=active]:border-primary data-[status=active]:text-foreground"
        >
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
```

In `web/src/routes/admin/_staff/commission/rules.tsx` and `records.tsx`, import it and render `<CommissionNav />` right after each page's `<PageHeader ... />`.

- [ ] **Step 8: Write the A25 page**

Create `web/src/routes/admin/_staff/commission/index.tsx`:

```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PercentIcon, SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { bookingTypeLabel } from "@/features/bookings/labels";
import { CommissionNav } from "@/features/commission/commission-nav";
import {
  MonthBars,
  Sparkline,
  TripTypeDonut,
  tripTypeSwatch,
} from "@/features/commission/dashboard-charts";
import { ExportButton } from "@/features/commission/export-button";
import { BookingDateRange, SupplierFilter } from "@/features/commission/filters";
import { type CommissionSummary, commissionSummaryQuery } from "@/features/commission/queries";
import { isGone } from "@/lib/api";
import { sixMonthsStart, todayInNassau } from "@/lib/format";
import { formatMoney, formatMoneyCompact } from "@/lib/money";
import { cn } from "@/lib/utils";

// A25 Commission dashboard (design p.35). Without dates in the address it shows the last six
// months, this one included.
export const Route = createFileRoute("/admin/_staff/commission/")({
  validateSearch: z.object({
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    supplierId: z.string().optional().catch(undefined),
  }),
  component: CommissionDashboardPage,
});

type Month = CommissionSummary["months"][number];

const monthDate = (month: string) => new Date(`${month}-01T00:00:00Z`);
const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-US", { month: "long", timeZone: "UTC" });
const monthAndYear = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

// A whole-number percent for display; 0 when there is nothing to divide by.
const percentOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

function CommissionDashboardPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const today = todayInNassau();
  const filters = {
    from: search.from ?? sixMonthsStart(today),
    to: search.to ?? today,
    supplierId: search.supplierId,
  };
  const summary = useQuery(commissionSummaryQuery(filters));
  const filtered = Boolean(search.from || search.to || search.supplierId);
  const setSearch = (next: { from?: string; to?: string; supplierId?: string }) =>
    navigate({ search: (previous) => ({ ...previous, ...next }), replace: true });

  return (
    <>
      <PageHeader
        title="Commission"
        description="Gross, host share and net, from recorded commission. Staff record received commission by hand; no money moves through the system."
        actions={<ExportButton filters={filters} />}
      />
      <CommissionNav />
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <BookingDateRange from={filters.from} to={filters.to} onChange={setSearch} />
        <SupplierFilter
          value={search.supplierId}
          onChange={(supplierId) => setSearch({ supplierId })}
        />
      </div>
      <DashboardBody
        query={summary}
        filtered={filtered}
        today={today}
        onClearFilters={() => navigate({ search: {}, replace: true })}
      />
    </>
  );
}

type DashboardBodyProps = {
  query: UseQueryResult<CommissionSummary>;
  filtered: boolean;
  today: string;
  onClearFilters: () => void;
};

function DashboardBody({ query, filtered, today, onClearFilters }: DashboardBodyProps) {
  if (query.isPending) return <DashboardSkeleton />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <Card>
        <ErrorState
          error={query.error}
          title="Commission figures didn't load"
          onRetry={() => query.refetch()}
        />
      </Card>
    );
  }
  const summary = query.data;
  if (!summary.hasAnyRecords) {
    return (
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <PercentIcon />
            </EmptyMedia>
            <EmptyTitle>No commission recorded yet</EmptyTitle>
            <EmptyDescription>
              Commission appears here once you add a record for a booking.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link to="/admin/commission/records" className={buttonVariants()}>
              Go to commission records
            </Link>
          </EmptyContent>
        </Empty>
      </Card>
    );
  }
  if (summary.totals.recordCount === 0) {
    return (
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchXIcon />
            </EmptyMedia>
            <EmptyTitle>No commission in these dates</EmptyTitle>
            <EmptyDescription>Choose other dates, or another supplier.</EmptyDescription>
          </EmptyHeader>
          {filtered && (
            <EmptyContent>
              <Button variant="outline" onClick={onClearFilters}>
                Clear filters
              </Button>
            </EmptyContent>
          )}
        </Empty>
      </Card>
    );
  }
  return <Dashboard summary={summary} today={today} />;
}

// "+22% vs previous period"; "No earlier commission" when the period before had none.
function grossChange(summary: CommissionSummary) {
  if (!summary.previous) return null;
  const before = summary.previous.totals.grossMinor;
  if (before === 0) return "No earlier commission";
  const change = Math.round(((summary.totals.grossMinor - before) / before) * 100);
  return `${change >= 0 ? "+" : "−"}${Math.abs(change)}% vs previous period`;
}

function Dashboard({ summary, today }: { summary: CommissionSummary; today: string }) {
  const { totals, months, hostAgency } = summary;
  const hostPercent = percentOf(totals.hostMinor, totals.grossMinor);
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <FigureCard
          label="Gross commission"
          value={formatMoneyCompact(totals.grossMinor)}
          exact={formatMoney(totals.grossMinor, "USD")}
          trend={months.map((month) => month.grossMinor)}
        >
          {grossChange(summary)}
        </FigureCard>
        <FigureCard
          label="Host agency share"
          value={formatMoneyCompact(totals.hostMinor)}
          exact={formatMoney(totals.hostMinor, "USD")}
        >
          {hostAgency ? `${hostPercent}% to ${hostAgency.name}` : `${hostPercent}% of gross`}
        </FigureCard>
        <FigureCard
          label="Net to Ka'Mello"
          value={formatMoneyCompact(totals.netMinor)}
          exact={formatMoney(totals.netMinor, "USD")}
          trend={months.map((month) => month.netMinor)}
        >
          <span className="block">After host share</span>
          <span className="block">{formatMoney(totals.netReceivedMinor, "USD")} received</span>
        </FigureCard>
        <FigureCard label="Pending net" value={formatMoney(totals.netPendingMinor, "USD")}>
          {totals.pendingBookings} {totals.pendingBookings === 1 ? "booking" : "bookings"}{" "}
          awaiting supplier payment
        </FigureCard>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <MonthCard months={months} today={today} />
        <TripTypeCard tripTypes={summary.tripTypes} netMinor={totals.netMinor} />
      </div>
      <PendingCard rows={summary.pendingBySupplier} />
    </div>
  );
}

type FigureCardProps = {
  label: string;
  // As shown. When it is rounded, `exact` is what screen readers hear.
  value: string;
  exact?: string;
  trend?: number[];
  children: ReactNode;
};

function FigureCard({ label, value, exact, trend, children }: FigureCardProps) {
  return (
    <Card className="gap-0 py-5">
      <CardContent className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        <div className="flex items-end justify-between gap-3">
          <p className="text-3xl font-semibold tracking-tight tabular-nums">
            {exact ? (
              <>
                <span aria-hidden="true">{value}</span>
                <span className="sr-only">{exact}</span>
              </>
            ) : (
              value
            )}
          </p>
          {trend && trend.length > 1 && <Sparkline values={trend} />}
        </div>
        <p className="text-sm text-muted-foreground">{children}</p>
      </CardContent>
    </Card>
  );
}

function MonthCard({ months, today }: { months: Month[]; today: string }) {
  const peak = months.reduce<Month | null>(
    (best, month) => (best === null || month.netMinor > best.netMinor ? month : best),
    null,
  );
  const currentMonth = today.slice(0, 7);
  const notes = [
    peak && peak.netMinor > 0
      ? `Net commission peaked in ${shortMonth.format(monthDate(peak.month))} at ${formatMoneyCompact(peak.netMinor)}.`
      : null,
    months.some((month) => month.month === currentMonth)
      ? `${longMonth.format(monthDate(currentMonth))} is month to date.`
      : null,
  ].filter((note) => note !== null);
  const data = months.map((month) => ({
    ...month,
    label: shortMonth.format(monthDate(month.month)),
  }));

  return (
    <Card role="region" aria-labelledby="by-month-title">
      <CardHeader>
        <CardTitle id="by-month-title">Commission by month</CardTitle>
        {notes.length > 0 && <CardDescription>{notes.join(" ")}</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <MonthBars data={data} />
        <ul className="flex flex-wrap gap-4 text-sm text-muted-foreground">
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-chart-1" />
            Net to Ka'Mello
          </li>
          <li className="flex items-center gap-2">
            <span aria-hidden="true" className="size-2.5 rounded-sm bg-chart-4" />
            Host share
          </li>
        </ul>
        {/* The chart's numbers, for screen readers. */}
        <table className="sr-only">
          <caption>Commission by month</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col">Gross</th>
              <th scope="col">Host share</th>
              <th scope="col">Net to Ka'Mello</th>
            </tr>
          </thead>
          <tbody>
            {months.map((month) => (
              <tr key={month.month}>
                <th scope="row">{monthAndYear.format(monthDate(month.month))}</th>
                <td>{formatMoney(month.grossMinor, "USD")}</td>
                <td>{formatMoney(month.hostMinor, "USD")}</td>
                <td>{formatMoney(month.netMinor, "USD")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

type TripTypeCardProps = { tripTypes: CommissionSummary["tripTypes"]; netMinor: number };

function TripTypeCard({ tripTypes, netMinor }: TripTypeCardProps) {
  // The API lists the largest first.
  const top = tripTypes[0];
  return (
    <Card role="region" aria-labelledby="by-type-title">
      <CardHeader>
        <CardTitle id="by-type-title">Net commission by trip type</CardTitle>
        {top && top.netMinor > 0 && (
          <CardDescription>
            {bookingTypeLabel[top.type]} bookings earn the most net commission.
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <TripTypeDonut data={tripTypes} centerValue={formatMoneyCompact(netMinor)} />
        <ul className="flex flex-col gap-2">
          {tripTypes.map((row) => (
            <li key={row.type} className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={cn("size-2.5 rounded-sm", tripTypeSwatch[row.type])}
              />
              <span className="flex-1">{bookingTypeLabel[row.type]}</span>
              <span className="font-medium tabular-nums">{formatMoney(row.netMinor, "USD")}</span>
              <span className="w-10 text-right text-muted-foreground tabular-nums">
                {percentOf(row.netMinor, netMinor)}%
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function PendingCard({ rows }: { rows: CommissionSummary["pendingBySupplier"] }) {
  const largest = rows[0]?.netMinor ?? 0;
  return (
    <Card role="region" aria-labelledby="pending-title">
      <CardHeader>
        <CardTitle id="pending-title">Pending net commission by supplier</CardTitle>
        <CardDescription>What suppliers still owe after the host share. Largest first.</CardDescription>
        <CardAction>
          <Link
            to="/admin/commission/records"
            search={{ status: "pending" }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            All commission
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground">Nothing pending: every supplier in these dates has paid.</p>
        ) : (
          <ul className="flex flex-col gap-4">
            {rows.map((row) => (
              <li key={row.supplier.id} className="flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                  <span className="font-medium">{row.supplier.name}</span>
                  <span className="tabular-nums">
                    <span className="font-medium">{formatMoney(row.netMinor, "USD")}</span>{" "}
                    <span className="text-muted-foreground">
                      {row.bookings} {row.bookings === 1 ? "booking" : "bookings"}
                    </span>
                  </span>
                </div>
                {/* Width only: the amount is the text above. */}
                <div aria-hidden="true" className="h-1.5 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-chart-1"
                    style={{ width: `${largest > 0 ? (row.netMinor / largest) * 100 : 0}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading commission figures</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {["gross", "host", "net", "pending"].map((card) => (
          <Skeleton key={card} className="h-32" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
      <Skeleton className="h-48" />
    </div>
  );
}
```

- [ ] **Step 9: Add Commission to the sidebar**

In `web/src/components/admin-shell.tsx`, add `PercentIcon` to the `lucide-react` import and this item after the Suppliers item:

```tsx
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/commission", fuzzy: true }))}
                    render={<Link to="/admin/commission" />}
                  >
                    <PercentIcon />
                    Commission
                  </SidebarMenuButton>
                </SidebarMenuItem>
```

- [ ] **Step 10: Regenerate the route tree and run the tests**

Run: `bun run build:web && bun run --cwd web test`
Expected: every web test PASSES. recharts draws into happy-dom without errors; the tests read the text beside each chart, not the SVG.

- [ ] **Step 11: Typecheck, lint and commit**

Run: `bun run typecheck && bun run lint`
Expected: clean. `web/src/components/ui/**` is excluded from lint (biome.json), so the generated `chart.tsx` is not reformatted.

```bash
git add web/package.json bun.lock web/src/components/ui/chart.tsx web/src/styles.css web/src/lib/format.ts web/src/features/commission web/src/routes/admin/_staff/commission web/src/routeTree.gen.ts web/src/components/admin-shell.tsx web/test/commission-dashboard.test.tsx web/test/commission-math.test.ts
git commit -m "feat(web): add the A25 commission dashboard with charts and page links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: Real browser walkthrough, design check and docs

**Files:**
- Modify: `docs/ROADMAP.md`, `DECISIONS.local.md`
- Fix files: only what the walkthrough or the design check finds

This task proves in a real browser what the tests fake: the API, the database and the screens together.

- [ ] **Step 1: Run every check**

```bash
bun run db:up
bun run --cwd api db:migrate
bun run --cwd api db:check
bun run test
bun run lint
bun run typecheck
```

Expected: all pass. Record the API and web test counts for the summary.

- [ ] **Step 2: Start the app and sign in**

Start `bun run dev:api` and `bun run dev:web` in the background. Sign in as a local owner. If no local owner's password is known, create one: `OWNER_EMAIL=commission-check@kamello.test OWNER_NAME="Commission Check" OWNER_PASSWORD='<a new 16+ character password>' bun run --cwd api seed:owner`, and keep the password in the session scratchpad only.

- [ ] **Step 3: Walk the commission flow with agent-browser**

Use the `agent-browser` skill (never the browse MCP). Take screenshots into `/home/abdul-rehman/kamello-stage3a-screenshots/` at 1280px and 390px wide.

1. Suppliers: add "Horizon Travel Network" (Host agency), and make sure "Coral Line Cruises" (Cruise line) and "Harbourline Suites" (Hotel) exist.
2. A26: add a default rule (10%, host share 20%, Horizon). Add a Coral Line Cruises rule (12%, 20%, Horizon). Try adding Coral again and confirm "Coral Line Cruises already has a rule. Edit it instead." and that the button opens it. In the editor, type 5,980.00 in the preview and confirm $717.60, −$143.52, $574.08. Type 120 as the rate and save: the field error shows and nothing saves.
3. Bookings: give one booking a Coral cruise component and a Harbourline hotel component.
4. A15: the Commission panel shows "Internal" and "No commission recorded for this booking." Add commission for Coral with base 5,980.00; confirm the preview, then the panel row "12% of $5,980.00". Add Harbourline's; confirm the total net line and that the Add button is gone.
5. A26: add a booking override for that booking and Harbourline (fixed $90.00). Confirm A23 for Harbourline lists it and "Uses the default rule: 10%, host share 20% to Horizon Travel Network" until a supplier rule exists.
6. A27: filters (search, Status, Supplier, booking dates) and Clear filters. Open a record from the list; reload: the sheet reopens. Add an adjustment of -50.00 with a reason; confirm the preview, the new net, "Adjusted" in the list and the history entry with your name. Double-click Add adjustment on a second one: only one is saved.
7. A27: tick both pending rows, Mark received with a reference; both turn Received and their checkboxes say "Already received". Undo received on one; it is pending again with no reference.
8. Export from A27 and from A25; open the files in a spreadsheet app or as text. Confirm the byte order mark, the header row, plain decimal amounts, and that a client named `=1+1` (create one) shows as text starting with `'`.
9. A25: the four figures, the month bars with gross labels, the donut and its legend, the pending list and "All commission" (opens A27 filtered to Pending). Change the dates to a range with nothing in it: "No commission in these dates" with Clear filters.
10. Sign in as a client (a test client account) and confirm `/api/v1/commissions` and `/api/v1/commission-rules` answer 403, and the portal shows nothing about commission.
11. Keyboard pass on A25, A26, A27 (row checkboxes, bulk bar, sheet, both dialogs) and the A15 panel: every control reachable with Tab, focus visible, dialogs keep focus and return it on Escape, and the charts are skipped by Tab.

If a step fails, fix the code with a test that fails without the fix, rerun Step 1, and repeat the step.

- [ ] **Step 4: Design check**

Load the `impeccable` skill. Take `impeccable shot` screenshots of A25, A26 (with the editor open), A27 (list, bulk bar, sheet, add dialog), the A15 panel and the A23 card at 1280px and 390px, and run its design scan on the same pages. Fix every finding the new screens cause, with a test where it is behavior, and rescan until clean. A finding that comes from existing app-wide components or tokens is reported, not fixed here.

- [ ] **Step 5: Update the roadmap**

In `docs/ROADMAP.md`, Stage 3 "Commission":

- Tick `A25 Commission dashboard, A26 Commission configuration, A27 Commission transactions`, `Gross, host share and net math. Rule, base and currency snapshotted when a record is created. Changes go through adjustments` and `Excel-compatible export`.
- Add under them: `- Commission panel on A15 and commission rules card on A23. One record per booking and supplier; bulk mark received on A27.`
- Set the Overview status for Stage 3 to "In progress".

- [ ] **Step 6: Log decisions made during the build**

Add an entry to `DECISIONS.local.md` under the build date for every choice made while building that this plan did not fix (with who decided and why), and for every walkthrough or design fix.

- [ ] **Step 7: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs: mark Stage 3a commission as built

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

`DECISIONS.local.md` is git-ignored and is not committed. Do not push or open a pull request unless the user asks.

---

## Spec coverage

| Spec section | Task |
|---|---|
| Rules: levels, lookup order, one active per target, terms, host agency, 0% supplier rule, archive, edits apply to new records only | 1, 3, 8 |
| Records: one per booking and supplier, supplier on the booking, archived booking, snapshot, never edited, PATCH fields | 1, 4, 9 |
| Arithmetic and rounding, examples table | 2, 7 |
| Received status, bulk mark received, undo, expected date | 4, 5, 9, 10 |
| Adjustments: host change follows the snapshot, below zero, locking, version, received records | 2, 5, 10 |
| Dates on the dashboard and filters (Nassau booking date) | 4, 6 |
| Export: CSV, byte order mark, quoting, decimals, formula guard, 10,000 cap, same filters | 6, 9, 12 |
| Audit events | 3, 4, 5 |
| Access: owner and admin only, 401 and 403 | 3 to 6 |
| A25 | 12 |
| A26 | 8 |
| A27 | 9, 10 |
| A15 panel, A23 card, sidebar, page links | 11, 12 |
| Browser walkthrough and screenshots | 13 |

## Needs the user's decision

**Decision 3, a fixed host share after an adjustment.** The approved spec says the host share change is zero for a fixed host share. Then a record with a fixed $100 host share can never be fully reversed: taking the gross to zero leaves the $100 share above it, which the spec also refuses. This plan caps the fixed share at the gross instead (host change = min(fixed share, new gross) − current host share), so a reversal ends at zero and a gross increase leaves the share at $100. The user confirms this before Task 2 is built; if they want a different rule, Tasks 2, 5, 7 and 10 change in `adjustmentAmounts` and its tests only.
