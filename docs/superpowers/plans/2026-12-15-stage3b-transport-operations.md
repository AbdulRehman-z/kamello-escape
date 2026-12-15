# Stage 3b: Transport Operations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a guest accepts a transport quote, staff record it (A30), put a driver on each ride (A34), record what the drivers are owed and what the trip cost (A35), and close the trip (A32). Drivers are kept on A33, and A28 shows what needs doing and what transport earns. Guests and clients never see driver pay, expenses or profit.

**Architecture:** Four new tables (`drivers`, `transport_bookings`, `transport_expenses`, `transport_attachments`) and driver columns on the existing `transport_legs`. The API grows inside `api/src/transport/`: one small file per rule (acceptance, overlap, assignments, leg actions, payables, expenses, attachments, completion, summary), with the routes calling them. Every change locks the rows it depends on inside one transaction. The web app adds four pages and a dashboard under `/admin/transport`. It repeats two pure API files (overlap and cost arithmetic) so screens can warn and add up while staff type; the API always decides.

**Tech Stack:** Bun, Hono, Drizzle ORM, PostgreSQL, Zod 4, React 19, TanStack Router and Query, shadcn/ui on Base UI, recharts 3, Bun test with happy-dom. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-15-stage3b-transport-operations-design.md`

## Global Constraints

- Screens say "transfer"; the API, the database and Handover §5 say "transport booking". "Trip booking" is a normal `BK-` booking.
- Money is integer cents plus a currency code, and transport is USD. Quote charge, driver payable and expenses go up to $100,000.00 (`MAX_QUOTE_MINOR`). Driver payable may be $0.00; an expense is at least $0.01.
- Estimated profit = client charge − every driver payable − every expense not removed. Margin = profit ÷ charge, rounded to a whole percent, for display only.
- A driver payable of null means "not entered". Never show it or treat it as a real $0.00 without saying it is missing.
- Expected ride length: 60 minutes by default, 15 to 720. Overlap: the same driver, two unfinished rides, times crossing. One ending when the next starts is fine.
- Time zone `America/Nassau`. Leg dates and pickup times are Nassau wall-clock values and are never converted.
- Locks are always taken in this order, so no two requests wait on each other: request, then quote; drivers, then legs; transport booking, then legs. Several rows of one table are locked in id order.
- Every edit carries the version it read. A stale one answers 409 `VERSION_CONFLICT`.
- Nothing is deleted. Drivers go inactive, expenses are hidden, attachments are archived. Every change writes an audit event in the same transaction.
- Owner and admin only on every new route; clients get 403. The only change to a public response is the value `accepted` in C23's `status`.
- TypeScript: `type` only, no `interface`, no `any`, no `!`. Validate every body and query with Zod at the boundary.
- Every screen handles loading, empty, error, not found and conflict. Every date input uses the shared `DatePicker`; times use `<Input type="time">`. Forms that create or save guard double submits with a ref, not `mutation.isPending` (decision log, 9 Dec).
- Drizzle drops table names from columns inside `sql` when a select has no join, so a correlated subquery there compares the wrong columns. This plan joins grouped subqueries instead. Keep it that way.
- Tests that fake a failed load use a 4xx status: the query client retries 5xx and network errors with a delay (decision log, 8 Dec). Every fetch a page makes needs a fake.
- The code in this plan follows Biome's style, but line wrapping may differ. If `bun run lint` reports only formatting or import order, run `bunx biome check --write .` and lint again.
- Commands: API tests `bun run --cwd api test`, web tests `bun run --cwd web test`, lint `bun run lint`, typecheck `bun run typecheck`, migration check `bun run --cwd api db:check`. The database must be up (`bun run db:up`). After adding, moving or renaming a route file, run `bun run build:web` so the router plugin regenerates `web/src/routeTree.gen.ts`.
- Work on branch `feat/stage3b-transport`. Commit after each task. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Decisions this plan makes beyond the spec

Each is recorded in `DECISIONS.local.md` (15 Dec 2026, "Stage 3b plan written").

1. **When one save moves two crossing rides, the later one is flagged, and confirming either is enough.** A save that changes only a note doesn't ask about an overlap that was already confirmed.
2. **`GET /drivers` returns each driver's next unfinished leg date** (`nextLegOn`), so the "upcoming legs" refusal on A33 can link to the right day.
3. **Cancelling only applies to open trips.** A completed trip has to be reopened first, and then its finished legs undone.
4. **"Load their changes" on A34 drops that day's unsaved choices.** Merging two people's drivers for one day could put a driver on two rides without anyone choosing it.
5. **A35 keeps typed values when an expense or a file is added**, and announces it when someone else changes what the form edits. "Reopen trip" is hidden while there are unsaved changes.
6. **"Remove" on an expense and "Archive" on a file ask first.** The prototype removes at once, but Handover §1 asks for "confirmation for destructive actions".
7. **A file uploads as soon as it is chosen**, instead of waiting for Save.
8. **Times read "2:10 PM"**, as in the rest of the app. The designs show 24-hour times. The pickup grid's column headings keep the design's "11–14".
9. **Driver status is two radio buttons**, the form control the app already uses for short choices, where the prototype has a select.
10. **A28 adds up weeks and months in JavaScript** from about two months of trips (a `ponytail:` comment marks the ceiling).

## File map

API (`api/`):

- Modify `src/db/schema.ts`: new enums, tables and leg columns. Create `drizzle/0011_transport_operations.sql` (generated) and `drizzle/0012_accepted_quote_fixed.sql` (custom).
- Create `src/files.ts`: upload checks shared by booking documents and transfer attachments, moved out of `src/bookings/documents.ts`.
- Modify `src/dates.ts`: `formatDay`, `formatClock` (moved from `src/email/messages.ts`), `weekStart`.
- In `src/transport/`, create:
  - `acceptance.ts` (`acceptQuote`), `booking-routes.ts` (`/transport/bookings`)
  - `driver-routes.ts` (`/drivers`)
  - `overlap.ts` (pure), `leg-queries.ts` (a day's legs), `assignments.ts`, `leg-actions.ts` (done, undo, cancel), `leg-routes.ts` (`/transport/legs`, `/transport/assignments`)
  - `costs.ts` (pure), `transfers.ts` (locks, state checks, the detail), `payables.ts`, `completion.ts`, `expenses.ts`, `attachments.ts`
  - `summary.ts`, `summary-routes.ts`
- Modify `src/transport/queries.ts`, `quote-routes.ts`, `request-routes.ts`, `guest-routes.ts`; `src/bookings/documents.ts`, `src/bookings/routes.ts`; `src/email/messages.ts`; `src/app.ts`; `test/setup.ts`.
- Tests: create `test/transport-fixtures.ts`, `transport-acceptance.test.ts`, `transport-operations-access.test.ts`, `drivers.test.ts`, `transport-overlap.test.ts`, `transport-assignments.test.ts`, `transport-costs.test.ts`, `transport-bookings.test.ts`, `transport-completion.test.ts`, `transport-attachments.test.ts`, `transport-summary.test.ts`; extend `schema.test.ts`.

Web (`web/`):

- Routes under `src/routes/admin/_staff/transport/`: `index.tsx` (A28), `requests.tsx` (A29, moved from `index.tsx`), `assignment.tsx` (A34), `drivers.tsx` (A33), `bookings/$transferId/index.tsx` (A32), `bookings/$transferId/costs.tsx` (A35).
- In `src/features/transport/`, create `trip-queries.ts`, `transport-nav.tsx`, `copy-form-link.tsx`, `driver-dialog.tsx`, `overlap.ts`, `day-plan.ts`, `day-board.tsx`, `transfer-page.tsx`, `leg-card.tsx`, `transfer-timeline.tsx`, `operational-status-card.tsx`, `trip-booking-card.tsx`, `costs.ts`, `costs-form.tsx`, `expenses-section.tsx`, `attachments-section.tsx`, `dashboard-cards.tsx`, `week-bars.tsx`; modify `labels.tsx`, `request-panel.tsx`, `quote-form.tsx`.
- In `src/components/`, create `confirm-button.tsx`, `unsaved-changes.tsx`, `internal-badge.tsx` and `figure-card.tsx` (the last two moved out of the commission feature).
- Modify `src/routes/transfer/quote.tsx` (C23), `src/routes/admin/_staff/transport/$requestId/quote.tsx` (A31), `src/lib/format.ts`, `src/lib/form.ts`, `src/components/admin-shell.tsx`, and the commission files the two shared components leave.
- Tests: create `test/drivers.test.tsx`, `day-plan.test.ts`, `driver-assignment.test.tsx`, `transfer.test.tsx`, `transfer-costs.test.ts`, `transfer-costs-page.test.tsx`, `transport-dashboard.test.tsx`; extend `transport-requests.test.tsx`, `transport-quote.test.tsx`, `transfer-quote.test.tsx`, `test/app.tsx` and `test/fixtures.ts`.

Docs: `docs/ROADMAP.md`, `DECISIONS.local.md`.

---

### Task 1: Tables, statuses and database rules

**Files:**
- Modify: `api/src/db/schema.ts` (the transport section, lines 443–591)
- Create: `api/drizzle/0011_transport_operations.sql` (generated), `api/drizzle/0012_accepted_quote_fixed.sql` (custom)
- Modify: `api/test/setup.ts`
- Test: `api/test/schema.test.ts`

**Interfaces:**
- Produces: tables `drivers`, `transportBookings`, `transportExpenses`, `transportAttachments`; enums `driverStatus`, `legStatus`, `transportBookingStatus`, `transportExpenseCategory`; `accepted` in `transportRequestStatus` and `transportQuoteStatus`; new columns `transportLegs.status`, `.driverId`, `.durationMinutes`, `.assignmentNote`, `.driverPayableMinor`; constants `DEFAULT_LEG_MINUTES = 60`, `MIN_LEG_MINUTES = 15`, `MAX_LEG_MINUTES = 720`; types `LegStatus`, `TransportBookingStatus`.

- [ ] **Step 1: Create the feature branch**

```bash
git switch -c feat/stage3b-transport
```

- [ ] **Step 2: Write the failing schema tests**

In `api/test/schema.test.ts`, add `drivers, transportBookings, transportExpenses` to the import from `../src/db/schema`, then append:

```ts
// A sent quote for an arrival, its leg, and a driver, inserted directly.
async function seedTransfer() {
  const staff = await makeUser("admin");
  const [request] = await db
    .insert(transportRequests)
    .values({
      transferType: "arrival",
      guestName: "Grace Albury",
      guestEmail: "grace@example.com",
      arrivalFlight: "CB 214",
      arrivalDate: "2027-03-14",
      arrivalTime: "14:10",
      pickup: "LPIA",
      dropoff: "Westwind Villas",
      passengers: 4,
    })
    .returning();
  if (!request) throw new Error("request insert returned nothing");
  const [quote] = await db
    .insert(transportQuotes)
    .values({
      requestId: request.id,
      status: "accepted",
      chargeMinor: 14000,
      currency: "USD",
      validUntil: "2027-03-01",
      createdBy: staff.id,
    })
    .returning();
  if (!quote) throw new Error("quote insert returned nothing");
  const [leg] = await db
    .insert(transportLegs)
    .values({
      quoteId: quote.id,
      direction: "arrival",
      serviceDate: "2027-03-14",
      pickupTime: "14:40",
      pickup: "LPIA",
      dropoff: "Westwind Villas",
    })
    .returning();
  const [driver] = await db
    .insert(drivers)
    .values({ name: "Dion Clarke", phone: "+1 242 555 0202", createdBy: staff.id })
    .returning();
  if (!leg || !driver) throw new Error("leg or driver insert returned nothing");
  return { staff, quote, leg, driver };
}

test("an accepted quote's charge, currency and status can't change", async () => {
  const { quote } = await seedTransfer();
  for (const change of [{ chargeMinor: 1 }, { currency: "BSD" }, { status: "draft" as const }]) {
    await expect(
      db.update(transportQuotes).set(change).where(eq(transportQuotes.id, quote.id)).execute(),
    ).rejects.toMatchObject(rejectedBy(/accepted quote/));
  }
});

test("a leg's driver, payable and length must fit its status", async () => {
  const { leg, driver } = await seedTransfer();
  expect(leg).toMatchObject({ status: "pending", durationMinutes: 60, driverPayableMinor: null });
  const change = (values: Partial<typeof transportLegs.$inferInsert>) =>
    db.update(transportLegs).set(values).where(eq(transportLegs.id, leg.id)).execute();

  await expect(change({ status: "assigned" })).rejects.toMatchObject(
    rejectedBy(/transport_legs_driver_matches_status/),
  );
  await expect(change({ driverId: driver.id })).rejects.toMatchObject(
    rejectedBy(/transport_legs_driver_matches_status/),
  );
  await expect(change({ driverPayableMinor: 3500 })).rejects.toMatchObject(
    rejectedBy(/transport_legs_payable/),
  );
  await expect(change({ durationMinutes: 10 })).rejects.toMatchObject(
    rejectedBy(/transport_legs_duration_range/),
  );
  await change({ status: "assigned", driverId: driver.id, driverPayableMinor: 3500 });
});

test("a quote makes one transport booking, with its status columns in step", async () => {
  const { staff, quote } = await seedTransfer();
  const [transfer] = await db
    .insert(transportBookings)
    .values({ quoteId: quote.id, acceptedBy: staff.id })
    .returning();
  if (!transfer) throw new Error("transport booking insert returned nothing");
  expect(transfer.status).toBe("scheduled");
  await expect(
    db.insert(transportBookings).values({ quoteId: quote.id, acceptedBy: staff.id }).execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_bookings_quoteId_unique/));

  const change = (values: Partial<typeof transportBookings.$inferInsert>) =>
    db.update(transportBookings).set(values).where(eq(transportBookings.id, transfer.id)).execute();
  await expect(change({ status: "completed" })).rejects.toMatchObject(
    rejectedBy(/transport_bookings_completed_on/),
  );
  await expect(change({ status: "cancelled" })).rejects.toMatchObject(
    rejectedBy(/transport_bookings_cancelled/),
  );
  await expect(
    db
      .insert(transportExpenses)
      .values({
        transportBookingId: transfer.id,
        category: "fuel",
        amountMinor: 0,
        currency: "USD",
        createdBy: staff.id,
      })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_expenses_amount_range/));
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `bun run db:up && bun run --cwd api test test/schema.test.ts`
Expected: FAIL, `drivers` is not exported by `../src/db/schema`.

- [ ] **Step 4: Change the schema**

In `api/src/db/schema.ts`, replace the block from the comment `// "Expired" is never stored` through `transportQuoteStatus` with:

```ts
// "Expired" is never stored: it is worked out from the quote's valid-until date. What happens
// after acceptance (completed, cancelled) is stored on the transport booking.
export const transportRequestStatus = pgEnum("transport_request_status", [
  "new",
  "quoted",
  "declined",
  "accepted",
]);
export const transportQuoteStatus = pgEnum("transport_quote_status", [
  "draft",
  "sent",
  "declined",
  "accepted",
]);
```

In `transportQuotes`, change the comment above `chargeMinor` to:

```ts
    // What the guest pays for the whole transfer. A trigger (migration 0012) keeps it fixed once
    // the quote is accepted.
```

Replace the `transportLegs` table and its comment with the following. `drivers` and the leg status come first because the legs use them:

```ts
export const driverStatus = pgEnum("driver_status", ["active", "inactive"]);

// A33 drivers: internal records, no login. Never deleted; an inactive driver gets no new legs.
export const drivers = pgTable(
  "drivers",
  {
    id: id(),
    name: text().notNull(),
    phone: text().notNull(),
    // Make, model and seats, as staff type it.
    vehicle: text(),
    plate: text(),
    status: driverStatus().notNull().default("active"),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [index().on(t.status)],
);

export const legStatus = pgEnum("leg_status", ["pending", "assigned", "completed", "cancelled"]);
export type LegStatus = (typeof legStatus.enumValues)[number];

// How long a ride is expected to take, to find a driver's overlapping rides.
export const DEFAULT_LEG_MINUTES = 60;
export const MIN_LEG_MINUTES = 15;
export const MAX_LEG_MINUTES = 720;

// One car ride on a quote. The columns from `status` down matter once the quote is accepted.
export const transportLegs = pgTable(
  "transport_legs",
  {
    id: id(),
    quoteId: uuid()
      .notNull()
      .references(() => transportQuotes.id),
    direction: legDirection().notNull(),
    serviceDate: calendarDate().notNull(),
    pickupTime: text().notNull(),
    pickup: text().notNull(),
    dropoff: text().notNull(),
    status: legStatus().notNull().default("pending"),
    driverId: uuid().references(() => drivers.id),
    durationMinutes: integer().notNull().default(DEFAULT_LEG_MINUTES),
    // Staff only.
    assignmentNote: text(),
    // What Ka'Mello owes the driver. Null means not entered yet, which is not the same as 0.
    driverPayableMinor: minor(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    unique("transport_legs_quote_direction").on(t.quoteId, t.direction),
    check("transport_legs_pickup_time_format", localTimeFormat(t.pickupTime)),
    // A cancelled leg may keep the driver it had.
    check(
      "transport_legs_driver_matches_status",
      sql`CASE ${t.status} WHEN 'pending' THEN ${t.driverId} IS NULL WHEN 'cancelled' THEN true ELSE ${t.driverId} IS NOT NULL END`,
    ),
    check(
      "transport_legs_payable",
      sql`${t.driverPayableMinor} IS NULL OR (${t.driverId} IS NOT NULL AND ${t.driverPayableMinor} BETWEEN 0 AND ${sql.raw(String(MAX_QUOTE_MINOR))})`,
    ),
    check(
      "transport_legs_duration_range",
      sql`${t.durationMinutes} BETWEEN ${sql.raw(String(MIN_LEG_MINUTES))} AND ${sql.raw(String(MAX_LEG_MINUTES))}`,
    ),
    index().on(t.serviceDate),
    index().on(t.driverId, t.serviceDate),
  ],
);

export const transportBookingStatus = pgEnum("transport_booking_status", [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
]);
export type TransportBookingStatus = (typeof transportBookingStatus.enumValues)[number];

// A32: a transfer the guest accepted. Screens call it a transfer; its legs are the quote's legs.
export const transportBookings = pgTable(
  "transport_bookings",
  {
    id: id(),
    quoteId: uuid()
      .notNull()
      .unique()
      .references(() => transportQuotes.id),
    // The client's trip booking, when there is one. Most guests have none.
    bookingId: uuid().references(() => bookings.id),
    status: transportBookingStatus().notNull().default("scheduled"),
    // Who recorded the guest's acceptance. createdAt is when.
    acceptedBy: uuid()
      .notNull()
      .references(() => users.id),
    completedOn: calendarDate(),
    completionNotes: text(),
    cancelledAt: timestamp({ withTimezone: true }),
    cancelledBy: uuid().references(() => users.id),
    cancelReason: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check(
      "transport_bookings_completed_on",
      sql`(${t.status} = 'completed') = (${t.completedOn} IS NOT NULL)`,
    ),
    check(
      "transport_bookings_cancelled",
      sql`num_nonnulls(${t.cancelledAt}, ${t.cancelledBy}, ${t.cancelReason}) = CASE WHEN ${t.status} = 'cancelled' THEN 3 ELSE 0 END`,
    ),
    index().on(t.bookingId),
    index().on(t.status),
  ],
);

export const transportExpenseCategory = pgEnum("transport_expense_category", [
  "fuel",
  "tolls",
  "parking",
  "airport_fee",
  "other",
]);

// A35 expenses. Removing one hides it; the row stays, because it is a financial record.
export const transportExpenses = pgTable(
  "transport_expenses",
  {
    id: id(),
    transportBookingId: uuid()
      .notNull()
      .references(() => transportBookings.id),
    category: transportExpenseCategory().notNull(),
    amountMinor: minor().notNull(),
    currency: char({ length: 3 }).notNull(),
    note: text(),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    removedAt: timestamp({ withTimezone: true }),
    removedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check(
      "transport_expenses_amount_range",
      sql`${t.amountMinor} BETWEEN 1 AND ${sql.raw(String(MAX_QUOTE_MINOR))}`,
    ),
    index().on(t.transportBookingId),
  ],
);

// A35 receipts and notes. Always staff only, so they are not booking documents.
export const transportAttachments = pgTable(
  "transport_attachments",
  {
    id: id(),
    transportBookingId: uuid()
      .notNull()
      .references(() => transportBookings.id),
    fileName: text().notNull(),
    mimeType: documentMimeType().notNull(),
    sizeBytes: integer().notNull(),
    checksumSha256: text().notNull(),
    objectKey: text().notNull().unique(),
    uploadedBy: uuid()
      .notNull()
      .references(() => users.id),
    archivedAt: timestamp({ withTimezone: true }),
    archivedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check(
      "transport_attachments_size_range",
      sql`${t.sizeBytes} BETWEEN 1 AND ${sql.raw(String(DOCUMENT_MAX_BYTES))}`,
    ),
    index().on(t.transportBookingId),
  ],
);
```

- [ ] **Step 5: Generate the migration and check it**

Run: `bun run --cwd api db:generate --name transport_operations`
Expected: `api/drizzle/0011_transport_operations.sql`. Read it and confirm three things. The two `ALTER TYPE ... ADD VALUE 'accepted'` lines have no `BEFORE` clause. The new leg columns are `ADD COLUMN` with defaults for `status` and `duration_minutes`, so Stage 2 legs stay valid. Nothing is dropped.

All migrations run in one transaction, and Postgres refuses to use a new enum value in the transaction that adds it. No check, index or default in this migration mentions `'accepted'`, and Step 6's function body is only evaluated when it runs, so this is safe. Don't add one.

- [ ] **Step 6: Write the trigger migration**

Run: `bun run --cwd api db:generate --custom --name accepted_quote_fixed`, then fill `api/drizzle/0012_accepted_quote_fixed.sql`:

```sql
-- Profit and the guest's payment both depend on an accepted quote's price, so it never changes
-- after acceptance, whatever the app does.
CREATE FUNCTION reject_accepted_quote_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'accepted' AND
     (NEW.status, NEW.charge_minor, NEW.currency)
     IS DISTINCT FROM (OLD.status, OLD.charge_minor, OLD.currency) THEN
    RAISE EXCEPTION 'An accepted quote''s status and charge can''t change';
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER transport_quotes_accepted_fixed
  BEFORE UPDATE ON transport_quotes
  FOR EACH ROW EXECUTE FUNCTION reject_accepted_quote_change();
```

The test's pattern `/accepted quote/` matches this message.

- [ ] **Step 7: Clear the new tables between tests**

In `api/test/setup.ts`, start the `TRUNCATE` list with the new tables:

```ts
    sql`TRUNCATE transport_attachments, transport_expenses, transport_bookings, commission_adjustments, commissions, commission_rules, transport_legs, drivers, transport_quotes, transport_requests, documents, passengers, booking_components, booking_adjustments, bookings, suppliers, audit_events, invitations, clients, verifications, accounts, sessions, users CASCADE`,
```

- [ ] **Step 8: Run the tests and the migration check**

Run: `bun run --cwd api test test/schema.test.ts && bun run --cwd api db:check`
Expected: PASS, then "Everything's fine".

Run: `bun run --cwd api typecheck`
Expected: FAIL in `api/src/transport/queries.ts` only, because `accepted` isn't in its display statuses yet. Task 2 fixes that file. If any other file fails, fix it here.

- [ ] **Step 9: Commit**

```bash
git add api/src/db/schema.ts api/drizzle api/test/setup.ts api/test/schema.test.ts
git commit -m "feat(api): add driver, transport booking and expense tables

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Record a guest's acceptance (API)

**Files:**
- Create: `api/src/transport/acceptance.ts`, `api/src/transport/booking-routes.ts`, `api/test/transport-fixtures.ts`
- Modify: `api/src/transport/queries.ts`, `quote-routes.ts`, `request-routes.ts`, `guest-routes.ts`, `api/src/app.ts`
- Test: `api/test/transport-acceptance.test.ts`, `api/test/transport-operations-access.test.ts`

**Interfaces:**
- Consumes: Task 1's tables; `signInStaff`, `send`, `get`, `dataOf`, `Staff` from `api/test/commission-fixtures.ts`.
- Produces:
  - `queries.ts`: `lockRequest(tx, id)`, `lockRequestOfQuote(tx, quoteId)` returning `{ request, quote }`, `quoteAccepted()`, `requestAccepted()`, `RequestDisplayStatus` with `accepted`, `completed`, `cancelled`; `requestDetail` adds `transportBookingId: string | null`.
  - `acceptance.ts`: `acceptQuote(tx, { quoteId, version, actorId, requestId }): Promise<string>` (the new transport booking's id).
  - `booking-routes.ts`: `transportBookingRoutes` with `POST /` answering 201 `{ data: { id } }`.
  - Test fixtures: `sentQuote(staff, options)`, `acceptedTransfer(staff, options)`, `legRows(quoteId)`, `moveLeg(legId, changes)`.

- [ ] **Step 1: Write the shared test fixtures**

Create `api/test/transport-fixtures.ts`:

```ts
import { expect } from "bun:test";
import { asc, eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { type TransferType, transportLegs } from "../src/db/schema";
import { dataOf, type Staff, send } from "./commission-fixtures";
import { daysFromToday, submitRequest } from "./helpers";

type TransferOptions = {
  transferType?: TransferType;
  guestName?: string;
  chargeMinor?: number;
};

// Grace's trip: the arrival in 9 days at 14:10, the return in 14 days at 13:40.
const tripLegs = () => [
  {
    direction: "arrival" as const,
    serviceDate: daysFromToday(9),
    pickupTime: "14:10",
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas, Cable Beach",
  },
  {
    direction: "departure" as const,
    serviceDate: daysFromToday(14),
    pickupTime: "13:40",
    pickup: "Westwind Villas, Cable Beach",
    dropoff: "LPIA departures",
  },
];

export const quoteFields = (transferType: TransferType, chargeMinor = 14000) => ({
  chargeMinor,
  currency: "USD",
  validUntil: daysFromToday(5),
  noteToGuest: "",
  legs: tripLegs().filter((leg) => transferType === "round_trip" || leg.direction === transferType),
});

// A quote sent by link. Nothing is emailed.
export async function sentQuote(staff: Staff, options: TransferOptions = {}) {
  const transferType = options.transferType ?? "round_trip";
  const requestId = await submitRequest({
    transferType,
    ...(options.guestName ? { guestName: options.guestName } : {}),
  });
  const quote = await dataOf(
    await send(staff, "POST", "/api/v1/transport/quotes", {
      requestId,
      ...quoteFields(transferType, options.chargeMinor),
    }),
    201,
  );
  const res = await send(staff, "POST", `/api/v1/transport/quotes/${quote.id}/send`, {
    method: "link",
    version: 1,
  });
  expect(res.status).toBe(200);
  const token = String((await res.json()).link).split("#token=")[1] ?? "";
  return { requestId, quoteId: String(quote.id), version: 2, token };
}

export const accept = (staff: Staff, quoteId: string, version = 2) =>
  send(staff, "POST", "/api/v1/transport/bookings", { quoteId, version });

// A transfer whose quote the guest accepted.
export async function acceptedTransfer(staff: Staff, options: TransferOptions = {}) {
  const quote = await sentQuote(staff, options);
  const { id } = await dataOf(await accept(staff, quote.quoteId), 201);
  return { ...quote, id: String(id) };
}

// The quote's legs, arrival first.
export const legRows = (quoteId: string) =>
  db
    .select()
    .from(transportLegs)
    .where(eq(transportLegs.quoteId, quoteId))
    .orderBy(asc(transportLegs.direction));

// The API only takes upcoming dates, so tests that need a past ride write it directly.
export const moveLeg = (
  id: string,
  changes: { serviceDate?: string; pickupTime?: string; durationMinutes?: number },
) => db.update(transportLegs).set(changes).where(eq(transportLegs.id, id));
```

- [ ] **Step 2: Write the failing tests**

Create `api/test/transport-acceptance.test.ts`:

```ts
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
```

Create `api/test/transport-operations-access.test.ts`. Later tasks add their routes to the list:

```ts
import { beforeEach, expect, test } from "bun:test";
import { api, json, makeUser, signIn } from "./helpers";

// Every Stage 3b route (spec, "Access"). Each task that adds routes adds them here.
const routes: [string, string][] = [["POST", "/api/v1/transport/bookings"]];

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

Run: `bun run --cwd api test test/transport-acceptance.test.ts test/transport-operations-access.test.ts`
Expected: FAIL; `POST /api/v1/transport/bookings` answers 404.

- [ ] **Step 4: Add the locks and the new statuses to `api/src/transport/queries.ts`**

Add `transportBookings` to the schema import and `AppError` to the errors import. Add `type TransferRow = typeof transportBookings.$inferSelect;` beside the other row types. Replace the two display types, `displayStatusSql` and `requestDisplayStatus` with:

```ts
export type RequestDisplayStatus =
  | "new"
  | "quoted"
  | "expired"
  | "declined"
  | "accepted"
  | "completed"
  | "cancelled";
export type QuoteDisplayStatus = "draft" | "sent" | "expired" | "declined" | "accepted";

// A sent quote works until the end of its valid-until day in Nassau (spec, "Quote").
export const isPastValidity = (validUntil: string) => validUntil < todayInNassau();

// The same rules inside a query. Needs transport_quotes and transport_bookings left-joined.
export const displayStatusSql = sql<RequestDisplayStatus>`CASE WHEN ${transportRequests.status} = 'quoted' AND ${transportQuotes.validUntil} < (now() AT TIME ZONE 'America/Nassau')::date THEN 'expired' WHEN ${transportBookings.status} IN ('completed', 'cancelled') THEN ${transportBookings.status}::text ELSE ${transportRequests.status}::text END`;

// "Expired" is never stored, and a finished transfer's status lives on the transport booking.
function requestDisplayStatus(
  request: RequestRow,
  quote: QuoteRow | null,
  transfer: TransferRow | undefined,
): RequestDisplayStatus {
  if (request.status === "quoted" && quote && isPastValidity(quote.validUntil)) return "expired";
  if (transfer?.status === "completed" || transfer?.status === "cancelled") return transfer.status;
  return request.status;
}
```

After `findQuote`, add:

```ts
export const requestAccepted = () =>
  new AppError(
    409,
    "REQUEST_ACCEPTED",
    "The guest accepted this quote. Cancel the transfer instead.",
  );
export const quoteAccepted = () =>
  new AppError(409, "QUOTE_ACCEPTED", "The guest accepted this quote, so it can't be changed.");

// Every transaction that changes a request or its quote locks the request first. Staff and the
// guest can act on the same quote at the same moment; one waits, then sees what the other did.
export async function lockRequest(tx: Tx, id: string) {
  const [row] = await tx
    .select()
    .from(transportRequests)
    .where(eq(transportRequests.id, id))
    .for("update");
  if (!row) throw notFound();
  return row;
}

// The quote is read again after the lock, so its status and version are current.
export async function lockRequestOfQuote(tx: Tx, quoteId: string) {
  const { requestId } = await findQuote(quoteId, tx);
  const request = await lockRequest(tx, requestId);
  return { request, quote: await findQuote(quoteId, tx) };
}
```

Replace `requestDetail` with:

```ts
// A30: the request, who declined it, its quote with legs, and the transfer once accepted.
export async function requestDetail(id: string) {
  const request = await findRequest(id);
  const quote = await findQuoteWithLegs(id);
  const [transfer] = quote
    ? await db.select().from(transportBookings).where(eq(transportBookings.quoteId, quote.quote.id))
    : [];
  return {
    ...toRequestDto(request, requestDisplayStatus(request, quote?.quote ?? null, transfer)),
    declinedByName: await staffName(request.declinedBy),
    quote: quote ? toQuoteDto(quote) : null,
    transportBookingId: transfer?.id ?? null,
  };
}
```

- [ ] **Step 5: Use the locks in the Stage 2 handlers**

`api/src/transport/request-routes.ts`:

- Import `transportBookings` from the schema; replace `findRequest` in the `./queries` import with `lockRequest` and `requestAccepted`.
- `listParams.status`: `z.enum(["open", "new", "quoted", "expired", "declined", "accepted", "completed", "cancelled"]).optional()`.
- In both list queries, add this line after the quotes join:

```ts
        .leftJoin(transportBookings, eq(transportBookings.quoteId, transportQuotes.id))
```

- In the `PATCH` transaction, replace the first two lines with:

```ts
      const current = await lockRequest(tx, id);
      if (current.status === "declined") throw alreadyDeclined();
      if (current.status === "accepted") throw requestAccepted();
```

`api/src/transport/quote-routes.ts`: change the `./queries` import to `findQuoteWithLegs, isPastValidity, legsFor, lockRequest, lockRequestOfQuote, quoteAccepted, toQuoteDto`, then:

- `POST /`: `const request = await lockRequest(tx, requestId);` instead of `findRequest`.
- `PATCH /:id`: replace the lines from `const quote = await findQuote(id, tx);` to `const request = await findRequest(quote.requestId, tx);` with:

```ts
      const { request, quote } = await lockRequestOfQuote(tx, id);
      if (quote.status === "declined") throw quoteDeclined();
      if (quote.status === "accepted") throw quoteAccepted();
```

- `POST /:id/send`: replace the lines from `const quote = await findQuote(id, tx);` to `const found = await findRequest(quote.requestId, tx);` with:

```ts
      const { request: found, quote } = await lockRequestOfQuote(tx, id);
      if (quote.status === "declined") throw quoteDeclined();
      if (quote.status === "accepted") throw quoteAccepted();
      if (isPastValidity(quote.validUntil)) throw validityPassed();
```

`api/src/transport/guest-routes.ts`: import `lockRequest` from `./queries`. Replace `guestStatus` with:

```ts
function guestStatus(quote: QuoteRow) {
  // An accepted quote stays accepted after its valid-until date.
  if (quote.status === "accepted") return "accepted" as const;
  if (quote.status === "declined") return "declined" as const;
  return isPastValidity(quote.validUntil) ? ("expired" as const) : ("sent" as const);
}
```

In the decline handler, make `await lockRequest(tx, request.id);` the first line inside `db.transaction`.

- [ ] **Step 6: Write the acceptance**

Create `api/src/transport/acceptance.ts`:

```ts
import { eq, sql } from "drizzle-orm";
import { writeAudit } from "../audit";
import type { Tx } from "../db/client";
import { transportBookings, transportQuotes, transportRequests } from "../db/schema";
import { AppError, versionConflict } from "../http/errors";
import { isPastValidity, lockRequestOfQuote, quoteAccepted } from "./queries";

const notSent = () =>
  new AppError(409, "QUOTE_NOT_SENT", "This quote isn't with the guest. Send it first.");
const quoteDeclined = () =>
  new AppError(409, "QUOTE_DECLINED", "This quote was declined, so it can't be accepted.");

type Acceptance = { quoteId: string; version: number; actorId: string; requestId: string };

// Records that the guest accepted and creates the transport booking, once per quote (Handover §5:
// "acceptance creates linked booking once"). An expired quote is fine: the guest may have said
// yes on the last day (spec, "Recording acceptance"). Returns the transport booking's id.
export async function acceptQuote(tx: Tx, { quoteId, version, actorId, requestId }: Acceptance) {
  const { request, quote } = await lockRequestOfQuote(tx, quoteId);
  if (quote.status === "accepted") throw quoteAccepted();
  if (quote.status === "declined") throw quoteDeclined();
  if (quote.status === "draft") throw notSent();
  if (quote.version !== version) throw versionConflict();

  await tx
    .update(transportQuotes)
    .set({ status: "accepted", version: version + 1 })
    .where(eq(transportQuotes.id, quoteId));
  await tx
    .update(transportRequests)
    .set({ status: "accepted", version: sql`${transportRequests.version} + 1` })
    .where(eq(transportRequests.id, request.id));
  const [created] = await tx
    .insert(transportBookings)
    .values({ quoteId, acceptedBy: actorId })
    .returning({ id: transportBookings.id });
  if (!created) throw new Error("Transport booking insert returned no row");
  await writeAudit(tx, {
    actorUserId: actorId,
    action: "transport_quote.accepted",
    entityType: "transport_quote",
    entityId: quoteId,
    metadata: {
      transportBookingId: created.id,
      quoteExpired: isPastValidity(quote.validUntil),
    },
    requestId,
  });
  return created.id;
}
```

Create `api/src/transport/booking-routes.ts`:

```ts
import { Hono } from "hono";
import { z } from "zod";
import { requireStaff } from "../auth/require-role";
import { db } from "../db/client";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { acceptQuote } from "./acceptance";

const acceptBody = z.object({
  quoteId: z.uuid("Choose a quote."),
  // The quote's version: the price staff are looking at is the one that gets accepted.
  version: z.number().int().positive(),
});

export const transportBookingRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/", validate("json", acceptBody), async (c) => {
    const id = await db.transaction((tx) =>
      acceptQuote(tx, {
        ...c.req.valid("json"),
        actorId: c.get("user").id,
        requestId: c.get("requestId"),
      }),
    );
    return c.json({ data: { id } }, 201);
  });
```

In `api/src/app.ts`, import `transportBookingRoutes` from `./transport/booking-routes` and add after the quotes route:

```ts
  .route("/api/v1/transport/bookings", transportBookingRoutes)
```

(Move the `;` to the new last line.)

- [ ] **Step 7: Run the tests**

Run: `bun run --cwd api test test/transport-acceptance.test.ts test/transport-operations-access.test.ts test/transport-quotes.test.ts test/transport-staff.test.ts test/transport-guest-quote.test.ts test/transport-requests.test.ts && bun run --cwd api typecheck`
Expected: all PASS, typecheck clean. The Stage 2 suites prove the locks changed no behavior.

Until Task 8, the web app's typecheck fails in `web/src/features/transport/labels.tsx`, which has no label for the new statuses yet. Check only the API in Tasks 2 to 7.

- [ ] **Step 8: Commit**

```bash
git add api/src api/test
git commit -m "feat(api): record a guest's quote acceptance as a transport booking

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Drivers API (for A33)

**Files:**
- Create: `api/src/transport/driver-routes.ts`
- Modify: `api/src/app.ts`, `api/src/dates.ts`, `api/src/email/messages.ts`, `api/test/transport-fixtures.ts`, `api/test/transport-operations-access.test.ts`
- Test: `api/test/drivers.test.ts`

**Interfaces:**
- Produces:
  - `GET /api/v1/drivers` (`q`, `status`, `page`, `limit`), `POST /api/v1/drivers`, `PATCH /api/v1/drivers/{id}`.
  - Driver shape: `{ id, name, phone, vehicle, plate, status, legsThisMonth, nextLegOn, version }`. `nextLegOn` is the date of the driver's next unfinished leg from today on, or null. A33 links to it when a driver can't be made inactive.
  - `api/src/dates.ts`: `formatDay(date)` ("Fri, Dec 18, 2026") and `formatClock(time)` ("2:10 PM"), moved from `email/messages.ts`.
  - Fixtures: `addDriver(staff, overrides)`, `giveLeg(legId, driverId, changes?)`.

- [ ] **Step 1: Add the fixtures**

Append to `api/test/transport-fixtures.ts`:

```ts
export async function addDriver(staff: Staff, overrides: Record<string, unknown> = {}) {
  const driver = await dataOf(
    await send(staff, "POST", "/api/v1/drivers", {
      name: "Dion Clarke",
      phone: "+1 242 555 0202",
      vehicle: "Chevrolet Suburban, 7 seats",
      plate: "NP 7710",
      ...overrides,
    }),
    201,
  );
  return { id: String(driver.id), name: String(driver.name) };
}

// Puts a driver on a leg directly, for tests that aren't about assigning.
export const giveLeg = (
  legId: string,
  driverId: string,
  changes: Partial<typeof transportLegs.$inferInsert> = {},
) =>
  db
    .update(transportLegs)
    .set({ status: "assigned", driverId, ...changes })
    .where(eq(transportLegs.id, legId));
```

- [ ] **Step 2: Write the failing tests**

Add to the list in `api/test/transport-operations-access.test.ts`, and define `id` above it as in `commission-access.test.ts` (`const id = "00000000-0000-4000-8000-000000000000";`):

```ts
  ["GET", "/api/v1/drivers"],
  ["POST", "/api/v1/drivers"],
  ["PATCH", `/api/v1/drivers/${id}`],
```

Create `api/test/drivers.test.ts`:

```ts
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
    await send(staff, "POST", "/api/v1/drivers", { name: " Keno Smith ", phone: "+1 242 555 0203" }),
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
  expect(await db.select().from(transportLegs).where(eq(transportLegs.driverId, dion.id))).toHaveLength(2);
});

test("editing checks the version and can clear the vehicle", async () => {
  const dion = await addDriver(staff);
  const saved = await dataOf(await patch(dion.id, { vehicle: "", phone: "+1 242 555 0999", version: 1 }));
  expect(saved).toMatchObject({ vehicle: null, phone: "+1 242 555 0999", plate: "NP 7710" });
  expect((await patch(dion.id, { name: "Dion C.", version: 1 })).status).toBe(409);
  expect((await patch("00000000-0000-4000-8000-000000000000", { version: 1 })).status).toBe(404);
});
```

The 40-day date is always outside the current month, so the count can't pass by luck near a month's end.

- [ ] **Step 3: Run them to see them fail**

Run: `bun run --cwd api test test/drivers.test.ts test/transport-operations-access.test.ts`
Expected: FAIL; `/api/v1/drivers` answers 404.

- [ ] **Step 4: Move the two text formatters**

Cut `formatDay` and `formatClock`, with their comments, from `api/src/email/messages.ts` and paste them at the end of `api/src/dates.ts` with `export` in front of each `const`. In `messages.ts` add `import { formatClock, formatDay } from "../dates";`. Their behavior doesn't change; `test/transport-quotes.test.ts` covers the email text.

- [ ] **Step 5: Write the routes**

Create `api/src/transport/driver-routes.ts`:

```ts
import { and, asc, count, eq, gte, ilike, ne, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { addDays, todayInNassau } from "../dates";
import { db, type Tx } from "../db/client";
import { driverStatus, drivers, transportLegs } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { optionalText, requiredText } from "./fields";

const createBody = z.object({
  name: requiredText(200, "Enter the driver's name.", "Keep the name under 200 characters."),
  phone: requiredText(
    40,
    "Enter the driver's phone number.",
    "Keep the phone number under 40 characters.",
  ),
  vehicle: optionalText(200, "Keep the vehicle under 200 characters."),
  plate: optionalText(20, "Keep the plate under 20 characters."),
});

const patchBody = createBody.partial().extend({
  version: z.number().int().positive(),
  status: z.enum(driverStatus.enumValues, { error: "Choose a status." }).optional(),
});

const listParams = listQuery.extend({ status: z.enum(driverStatus.enumValues).optional() });

// Each driver's legs this Nassau month, and the date of their next unfinished leg.
function driverLegs() {
  const today = todayInNassau();
  const monthStart = `${today.slice(0, 7)}-01`;
  // Day 1 plus 32 days always lands in the next month.
  const nextMonthStart = `${addDays(monthStart, 32).slice(0, 7)}-01`;
  return db
    .select({
      driverId: transportLegs.driverId,
      thisMonth:
        sql<string>`count(*) FILTER (WHERE ${transportLegs.serviceDate} >= ${monthStart} AND ${transportLegs.serviceDate} < ${nextMonthStart})`.as(
          "this_month",
        ),
      nextOn: sql<
        string | null
      >`(min(${transportLegs.serviceDate}) FILTER (WHERE ${transportLegs.status} = 'assigned' AND ${transportLegs.serviceDate} >= ${today}))::text`.as(
        "next_on",
      ),
    })
    .from(transportLegs)
    .where(ne(transportLegs.status, "cancelled"))
    .groupBy(transportLegs.driverId)
    .as("driver_legs");
}

function selectDrivers() {
  const legs = driverLegs();
  return db
    .select({
      id: drivers.id,
      name: drivers.name,
      phone: drivers.phone,
      vehicle: drivers.vehicle,
      plate: drivers.plate,
      status: drivers.status,
      legsThisMonth: sql<number>`coalesce(${legs.thisMonth}, 0)`.mapWith(Number),
      nextLegOn: legs.nextOn,
      version: drivers.version,
    })
    .from(drivers)
    .leftJoin(legs, eq(legs.driverId, drivers.id));
}

async function findDriver(id: string) {
  const [row] = await selectDrivers().where(eq(drivers.id, id));
  if (!row) throw notFound();
  return row;
}

// An inactive driver can't have rides ahead of them. Assigning a leg locks the same driver row
// (assignments.ts), so a ride can't slip in between this check and the save.
async function requireNoUpcomingLegs(tx: Tx, id: string, name: string) {
  const [row] = await tx
    .select({ legs: count() })
    .from(transportLegs)
    .where(
      and(
        eq(transportLegs.driverId, id),
        eq(transportLegs.status, "assigned"),
        gte(transportLegs.serviceDate, todayInNassau()),
      ),
    );
  const legs = row?.legs ?? 0;
  if (legs === 0) return;
  throw new AppError(
    409,
    "DRIVER_HAS_LEGS",
    `${name} has ${legs} upcoming ${legs === 1 ? "leg. Give it" : "legs. Give them"} to another driver first.`,
  );
}

export const driverRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(
        ilike(drivers.name, pattern),
        ilike(drivers.phone, pattern),
        ilike(drivers.plate, pattern),
      );
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(drivers.status, status));
    const where = and(...filters);
    const [rows, [totalRow]] = await Promise.all([
      selectDrivers()
        .where(where)
        .orderBy(asc(drivers.name), asc(drivers.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(drivers).where(where),
    ]);
    return c.json({ data: rows, meta: pageMeta(page, limit, totalRow?.total ?? 0) });
  })
  .post("/", validate("json", createBody), async (c) => {
    const actor = c.get("user");
    const id = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(drivers)
        .values({ ...c.req.valid("json"), createdBy: actor.id })
        .returning({ id: drivers.id });
      if (!created) throw new Error("Driver insert returned no row");
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "driver.added",
        entityType: "driver",
        entityId: created.id,
        requestId: c.get("requestId"),
      });
      return created.id;
    });
    return c.json({ data: await findDriver(id) }, 201);
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [current] = await tx.select().from(drivers).where(eq(drivers.id, id)).for("update");
      if (!current) throw notFound();
      if (current.version !== version) throw versionConflict();
      if (changes.status === "inactive" && current.status === "active") {
        await requireNoUpcomingLegs(tx, id, current.name);
      }
      await tx
        .update(drivers)
        .set({ ...changes, version: version + 1 })
        .where(eq(drivers.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "driver.updated",
        entityType: "driver",
        entityId: id,
        metadata: {
          fields: Object.keys(changes),
          ...(changes.status && changes.status !== current.status
            ? { status: { from: current.status, to: changes.status } }
            : {}),
        },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: await findDriver(id) });
  });
```

In `api/src/app.ts`, import `driverRoutes` from `./transport/driver-routes` and mount it: `.route("/api/v1/drivers", driverRoutes)`.

- [ ] **Step 6: Run the tests**

Run: `bun run --cwd api test test/drivers.test.ts test/transport-operations-access.test.ts test/transport-quotes.test.ts && bun run --cwd api typecheck`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add api/src api/test
git commit -m "feat(api): add driver records

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Day view and driver assignment API (for A34)

**Files:**
- Create: `api/src/transport/overlap.ts`, `api/src/transport/leg-queries.ts`, `api/src/transport/assignments.ts`, `api/src/transport/leg-routes.ts`
- Modify: `api/src/app.ts`, `api/test/transport-fixtures.ts`, `api/test/transport-operations-access.test.ts`
- Test: `api/test/transport-overlap.test.ts`, `api/test/transport-assignments.test.ts`

**Interfaces:**
- Consumes: `formatClock`, `addDays` from `api/src/dates.ts`; `optionalText` from `fields.ts`; fixtures from Tasks 2 and 3.
- Produces:
  - `overlap.ts`: `TimedLeg = { serviceDate: string; pickupTime: string; durationMinutes: number }`, `legWindow(leg)` returning `{ start, end }` in minutes, `legsOverlap(a, b): boolean`, `endTimeOf(leg): string` ("15:10").
  - `leg-queries.ts`: `dayLegs(date)` returning an array of `{ id, version, transportBookingId, reference, guestName, passengers, direction, serviceDate, pickupTime, durationMinutes, pickup, dropoff, status, driver: { id, name } | null, note, driverPayableMinor }`.
  - `GET /api/v1/transport/legs?date=YYYY-MM-DD` answering `{ data: { date, legs, drivers: { id, name, vehicle }[] } }`.
  - `POST /api/v1/transport/assignments` with `{ legs: [{ id, version, driverId, durationMinutes, note?, confirmOverlap? }] }`, answering 204. An unconfirmed overlap is 409 `DRIVER_OVERLAP`; messages are in `fieldErrors` under the leg's ID.
  - Fixture `assign(staff, legs)`.

- [ ] **Step 1: Write the failing overlap tests**

Create `api/test/transport-overlap.test.ts`:

```ts
import { expect, test } from "bun:test";
import { endTimeOf, legsOverlap } from "../src/transport/overlap";

const leg = (serviceDate: string, pickupTime: string, durationMinutes = 60) => ({
  serviceDate,
  pickupTime,
  durationMinutes,
});

test("rides overlap when their times cross, in either order", () => {
  // Design p.44: Owen 13:30 to 14:20, Grace at 14:10.
  const owen = leg("2026-12-18", "13:30", 50);
  const grace = leg("2026-12-18", "14:10");
  expect(legsOverlap(owen, grace)).toBe(true);
  expect(legsOverlap(grace, owen)).toBe(true);
});

test("a ride that starts as another ends doesn't overlap; another day never does", () => {
  const owen = leg("2026-12-18", "13:30", 50);
  expect(legsOverlap(owen, leg("2026-12-18", "14:20"))).toBe(false);
  expect(legsOverlap(owen, leg("2026-12-19", "13:30"))).toBe(false);
});

test("a ride past midnight overlaps one early the next day", () => {
  const late = leg("2026-12-31", "23:30", 90);
  expect(endTimeOf(late)).toBe("01:00");
  expect(legsOverlap(late, leg("2027-01-01", "00:45"))).toBe(true);
  expect(legsOverlap(late, leg("2027-01-01", "01:00"))).toBe(false);
});
```

- [ ] **Step 2: Run them to see them fail, then write `overlap.ts`**

Run: `bun run --cwd api test test/transport-overlap.test.ts`
Expected: FAIL, the module doesn't exist.

Create `api/src/transport/overlap.ts`:

```ts
// The web app has the same file (web/src/features/transport/overlap.ts), so A34 can warn while
// staff choose. Keep the two and their tests in step.

export type TimedLeg = { serviceDate: string; pickupTime: string; durationMinutes: number };

const MINUTE_MS = 60_000;

// When a ride starts and ends, in minutes. Nassau wall-clock times, read as UTC so a clock change
// never moves them. An end past midnight falls on the next day by itself.
export function legWindow(leg: TimedLeg) {
  const start = Date.parse(`${leg.serviceDate}T${leg.pickupTime}:00Z`) / MINUTE_MS;
  return { start, end: start + leg.durationMinutes };
}

// One ride ending exactly when the next starts is fine.
export function legsOverlap(a: TimedLeg, b: TimedLeg) {
  const first = legWindow(a);
  const second = legWindow(b);
  return first.start < second.end && second.start < first.end;
}

// The expected end as a wall-clock time: "15:10".
export const endTimeOf = (leg: TimedLeg) =>
  new Date(legWindow(leg).end * MINUTE_MS).toISOString().slice(11, 16);
```

Run the test again. Expected: PASS.

- [ ] **Step 3: Add the fixture and write the failing assignment tests**

Append to `api/test/transport-fixtures.ts` (add `inArray` to the `drizzle-orm` import):

```ts
type Assignment = {
  id: string;
  driverId: string | null;
  version?: number;
  durationMinutes?: number;
  note?: string;
  confirmOverlap?: boolean;
};

// Saves assignments through the API. Version and length default to what is stored.
export async function assign(staff: Staff, legs: Assignment[]) {
  const rows = await db
    .select()
    .from(transportLegs)
    .where(
      inArray(
        transportLegs.id,
        legs.map((leg) => leg.id),
      ),
    );
  const stored = new Map(rows.map((row) => [row.id, row]));
  return send(staff, "POST", "/api/v1/transport/assignments", {
    legs: legs.map((leg) => ({
      version: stored.get(leg.id)?.version,
      durationMinutes: stored.get(leg.id)?.durationMinutes,
      ...leg,
    })),
  });
}
```

Add to the access list:

```ts
  ["GET", "/api/v1/transport/legs?date=2026-12-18"],
  ["POST", "/api/v1/transport/assignments"],
```

Create `api/test/transport-assignments.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportLegs } from "../src/db/schema";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday } from "./helpers";
import {
  acceptedTransfer,
  addDriver,
  assign,
  giveLeg,
  legRows,
  moveLeg,
  sentQuote,
} from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const DAY = daysFromToday(9);
const legById = async (id: string) =>
  (await db.select().from(transportLegs).where(eq(transportLegs.id, id)))[0];

// A one-way transfer on DAY for this guest, picked up at this time. Returns its leg and reference.
async function rideOn(guestName: string, pickupTime: string, serviceDate = DAY) {
  const { quoteId, requestId } = await acceptedTransfer(staff, {
    transferType: "arrival",
    guestName,
  });
  const [leg] = await legRows(quoteId);
  if (!leg) throw new Error("the transfer has no leg");
  await moveLeg(leg.id, { pickupTime, serviceDate });
  const request = await dataOf(await get(staff, `/api/v1/transport/requests/${requestId}`));
  return { legId: leg.id, reference: String(request.reference) };
}

const errorOf = async (res: Response) => (await res.json()).error;

test("a day lists its rides in pickup order with the active drivers", async () => {
  const dion = await addDriver(staff);
  const off = await addDriver(staff, { name: "Vernon Pratt" });
  await send(staff, "PATCH", `/api/v1/drivers/${off.id}`, { status: "inactive", version: 1 });
  const late = await rideOn("Grace Albury", "14:10");
  const early = await rideOn("Owen Rahming", "09:20");
  const gone = await rideOn("Cancelled Guest", "10:00");
  await db.update(transportLegs).set({ status: "cancelled" }).where(eq(transportLegs.id, gone.legId));
  await rideOn("Another Day", "09:20", daysFromToday(10));
  // Quoted but not accepted: not a ride yet.
  await sentQuote(staff, { transferType: "arrival" });
  await giveLeg(early.legId, dion.id);

  const day = await dataOf(await get(staff, `/api/v1/transport/legs?date=${DAY}`));
  expect(day.date).toBe(DAY);
  expect(day.legs.map((leg: { id: string }) => leg.id)).toEqual([early.legId, late.legId]);
  expect(day.legs[0]).toMatchObject({
    reference: early.reference,
    guestName: "Owen Rahming",
    passengers: 4,
    pickupTime: "09:20",
    durationMinutes: 60,
    status: "assigned",
    driver: { id: dion.id, name: "Dion Clarke" },
  });
  expect(day.drivers).toEqual([
    { id: dion.id, name: "Dion Clarke", vehicle: "Chevrolet Suburban, 7 seats" },
  ]);
  expect((await get(staff, "/api/v1/transport/legs?date=tomorrow")).status).toBe(422);
});

test("assigning, changing and clearing a driver moves the leg's status and is audited", async () => {
  const dion = await addDriver(staff);
  const keno = await addDriver(staff, { name: "Keno Smith" });
  const { legId } = await rideOn("Grace Albury", "14:10");

  const saved = await assign(staff, [
    { id: legId, driverId: dion.id, durationMinutes: 75, note: " Bring a child seat " },
  ]);
  expect(saved.status).toBe(204);
  expect(await legById(legId)).toMatchObject({
    status: "assigned",
    driverId: dion.id,
    durationMinutes: 75,
    assignmentNote: "Bring a child seat",
    version: 2,
  });
  expect((await assign(staff, [{ id: legId, driverId: keno.id }])).status).toBe(204);
  expect((await assign(staff, [{ id: legId, driverId: null }])).status).toBe(204);
  expect(await legById(legId)).toMatchObject({ status: "pending", driverId: null, version: 4 });

  const events = await db.select().from(auditEvents).where(eq(auditEvents.entityId, legId));
  expect(events.map((event) => event.action)).toEqual([
    "transport_leg.assigned",
    "transport_leg.assigned",
    "transport_leg.unassigned",
  ]);
  expect(events[1]?.metadata).toMatchObject({
    driverId: keno.id,
    previousDriverId: dion.id,
    overlapConfirmed: false,
  });
});

test("changing the driver clears the pay entered for the old one", async () => {
  const dion = await addDriver(staff);
  const keno = await addDriver(staff, { name: "Keno Smith" });
  const { legId } = await rideOn("Grace Albury", "14:10");
  await giveLeg(legId, dion.id, { driverPayableMinor: 3500 });

  // Same driver, new note: the pay stays.
  await assign(staff, [{ id: legId, driverId: dion.id, note: "Gate 2" }]);
  expect((await legById(legId))?.driverPayableMinor).toBe(3500);
  await assign(staff, [{ id: legId, driverId: keno.id }]);
  expect((await legById(legId))?.driverPayableMinor).toBeNull();
});

test("an overlap is refused until confirmed, and names the other ride", async () => {
  const ricardo = await addDriver(staff, { name: "Ricardo Fox" });
  const owen = await rideOn("Owen Rahming", "13:30");
  const grace = await rideOn("Grace Albury", "14:10");
  await giveLeg(owen.legId, ricardo.id, { durationMinutes: 50 });

  const refused = await assign(staff, [{ id: grace.legId, driverId: ricardo.id }]);
  expect(refused.status).toBe(409);
  const error = await errorOf(refused);
  expect(error.code).toBe("DRIVER_OVERLAP");
  expect(error.fieldErrors).toEqual({
    [grace.legId]: [
      `Ricardo Fox is busy until 2:20 PM with Owen Rahming (${owen.reference}).`,
    ],
  });
  expect((await legById(grace.legId))?.driverId).toBeNull();

  const confirmed = await assign(staff, [
    { id: grace.legId, driverId: ricardo.id, confirmOverlap: true },
  ]);
  expect(confirmed.status).toBe(204);
  const [event] = await db.select().from(auditEvents).where(eq(auditEvents.entityId, grace.legId));
  expect(event?.metadata).toMatchObject({ overlapConfirmed: true });
  // A later note on the same ride doesn't ask again.
  expect(
    (await assign(staff, [{ id: grace.legId, driverId: ricardo.id, note: "Sign" }])).status,
  ).toBe(204);
});

test("when both rides are in the save, the later one carries the message", async () => {
  const ricardo = await addDriver(staff, { name: "Ricardo Fox" });
  const owen = await rideOn("Owen Rahming", "13:30");
  const grace = await rideOn("Grace Albury", "14:10");
  const both = (confirmOverlap: boolean) =>
    assign(staff, [
      { id: owen.legId, driverId: ricardo.id },
      { id: grace.legId, driverId: ricardo.id, confirmOverlap },
    ]);
  expect(Object.keys((await errorOf(await both(false))).fieldErrors)).toEqual([grace.legId]);
  expect((await legById(owen.legId))?.driverId).toBeNull();
  expect((await both(true)).status).toBe(204);
});

test("back-to-back rides are fine; a ride past midnight is checked against the next day", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn("Owen Rahming", "13:30");
  const next = await rideOn("Grace Albury", "14:30");
  await giveLeg(first.legId, dion.id);
  expect((await assign(staff, [{ id: next.legId, driverId: dion.id }])).status).toBe(204);

  const early = await rideOn("Early Guest", "00:15", daysFromToday(10));
  const late = await rideOn("Late Guest", "23:45");
  await giveLeg(early.legId, dion.id);
  const refused = await assign(staff, [{ id: late.legId, driverId: dion.id }]);
  expect((await errorOf(refused)).fieldErrors[late.legId][0]).toContain(
    "is busy from 12:15 AM with Early Guest",
  );
});

test("a driver freed or finished earlier doesn't block the ride", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn("Owen Rahming", "13:30");
  const second = await rideOn("Grace Albury", "14:10");
  await giveLeg(first.legId, dion.id);
  // Both in one save: the first ride loses Dion as the second one gets him.
  const swap = await assign(staff, [
    { id: first.legId, driverId: null },
    { id: second.legId, driverId: dion.id },
  ]);
  expect(swap.status).toBe(204);
});

test("one stale ride leaves every ride unchanged", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn("Owen Rahming", "09:20");
  const second = await rideOn("Grace Albury", "14:10");
  const res = await assign(staff, [
    { id: first.legId, driverId: dion.id },
    { id: second.legId, driverId: dion.id, version: 9 },
  ]);
  expect((await errorOf(res)).code).toBe("VERSION_CONFLICT");
  expect((await legById(first.legId))?.driverId).toBeNull();
});

test("two staff giving one driver crossing rides at once: one save wins", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn("Owen Rahming", "13:30");
  const second = await rideOn("Grace Albury", "14:10");
  const answers = await Promise.all([
    assign(staff, [{ id: first.legId, driverId: dion.id }]),
    assign(staff, [{ id: second.legId, driverId: dion.id }]),
  ]);
  expect(answers.map((res) => res.status).sort()).toEqual([204, 409]);
});

test("inactive drivers, closed rides, unaccepted quotes and bad lengths are refused", async () => {
  const off = await addDriver(staff, { name: "Vernon Pratt" });
  await send(staff, "PATCH", `/api/v1/drivers/${off.id}`, { status: "inactive", version: 1 });
  const dion = await addDriver(staff);
  const { legId } = await rideOn("Grace Albury", "14:10");

  const inactive = await assign(staff, [{ id: legId, driverId: off.id }]);
  expect(inactive.status).toBe(422);
  expect((await errorOf(inactive)).fieldErrors[legId]).toEqual(["Choose an active driver."]);

  for (const durationMinutes of [14, 721, 30.5]) {
    const res = await assign(staff, [{ id: legId, driverId: dion.id, durationMinutes }]);
    expect(res.status).toBe(422);
  }

  for (const status of ["completed", "cancelled"] as const) {
    await giveLeg(legId, dion.id, { status });
    const closed = await assign(staff, [{ id: legId, driverId: null }]);
    expect((await errorOf(closed)).code).toBe("LEG_CLOSED");
  }

  const { quoteId } = await sentQuote(staff, { transferType: "arrival" });
  const [quoted] = await legRows(quoteId);
  expect((await assign(staff, [{ id: quoted?.id ?? "", driverId: dion.id }])).status).toBe(404);
});
```

- [ ] **Step 4: Run them to see them fail**

Run: `bun run --cwd api test test/transport-assignments.test.ts test/transport-operations-access.test.ts`
Expected: FAIL with 404 for the two new routes.

- [ ] **Step 5: Write the day query**

Create `api/src/transport/leg-queries.ts`:

```ts
import { and, asc, eq, ne } from "drizzle-orm";
import { db } from "../db/client";
import {
  drivers,
  transportBookings,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../db/schema";

// One day's rides of accepted transfers, in pickup order. Cancelled rides are left out. A quote
// nobody accepted has no transport booking, so the join leaves its legs out too.
export async function dayLegs(date: string) {
  const rows = await db
    .select({
      leg: transportLegs,
      transportBookingId: transportBookings.id,
      reference: transportRequests.reference,
      guestName: transportRequests.guestName,
      passengers: transportRequests.passengers,
      driverName: drivers.name,
    })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportLegs.quoteId))
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .leftJoin(drivers, eq(drivers.id, transportLegs.driverId))
    .where(and(eq(transportLegs.serviceDate, date), ne(transportLegs.status, "cancelled")))
    .orderBy(asc(transportLegs.pickupTime), asc(transportRequests.reference));
  return rows.map(({ leg, driverName, ...trip }) => ({
    ...trip,
    id: leg.id,
    version: leg.version,
    direction: leg.direction,
    serviceDate: leg.serviceDate,
    pickupTime: leg.pickupTime,
    durationMinutes: leg.durationMinutes,
    pickup: leg.pickup,
    dropoff: leg.dropoff,
    status: leg.status,
    driver: leg.driverId && driverName ? { id: leg.driverId, name: driverName } : null,
    note: leg.assignmentNote,
    driverPayableMinor: leg.driverPayableMinor,
  }));
}

export const activeDrivers = () =>
  db
    .select({ id: drivers.id, name: drivers.name, vehicle: drivers.vehicle })
    .from(drivers)
    .where(eq(drivers.status, "active"))
    .orderBy(asc(drivers.name), asc(drivers.id));
```

- [ ] **Step 6: Write the assignment**

Create `api/src/transport/assignments.ts`:

```ts
import { and, asc, between, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { addDays, formatClock } from "../dates";
import { db, type Tx } from "../db/client";
import {
  drivers,
  MAX_LEG_MINUTES,
  MIN_LEG_MINUTES,
  transportBookings,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../db/schema";
import { AppError, type FieldErrors, notFound, versionConflict } from "../http/errors";
import { optionalText } from "./fields";
import { endTimeOf, legsOverlap, legWindow } from "./overlap";

const LENGTH_MESSAGE = "Set an end time 15 minutes to 12 hours after the pickup.";

export const assignmentsBody = z.object({
  legs: z
    .array(
      z.object({
        id: z.uuid(),
        version: z.number().int().positive(),
        driverId: z.uuid("Choose a driver.").nullable(),
        durationMinutes: z
          .number({ error: LENGTH_MESSAGE })
          .int(LENGTH_MESSAGE)
          .min(MIN_LEG_MINUTES, LENGTH_MESSAGE)
          .max(MAX_LEG_MINUTES, LENGTH_MESSAGE),
        note: optionalText(500, "Keep the note under 500 characters."),
        confirmOverlap: z.boolean().default(false),
      }),
    )
    .min(1, "Choose at least one leg.")
    .max(100, "Save at most 100 legs at once.")
    .refine((legs) => new Set(legs.map((leg) => leg.id)).size === legs.length, {
      message: "Each leg can appear once.",
    }),
});

type Assignment = z.infer<typeof assignmentsBody>["legs"][number];
type LegRow = typeof transportLegs.$inferSelect;

const legClosed = () =>
  new AppError(409, "LEG_CLOSED", "One of these legs is done or cancelled. Reload the day.");

// Locking the drivers first makes two staff who give one driver work at the same moment take
// turns, so the second one's overlap check sees the first one's save.
async function lockDrivers(tx: Tx, assignments: Assignment[]) {
  const ids = [...new Set(assignments.flatMap((leg) => leg.driverId ?? []))];
  if (ids.length === 0) return new Map<string, typeof drivers.$inferSelect>();
  const rows = await tx
    .select()
    .from(drivers)
    .where(inArray(drivers.id, ids))
    .orderBy(asc(drivers.id))
    .for("update");
  return new Map(rows.map((row) => [row.id, row]));
}

// Only legs of accepted transfers: the join leaves the others out, so they answer 404.
async function lockLegs(tx: Tx, ids: string[]) {
  const rows = await tx
    .select({ leg: transportLegs })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(inArray(transportLegs.id, ids))
    .orderBy(asc(transportLegs.id))
    .for("update", { of: transportLegs });
  return new Map(rows.map(({ leg }) => [leg.id, leg]));
}

// Every unfinished ride of these drivers on these days and the days either side.
async function driverRides(tx: Tx, driverIds: string[], dates: string[]) {
  const sorted = [...dates].sort();
  const first = sorted.at(0) ?? "";
  const last = sorted.at(-1) ?? "";
  return tx
    .select({
      leg: transportLegs,
      driverName: drivers.name,
      guestName: transportRequests.guestName,
      reference: transportRequests.reference,
    })
    .from(transportLegs)
    .innerJoin(drivers, eq(drivers.id, transportLegs.driverId))
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportLegs.quoteId))
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .where(
      and(
        inArray(transportLegs.driverId, driverIds),
        eq(transportLegs.status, "assigned"),
        between(transportLegs.serviceDate, addDays(first, -1), addDays(last, 1)),
      ),
    );
}

type Ride = Awaited<ReturnType<typeof driverRides>>[number];

function overlapMessage(mine: LegRow, other: Ride) {
  const startedFirst = legWindow(other.leg).start <= legWindow(mine).start;
  const when = startedFirst
    ? `until ${formatClock(endTimeOf(other.leg))}`
    : `from ${formatClock(other.leg.pickupTime)}`;
  return `${other.driverName} is busy ${when} with ${other.guestName} (${other.reference}).`;
}

// The later of two rides; the id settles two that start together.
const comesLater = (a: LegRow, b: LegRow) => {
  const difference = legWindow(a).start - legWindow(b).start;
  return difference > 0 || (difference === 0 && a.id > b.id);
};

// Overlaps nobody confirmed, keyed by leg. `checked` holds the rides whose driver or length
// changed in this save. When both rides of a pair changed, the later one carries the message,
// and confirming either one is enough.
async function findOverlaps(tx: Tx, checked: { leg: LegRow; confirmed: boolean }[]) {
  const problems: FieldErrors = {};
  if (checked.length === 0) return problems;
  const rides = await driverRides(
    tx,
    [...new Set(checked.flatMap(({ leg }) => leg.driverId ?? []))],
    checked.map(({ leg }) => leg.serviceDate),
  );
  const changed = new Map(checked.map((item) => [item.leg.id, item]));
  for (const { leg, confirmed } of checked) {
    for (const other of rides) {
      if (other.leg.id === leg.id || other.leg.driverId !== leg.driverId) continue;
      if (!legsOverlap(leg, other.leg)) continue;
      const otherChange = changed.get(other.leg.id);
      if (confirmed || otherChange?.confirmed) continue;
      if (otherChange && comesLater(other.leg, leg)) continue;
      problems[leg.id] = [overlapMessage(leg, other)];
      break;
    }
  }
  return problems;
}

// Saves a day's assignments, all or nothing (spec, "Assignment and overlaps").
export async function saveAssignments(
  assignments: Assignment[],
  actorId: string,
  requestId: string,
) {
  await db.transaction(async (tx) => {
    const driverById = await lockDrivers(tx, assignments);
    const legById = await lockLegs(
      tx,
      assignments.map((leg) => leg.id),
    );

    const changes = assignments.map((next) => {
      const before = legById.get(next.id);
      if (!before) throw notFound();
      if (before.version !== next.version) throw versionConflict();
      if (before.status === "completed" || before.status === "cancelled") throw legClosed();
      return { next, before, driverChanged: next.driverId !== before.driverId };
    });
    const refused: FieldErrors = {};
    for (const { next, driverChanged } of changes) {
      // A leg may keep a driver who was made inactive after the ride's day passed.
      if (!next.driverId || !driverChanged) continue;
      if (driverById.get(next.driverId)?.status !== "active") {
        refused[next.id] = ["Choose an active driver."];
      }
    }
    if (Object.keys(refused).length > 0) {
      throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", refused);
    }

    const checked: { leg: LegRow; confirmed: boolean }[] = [];
    for (const { next, before, driverChanged } of changes) {
      const [saved] = await tx
        .update(transportLegs)
        .set({
          status: next.driverId ? "assigned" : "pending",
          driverId: next.driverId,
          durationMinutes: next.durationMinutes,
          assignmentNote: next.note,
          // One driver's pay must never show against another's name.
          ...(driverChanged ? { driverPayableMinor: null } : {}),
          version: before.version + 1,
        })
        .where(eq(transportLegs.id, next.id))
        .returning();
      if (!saved) throw new Error(`Leg ${next.id} disappeared while locked`);
      const lengthChanged = next.durationMinutes !== before.durationMinutes;
      if (saved.driverId && (driverChanged || lengthChanged)) {
        checked.push({ leg: saved, confirmed: next.confirmOverlap });
      }
      await writeAudit(tx, {
        actorUserId: actorId,
        action: !driverChanged
          ? "transport_leg.assignment_updated"
          : next.driverId
            ? "transport_leg.assigned"
            : "transport_leg.unassigned",
        entityType: "transport_leg",
        entityId: next.id,
        metadata: {
          driverId: next.driverId,
          previousDriverId: before.driverId,
          durationMinutes: next.durationMinutes,
          overlapConfirmed: next.confirmOverlap,
          ...(driverChanged && before.driverPayableMinor !== null
            ? { clearedPayableMinor: before.driverPayableMinor }
            : {}),
        },
        requestId,
      });
    }

    // Checked after the updates, so rides moved in this same save count as moved. Throwing
    // rolls everything back.
    const overlaps = await findOverlaps(tx, checked);
    if (Object.keys(overlaps).length > 0) {
      throw new AppError(
        409,
        "DRIVER_OVERLAP",
        "A driver has two rides at the same time. Nothing was saved.",
        overlaps,
      );
    }
  });
}
```

- [ ] **Step 7: Write the routes**

Create `api/src/transport/leg-routes.ts`:

```ts
import { Hono } from "hono";
import { z } from "zod";
import { requireStaff } from "../auth/require-role";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { assignmentsBody, saveAssignments } from "./assignments";
import { activeDrivers, dayLegs } from "./leg-queries";

const dayQuery = z.object({ date: z.iso.date({ error: "Pick a date." }) });

export const transportLegRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  // A34's day: every ride, and the drivers it can be given to.
  .get("/", validate("query", dayQuery), async (c) => {
    const { date } = c.req.valid("query");
    const [legs, drivers] = await Promise.all([dayLegs(date), activeDrivers()]);
    return c.json({ data: { date, legs, drivers } });
  });

// Handover §5 assigns one leg per call. A34 saves a whole day with one button, so this takes
// them together (spec, "API").
export const transportAssignmentRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/", validate("json", assignmentsBody), async (c) => {
    await saveAssignments(c.req.valid("json").legs, c.get("user").id, c.get("requestId"));
    return c.body(null, 204);
  });
```

Mount both in `api/src/app.ts`:

```ts
  .route("/api/v1/transport/legs", transportLegRoutes)
  .route("/api/v1/transport/assignments", transportAssignmentRoutes)
```

- [ ] **Step 8: Run the tests**

Run: `bun run --cwd api test test/transport-overlap.test.ts test/transport-assignments.test.ts test/transport-operations-access.test.ts && bun run --cwd api typecheck`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add api/src api/test
git commit -m "feat(api): assign drivers to a day's legs and catch overlaps

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Transfer detail, operational status and leg actions API (for A32)

**Files:**
- Create: `api/src/transport/costs.ts`, `api/src/transport/transfers.ts`, `api/src/transport/leg-actions.ts`
- Modify: `api/src/transport/booking-routes.ts`, `api/src/transport/leg-routes.ts`, `api/test/transport-operations-access.test.ts`
- Test: `api/test/transport-costs.test.ts`, `api/test/transport-bookings.test.ts`

**Interfaces:**
- Produces:
  - `costs.ts`: `tripFigures(chargeMinor, legs, expenseAmounts)` returning `{ driverPayableMinor, expensesMinor, profitMinor, missingPayables }`. `legs` are `{ status, driverPayableMinor }[]`.
  - `transfers.ts`: `lockTransfer(tx, id, version?)`, `requireNotCancelled(transfer)`, `requireOpen(transfer)`, `lockLegs(tx, quoteId)`, `transferDetail(id)`, type `TransferRow`.
  - `GET /api/v1/transport/bookings/{id}`; `PATCH` with `{ version, status?, bookingId? }` (Task 6 adds the cost fields); `POST /{id}/cancel` with `{ version, reason }`.
  - `POST /api/v1/transport/legs/{id}/done`, `/undo`, `/cancel` with `{ version }`, answering 204.
  - Detail shape, used by every web task from 11 on:

```ts
{
  id, version, status, reference, requestId, guestName, transferType, pickup, dropoff, passengers, bags,
  requestedAt, quoteSentAt, acceptedAt, acceptedByName,
  chargeMinor, currency,
  legs: [{ id, version, direction, serviceDate, pickupTime, durationMinutes, pickup, dropoff, status,
           driver: { id, name, vehicle, plate } | null, note, driverPayableMinor }],
  tripBooking: { id, reference, title, client: { id, name } } | null,
  expenses: [{ id, category, amountMinor, note }],
  attachments: [{ id, fileName, mimeType, sizeBytes, uploadedByName, createdAt }],
  figures: { driverPayableMinor, expensesMinor, profitMinor, missingPayables },
  completedOn, completionNotes, cancelledAt, cancelledByName, cancelReason,
}
```

- [ ] **Step 1: Write the failing arithmetic tests**

Create `api/test/transport-costs.test.ts`:

```ts
import { expect, test } from "bun:test";
import type { LegStatus } from "../src/db/schema";
import { tripFigures } from "../src/transport/costs";

const leg = (driverPayableMinor: number | null, status: LegStatus = "assigned") => ({
  status,
  driverPayableMinor,
});

test("profit is the charge less every driver's pay and every expense", () => {
  // The spec's example: $140.00, two drivers at $35.00, fuel $12.00, parking $5.00.
  expect(tripFigures(14000, [leg(3500), leg(3500)], [1200, 500])).toEqual({
    driverPayableMinor: 7000,
    expensesMinor: 1700,
    profitMinor: 5300,
    missingPayables: 0,
  });
});

test("a missing payable is counted as missing, and 0 is not missing", () => {
  expect(tripFigures(14000, [leg(3500), leg(null)], [])).toMatchObject({
    profitMinor: 10500,
    missingPayables: 1,
  });
  expect(tripFigures(14000, [leg(3500), leg(0)], [])).toMatchObject({ missingPayables: 0 });
});

test("profit can be negative", () => {
  expect(tripFigures(5000, [leg(6000)], [1])).toMatchObject({ profitMinor: -1001 });
});

test("a cancelled leg needs no payable, but one that was entered still counts", () => {
  expect(tripFigures(14000, [leg(3500), leg(null, "cancelled")], [])).toMatchObject({
    profitMinor: 10500,
    missingPayables: 0,
  });
  expect(tripFigures(14000, [leg(3500), leg(1000, "cancelled")], [])).toMatchObject({
    profitMinor: 9500,
    missingPayables: 0,
  });
});
```

- [ ] **Step 2: Run them to see them fail, then write `costs.ts`**

Run: `bun run --cwd api test test/transport-costs.test.ts`
Expected: FAIL, the module doesn't exist.

Create `api/src/transport/costs.ts`:

```ts
import type { LegStatus } from "../db/schema";

type PaidLeg = { status: LegStatus; driverPayableMinor: number | null };

const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);

// Estimated profit = client charge − driver payable − recorded expenses (Handover §4). All in
// cents. A leg whose pay isn't entered yet counts as 0 and is reported as missing. The web app
// has the same formula (web/src/features/transport/costs.ts); keep the two tests in step.
export function tripFigures(chargeMinor: number, legs: PaidLeg[], expenseAmounts: number[]) {
  const driverPayableMinor = sum(legs.map((leg) => leg.driverPayableMinor ?? 0));
  const expensesMinor = sum(expenseAmounts);
  return {
    driverPayableMinor,
    expensesMinor,
    profitMinor: chargeMinor - driverPayableMinor - expensesMinor,
    missingPayables: legs.filter(
      (leg) => leg.status !== "cancelled" && leg.driverPayableMinor === null,
    ).length,
  };
}
```

Run the test again. Expected: PASS.

- [ ] **Step 3: Write the failing transfer tests**

Add to the access list:

```ts
  ["GET", `/api/v1/transport/bookings/${id}`],
  ["PATCH", `/api/v1/transport/bookings/${id}`],
  ["POST", `/api/v1/transport/bookings/${id}/cancel`],
  ["POST", `/api/v1/transport/legs/${id}/done`],
  ["POST", `/api/v1/transport/legs/${id}/undo`],
  ["POST", `/api/v1/transport/legs/${id}/cancel`],
```

Create `api/test/transport-bookings.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportBookings } from "../src/db/schema";
import { dataOf, get, makeBooking, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday } from "./helpers";
import { acceptedTransfer, addDriver, giveLeg, legRows, moveLeg } from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const path = (id: string) => `/api/v1/transport/bookings/${id}`;
const detail = async (id: string) => dataOf(await get(staff, path(id)));
const patch = (id: string, body: Record<string, unknown>) => send(staff, "PATCH", path(id), body);
const cancel = (id: string, body: Record<string, unknown>) =>
  send(staff, "POST", `${path(id)}/cancel`, body);
const legAction = (legId: string, action: "done" | "undo" | "cancel", version: number) =>
  send(staff, "POST", `/api/v1/transport/legs/${legId}/${action}`, { version });
const errorOf = async (res: Response) => (await res.json()).error;

// A round trip with Dion on both legs, both in the past.
async function pastTrip() {
  const transfer = await acceptedTransfer(staff);
  const dion = await addDriver(staff);
  const [arrival, back] = await legRows(transfer.quoteId);
  if (!arrival || !back) throw new Error("a round trip has two legs");
  await giveLeg(arrival.id, dion.id, { serviceDate: daysFromToday(-5) });
  await giveLeg(back.id, dion.id, { serviceDate: daysFromToday(-1) });
  return { id: transfer.id, arrivalId: arrival.id, returnId: back.id, dion };
}

test("the detail has the trip, its legs and an honest zero of everything else", async () => {
  const { id, requestId } = await acceptedTransfer(staff);
  expect(await detail(id)).toMatchObject({
    id,
    version: 1,
    status: "scheduled",
    requestId,
    guestName: "Grace Albury",
    transferType: "round_trip",
    chargeMinor: 14000,
    currency: "USD",
    acceptedByName: "Test admin",
    legs: [
      { direction: "arrival", status: "pending", driver: null, driverPayableMinor: null },
      { direction: "departure", status: "pending", driver: null },
    ],
    tripBooking: null,
    expenses: [],
    attachments: [],
    figures: { driverPayableMinor: 0, expensesMinor: 0, profitMinor: 14000, missingPayables: 2 },
    completedOn: null,
    cancelReason: null,
  });
  expect((await get(staff, path("00000000-0000-4000-8000-000000000000"))).status).toBe(404);
});

test("staff move a transfer between scheduled and in progress, with a version check", async () => {
  const { id } = await acceptedTransfer(staff);
  const saved = await dataOf(await patch(id, { status: "in_progress", version: 1 }));
  expect(saved).toMatchObject({ status: "in_progress", version: 2 });
  expect((await patch(id, { status: "scheduled", version: 1 })).status).toBe(409);
  expect((await patch(id, { status: "completed", version: 2 })).status).toBe(422);
  expect((await patch(id, { status: "cancelled", version: 2 })).status).toBe(422);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "transport_booking.status_changed"));
  expect(event?.metadata).toEqual({ from: "scheduled", to: "in_progress" });
});

test("a trip booking can be linked, changed and removed, but not an archived one", async () => {
  const { id } = await acceptedTransfer(staff);
  const booking = await makeBooking(staff, { clientName: "Andre Cartwright" });
  const linked = await dataOf(await patch(id, { bookingId: booking.id, version: 1 }));
  expect(linked.tripBooking).toMatchObject({
    id: booking.id,
    reference: booking.reference,
    client: { name: "Andre Cartwright" },
  });

  const archived = await makeBooking(staff);
  await send(staff, "POST", `/api/v1/bookings/${archived.id}/archive`);
  const refused = await patch(id, { bookingId: archived.id, version: 2 });
  expect((await errorOf(refused)).fieldErrors.bookingId).toEqual([
    "This booking is archived. Choose another one.",
  ]);
  expect(await dataOf(await patch(id, { bookingId: null, version: 2 }))).toMatchObject({
    tripBooking: null,
  });
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_booking.linked");
  expect(actions).toContain("transport_booking.unlinked");
});

test("a leg is marked done after its day comes, and undone", async () => {
  const trip = await pastTrip();
  expect((await legAction(trip.arrivalId, "done", 1)).status).toBe(204);
  expect((await detail(trip.id)).legs[0].status).toBe("completed");
  expect((await legAction(trip.arrivalId, "undo", 1)).status).toBe(409);
  expect((await legAction(trip.arrivalId, "undo", 2)).status).toBe(204);
  expect((await detail(trip.id)).legs[0].status).toBe("assigned");
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_leg.done");
  expect(actions).toContain("transport_leg.undone");
});

test("a leg without a driver, or with a future date, can't be marked done", async () => {
  const { id, quoteId } = await acceptedTransfer(staff);
  const [arrival] = await legRows(quoteId);
  if (!arrival) throw new Error("no leg");
  await moveLeg(arrival.id, { serviceDate: daysFromToday(-1) });
  expect((await errorOf(await legAction(arrival.id, "done", 1))).code).toBe("LEG_UNASSIGNED");
  const dion = await addDriver(staff);
  await giveLeg(arrival.id, dion.id, { serviceDate: daysFromToday(1) });
  expect((await errorOf(await legAction(arrival.id, "done", 1))).code).toBe("LEG_NOT_YET");
  expect((await detail(id)).legs[0].status).toBe("assigned");
});

test("one leg can be cancelled, but the last one can't", async () => {
  const trip = await pastTrip();
  await legAction(trip.arrivalId, "done", 1);
  expect((await legAction(trip.returnId, "cancel", 1)).status).toBe(204);
  expect((await detail(trip.id)).legs[1]).toMatchObject({
    status: "cancelled",
    driver: { id: trip.dion.id },
  });

  const single = await acceptedTransfer(staff, { transferType: "arrival" });
  const [only] = await legRows(single.quoteId);
  expect((await errorOf(await legAction(only?.id ?? "", "cancel", 1))).code).toBe("LAST_LEG");
  expect((await errorOf(await legAction(trip.arrivalId, "cancel", 2))).code).toBe("LEG_CLOSED");
});

test("cancelling a transfer needs a reason, cancels its legs and closes it for good", async () => {
  const { id, quoteId } = await acceptedTransfer(staff);
  const blank = await cancel(id, { version: 1, reason: " " });
  expect((await errorOf(blank)).fieldErrors.reason).toEqual(["Give a reason for cancelling."]);

  const done = await dataOf(await cancel(id, { version: 1, reason: "Flight cancelled" }));
  expect(done).toMatchObject({
    status: "cancelled",
    cancelReason: "Flight cancelled",
    cancelledByName: "Test admin",
    legs: [{ status: "cancelled" }, { status: "cancelled" }],
  });
  expect((await errorOf(await patch(id, { status: "scheduled", version: 2 }))).code).toBe(
    "TRANSFER_CANCELLED",
  );
  const [arrival] = await legRows(quoteId);
  expect((await errorOf(await legAction(arrival?.id ?? "", "undo", 2))).code).toBe(
    "TRANSFER_CANCELLED",
  );
});

test("a transfer with a finished leg can't be cancelled", async () => {
  const trip = await pastTrip();
  await legAction(trip.arrivalId, "done", 1);
  const res = await cancel(trip.id, { version: 1, reason: "Guest left" });
  expect((await errorOf(res)).code).toBe("LEG_DONE");
  const [row] = await db.select().from(transportBookings);
  expect(row?.status).toBe("scheduled");
});
```

- [ ] **Step 4: Run them to see them fail**

Run: `bun run --cwd api test test/transport-bookings.test.ts test/transport-operations-access.test.ts`
Expected: FAIL with 404 for the new routes.

- [ ] **Step 5: Write the reads and locks**

Create `api/src/transport/transfers.ts`:

```ts
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, type Tx } from "../db/client";
import {
  bookings,
  clients,
  drivers,
  transportAttachments,
  transportBookings,
  transportExpenses,
  transportLegs,
  transportQuotes,
  transportRequests,
  users,
} from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { tripFigures } from "./costs";

export type TransferRow = typeof transportBookings.$inferSelect;

// Locks the transfer for the rest of the transaction. With a version, a stale one is a 409.
export async function lockTransfer(tx: Tx, id: string, version?: number) {
  const [row] = await tx
    .select()
    .from(transportBookings)
    .where(eq(transportBookings.id, id))
    .for("update");
  if (!row) throw notFound();
  if (version !== undefined && row.version !== version) throw versionConflict();
  return row;
}

export function requireNotCancelled(transfer: TransferRow) {
  if (transfer.status === "cancelled") {
    throw new AppError(
      409,
      "TRANSFER_CANCELLED",
      "This transfer was cancelled, so it can't be changed.",
    );
  }
}

// Open means scheduled or in progress.
export function requireOpen(transfer: TransferRow) {
  requireNotCancelled(transfer);
  if (transfer.status === "completed") {
    throw new AppError(409, "TRANSFER_COMPLETED", "This trip is completed. Reopen it first.");
  }
}

// Locked in id order, like assignments.ts locks them, so the two never wait on each other.
export const lockLegs = (tx: Tx, quoteId: string) =>
  tx
    .select()
    .from(transportLegs)
    .where(eq(transportLegs.quoteId, quoteId))
    .orderBy(asc(transportLegs.id))
    .for("update");

const acceptedByUser = alias(users, "accepted_by_user");
const cancelledByUser = alias(users, "cancelled_by_user");

async function findTransfer(id: string) {
  const [row] = await db
    .select({
      transfer: transportBookings,
      quote: transportQuotes,
      request: transportRequests,
      acceptedByName: acceptedByUser.name,
      cancelledByName: cancelledByUser.name,
      booking: { id: bookings.id, reference: bookings.reference, title: bookings.title },
      client: { id: clients.id, name: clients.name },
    })
    .from(transportBookings)
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportBookings.quoteId))
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .innerJoin(acceptedByUser, eq(acceptedByUser.id, transportBookings.acceptedBy))
    .leftJoin(cancelledByUser, eq(cancelledByUser.id, transportBookings.cancelledBy))
    .leftJoin(bookings, eq(bookings.id, transportBookings.bookingId))
    .leftJoin(clients, eq(clients.id, bookings.clientId))
    .where(eq(transportBookings.id, id));
  if (!row) throw notFound();
  return row;
}

async function legsWithDrivers(quoteId: string) {
  const rows = await db
    .select({
      leg: transportLegs,
      driver: {
        id: drivers.id,
        name: drivers.name,
        vehicle: drivers.vehicle,
        plate: drivers.plate,
      },
    })
    .from(transportLegs)
    .leftJoin(drivers, eq(drivers.id, transportLegs.driverId))
    .where(eq(transportLegs.quoteId, quoteId))
    .orderBy(asc(transportLegs.direction));
  return rows.map(({ leg, driver }) => ({
    id: leg.id,
    version: leg.version,
    direction: leg.direction,
    serviceDate: leg.serviceDate,
    pickupTime: leg.pickupTime,
    durationMinutes: leg.durationMinutes,
    pickup: leg.pickup,
    dropoff: leg.dropoff,
    status: leg.status,
    driver,
    note: leg.assignmentNote,
    driverPayableMinor: leg.driverPayableMinor,
  }));
}

const currentExpenses = (transferId: string) =>
  db
    .select({
      id: transportExpenses.id,
      category: transportExpenses.category,
      amountMinor: transportExpenses.amountMinor,
      note: transportExpenses.note,
    })
    .from(transportExpenses)
    .where(
      and(
        eq(transportExpenses.transportBookingId, transferId),
        isNull(transportExpenses.removedAt),
      ),
    )
    .orderBy(asc(transportExpenses.createdAt), asc(transportExpenses.id));

const currentAttachments = (transferId: string) =>
  db
    .select({
      id: transportAttachments.id,
      fileName: transportAttachments.fileName,
      mimeType: transportAttachments.mimeType,
      sizeBytes: transportAttachments.sizeBytes,
      uploadedByName: users.name,
      createdAt: transportAttachments.createdAt,
    })
    .from(transportAttachments)
    .innerJoin(users, eq(users.id, transportAttachments.uploadedBy))
    .where(
      and(
        eq(transportAttachments.transportBookingId, transferId),
        isNull(transportAttachments.archivedAt),
      ),
    )
    .orderBy(desc(transportAttachments.createdAt), desc(transportAttachments.id));

// Everything A32 and A35 show. Staff only: it carries driver pay, expenses and profit.
export async function transferDetail(id: string) {
  const { transfer, quote, request, acceptedByName, cancelledByName, booking, client } =
    await findTransfer(id);
  const [legs, expenses, attachments] = await Promise.all([
    legsWithDrivers(quote.id),
    currentExpenses(id),
    currentAttachments(id),
  ]);
  return {
    id,
    version: transfer.version,
    status: transfer.status,
    reference: request.reference,
    requestId: request.id,
    guestName: request.guestName,
    transferType: request.transferType,
    pickup: request.pickup,
    dropoff: request.dropoff,
    passengers: request.passengers,
    bags: request.bags,
    requestedAt: request.createdAt,
    quoteSentAt: quote.sentAt,
    acceptedAt: transfer.createdAt,
    acceptedByName,
    chargeMinor: quote.chargeMinor,
    currency: quote.currency,
    legs,
    tripBooking: booking && client ? { ...booking, client } : null,
    expenses,
    attachments,
    figures: tripFigures(
      quote.chargeMinor,
      legs,
      expenses.map((expense) => expense.amountMinor),
    ),
    completedOn: transfer.completedOn,
    completionNotes: transfer.completionNotes,
    cancelledAt: transfer.cancelledAt,
    cancelledByName,
    cancelReason: transfer.cancelReason,
  };
}
```

- [ ] **Step 6: Write the leg actions**

Create `api/src/transport/leg-actions.ts`:

```ts
import { eq } from "drizzle-orm";
import { writeAudit } from "../audit";
import { todayInNassau } from "../dates";
import { db, type Tx } from "../db/client";
import { type LegStatus, transportBookings, transportLegs } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { lockLegs, lockTransfer, requireOpen } from "./transfers";

type LegRow = typeof transportLegs.$inferSelect;
export type LegAction = "done" | "undo" | "cancel";

const refuse = (code: string, message: string) => new AppError(409, code, message);

// The status each action leads to, after checking the leg is in a state that allows it.
function nextStatus(action: LegAction, leg: LegRow, others: LegRow[]): LegStatus {
  if (action === "undo") {
    if (leg.status !== "completed") throw refuse("LEG_NOT_DONE", "This leg isn't marked done.");
    return "assigned";
  }
  if (leg.status === "completed" || leg.status === "cancelled") {
    throw refuse("LEG_CLOSED", "This leg is already done or cancelled.");
  }
  if (action === "cancel") {
    if (others.every((other) => other.status === "cancelled")) {
      throw refuse("LAST_LEG", "This is the transfer's only leg. Cancel the transfer instead.");
    }
    return "cancelled";
  }
  if (leg.status === "pending") {
    throw refuse("LEG_UNASSIGNED", "Assign a driver before marking this leg done.");
  }
  if (leg.serviceDate > todayInNassau()) {
    throw refuse("LEG_NOT_YET", "This leg can't be marked done before its day.");
  }
  return "completed";
}

const auditAction: Record<LegAction, string> = {
  done: "transport_leg.done",
  undo: "transport_leg.undone",
  cancel: "transport_leg.cancelled",
};

async function transferOfLeg(tx: Tx, legId: string) {
  const [row] = await tx
    .select({ id: transportBookings.id })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(eq(transportLegs.id, legId));
  if (!row) throw notFound();
  return row.id;
}

// Marks a leg done, undoes that, or cancels it. The transfer is locked first, so it can't be
// completed or cancelled at the same moment.
export async function changeLeg(
  legId: string,
  action: LegAction,
  version: number,
  actorId: string,
  requestId: string,
) {
  await db.transaction(async (tx) => {
    const transfer = await lockTransfer(tx, await transferOfLeg(tx, legId));
    requireOpen(transfer);
    const legs = await lockLegs(tx, transfer.quoteId);
    const leg = legs.find((item) => item.id === legId);
    if (!leg) throw notFound();
    if (leg.version !== version) throw versionConflict();
    const status = nextStatus(
      action,
      leg,
      legs.filter((item) => item.id !== legId),
    );
    await tx
      .update(transportLegs)
      .set({ status, version: version + 1 })
      .where(eq(transportLegs.id, legId));
    await writeAudit(tx, {
      actorUserId: actorId,
      action: auditAction[action],
      entityType: "transport_leg",
      entityId: legId,
      metadata: { transportBookingId: transfer.id },
      requestId,
    });
  });
}
```

In `api/src/transport/leg-routes.ts`, import `parseId` from `../clients/queries` and `changeLeg` from `./leg-actions`, add `const versionBody = z.object({ version: z.number().int().positive() });`, and chain onto `transportLegRoutes`:

```ts
  .post("/:id/done", validate("json", versionBody), async (c) => {
    const { version } = c.req.valid("json");
    const id = parseId(c.req.param("id"));
    await changeLeg(id, "done", version, c.get("user").id, c.get("requestId"));
    return c.body(null, 204);
  })
  .post("/:id/undo", validate("json", versionBody), async (c) => {
    const { version } = c.req.valid("json");
    const id = parseId(c.req.param("id"));
    await changeLeg(id, "undo", version, c.get("user").id, c.get("requestId"));
    return c.body(null, 204);
  })
  .post("/:id/cancel", validate("json", versionBody), async (c) => {
    const { version } = c.req.valid("json");
    const id = parseId(c.req.param("id"));
    await changeLeg(id, "cancel", version, c.get("user").id, c.get("requestId"));
    return c.body(null, 204);
  });
```

Three typed routes rather than one with the action in the path: the web client then can't send an unknown action.

- [ ] **Step 7: Add the detail, status, link and cancel routes**

Replace the imports and bodies at the top of `api/src/transport/booking-routes.ts` with:

```ts
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { fieldProblem } from "../bookings/queries";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { bookings, transportBookings, transportLegs } from "../db/schema";
import { AppError } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { acceptQuote } from "./acceptance";
import { requiredText } from "./fields";
import { lockLegs, lockTransfer, requireNotCancelled, requireOpen, transferDetail } from "./transfers";

const version = z.number().int().positive();

// The quote's version: the price staff are looking at is the one that gets accepted.
const acceptBody = z.object({ quoteId: z.uuid("Choose a quote."), version });

const patchBody = z.object({
  version,
  // "Completed" and "cancelled" need more than a status, so they have their own routes.
  status: z
    .enum(["scheduled", "in_progress"], { error: "Choose Scheduled or In progress." })
    .optional(),
  // null removes the link.
  bookingId: z.uuid("Choose a booking.").nullable().optional(),
});

const cancelBody = z.object({
  version,
  reason: requiredText(
    500,
    "Give a reason for cancelling.",
    "Keep the reason under 500 characters.",
  ),
});

async function requireLinkableBooking(tx: Tx, id: string) {
  const [row] = await tx
    .select({ archivedAt: bookings.archivedAt })
    .from(bookings)
    .where(eq(bookings.id, id));
  if (!row) throw fieldProblem("bookingId", "Choose a booking.");
  if (row.archivedAt) {
    throw fieldProblem("bookingId", "This booking is archived. Choose another one.");
  }
}
```

Chain onto `transportBookingRoutes` after the `POST`:

```ts
  .get("/:id", async (c) => c.json({ data: await transferDetail(parseId(c.req.param("id"))) }))
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, status, bookingId } = c.req.valid("json");
    const audit = {
      actorUserId: c.get("user").id,
      entityType: "transport_booking",
      entityId: id,
      requestId: c.get("requestId"),
    };
    await db.transaction(async (tx) => {
      const transfer = await lockTransfer(tx, id, version);
      requireNotCancelled(transfer);
      if (status && status !== transfer.status) {
        requireOpen(transfer);
        await writeAudit(tx, {
          ...audit,
          action: "transport_booking.status_changed",
          metadata: { from: transfer.status, to: status },
        });
      }
      if (bookingId !== undefined && bookingId !== transfer.bookingId) {
        if (bookingId) await requireLinkableBooking(tx, bookingId);
        await writeAudit(tx, {
          ...audit,
          action: bookingId ? "transport_booking.linked" : "transport_booking.unlinked",
          metadata: { bookingId, previousBookingId: transfer.bookingId },
        });
      }
      await tx
        .update(transportBookings)
        .set({ status, bookingId, version: version + 1 })
        .where(eq(transportBookings.id, id));
    });
    return c.json({ data: await transferDetail(id) });
  })
  .post("/:id/cancel", validate("json", cancelBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, reason } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const transfer = await lockTransfer(tx, id, version);
      requireOpen(transfer);
      const legs = await lockLegs(tx, transfer.quoteId);
      if (legs.some((leg) => leg.status === "completed")) {
        throw new AppError(
          409,
          "LEG_DONE",
          "One leg is already done. Cancel the other leg, then complete the trip.",
        );
      }
      for (const leg of legs) {
        await tx
          .update(transportLegs)
          .set({ status: "cancelled", version: leg.version + 1 })
          .where(eq(transportLegs.id, leg.id));
      }
      await tx
        .update(transportBookings)
        .set({
          status: "cancelled",
          cancelledAt: new Date(),
          cancelledBy: actor.id,
          cancelReason: reason,
          version: version + 1,
        })
        .where(eq(transportBookings.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_booking.cancelled",
        entityType: "transport_booking",
        entityId: id,
        metadata: { reason },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: await transferDetail(id) });
  });
```

Drizzle leaves out columns whose value is `undefined`, so `status` and `bookingId` change only when they were sent.

- [ ] **Step 8: Run the tests**

Run: `bun run --cwd api test test/transport-costs.test.ts test/transport-bookings.test.ts test/transport-acceptance.test.ts test/transport-operations-access.test.ts && bun run --cwd api typecheck`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add api/src api/test
git commit -m "feat(api): transfer details, operational status and leg actions

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Driver pay, expenses, attachments and completion API (for A35)

**Files:**
- Create: `api/src/files.ts`, `api/src/transport/payables.ts`, `api/src/transport/expenses.ts`, `api/src/transport/attachments.ts`, `api/src/transport/completion.ts`
- Modify: `api/src/bookings/documents.ts`, `api/src/bookings/routes.ts`, `api/src/transport/booking-routes.ts`, `api/src/app.ts`, `api/test/documents.test.ts` (import only), `api/test/transport-operations-access.test.ts`
- Test: `api/test/transport-completion.test.ts`, `api/test/transport-attachments.test.ts`

**Interfaces:**
- Consumes: `lockTransfer`, `lockLegs`, `requireOpen`, `requireNotCancelled`, `transferDetail` from Task 5.
- Produces:
  - `files.ts`: `detectFileType`, `cleanFileName`, `contentDisposition`, `uploadLimit`, `uploadedFile` (Zod), `readUpload(file)` returning `{ bytes, mimeType, sizeBytes, fileName, checksumSha256 }`.
  - `payables.ts`: `driverPayablesBody` (Zod array of `{ legId, version, amountMinor }`), `savePayables(tx, legs, payables, audit)`. Errors are under `payable.<legId>`.
  - `PATCH /transport/bookings/{id}` also takes `driverPayables?`, `completionNotes?`, `completedOn?`.
  - `POST /transport/bookings/{id}/complete` with `{ version, completedOn, driverPayables, completionNotes? }`; `POST /{id}/reopen` with `{ version }`.
  - `POST /transport/bookings/{id}/expenses` with `{ version, category, amountMinor, note? }` (201); `DELETE /transport/expenses/{id}` (204).
  - `POST /transport/bookings/{id}/attachments` (multipart `file`, 201); `GET /transport/attachments/{id}/download`; `DELETE /transport/attachments/{id}` (204).

- [ ] **Step 1: Move the file checks to a shared file**

Create `api/src/files.ts`. Everything in it except `readUpload` and `uploadedFile` is cut from `api/src/bookings/documents.ts` unchanged:

```ts
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { DOCUMENT_MAX_BYTES, type documentMimeType } from "./db/schema";
import { AppError } from "./http/errors";

// Rules for every file staff upload: booking documents (A20) and transfer attachments (A35).

type MimeType = (typeof documentMimeType.enumValues)[number];

// The first bytes of each allowed type. A renamed file can't pass as a PDF.
const SIGNATURES: { type: MimeType; bytes: number[] }[] = [
  { type: "application/pdf", bytes: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // "%PDF-"
  { type: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { type: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
];

export function detectFileType(bytes: Uint8Array): MimeType | null {
  const match = SIGNATURES.find((s) => s.bytes.every((byte, i) => bytes[i] === byte));
  return match?.type ?? null;
}

// Drops path separators and control characters, so the name is safe in a download header.
export function cleanFileName(name: string) {
  return (
    name
      .replace(/[\\/\p{Cc}]/gu, "")
      .trim()
      .slice(0, 200) || "document"
  );
}

// RFC 6266: a plain ASCII name for old browsers, then the exact name in UTF-8.
export function contentDisposition(kind: "inline" | "attachment", fileName: string) {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

// Reported under the file field, like the API's other 422 answers.
const fileProblem = (status: 413 | 422, message: string) =>
  new AppError(
    status,
    status === 413 ? "FILE_TOO_LARGE" : "VALIDATION_FAILED",
    "Some fields need attention.",
    { file: [message] },
  );

const fileTooLarge = () => fileProblem(413, "Choose a file of 10 MB or less.");

// Refuses an oversized request before Hono reads it into memory. The margin is for the form
// fields around the file.
export const uploadLimit = bodyLimit({
  maxSize: DOCUMENT_MAX_BYTES + 64 * 1024,
  onError: () => {
    throw fileTooLarge();
  },
});

export const uploadedFile = z.instanceof(File, { error: "Choose a file to upload." });

// Reads and checks an uploaded file. The type comes from its bytes, never from the browser.
export async function readUpload(file: File) {
  if (file.size > DOCUMENT_MAX_BYTES) throw fileTooLarge();
  if (file.size === 0) throw fileProblem(422, "This file is empty. Choose another one.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = detectFileType(bytes);
  if (!mimeType) throw fileProblem(422, "Upload a PDF, JPG or PNG file.");
  return {
    bytes,
    mimeType,
    sizeBytes: bytes.length,
    fileName: cleanFileName(file.name),
    checksumSha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
  };
}
```

In `api/src/bookings/documents.ts`:

- Delete what moved: `MimeType`, `SIGNATURES`, `detectFileType`, `cleanFileName`, `contentDisposition`, `fileProblem`, `fileTooLarge`, `uploadLimit`. Drop the imports this leaves unused (`bodyLimit`, `DOCUMENT_MAX_BYTES`, `AppError`).
- Add `import { contentDisposition, readUpload, uploadedFile } from "../files";`.
- In `uploadDocumentBody`, use `file: uploadedFile,`.
- In `uploadDocument`, replace the lines from `const { file } = body;` to the `if (!mimeType)` check with `const { bytes, ...stored } = await readUpload(body.file);`. Call `storage.put(objectKey, bytes, stored.mimeType)`, and insert `.values({ id, bookingId, ...stored, category: body.category, objectKey, visibleToClient: body.visibleToClient, uploadedBy: actorId })`.

In `api/src/bookings/routes.ts`, import `uploadLimit` from `../files` instead of `./documents`. In `api/test/documents.test.ts`, import `cleanFileName` and `detectFileType` from `../src/files`.

Run: `bun run --cwd api test test/documents.test.ts && bun run --cwd api typecheck`
Expected: PASS with no change to any assertion.

- [ ] **Step 2: Write the failing cost and completion tests**

Add to the access list:

```ts
  ["POST", `/api/v1/transport/bookings/${id}/complete`],
  ["POST", `/api/v1/transport/bookings/${id}/reopen`],
  ["POST", `/api/v1/transport/bookings/${id}/expenses`],
  ["POST", `/api/v1/transport/bookings/${id}/attachments`],
  ["DELETE", `/api/v1/transport/expenses/${id}`],
  ["GET", `/api/v1/transport/attachments/${id}/download`],
  ["DELETE", `/api/v1/transport/attachments/${id}`],
```

Create `api/test/transport-completion.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportExpenses } from "../src/db/schema";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday } from "./helpers";
import { acceptedTransfer, addDriver, giveLeg, legRows, moveLeg } from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const path = (id: string) => `/api/v1/transport/bookings/${id}`;
const detail = async (id: string) => dataOf(await get(staff, path(id)));
const patch = (id: string, body: Record<string, unknown>) => send(staff, "PATCH", path(id), body);
const complete = (id: string, body: Record<string, unknown>) =>
  send(staff, "POST", `${path(id)}/complete`, body);
const addExpense = (id: string, version: number, overrides: Record<string, unknown> = {}) =>
  send(staff, "POST", `${path(id)}/expenses`, {
    version,
    category: "fuel",
    amountMinor: 1200,
    ...overrides,
  });
const errorOf = async (res: Response) => (await res.json()).error;

// Grace's trip from the spec: $140.00, Dion on the arrival, Keno on the return, both past.
async function gracesTrip() {
  const transfer = await acceptedTransfer(staff);
  const dion = await addDriver(staff);
  const keno = await addDriver(staff, { name: "Keno Smith" });
  const [arrival, back] = await legRows(transfer.quoteId);
  if (!arrival || !back) throw new Error("a round trip has two legs");
  await giveLeg(arrival.id, dion.id, { serviceDate: daysFromToday(-6) });
  await giveLeg(back.id, keno.id, { serviceDate: daysFromToday(-1) });
  return { id: transfer.id, arrivalId: arrival.id, returnId: back.id };
}

type Trip = Awaited<ReturnType<typeof gracesTrip>>;
const pay = (trip: Trip, arrival: number | null, back: number | null, version = 1) => [
  { legId: trip.arrivalId, version, amountMinor: arrival },
  { legId: trip.returnId, version, amountMinor: back },
];

test("the spec's example: $140.00 less $70.00 and $17.00 leaves $53.00", async () => {
  const trip = await gracesTrip();
  await dataOf(await patch(trip.id, { version: 1, driverPayables: pay(trip, 3500, 3500) }));
  await dataOf(await addExpense(trip.id, 2), 201);
  const res = await addExpense(trip.id, 3, {
    category: "parking",
    amountMinor: 500,
    note: "Arrival wait, 40 min",
  });
  const saved = await dataOf(res, 201);
  expect(saved.figures).toEqual({
    driverPayableMinor: 7000,
    expensesMinor: 1700,
    profitMinor: 5300,
    missingPayables: 0,
  });
  expect(saved.expenses).toMatchObject([
    { category: "fuel", amountMinor: 1200, note: null },
    { category: "parking", amountMinor: 500, note: "Arrival wait, 40 min" },
  ]);
});

test("payables keep the old and new amount in the audit log, and can be cleared", async () => {
  const trip = await gracesTrip();
  await patch(trip.id, { version: 1, driverPayables: pay(trip, 3500, 0) });
  await patch(trip.id, { version: 2, driverPayables: pay(trip, null, 0, 2) });
  const events = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "transport_leg.payable_changed"));
  // The unchanged return leg isn't written again.
  expect(events.map((event) => [event.entityId, event.metadata])).toEqual([
    [trip.arrivalId, { fromMinor: null, toMinor: 3500 }],
    [trip.returnId, { fromMinor: null, toMinor: 0 }],
    [trip.arrivalId, { fromMinor: 3500, toMinor: null }],
  ]);
  expect((await detail(trip.id)).figures.missingPayables).toBe(1);
});

test("a payable needs a driver, a sane amount, its own transfer and a current version", async () => {
  const { id, quoteId } = await acceptedTransfer(staff);
  const [arrival] = await legRows(quoteId);
  const legId = arrival?.id ?? "";
  const save = (driverPayables: object[]) => patch(id, { version: 1, driverPayables });

  const noDriver = await errorOf(await save([{ legId, version: 1, amountMinor: 100 }]));
  expect(noDriver.fieldErrors[`payable.${legId}`]).toEqual(["Assign a driver to this leg first."]);
  const dion = await addDriver(staff);
  await giveLeg(legId, dion.id);
  expect((await save([{ legId, version: 1, amountMinor: -1 }])).status).toBe(422);
  expect((await save([{ legId, version: 1, amountMinor: 10_000_001 }])).status).toBe(422);
  expect((await save([{ legId, version: 7, amountMinor: 100 }])).status).toBe(409);

  const other = await gracesTrip();
  const foreign = [{ legId: other.arrivalId, version: 1, amountMinor: 100 }];
  expect((await save(foreign)).status).toBe(404);
  expect((await detail(id)).version).toBe(1);
});

test("an expense needs a category and an amount, and a double submit adds one", async () => {
  const trip = await gracesTrip();
  const bad = await addExpense(trip.id, 1, { category: "snacks", amountMinor: 0 });
  expect((await errorOf(bad)).fieldErrors).toEqual({
    category: ["Choose a category."],
    amountMinor: ["Enter an amount of at least $0.01."],
  });
  const answers = await Promise.all([addExpense(trip.id, 1), addExpense(trip.id, 1)]);
  expect(answers.map((res) => res.status).sort()).toEqual([201, 409]);
  expect(await db.select().from(transportExpenses)).toHaveLength(1);
});

test("a removed expense stops counting, but its row stays with who removed it", async () => {
  const trip = await gracesTrip();
  const saved = await dataOf(await addExpense(trip.id, 1), 201);
  const expenseId = saved.expenses[0].id;
  const remove = () => send(staff, "DELETE", `/api/v1/transport/expenses/${expenseId}`);
  expect((await remove()).status).toBe(204);
  expect((await remove()).status).toBe(404);
  expect(await detail(trip.id)).toMatchObject({ expenses: [], figures: { expensesMinor: 0 } });
  const [row] = await db.select().from(transportExpenses);
  expect(row).toMatchObject({ amountMinor: 1200, removedBy: staff.id });
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_expense.added");
  expect(actions).toContain("transport_expense.removed");
});

test("completing saves the form, finishes the legs and closes the trip", async () => {
  const trip = await gracesTrip();
  const done = await dataOf(
    await complete(trip.id, {
      version: 1,
      completedOn: daysFromToday(-1),
      driverPayables: pay(trip, 3500, 3500),
      completionNotes: " Return flight landed 25 minutes late. ",
    }),
  );
  expect(done).toMatchObject({
    status: "completed",
    version: 2,
    completedOn: daysFromToday(-1),
    completionNotes: "Return flight landed 25 minutes late.",
    legs: [{ status: "completed" }, { status: "completed" }],
    figures: { profitMinor: 7000 },
  });
  const again = await complete(trip.id, {
    version: 2,
    completedOn: daysFromToday(0),
    driverPayables: [],
  });
  expect((await errorOf(again)).code).toBe("TRANSFER_COMPLETED");
});

test("completing names each thing that is missing and saves nothing", async () => {
  const trip = await gracesTrip();
  const missing = await complete(trip.id, {
    version: 1,
    completedOn: daysFromToday(-1),
    driverPayables: pay(trip, 3500, null),
  });
  expect((await errorOf(missing)).fieldErrors).toEqual({
    [`payable.${trip.returnId}`]: ["Enter what the driver is owed, even if it's 0.00."],
  });
  expect((await detail(trip.id)).legs[0].driverPayableMinor).toBeNull();

  const { id, quoteId } = await acceptedTransfer(staff, { transferType: "arrival" });
  const [leg] = await legRows(quoteId);
  await moveLeg(leg?.id ?? "", { serviceDate: daysFromToday(-1) });
  const noDriver = await complete(id, {
    version: 1,
    completedOn: daysFromToday(0),
    driverPayables: [],
  });
  expect((await errorOf(noDriver)).fieldErrors).toEqual({
    [`payable.${leg?.id}`]: ["Assign a driver to this leg first."],
  });
});

test("the completed date runs from the last leg's day to today", async () => {
  const trip = await gracesTrip();
  const on = (completedOn: string) =>
    complete(trip.id, { version: 1, completedOn, driverPayables: pay(trip, 0, 0) });
  expect((await errorOf(await on(daysFromToday(1)))).fieldErrors.completedOn).toEqual([
    "The completed date can't be in the future.",
  ]);
  expect((await errorOf(await on(daysFromToday(-2)))).fieldErrors.completedOn[0]).toStartWith(
    "The last leg is on ",
  );
  expect((await on(daysFromToday(0))).status).toBe(200);
});

test("a cancelled leg isn't needed to complete, and a done one counts its pay", async () => {
  const trip = await gracesTrip();
  await send(staff, "POST", `/api/v1/transport/legs/${trip.arrivalId}/done`, { version: 1 });
  await send(staff, "POST", `/api/v1/transport/legs/${trip.returnId}/cancel`, { version: 1 });
  const done = await dataOf(
    await complete(trip.id, {
      version: 1,
      // Before the cancelled leg's day, which no longer matters.
      completedOn: daysFromToday(-4),
      driverPayables: [{ legId: trip.arrivalId, version: 2, amountMinor: 3500 }],
    }),
  );
  expect(done.legs.map((leg: { status: string }) => leg.status)).toEqual([
    "completed",
    "cancelled",
  ]);
  expect(done.figures.profitMinor).toBe(10500);
});

test("costs, notes and the date can change after completion; a cancelled trip is read-only", async () => {
  const trip = await gracesTrip();
  const early = await patch(trip.id, { version: 1, completedOn: daysFromToday(0) });
  expect((await errorOf(early)).fieldErrors.completedOn).toEqual([
    "Mark the trip completed to set this date.",
  ]);
  await complete(trip.id, {
    version: 1,
    completedOn: daysFromToday(0),
    driverPayables: pay(trip, 3500, 3500),
  });
  expect((await addExpense(trip.id, 2)).status).toBe(201);
  const saved = await dataOf(
    await patch(trip.id, {
      version: 3,
      completedOn: daysFromToday(-1),
      completionNotes: "Late receipt added.",
    }),
  );
  expect(saved).toMatchObject({
    status: "completed",
    completedOn: daysFromToday(-1),
    completionNotes: "Late receipt added.",
    figures: { profitMinor: 5800 },
  });

  const cancelled = await acceptedTransfer(staff);
  await send(staff, "POST", `${path(cancelled.id)}/cancel`, { version: 1, reason: "Guest ill" });
  expect((await errorOf(await addExpense(cancelled.id, 2))).code).toBe("TRANSFER_CANCELLED");
});

test("reopening clears the completed date, keeps the legs done and is audited", async () => {
  const trip = await gracesTrip();
  const reopen = (version: number) =>
    send(staff, "POST", `${path(trip.id)}/reopen`, { version });
  expect((await errorOf(await reopen(1))).code).toBe("TRANSFER_NOT_COMPLETED");
  await complete(trip.id, {
    version: 1,
    completedOn: daysFromToday(0),
    driverPayables: pay(trip, 0, 0),
  });
  expect(await dataOf(await reopen(2))).toMatchObject({
    status: "in_progress",
    completedOn: null,
    legs: [{ status: "completed" }, { status: "completed" }],
  });
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_booking.completed");
  expect(actions).toContain("transport_booking.reopened");
});
```

Create `api/test/transport-attachments.test.ts`:

```ts
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { db } from "../src/db/client";
import { auditEvents, transportAttachments } from "../src/db/schema";
import { storage } from "../src/storage";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { api } from "./helpers";
import { acceptedTransfer } from "./transport-fixtures";

const putSpy = spyOn(storage, "put");
const signSpy = spyOn(storage, "signedUrl");
// Spies outlive their test file, so they are put back at the end (decision log, 8 Dec).
afterAll(() => {
  putSpy.mockRestore();
  signSpy.mockRestore();
});

let staff: Staff;
let transferId = "";
beforeEach(async () => {
  putSpy.mockReset().mockResolvedValue(undefined);
  signSpy.mockReset().mockReturnValue("https://r2.example/signed");
  staff = await signInStaff();
  transferId = (await acceptedTransfer(staff)).id;
});

const receipt = () =>
  new File([new TextEncoder().encode("%PDF-1.7\n% receipt\n")], "parking receipt.pdf", {
    type: "application/pdf",
  });

function upload(file: File) {
  const form = new FormData();
  form.set("file", file);
  return api(`/api/v1/transport/bookings/${transferId}/attachments`, {
    method: "POST",
    headers: { cookie: staff.cookie },
    body: form,
  });
}

test("a receipt is stored privately, listed on the transfer and audited", async () => {
  const saved = await dataOf(await upload(receipt()), 201);
  const [row] = await db.select().from(transportAttachments);
  expect(putSpy).toHaveBeenCalledWith(
    `transport/${transferId}/${row?.id}`,
    expect.anything(),
    "application/pdf",
  );
  expect(saved.attachments).toEqual([
    {
      id: row?.id,
      fileName: "parking receipt.pdf",
      mimeType: "application/pdf",
      sizeBytes: receipt().size,
      uploadedByName: "Test admin",
      createdAt: row?.createdAt.toISOString(),
    },
  ]);
  const actions = (await db.select().from(auditEvents)).map((event) => event.action);
  expect(actions).toContain("transport_attachment.added");
});

test("a file that isn't a PDF, JPG or PNG is refused without storing", async () => {
  const res = await upload(new File(["just text"], "receipt.pdf", { type: "application/pdf" }));
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.file).toEqual(["Upload a PDF, JPG or PNG file."]);
  expect(putSpy).not.toHaveBeenCalled();
});

test("downloads are short-lived links; an archived file answers 404 and its row stays", async () => {
  const saved = await dataOf(await upload(receipt()), 201);
  const attachment = `/api/v1/transport/attachments/${saved.attachments[0].id}`;
  const link = await dataOf(await get(staff, `${attachment}/download`));
  expect(link.url).toBe("https://r2.example/signed");
  expect(signSpy.mock.calls[0]?.[1].disposition).toStartWith("attachment;");

  expect((await send(staff, "DELETE", attachment)).status).toBe(204);
  expect((await get(staff, `${attachment}/download`)).status).toBe(404);
  expect((await send(staff, "DELETE", attachment)).status).toBe(404);
  expect(await db.select().from(transportAttachments)).toHaveLength(1);
});

test("a cancelled transfer takes no files", async () => {
  await send(staff, "POST", `/api/v1/transport/bookings/${transferId}/cancel`, {
    version: 1,
    reason: "Guest ill",
  });
  expect((await upload(receipt())).status).toBe(409);
  expect(putSpy).not.toHaveBeenCalled();
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `bun run --cwd api test test/transport-completion.test.ts test/transport-attachments.test.ts test/transport-operations-access.test.ts`
Expected: FAIL with 404 for the new routes.

- [ ] **Step 4: Write the payables**

Create `api/src/transport/payables.ts`:

```ts
import { eq } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { fieldProblem } from "../bookings/queries";
import type { Tx } from "../db/client";
import { MAX_QUOTE_MINOR, transportLegs } from "../db/schema";
import { notFound, versionConflict } from "../http/errors";

type LegRow = typeof transportLegs.$inferSelect;

const AMOUNT_MESSAGE = "Enter the driver's pay, from $0.00 to $100,000.00.";

export const driverPayablesBody = z
  .array(
    z.object({
      legId: z.uuid(),
      version: z.number().int().positive(),
      // null clears it: not entered, which is not the same as 0.
      amountMinor: z
        .number({ error: AMOUNT_MESSAGE })
        .int(AMOUNT_MESSAGE)
        .min(0, AMOUNT_MESSAGE)
        .max(MAX_QUOTE_MINOR, AMOUNT_MESSAGE)
        .nullable(),
    }),
  )
  .max(2);

export const NO_DRIVER = "Assign a driver to this leg first.";

// Saves what each driver is owed. `legs` are the transfer's own legs, already locked, so a leg
// of another transfer answers 404. Returns the legs as they are afterwards.
export async function savePayables(
  tx: Tx,
  legs: LegRow[],
  payables: z.infer<typeof driverPayablesBody>,
  audit: { actorUserId: string; requestId: string },
): Promise<LegRow[]> {
  const current = new Map(legs.map((leg) => [leg.id, leg]));
  for (const { legId, version, amountMinor } of payables) {
    const leg = current.get(legId);
    if (!leg) throw notFound();
    if (leg.version !== version) throw versionConflict();
    if (leg.driverPayableMinor === amountMinor) continue;
    if (!leg.driverId) throw fieldProblem(`payable.${legId}`, NO_DRIVER);
    const [saved] = await tx
      .update(transportLegs)
      .set({ driverPayableMinor: amountMinor, version: version + 1 })
      .where(eq(transportLegs.id, legId))
      .returning();
    if (!saved) throw new Error(`Leg ${legId} disappeared while locked`);
    current.set(legId, saved);
    await writeAudit(tx, {
      ...audit,
      action: "transport_leg.payable_changed",
      entityType: "transport_leg",
      entityId: legId,
      metadata: { fromMinor: leg.driverPayableMinor, toMinor: amountMinor },
    });
  }
  return [...current.values()];
}
```

- [ ] **Step 5: Write completion and reopening**

Create `api/src/transport/completion.ts`:

```ts
import { eq } from "drizzle-orm";
import { z } from "zod";
import { writeAudit } from "../audit";
import { fieldProblem } from "../bookings/queries";
import { formatDay, todayInNassau } from "../dates";
import { db } from "../db/client";
import { transportBookings, transportLegs } from "../db/schema";
import { AppError, type FieldErrors } from "../http/errors";
import { optionalText } from "./fields";
import { driverPayablesBody, NO_DRIVER, savePayables } from "./payables";
import { lockLegs, lockTransfer, requireOpen } from "./transfers";

type LegRow = typeof transportLegs.$inferSelect;

export const completionNotes = optionalText(2000, "Keep the notes under 2,000 characters.");

export const completeBody = z.object({
  version: z.number().int().positive(),
  completedOn: z.iso.date({ error: "Pick the date the trip was completed." }),
  driverPayables: driverPayablesBody,
  completionNotes,
});

// From the last leg's day to today. Cancelled legs don't count.
export function checkCompletedOn(completedOn: string, legs: LegRow[]) {
  if (completedOn > todayInNassau()) {
    throw fieldProblem("completedOn", "The completed date can't be in the future.");
  }
  const lastDay = legs
    .filter((leg) => leg.status !== "cancelled")
    .map((leg) => leg.serviceDate)
    .sort()
    .at(-1);
  if (lastDay && completedOn < lastDay) {
    throw fieldProblem(
      "completedOn",
      `The last leg is on ${formatDay(lastDay)}. Pick that day or a later one.`,
    );
  }
}

// Every ride that happened needs a driver and what that driver is owed, even if it's 0.
function checkLegsReady(legs: LegRow[]) {
  const problems: FieldErrors = {};
  for (const leg of legs) {
    if (leg.status === "cancelled") continue;
    if (!leg.driverId) problems[`payable.${leg.id}`] = [NO_DRIVER];
    else if (leg.driverPayableMinor === null) {
      problems[`payable.${leg.id}`] = ["Enter what the driver is owed, even if it's 0.00."];
    }
  }
  if (Object.keys(problems).length > 0) {
    throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", problems);
  }
}

type Audit = { actorUserId: string; requestId: string };

// "Mark completed" saves A35's form and closes the trip in one transaction.
export async function completeTransfer(
  id: string,
  body: z.infer<typeof completeBody>,
  audit: Audit,
) {
  await db.transaction(async (tx) => {
    const transfer = await lockTransfer(tx, id, body.version);
    requireOpen(transfer);
    const locked = await lockLegs(tx, transfer.quoteId);
    const legs = await savePayables(tx, locked, body.driverPayables, audit);
    checkLegsReady(legs);
    checkCompletedOn(body.completedOn, legs);
    for (const leg of legs) {
      if (leg.status !== "assigned") continue;
      await tx
        .update(transportLegs)
        .set({ status: "completed", version: leg.version + 1 })
        .where(eq(transportLegs.id, leg.id));
    }
    await tx
      .update(transportBookings)
      .set({
        status: "completed",
        completedOn: body.completedOn,
        completionNotes: body.completionNotes,
        version: body.version + 1,
      })
      .where(eq(transportBookings.id, id));
    await writeAudit(tx, {
      ...audit,
      action: "transport_booking.completed",
      entityType: "transport_booking",
      entityId: id,
      metadata: { completedOn: body.completedOn },
    });
  });
}

// Undoes "Mark completed". The rides happened, so their legs stay done.
export async function reopenTransfer(id: string, version: number, audit: Audit) {
  await db.transaction(async (tx) => {
    const transfer = await lockTransfer(tx, id, version);
    if (transfer.status !== "completed") {
      throw new AppError(409, "TRANSFER_NOT_COMPLETED", "This trip isn't completed.");
    }
    await tx
      .update(transportBookings)
      .set({ status: "in_progress", completedOn: null, version: version + 1 })
      .where(eq(transportBookings.id, id));
    await writeAudit(tx, {
      ...audit,
      action: "transport_booking.reopened",
      entityType: "transport_booking",
      entityId: id,
      metadata: { completedOn: transfer.completedOn },
    });
  });
}
```

- [ ] **Step 6: Write the expenses**

Create `api/src/transport/expenses.ts`:

```ts
import { and, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import {
  MAX_QUOTE_MINOR,
  transportBookings,
  transportExpenseCategory,
  transportExpenses,
  transportQuotes,
} from "../db/schema";
import { notFound } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { optionalText } from "./fields";
import { lockTransfer, requireNotCancelled } from "./transfers";

export const expenseBody = z.object({
  // The transfer's version. Adding an expense raises it, so a double submit is a 409.
  version: z.number().int().positive(),
  category: z.enum(transportExpenseCategory.enumValues, { error: "Choose a category." }),
  amountMinor: z
    .number({ error: "Enter the amount." })
    .int("Enter the amount in dollars and cents.")
    .min(1, "Enter an amount of at least $0.01.")
    .max(MAX_QUOTE_MINOR, "Keep the amount at $100,000.00 or less."),
  note: optionalText(500, "Keep the note under 500 characters."),
});

const raiseVersion = { version: sql`${transportBookings.version} + 1` };

export async function addExpense(
  transferId: string,
  { version, ...expense }: z.infer<typeof expenseBody>,
  actorId: string,
  requestId: string,
) {
  await db.transaction(async (tx) => {
    const transfer = await lockTransfer(tx, transferId, version);
    requireNotCancelled(transfer);
    // Costs are in the currency the guest was charged.
    const [quote] = await tx
      .select({ currency: transportQuotes.currency })
      .from(transportQuotes)
      .where(eq(transportQuotes.id, transfer.quoteId));
    if (!quote) throw new Error(`Transfer ${transferId} has no quote`);
    const [created] = await tx
      .insert(transportExpenses)
      .values({
        ...expense,
        transportBookingId: transferId,
        currency: quote.currency,
        createdBy: actorId,
      })
      .returning({ id: transportExpenses.id });
    if (!created) throw new Error("Transport expense insert returned no row");
    await tx
      .update(transportBookings)
      .set(raiseVersion)
      .where(eq(transportBookings.id, transferId));
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "transport_expense.added",
      entityType: "transport_expense",
      entityId: created.id,
      metadata: {
        transportBookingId: transferId,
        category: expense.category,
        amountMinor: expense.amountMinor,
      },
      requestId,
    });
  });
}

export const transportExpenseRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const current = and(eq(transportExpenses.id, id), isNull(transportExpenses.removedAt));
      const [found] = await tx.select().from(transportExpenses).where(current);
      if (!found) throw notFound();
      requireNotCancelled(await lockTransfer(tx, found.transportBookingId));
      // Hidden, not deleted: an expense is a financial record.
      const [removed] = await tx
        .update(transportExpenses)
        .set({
          removedAt: new Date(),
          removedBy: actor.id,
          version: sql`${transportExpenses.version} + 1`,
        })
        .where(current)
        .returning({ id: transportExpenses.id });
      // Someone else removed it while this request waited for the lock.
      if (!removed) throw notFound();
      await tx
        .update(transportBookings)
        .set(raiseVersion)
        .where(eq(transportBookings.id, found.transportBookingId));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_expense.removed",
        entityType: "transport_expense",
        entityId: id,
        metadata: {
          transportBookingId: found.transportBookingId,
          category: found.category,
          amountMinor: found.amountMinor,
        },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [ ] **Step 7: Write the attachments**

Create `api/src/transport/attachments.ts`:

```ts
import { and, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import { transportAttachments, transportBookings } from "../db/schema";
import { contentDisposition, readUpload, uploadedFile } from "../files";
import { notFound } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { DOWNLOAD_LINK_SECONDS, storage } from "../storage";
import { lockTransfer, requireNotCancelled } from "./transfers";

export const attachmentBody = z.object({ file: uploadedFile });

// Always staff only: these are receipts and notes about what a trip cost.
export async function addAttachment(
  transferId: string,
  file: File,
  actorId: string,
  requestId: string,
) {
  const { bytes, ...stored } = await readUpload(file);
  // Checked before storing too, so a cancelled or unknown transfer never gets a file in R2.
  const [transfer] = await db
    .select()
    .from(transportBookings)
    .where(eq(transportBookings.id, transferId));
  if (!transfer) throw notFound();
  requireNotCancelled(transfer);

  const id = crypto.randomUUID();
  const objectKey = `transport/${transferId}/${id}`;
  await storage.put(objectKey, bytes, stored.mimeType);
  // ponytail: a failed insert leaves an unreachable file in R2, as in bookings/documents.ts. Add
  // a cleanup job if that ever shows up.
  await db.transaction(async (tx) => {
    requireNotCancelled(await lockTransfer(tx, transferId));
    await tx
      .insert(transportAttachments)
      .values({ id, transportBookingId: transferId, ...stored, objectKey, uploadedBy: actorId });
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "transport_attachment.added",
      entityType: "transport_attachment",
      entityId: id,
      metadata: { transportBookingId: transferId },
      requestId,
    });
  });
}

const current = (id: string) =>
  and(eq(transportAttachments.id, id), isNull(transportAttachments.archivedAt));

// Archived files answer 404: to staff they no longer exist.
async function findAttachment(id: string) {
  const [row] = await db.select().from(transportAttachments).where(current(id));
  if (!row) throw notFound();
  return row;
}

export const transportAttachmentRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/:id/download", async (c) => {
    const id = parseId(c.req.param("id"));
    const attachment = await findAttachment(id);
    const url = storage.signedUrl(attachment.objectKey, {
      type: attachment.mimeType,
      disposition: contentDisposition("attachment", attachment.fileName),
    });
    await writeAudit(db, {
      actorUserId: c.get("user").id,
      action: "transport_attachment.link_created",
      entityType: "transport_attachment",
      entityId: id,
      metadata: { transportBookingId: attachment.transportBookingId },
      requestId: c.get("requestId"),
    });
    const expiresAt = new Date(Date.now() + DOWNLOAD_LINK_SECONDS * 1000).toISOString();
    return c.json({ data: { url, expiresAt } });
  })
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    const { transportBookingId } = await findAttachment(id);
    await db.transaction(async (tx) => {
      requireNotCancelled(await lockTransfer(tx, transportBookingId));
      const [archived] = await tx
        .update(transportAttachments)
        .set({
          archivedAt: new Date(),
          archivedBy: actor.id,
          version: sql`${transportAttachments.version} + 1`,
        })
        .where(current(id))
        .returning({ id: transportAttachments.id });
      if (!archived) throw notFound();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_attachment.archived",
        entityType: "transport_attachment",
        entityId: id,
        metadata: { transportBookingId },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [ ] **Step 8: Wire the routes**

In `api/src/transport/booking-routes.ts`, add these imports:

```ts
import { uploadLimit } from "../files";
import { addAttachment, attachmentBody } from "./attachments";
import {
  checkCompletedOn,
  completeBody,
  completeTransfer,
  completionNotes,
  reopenTransfer,
} from "./completion";
import { addExpense, expenseBody } from "./expenses";
import { driverPayablesBody, savePayables } from "./payables";
```

Add three fields to `patchBody`:

```ts
  driverPayables: driverPayablesBody.optional(),
  completionNotes,
  completedOn: z.iso.date({ error: "Pick the date the trip was completed." }).optional(),
```

In the `PATCH` handler, read `const { version, status, bookingId, driverPayables, ...completion } = c.req.valid("json");`. After the `bookingId` block and before the final update, add:

```ts
      if (driverPayables || completion.completedOn) {
        const legs = await lockLegs(tx, transfer.quoteId);
        if (completion.completedOn) {
          if (transfer.status !== "completed") {
            throw fieldProblem("completedOn", "Mark the trip completed to set this date.");
          }
          checkCompletedOn(completion.completedOn, legs);
        }
        if (driverPayables) {
          await savePayables(tx, legs, driverPayables, {
            actorUserId: audit.actorUserId,
            requestId: audit.requestId,
          });
        }
      }
      const changedFields = Object.entries(completion)
        .filter(([, value]) => value !== undefined)
        .map(([field]) => field);
      if (changedFields.length > 0) {
        await writeAudit(tx, {
          ...audit,
          action: "transport_booking.updated",
          metadata: { fields: changedFields },
        });
      }
```

and change the update to `.set({ status, bookingId, ...completion, version: version + 1 })`.

Chain the new routes after `cancel`:

```ts
  .post("/:id/complete", validate("json", completeBody), async (c) => {
    const id = parseId(c.req.param("id"));
    await completeTransfer(id, c.req.valid("json"), {
      actorUserId: c.get("user").id,
      requestId: c.get("requestId"),
    });
    return c.json({ data: await transferDetail(id) });
  })
  .post("/:id/reopen", validate("json", z.object({ version })), async (c) => {
    const id = parseId(c.req.param("id"));
    await reopenTransfer(id, c.req.valid("json").version, {
      actorUserId: c.get("user").id,
      requestId: c.get("requestId"),
    });
    return c.json({ data: await transferDetail(id) });
  })
  .post("/:id/expenses", validate("json", expenseBody), async (c) => {
    const id = parseId(c.req.param("id"));
    await addExpense(id, c.req.valid("json"), c.get("user").id, c.get("requestId"));
    return c.json({ data: await transferDetail(id) }, 201);
  })
  .post("/:id/attachments", uploadLimit, validate("form", attachmentBody), async (c) => {
    const id = parseId(c.req.param("id"));
    await addAttachment(id, c.req.valid("form").file, c.get("user").id, c.get("requestId"));
    return c.json({ data: await transferDetail(id) }, 201);
  });
```

In `api/src/app.ts`:

```ts
  .route("/api/v1/transport/expenses", transportExpenseRoutes)
  .route("/api/v1/transport/attachments", transportAttachmentRoutes)
```

- [ ] **Step 9: Run the tests**

Run: `bun run --cwd api test && bun run --cwd api typecheck && bun run lint`
Expected: the whole API suite PASSES.

- [ ] **Step 10: Commit**

```bash
git add api/src api/test
git commit -m "feat(api): driver pay, expenses, attachments and trip completion

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Dashboard summary API (for A28)

**Files:**
- Create: `api/src/transport/summary.ts`, `api/src/transport/summary-routes.ts`
- Modify: `api/src/dates.ts`, `api/src/app.ts`, `api/test/transport-operations-access.test.ts`
- Test: `api/test/transport-summary.test.ts`

**Interfaces:**
- Consumes: `displayStatusSql` (Task 2), `dayLegs(date)` (Task 4).
- Produces: `weekStart(date)` (that week's Monday) in `dates.ts`, and `GET /api/v1/transport/summary` answering:

```ts
{
  currency: "USD",
  hasAnyRequests: boolean,
  requests: { open: number, newToday: number, quoted: number },
  awaitingPayment: { count: number, next: { transportBookingId, guestName, date } | null },
  upcomingLegs: { count: number, withoutDriver: number, firstWithoutDriverOn: string | null },
  lastMonth: { month: "2026-11", trips, chargeMinor, profitMinor, missingPay, firstMissingId: string | null },
  funnel: { requests, quoted, accepted, completed },
  pickups: number[][],  // 7 weekdays from Monday × 7 slots: 5–8, 8–11, 11–14, 14–17, 17–20, 20–23, 23–5
  weeks: [{ weekStart, chargeMinor, driverPayableMinor, expensesMinor, profitMinor }],  // 8, oldest first
  nextDay: { date, legs } | null,  // legs as dayLegs() returns them, unfinished only
}
```

- [ ] **Step 1: Write the failing tests**

Add `["GET", "/api/v1/transport/summary"],` to the access list.

Create `api/test/transport-summary.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { addDays, todayInNassau, weekStart } from "../src/dates";
import { db } from "../src/db/client";
import { transportExpenses, transportLegs, transportRequests } from "../src/db/schema";
import { dataOf, get, type Staff, send, signInStaff } from "./commission-fixtures";
import { daysFromToday, submitRequest } from "./helpers";
import { acceptedTransfer, addDriver, giveLeg, legRows, moveLeg, sentQuote } from "./transport-fixtures";

let staff: Staff;
beforeEach(async () => {
  staff = await signInStaff();
});

const summary = async () => dataOf(await get(staff, "/api/v1/transport/summary"));
const today = todayInNassau();

// A one-way transfer whose ride is on this day.
async function rideOn(
  serviceDate: string,
  options: { chargeMinor?: number; pickupTime?: string; guestName?: string } = {},
) {
  const transfer = await acceptedTransfer(staff, {
    transferType: "arrival",
    chargeMinor: options.chargeMinor,
    guestName: options.guestName,
  });
  const [leg] = await legRows(transfer.quoteId);
  if (!leg) throw new Error("the transfer has no leg");
  await moveLeg(leg.id, { serviceDate, pickupTime: options.pickupTime ?? "14:10" });
  return { ...transfer, legId: leg.id };
}

const addCost = (transportBookingId: string, amountMinor: number, removedAt: Date | null = null) =>
  db.insert(transportExpenses).values({
    transportBookingId,
    category: "fuel",
    amountMinor,
    currency: "USD",
    createdBy: staff.id,
    removedAt,
  });

const cancelTransfer = (id: string) =>
  send(staff, "POST", `/api/v1/transport/bookings/${id}/cancel`, { version: 1, reason: "Ill" });

test("weeks start on Monday", () => {
  expect(weekStart("2026-12-14")).toBe("2026-12-14"); // a Monday
  expect(weekStart("2026-12-20")).toBe("2026-12-14"); // the Sunday after
  expect(weekStart("2027-01-01")).toBe("2026-12-28"); // a Friday, across the year
});

test("with nothing recorded every figure is zero and the screen can say so", async () => {
  expect(await summary()).toMatchObject({
    hasAnyRequests: false,
    requests: { open: 0, newToday: 0, quoted: 0 },
    awaitingPayment: { count: 0, next: null },
    upcomingLegs: { count: 0, withoutDriver: 0, firstWithoutDriverOn: null },
    lastMonth: { trips: 0, chargeMinor: 0, profitMinor: 0, missingPay: 0, firstMissingId: null },
    funnel: { requests: 0, quoted: 0, accepted: 0, completed: 0 },
    nextDay: null,
  });
});

test("open requests count new and quoted ones that haven't expired", async () => {
  await submitRequest();
  const old = await submitRequest();
  await db
    .update(transportRequests)
    .set({ createdAt: new Date(Date.now() - 3 * 86_400_000) })
    .where(eq(transportRequests.id, old));
  await sentQuote(staff);
  await acceptedTransfer(staff);
  expect((await summary()).requests).toEqual({ open: 3, newToday: 1, quoted: 1 });
});

test("awaiting payment counts open transfers and names the next one", async () => {
  await rideOn(daysFromToday(8), { guestName: "Later Guest" });
  const next = await rideOn(daysFromToday(3), { guestName: "Sophie Laurent" });
  // Past and still open: counted, but not the next one.
  await rideOn(daysFromToday(-2), { guestName: "Past Guest" });
  const cancelled = await rideOn(daysFromToday(1), { guestName: "Cancelled Guest" });
  await cancelTransfer(cancelled.id);
  expect((await summary()).awaitingPayment).toEqual({
    count: 3,
    next: {
      transportBookingId: next.id,
      guestName: "Sophie Laurent",
      date: daysFromToday(3),
    },
  });
});

test("upcoming legs run from today through 20 days ahead", async () => {
  const dion = await addDriver(staff);
  const first = await rideOn(today);
  await giveLeg(first.legId, dion.id);
  await rideOn(daysFromToday(20));
  await rideOn(daysFromToday(21));
  await rideOn(daysFromToday(-1));
  const done = await rideOn(today);
  await giveLeg(done.legId, dion.id, { status: "completed" });
  expect((await summary()).upcomingLegs).toEqual({
    count: 2,
    withoutDriver: 1,
    firstWithoutDriverOn: daysFromToday(20),
  });
});

test("the funnel counts the last 90 days' requests by how far they got", async () => {
  await submitRequest();
  await sentQuote(staff);
  await acceptedTransfer(staff);
  const done = await rideOn(daysFromToday(-1));
  const dion = await addDriver(staff);
  await giveLeg(done.legId, dion.id, { driverPayableMinor: 0 });
  const completed = await send(staff, "POST", `/api/v1/transport/bookings/${done.id}/complete`, {
    version: 1,
    completedOn: today,
    driverPayables: [],
  });
  expect(completed.status).toBe(200);
  // A cancelled transfer was still accepted.
  await cancelTransfer((await acceptedTransfer(staff)).id);
  const old = await submitRequest();
  await db
    .update(transportRequests)
    .set({ createdAt: new Date(Date.now() - 91 * 86_400_000) })
    .where(eq(transportRequests.id, old));
  expect((await summary()).funnel).toEqual({
    requests: 5,
    quoted: 4,
    accepted: 3,
    completed: 1,
  });
});

test("pickups fall in their weekday and slot, and a late-night one isn't lost", async () => {
  // The Monday of last week is always in the past and inside 90 days.
  const monday = addDays(weekStart(today), -7);
  await rideOn(monday, { pickupTime: "05:00" });
  await rideOn(monday, { pickupTime: "07:59" });
  await rideOn(monday, { pickupTime: "08:00" });
  await rideOn(addDays(monday, 5), { pickupTime: "13:59" });
  await rideOn(addDays(monday, 6), { pickupTime: "23:00" });
  await rideOn(addDays(monday, 6), { pickupTime: "04:30" });
  const cancelled = await rideOn(monday, { pickupTime: "05:30" });
  await cancelTransfer(cancelled.id);
  const { pickups } = await summary();
  expect(pickups).toHaveLength(7);
  expect(pickups[0]).toEqual([2, 1, 0, 0, 0, 0, 0]);
  expect(pickups[5]).toEqual([0, 0, 1, 0, 0, 0, 0]);
  expect(pickups[6]).toEqual([0, 0, 0, 0, 0, 0, 2]);
});

test("weekly revenue splits each charge into driver pay, expenses and profit", async () => {
  const thisWeek = weekStart(today);
  const dion = await addDriver(staff);
  const lastWeek = addDays(thisWeek, -7);
  const paid = await rideOn(lastWeek, { chargeMinor: 14000 });
  await giveLeg(paid.legId, dion.id, { driverPayableMinor: 7000 });
  await addCost(paid.id, 1700);
  await addCost(paid.id, 9900, new Date()); // removed
  // A loss: the costs are more than the charge.
  const loss = await rideOn(addDays(lastWeek, -1), { chargeMinor: 5000 });
  await giveLeg(loss.legId, dion.id, { driverPayableMinor: 6000 });
  // Outside the eight weeks, in the future, and cancelled.
  await rideOn(addDays(thisWeek, -50));
  await rideOn(addDays(today, 1));
  await cancelTransfer((await rideOn(lastWeek)).id);

  const { weeks } = await summary();
  expect(weeks).toHaveLength(8);
  expect(weeks[0].weekStart).toBe(addDays(thisWeek, -49));
  expect(weeks[7]).toMatchObject({ weekStart: thisWeek, chargeMinor: 0 });
  expect(weeks[6]).toEqual({
    weekStart: lastWeek,
    chargeMinor: 14000,
    driverPayableMinor: 7000,
    expensesMinor: 1700,
    profitMinor: 5300,
  });
  expect(weeks[5]).toMatchObject({ chargeMinor: 5000, profitMinor: -1000 });
  for (const week of weeks) {
    expect(week.driverPayableMinor + week.expensesMinor + week.profitMinor).toBe(week.chargeMinor);
  }
});

test("a round trip counts once, on its first leg that isn't cancelled", async () => {
  const monday = addDays(weekStart(today), -14);
  const { quoteId } = await acceptedTransfer(staff, { chargeMinor: 14000 });
  const [arrival, back] = await legRows(quoteId);
  await moveLeg(arrival?.id ?? "", { serviceDate: monday });
  await moveLeg(back?.id ?? "", { serviceDate: addDays(monday, 7) });
  expect((await summary()).weeks.map((week: { chargeMinor: number }) => week.chargeMinor)).toEqual([
    0, 0, 0, 0, 0, 14000, 0, 0,
  ]);
  await db
    .update(transportLegs)
    .set({ status: "cancelled" })
    .where(eq(transportLegs.id, arrival?.id ?? ""));
  expect((await summary()).weeks.map((week: { chargeMinor: number }) => week.chargeMinor)).toEqual([
    0, 0, 0, 0, 0, 0, 14000, 0,
  ]);
});

test("last month's profit covers that month only and reports missing driver pay", async () => {
  const thisMonth = `${today.slice(0, 7)}-01`;
  const lastDay = addDays(thisMonth, -1);
  const firstDay = `${lastDay.slice(0, 7)}-01`;
  const dion = await addDriver(staff);
  const paid = await rideOn(firstDay, { chargeMinor: 14000 });
  await giveLeg(paid.legId, dion.id, { driverPayableMinor: 8700 });
  const unpaid = await rideOn(lastDay, { chargeMinor: 6000 });
  await rideOn(addDays(firstDay, -1), { chargeMinor: 99900 });
  await rideOn(thisMonth, { chargeMinor: 99900 });
  expect((await summary()).lastMonth).toEqual({
    month: lastDay.slice(0, 7),
    trips: 2,
    chargeMinor: 20000,
    profitMinor: 11300,
    missingPay: 1,
    firstMissingId: unpaid.id,
  });
});

test("the next day with rides lists only its unfinished ones", async () => {
  const dion = await addDriver(staff);
  const done = await rideOn(today);
  await giveLeg(done.legId, dion.id, { status: "completed" });
  const second = await rideOn(daysFromToday(2), { pickupTime: "14:10" });
  const first = await rideOn(daysFromToday(2), { pickupTime: "07:15" });
  await rideOn(daysFromToday(3));
  const { nextDay } = await summary();
  expect(nextDay.date).toBe(daysFromToday(2));
  expect(nextDay.legs.map((leg: { id: string }) => leg.id)).toEqual([first.legId, second.legId]);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd api test test/transport-summary.test.ts`
Expected: FAIL, `weekStart` isn't exported by `../src/dates`.

- [ ] **Step 3: Add `weekStart`**

In `api/src/dates.ts`, after `daysBetween`:

```ts
// The Monday of a date's week. getUTCDay() counts from Sunday, so Monday is 1.
export const weekStart = (date: string) => addDays(date, -((utcDay(date).getUTCDay() + 6) % 7));
```

- [ ] **Step 4: Write the summary**

Create `api/src/transport/summary.ts`:

```ts
import { and, asc, between, count, eq, gte, inArray, isNull, ne, sql } from "drizzle-orm";
import { addDays, todayInNassau, weekStart } from "../dates";
import { db } from "../db/client";
import {
  transportBookings,
  transportExpenses,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../db/schema";
import { dayLegs } from "./leg-queries";
import { displayStatusSql } from "./queries";

const LOOKBACK_DAYS = 90;
const UPCOMING_DAYS = 21;
const WEEKS = 8;

const requestDay = sql`(${transportRequests.createdAt} AT TIME ZONE 'America/Nassau')::date`;
const isOpenTransfer = inArray(transportBookings.status, ["scheduled", "in_progress"]);
const isOpenLeg = inArray(transportLegs.status, ["pending", "assigned"]);
const countWhen = (condition: ReturnType<typeof sql>) =>
  sql<number>`count(*) FILTER (WHERE ${condition})`.mapWith(Number);

// The day a transfer counts on: its first leg that isn't cancelled (spec, "Dashboard figures").
// Driver pay adds up every leg, because a cancelled ride may still be owed something.
const tripLegs = db
  .select({
    quoteId: transportLegs.quoteId,
    firstOn:
      sql<string>`(min(${transportLegs.serviceDate}) FILTER (WHERE ${transportLegs.status} <> 'cancelled'))::text`.as(
        "first_on",
      ),
    payable: sql<string>`coalesce(sum(${transportLegs.driverPayableMinor}), 0)`.as("payable"),
    missing:
      sql<string>`count(*) FILTER (WHERE ${transportLegs.status} <> 'cancelled' AND ${transportLegs.driverPayableMinor} IS NULL)`.as(
        "missing",
      ),
  })
  .from(transportLegs)
  .groupBy(transportLegs.quoteId)
  .as("trip_legs");

const tripExpenses = db
  .select({
    transportBookingId: transportExpenses.transportBookingId,
    total: sql<string>`sum(${transportExpenses.amountMinor})`.as("total"),
  })
  .from(transportExpenses)
  .where(isNull(transportExpenses.removedAt))
  .groupBy(transportExpenses.transportBookingId)
  .as("trip_expenses");

// Transfers that weren't cancelled and count on a day in this range, oldest first.
// ponytail: added up in JavaScript, about two months of trips at most. Move the sums into SQL if
// Ka'Mello ever runs thousands of trips a month.
async function tripsBetween(from: string, to: string) {
  const rows = await db
    .select({
      id: transportBookings.id,
      firstOn: tripLegs.firstOn,
      chargeMinor: transportQuotes.chargeMinor,
      driverPayableMinor: sql<number>`${tripLegs.payable}`.mapWith(Number),
      expensesMinor: sql<number>`coalesce(${tripExpenses.total}, 0)`.mapWith(Number),
      missing: sql<number>`${tripLegs.missing}`.mapWith(Number),
    })
    .from(transportBookings)
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportBookings.quoteId))
    .innerJoin(tripLegs, eq(tripLegs.quoteId, transportBookings.quoteId))
    .leftJoin(tripExpenses, eq(tripExpenses.transportBookingId, transportBookings.id))
    .where(and(ne(transportBookings.status, "cancelled"), between(tripLegs.firstOn, from, to)))
    .orderBy(asc(tripLegs.firstOn), asc(transportBookings.id));
  return rows.map((row) => ({
    ...row,
    profitMinor: row.chargeMinor - row.driverPayableMinor - row.expensesMinor,
  }));
}

type Trip = Awaited<ReturnType<typeof tripsBetween>>[number];

const total = (trips: Trip[], amount: (trip: Trip) => number) =>
  trips.reduce((sum, trip) => sum + amount(trip), 0);

function weeklyFigures(trips: Trip[], firstWeek: string) {
  return Array.from({ length: WEEKS }, (_, index) => {
    const start = addDays(firstWeek, index * 7);
    const week = trips.filter((trip) => weekStart(trip.firstOn) === start);
    return {
      weekStart: start,
      chargeMinor: total(week, (trip) => trip.chargeMinor),
      driverPayableMinor: total(week, (trip) => trip.driverPayableMinor),
      expensesMinor: total(week, (trip) => trip.expensesMinor),
      profitMinor: total(week, (trip) => trip.profitMinor),
    };
  });
}

function monthFigures(trips: Trip[], month: string) {
  const inMonth = trips.filter((trip) => trip.firstOn.startsWith(month));
  const missing = inMonth.filter((trip) => trip.missing > 0);
  return {
    month,
    trips: inMonth.length,
    chargeMinor: total(inMonth, (trip) => trip.chargeMinor),
    profitMinor: total(inMonth, (trip) => trip.profitMinor),
    missingPay: missing.length,
    firstMissingId: missing[0]?.id ?? null,
  };
}

async function requestFigures(today: string) {
  const recent = sql`${requestDay} >= ${addDays(today, 1 - LOOKBACK_DAYS)}`;
  const [row] = await db
    .select({
      total: count(),
      open: countWhen(sql`${displayStatusSql} IN ('new', 'quoted')`),
      newToday: countWhen(sql`${displayStatusSql} = 'new' AND ${requestDay} = ${today}`),
      quotedOpen: countWhen(sql`${displayStatusSql} = 'quoted'`),
      requests: countWhen(recent),
      quoted: countWhen(sql`${recent} AND ${transportQuotes.sentAt} IS NOT NULL`),
      accepted: countWhen(sql`${recent} AND ${transportBookings.id} IS NOT NULL`),
      completed: countWhen(sql`${recent} AND ${transportBookings.status} = 'completed'`),
    })
    .from(transportRequests)
    .leftJoin(transportQuotes, eq(transportQuotes.requestId, transportRequests.id))
    .leftJoin(transportBookings, eq(transportBookings.quoteId, transportQuotes.id));
  if (!row) throw new Error("A totals query returned no row");
  return row;
}

// No payment can exist before Stage 4, so every open transfer is waiting for one.
async function awaitingPayment(today: string) {
  const rows = await db
    .select({
      transportBookingId: transportBookings.id,
      guestName: transportRequests.guestName,
      date: tripLegs.firstOn,
    })
    .from(transportBookings)
    .innerJoin(transportQuotes, eq(transportQuotes.id, transportBookings.quoteId))
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .innerJoin(tripLegs, eq(tripLegs.quoteId, transportBookings.quoteId))
    .where(isOpenTransfer)
    .orderBy(asc(tripLegs.firstOn), asc(transportBookings.id));
  return { count: rows.length, next: rows.find((row) => row.date >= today) ?? null };
}

async function upcomingLegs(today: string) {
  const [row] = await db
    .select({
      count: count(),
      withoutDriver: countWhen(sql`${transportLegs.driverId} IS NULL`),
      firstWithoutDriverOn: sql<
        string | null
      >`(min(${transportLegs.serviceDate}) FILTER (WHERE ${transportLegs.driverId} IS NULL))::text`,
    })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(
      and(
        isOpenLeg,
        between(transportLegs.serviceDate, today, addDays(today, UPCOMING_DAYS - 1)),
      ),
    );
  if (!row) throw new Error("A totals query returned no row");
  return row;
}

// Three-hour slots from 5:00, and the night from 23:00 to 5:00 last.
const slotOf = (hour: number) => (hour >= 5 && hour < 23 ? Math.floor((hour - 5) / 3) : 6);

async function pickupGrid(today: string) {
  // ISO weekday: Monday is 1.
  const weekday = sql<number>`extract(isodow from ${transportLegs.serviceDate})`.mapWith(Number);
  const hour = sql<number>`left(${transportLegs.pickupTime}, 2)::int`.mapWith(Number);
  const rows = await db
    .select({ weekday, hour, legs: count() })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(
      and(
        ne(transportLegs.status, "cancelled"),
        between(transportLegs.serviceDate, addDays(today, 1 - LOOKBACK_DAYS), today),
      ),
    )
    .groupBy(weekday, hour);
  return Array.from({ length: 7 }, (_, day) =>
    Array.from({ length: 7 }, (_, slot) =>
      rows
        .filter((row) => row.weekday === day + 1 && slotOf(row.hour) === slot)
        .reduce((sum, row) => sum + row.legs, 0),
    ),
  );
}

async function nextDay(today: string) {
  const [next] = await db
    .select({ date: transportLegs.serviceDate })
    .from(transportLegs)
    .innerJoin(transportBookings, eq(transportBookings.quoteId, transportLegs.quoteId))
    .where(and(isOpenLeg, gte(transportLegs.serviceDate, today)))
    .orderBy(asc(transportLegs.serviceDate))
    .limit(1);
  if (!next) return null;
  const legs = await dayLegs(next.date);
  return { date: next.date, legs: legs.filter((leg) => leg.status !== "completed") };
}

// Everything A28 shows (spec, "Dashboard figures").
export async function transportSummary() {
  const today = todayInNassau();
  const firstWeek = addDays(weekStart(today), -7 * (WEEKS - 1));
  const lastMonth = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
  const monthStart = `${lastMonth}-01`;
  // Far enough back for both the weeks and last month.
  const from = monthStart < firstWeek ? monthStart : firstWeek;
  const [requests, awaiting, upcoming, trips, pickups, next] = await Promise.all([
    requestFigures(today),
    awaitingPayment(today),
    upcomingLegs(today),
    tripsBetween(from, today),
    pickupGrid(today),
    nextDay(today),
  ]);
  return {
    currency: "USD",
    hasAnyRequests: requests.total > 0,
    requests: {
      open: requests.open,
      newToday: requests.newToday,
      quoted: requests.quotedOpen,
    },
    awaitingPayment: awaiting,
    upcomingLegs: upcoming,
    lastMonth: monthFigures(trips, lastMonth),
    funnel: {
      requests: requests.requests,
      quoted: requests.quoted,
      accepted: requests.accepted,
      completed: requests.completed,
    },
    pickups,
    weeks: weeklyFigures(trips, firstWeek),
    nextDay: next,
  };
}
```

Create `api/src/transport/summary-routes.ts`:

```ts
import { Hono } from "hono";
import { requireStaff } from "../auth/require-role";
import type { StaffEnv } from "../http/types";
import { transportSummary } from "./summary";

export const transportSummaryRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", async (c) => c.json({ data: await transportSummary() }));
```

Mount it in `api/src/app.ts`: `.route("/api/v1/transport/summary", transportSummaryRoutes)`.

- [ ] **Step 5: Run the whole API suite**

Run: `bun run --cwd api test && bun run --cwd api typecheck && bun run lint`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add api/src api/test
git commit -m "feat(api): transport dashboard figures

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Web groundwork: A29's new address, accepted statuses, C23 accepted

**Files:**
- Move: `web/src/routes/admin/_staff/transport/index.tsx` to `requests.tsx`
- Create: `web/src/routes/admin/_staff/transport/index.tsx` (a redirect until Task 13 puts A28 there), `web/src/components/internal-badge.tsx`
- Modify: `web/src/features/transport/labels.tsx`, `request-panel.tsx`, `quote-form.tsx`, `web/src/routes/admin/_staff/transport/$requestId/quote.tsx`, `web/src/routes/transfer/quote.tsx`, `web/src/features/commission/labels.tsx`, `web/src/features/commission/commission-panel.tsx`, `web/test/fixtures.ts`
- Test: `web/test/transport-requests.test.tsx`, `web/test/transport-quote.test.tsx`, `web/test/transfer-quote.test.tsx`

**Interfaces:**
- Produces: A29 at `/admin/transport/requests` (with `?request=<id>`); `RequestStatus` and `QuoteStatus` include the new values through the typed client; `InternalBadge` from `@/components/internal-badge`; fixture `transportRequestRecord` has `transportBookingId: null`.

- [ ] **Step 1: Change the tests first**

In `web/test/fixtures.ts`, add `transportBookingId: null,` after `quote: null,` in `transportRequestRecord`.

In `web/test/transport-requests.test.tsx`, replace every `renderApp("/admin/transport` with `renderApp("/admin/transport/requests`. Leave the sidebar assertion (`"/admin/transport"`) and the `/admin/transport/r1/quote` assertion as they are. Append:

```tsx
test("the old address goes to the requests list", async () => {
  api = fakeApi({ ...session, "GET /api/v1/transport/requests": list([]) });
  const { router } = renderApp("/admin/transport");
  await screen.findByText("No open requests");
  expect(router.state.location.pathname).toBe("/admin/transport/requests");
});

test("accepted, completed and cancelled requests say so in the list", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([
      transportRequestRecord({ id: "r1", status: "accepted" }),
      transportRequestRecord({ id: "r2", status: "completed" }),
      transportRequestRecord({ id: "r3", status: "cancelled" }),
    ]),
  });
  renderApp("/admin/transport/requests?status=all");
  expect(await screen.findByRole("cell", { name: "Accepted" })).toBeDefined();
  expect(screen.getByRole("cell", { name: "Completed" })).toBeDefined();
  expect(screen.getByRole("cell", { name: "Cancelled" })).toBeDefined();
});

test("an accepted request can't be declined or requoted", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": detail({
      status: "accepted",
      transportBookingId: "t1",
      quote: transportQuoteRecord({ status: "accepted", sentAt: "2026-12-09T15:02:00.000Z" }),
    }),
  });
  renderApp("/admin/transport/requests?request=r1");
  const panel = await screen.findByRole("dialog");
  expect((await within(panel).findAllByText("Accepted")).length).toBeGreaterThan(0);
  expect(within(panel).queryByRole("button", { name: "Decline" })).toBeNull();
  expect(within(panel).queryByRole("link", { name: "Edit quote" })).toBeNull();
});
```

In `web/test/transport-quote.test.tsx`, change `toBe("/admin/transport")` to `toBe("/admin/transport/requests")` and append:

```tsx
test("an accepted quote is read only", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({
      status: "accepted",
      transportBookingId: "t1",
      quote: transportQuoteRecord({ status: "accepted" }),
    }),
  });
  renderApp("/admin/transport/r1/quote");
  expect(
    await screen.findByText("The guest accepted this quote, so it can't be changed."),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
});
```

In `web/test/transfer-quote.test.tsx`, append:

```tsx
test("an accepted quote says so, keeps the details and can't be declined", async () => {
  api = fakeApi({ [QUOTE]: () => json({ data: guestQuote({ status: "accepted" }) }) });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "You accepted this quote" })).toBeDefined();
  expect(screen.getByText("$95.00 USD")).toBeDefined();
  expect(screen.getByText("Mar 12, 2027, pickup 11:45 AM")).toBeDefined();
  expect(screen.getByText(/Questions\? Email/)).toBeDefined();
  expect(screen.queryByRole("button", { name: "Decline" })).toBeNull();
  expect(screen.queryByText(/To accept, email/)).toBeNull();
  expect(screen.queryByText(/Valid until/)).toBeNull();
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/transport-requests.test.tsx test/transport-quote.test.tsx test/transfer-quote.test.tsx`
Expected: FAIL; `/admin/transport/requests` isn't a route.

- [ ] **Step 3: Move A29**

```bash
git mv "web/src/routes/admin/_staff/transport/index.tsx" "web/src/routes/admin/_staff/transport/requests.tsx"
```

In `requests.tsx`, change the route to `createFileRoute("/admin/_staff/transport/requests")`.

Create the new `web/src/routes/admin/_staff/transport/index.tsx`:

```tsx
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/_staff/transport/")({
  beforeLoad: () => {
    throw redirect({ to: "/admin/transport/requests" });
  },
});
```

Point the three links at the list: `backToRequest` in `quote-form.tsx`, and the `BackLink` and "Go to requests" link in `$requestId/quote.tsx`, all change `to="/admin/transport"` to `to="/admin/transport/requests"`. Run `bun run build:web` to regenerate `web/src/routeTree.gen.ts`.

- [ ] **Step 4: Add the statuses**

In `web/src/features/transport/labels.tsx`, add to `requestStatus`:

```tsx
  accepted: { label: "Accepted", variant: "success" },
  completed: { label: "Completed", variant: "success" },
  cancelled: { label: "Cancelled", variant: "outline" },
```

and to `quoteStatus`:

```tsx
  accepted: { label: "Accepted", variant: "success" },
```

In `requests.tsx`, add `"accepted", "completed", "cancelled"` to the end of `statusFilters`, and to `statusItems`:

```tsx
  { label: "Accepted", value: "accepted" },
  { label: "Completed", value: "completed" },
  { label: "Cancelled", value: "cancelled" },
```

- [ ] **Step 5: Lock accepted quotes in A30 and A31**

In `request-panel.tsx`, replace the `SheetFooter` contents' final branch. `transportBookingId` is set exactly when the quote was accepted. Task 11 adds the buttons for a sent quote and for an accepted one:

```tsx
        {request.status === "declined" ? (
          <p className="text-sm text-muted-foreground">
            Declined{request.declinedAt ? ` ${formatDateTime(request.declinedAt)}` : ""} by{" "}
            {request.declinedByName ?? "the guest"}.
          </p>
        ) : request.transportBookingId ? (
          <p className="text-sm text-muted-foreground">The guest accepted this quote.</p>
        ) : (
          <>
            <DeclineButton request={request} />
            <Link
              to="/admin/transport/$requestId/quote"
              params={{ requestId: request.id }}
              className={buttonVariants()}
            >
              {quote ? "Edit quote" : "Create quote"}
            </Link>
          </>
        )}
```

In `$requestId/quote.tsx`, replace the `if (request.status === "declined")` block with:

```tsx
  const closed =
    request.status === "declined"
      ? "This request was declined, so its quote can't be changed."
      : request.transportBookingId
        ? "The guest accepted this quote, so it can't be changed."
        : null;
  if (closed) {
    return (
      <>
        <PageHeader back={back} title="Quote" description={description} />
        <Alert>
          <InfoIcon />
          <AlertDescription>{closed}</AlertDescription>
        </Alert>
      </>
    );
  }
```

- [ ] **Step 6: Show the accepted state on C23**

In `web/src/routes/transfer/quote.tsx`, inside `QuoteDetails`, add `const accepted = quote.status === "accepted";` before the `return`. Replace the heading block with:

```tsx
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance">
          {accepted ? "You accepted this quote" : `Your transfer quote, ${quote.reference}`}
        </h1>
        <p className="text-base text-muted-foreground">
          {accepted
            ? `Transfer ${quote.reference} for ${quote.guestName}`
            : `For ${quote.guestName} · sent by Ka'Mello Escapes`}
        </p>
      </div>
```

Replace the Price card's content and footer, after the total, with:

```tsx
            {!accepted && (
              <p className="text-sm text-muted-foreground">
                Valid until {formatCalendarDate(quote.validUntil)}
              </p>
            )}
            {quote.noteToGuest && (
              <p className="text-sm whitespace-pre-line break-words">{quote.noteToGuest}</p>
            )}
            <p className="text-sm break-words">
              {accepted ? "Questions? Email" : "To accept, email"}{" "}
              <a
                href={`mailto:${quote.replyEmail}?subject=${encodeURIComponent(
                  accepted
                    ? `Transfer ${quote.reference}`
                    : `Accept transfer quote ${quote.reference}`,
                )}`}
                className="font-medium underline underline-offset-4"
              >
                {quote.replyEmail}
              </a>{" "}
              with your reference, {quote.reference}.
            </p>
          </CardContent>
          {!accepted && (
            <CardFooter>
              <DeclineQuote token={token} onChange={onChange} />
            </CardFooter>
          )}
```

`QuoteContent` already sends every status except expired and declined to `QuoteDetails`, so it needs no change.

- [ ] **Step 7: Share the Internal badge**

Create `web/src/components/internal-badge.tsx`:

```tsx
import { Badge } from "@/components/ui/badge";

// Marks figures clients must never see: costs, commission, driver pay and profit.
export function InternalBadge() {
  return <Badge variant="highlight">Internal</Badge>;
}
```

Delete `InternalBadge` from `web/src/features/commission/labels.tsx`, and import it from `@/components/internal-badge` in `commission-panel.tsx`.

- [ ] **Step 8: Run everything on the web side**

Run: `bun run --cwd web test && bun run typecheck && bun run lint`
Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add web
git commit -m "feat(web): accepted quotes on A29, A30, A31 and C23, and A29's own address

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 9: A33 Driver management

**Files:**
- Create: `web/src/features/transport/trip-queries.ts`, `web/src/features/transport/driver-dialog.tsx`, `web/src/features/transport/transport-nav.tsx`, `web/src/routes/admin/_staff/transport/drivers.tsx`
- Modify: `web/src/features/transport/labels.tsx`, `web/src/routes/admin/_staff/transport/requests.tsx`, `web/src/components/admin-shell.tsx`, `web/src/lib/format.ts`, `web/test/fixtures.ts`
- Test: `web/test/drivers.test.tsx`

**Interfaces:**
- Produces: `driverListQuery(search)`, `DriverDto`, `DriverStatus` in `trip-queries.ts`; `DriverStatusBadge`, `driverStatusLabel`; `<TransportNav />`; fixture `driverRecord`. All transport query keys start with `"transport"`, so `refreshTransport` refreshes them.

- [ ] **Step 1: Write the fixture and the failing tests**

Append to `web/test/fixtures.ts`:

```ts
// A driver as GET /api/v1/drivers lists them.
export function driverRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "dr1",
    name: "Dion Clarke",
    phone: "+1 242 555 0202",
    vehicle: "Chevrolet Suburban, 7 seats",
    plate: "NP 7710",
    status: "active",
    legsThisMonth: 11,
    nextLegOn: null,
    version: 1,
    ...overrides,
  };
}
```

Create `web/test/drivers.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { driverRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const LIST = "GET /api/v1/drivers";
const list = (rows: object[]) => () => json(listOf(rows));
const fill = (dialog: HTMLElement, label: string, value: string) =>
  fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });

test("the list shows each driver's phone, vehicle, plate, legs and status", async () => {
  api = fakeApi({
    ...session,
    [LIST]: list([
      driverRecord(),
      driverRecord({ id: "dr2", name: "Vernon Pratt", vehicle: null, plate: null, status: "inactive" }),
    ]),
  });
  renderApp("/admin/transport/drivers");
  const row = (await screen.findByText("Dion Clarke")).closest("tr") as HTMLElement;
  expect(within(row).getByText("+1 242 555 0202")).toBeDefined();
  expect(within(row).getByText("Chevrolet Suburban, 7 seats")).toBeDefined();
  expect(within(row).getByText("NP 7710")).toBeDefined();
  expect(within(row).getByRole("cell", { name: "11" })).toBeDefined();
  expect(within(row).getByText("Active")).toBeDefined();
  const other = screen.getByText("Vernon Pratt").closest("tr") as HTMLElement;
  expect(within(other).getByText("Inactive")).toBeDefined();
  expect(within(other).getByText("Not given")).toBeDefined();
});

test("adding a driver checks the required fields, then saves", async () => {
  api = fakeApi({
    ...session,
    [LIST]: list([]),
    "POST /api/v1/drivers": () => json({ data: driverRecord() }, 201),
  });
  renderApp("/admin/transport/drivers");
  await screen.findByText("No drivers yet");
  fireEvent.click(screen.getAllByRole("button", { name: "Add driver" })[0] as HTMLElement);
  const dialog = await screen.findByRole("dialog");
  // A new driver is active; there is nothing to choose.
  expect(within(dialog).queryByText("Status")).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "Add driver" }));
  expect(await within(dialog).findByText("Enter the driver's name.")).toBeDefined();
  expect(within(dialog).getByText("Enter the driver's phone number.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);

  fill(dialog, "Full name", "Dion Clarke");
  fill(dialog, "Phone", "+1 242 555 0202");
  fireEvent.click(within(dialog).getByRole("button", { name: "Add driver" }));
  expect(await screen.findByText("Dion Clarke added. You can assign them legs now.")).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    name: "Dion Clarke",
    phone: "+1 242 555 0202",
    vehicle: "",
    plate: "",
  });
});

test("editing sends the version, and the status is a choice", async () => {
  api = fakeApi({
    ...session,
    [LIST]: list([driverRecord({ version: 3 })]),
    "PATCH /api/v1/drivers/dr1": () => json({ data: driverRecord({ version: 4 }) }),
  });
  renderApp("/admin/transport/drivers");
  fireEvent.click(await screen.findByRole("button", { name: "Edit Dion Clarke" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByLabelText("Inactive"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Save driver" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    name: "Dion Clarke",
    phone: "+1 242 555 0202",
    vehicle: "Chevrolet Suburban, 7 seats",
    plate: "NP 7710",
    status: "inactive",
    version: 3,
  });
});

test("a driver with upcoming legs stays active, and the dialog says why", async () => {
  const message = "Dion Clarke has 3 upcoming legs. Give them to another driver first.";
  api = fakeApi({
    ...session,
    [LIST]: list([driverRecord({ nextLegOn: "2027-03-14" })]),
    "PATCH /api/v1/drivers/dr1": () => apiError(409, "DRIVER_HAS_LEGS", message),
  });
  renderApp("/admin/transport/drivers");
  fireEvent.click(await screen.findByRole("button", { name: "Edit Dion Clarke" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByLabelText("Inactive"));
  fireEvent.click(within(dialog).getByRole("button", { name: "Save driver" }));
  expect(await within(dialog).findByText(message)).toBeDefined();
});

test("filters that match nobody can be cleared; a failed load offers a retry", async () => {
  api = fakeApi({ ...session, [LIST]: list([]) });
  const { router } = renderApp("/admin/transport/drivers?q=zzz&status=inactive");
  fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(router.state.location.searchStr).not.toContain("zzz"));
  const first = api.requests.find((r) => r.path === "/api/v1/drivers");
  expect(first?.query.get("status")).toBe("inactive");
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [LIST]: () => apiError(400, "BAD_REQUEST", "That didn't work.") });
  renderApp("/admin/transport/drivers");
  expect(await screen.findByText("Drivers didn't load")).toBeDefined();
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/drivers.test.tsx`
Expected: FAIL; the route doesn't exist.

- [ ] **Step 3: Write the queries, labels and page links**

Create `web/src/features/transport/trip-queries.ts`:

```ts
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

// Stage 3b's queries: drivers, days, transfers and the dashboard. Every key starts with
// "transport", so refreshTransport (queries.ts) refreshes them all after a change.

export type DriverDto = InferResponseType<typeof client.drivers.$get>["data"][number];
export type DriverStatus = DriverDto["status"];

export const DRIVERS_PAGE_SIZE = 25;

export type DriverListSearch = { page: number; q?: string; status?: DriverStatus };

export const driverListQuery = (search: DriverListSearch) =>
  queryOptions({
    queryKey: ["transport", "drivers", search],
    queryFn: () =>
      readJson(
        client.drivers.$get({
          query: {
            page: String(search.page),
            limit: String(DRIVERS_PAGE_SIZE),
            q: search.q,
            status: search.status,
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });
```

In `labels.tsx`, add `import type { DriverStatus } from "./trip-queries";` and:

```tsx
export const driverStatusLabel: Record<DriverStatus, string> = {
  active: "Active",
  inactive: "Inactive",
};

export function DriverStatusBadge({ value }: { value: DriverStatus }) {
  return (
    <Badge variant={value === "active" ? "success" : "secondary"}>{driverStatusLabel[value]}</Badge>
  );
}
```

Create `web/src/features/transport/transport-nav.tsx`. Later tasks add their page as it arrives:

```tsx
import { Link } from "@tanstack/react-router";

const pages = [
  { to: "/admin/transport/requests", label: "Requests" },
  { to: "/admin/transport/drivers", label: "Drivers" },
] as const;

// Under the header of the transport pages, so staff can move between them.
export function TransportNav() {
  return (
    <nav aria-label="Transport pages" className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b">
      {pages.map((page) => (
        <Link
          key={page.to}
          to={page.to}
          activeOptions={{ exact: true, includeSearch: false }}
          className="-mb-px border-b-2 border-transparent px-3 py-2 font-medium whitespace-nowrap text-muted-foreground hover:text-foreground data-[status=active]:border-primary data-[status=active]:text-foreground"
        >
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
```

In `requests.tsx`, import it and put `<TransportNav />` right after `<PageHeader … />`.

- [ ] **Step 4: Write the dialog**

Create `web/src/features/transport/driver-dialog.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConflictNotice, plainValue } from "@/components/conflict-notice";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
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
import { ApiError, client, fieldError, readJson } from "@/lib/api";
import { type ConflictMerge, useConflictMerge } from "@/lib/conflict";
import { readText, requireValues, useFocusFirstInvalid } from "@/lib/form";
import { driverStatusLabel } from "./labels";
import { refreshTransport } from "./queries";
import type { DriverDto, DriverStatus } from "./trip-queries";

const statusOptions = [
  { value: "active", label: driverStatusLabel.active },
  { value: "inactive", label: driverStatusLabel.inactive },
] as const satisfies readonly { value: DriverStatus; label: string }[];

function readDriverFields(form: FormData) {
  const fields = {
    name: readText(form, "name"),
    phone: readText(form, "phone"),
    vehicle: readText(form, "vehicle"),
    plate: readText(form, "plate"),
  };
  requireValues(fields, {
    name: "Enter the driver's name.",
    phone: "Enter the driver's phone number.",
  });
  return fields;
}

const readStatus = (form: FormData): DriverStatus =>
  readText(form, "status") === "inactive" ? "inactive" : "active";

// A33 add and edit. Pass `driver` to edit them.
export function DriverDialog({ driver }: { driver?: DriverDto }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {driver ? (
        <DialogTrigger
          render={<Button variant="ghost" size="sm" aria-label={`Edit ${driver.name}`} />}
        >
          Edit
        </DialogTrigger>
      ) : (
        <DialogTrigger render={<Button />}>
          <PlusIcon data-icon="inline-start" />
          Add driver
        </DialogTrigger>
      )}
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-lg">
        {open &&
          (driver ? (
            <EditDriver driver={driver} onDone={() => setOpen(false)} />
          ) : (
            <DriverForm onDone={() => setOpen(false)} />
          ))}
      </DialogContent>
    </Dialog>
  );
}

// Keeps what was typed when a save loses the race, as the supplier dialog does.
function EditDriver({ driver, onDone }: { driver: DriverDto; onDone: () => void }) {
  const merge = useConflictMerge(driver);
  return <DriverForm key={driver.version} driver={driver} merge={merge} onDone={onDone} />;
}

const fieldLabels = {
  name: "Full name",
  phone: "Phone",
  vehicle: "Vehicle",
  plate: "Plate",
  status: "Status",
};

type DriverFormProps = {
  driver?: DriverDto;
  merge?: ConflictMerge<DriverDto>;
  onDone: () => void;
};

function DriverForm({ driver, merge, onDone }: DriverFormProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  const defaults = merge?.defaults ?? driver;
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const fields = readDriverFields(form);
      if (!driver) return (await readJson(client.drivers.$post({ json: fields }))).data;
      return (
        await readJson(
          client.drivers[":id"].$patch({
            param: { id: driver.id },
            json: { ...fields, status: readStatus(form), version: driver.version },
          }),
        )
      ).data;
    },
    onSuccess: async (saved) => {
      await refreshTransport(queryClient);
      toast.add({
        type: "success",
        title: driver ? "Driver saved." : `${saved.name} added. You can assign them legs now.`,
      });
      onDone();
    },
    onError: (error, form) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        merge?.keepMine({ ...readDriverFields(form), status: readStatus(form) });
      }
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (name: string) => fieldError(mutation.error, name);

  return (
    <form
      ref={formRef}
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <DialogHeader className="p-6 pr-14">
        <DialogTitle>{driver ? `Edit ${driver.name}` : "Add a driver"}</DialogTitle>
        <DialogDescription>
          Drivers are internal records for assigning legs. They don't get a login.
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-6">
        {driver && merge?.changes && (
          <ConflictNotice
            changes={merge.changes}
            theirs={driver}
            labels={fieldLabels}
            format={(field, value) =>
              field === "status" && (value === "active" || value === "inactive")
                ? driverStatusLabel[value]
                : plainValue(value)
            }
          />
        )}
        <FormAlert
          error={mutation.error}
          conflict={{ subject: "driver", onReload: () => refreshTransport(queryClient) }}
        />
        <Field data-invalid={Boolean(error("name"))}>
          <FieldLabel htmlFor="driver-name">Full name</FieldLabel>
          <Input
            id="driver-name"
            name="name"
            autoComplete="off"
            maxLength={200}
            defaultValue={defaults?.name}
            aria-invalid={Boolean(error("name"))}
          />
          <FieldError>{error("name")}</FieldError>
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={Boolean(error("phone"))}>
            <FieldLabel htmlFor="driver-phone">Phone</FieldLabel>
            <Input
              id="driver-phone"
              name="phone"
              type="tel"
              autoComplete="off"
              maxLength={40}
              defaultValue={defaults?.phone}
              aria-invalid={Boolean(error("phone"))}
            />
            {error("phone") ? (
              <FieldError>{error("phone")}</FieldError>
            ) : (
              <FieldDescription>Include the country code.</FieldDescription>
            )}
          </Field>
          <Field data-invalid={Boolean(error("plate"))}>
            <FieldLabel htmlFor="driver-plate">Plate</FieldLabel>
            <Input
              id="driver-plate"
              name="plate"
              autoComplete="off"
              maxLength={20}
              defaultValue={defaults?.plate ?? ""}
              aria-invalid={Boolean(error("plate"))}
            />
            {error("plate") ? (
              <FieldError>{error("plate")}</FieldError>
            ) : (
              <FieldDescription>Optional.</FieldDescription>
            )}
          </Field>
        </div>
        <Field data-invalid={Boolean(error("vehicle"))}>
          <FieldLabel htmlFor="driver-vehicle">Vehicle</FieldLabel>
          <Input
            id="driver-vehicle"
            name="vehicle"
            autoComplete="off"
            maxLength={200}
            defaultValue={defaults?.vehicle ?? ""}
            aria-invalid={Boolean(error("vehicle"))}
          />
          {error("vehicle") ? (
            <FieldError>{error("vehicle")}</FieldError>
          ) : (
            <FieldDescription>Optional. Make, model and seats.</FieldDescription>
          )}
        </Field>
        {driver && (
          <div className="flex flex-col gap-2">
            <RadioChoices
              legend="Status"
              name="status"
              options={statusOptions}
              defaultValue={defaults?.status}
              error={error("status")}
            />
            <p className="text-sm text-muted-foreground">
              Inactive drivers can't be assigned new legs.
            </p>
          </div>
        )}
      </div>
      <DialogFooter className="border-t px-6 py-4">
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {driver ? "Save driver" : "Add driver"}
        </Button>
      </DialogFooter>
    </form>
  );
}
```

`FormAlert` already shows the `DRIVER_HAS_LEGS` message, because that error has no field errors.

- [ ] **Step 5: Write the page**

Create `web/src/routes/admin/_staff/transport/drivers.tsx`:

```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { CarIcon, SearchXIcon } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { DriverDialog } from "@/features/transport/driver-dialog";
import { DriverStatusBadge, driverStatusLabel } from "@/features/transport/labels";
import { TransportNav } from "@/features/transport/transport-nav";
import {
  DRIVERS_PAGE_SIZE,
  type DriverDto,
  type DriverListSearch,
  driverListQuery,
} from "@/features/transport/trip-queries";
import { isGone } from "@/lib/api";
import { initials } from "@/lib/format";

const statuses = ["active", "inactive"] as const;

// A33 Driver management (design p.43).
export const Route = createFileRoute("/admin/_staff/transport/drivers")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statuses).optional().catch(undefined),
  }),
  component: DriversPage,
});

const statusItems = [
  { label: "All statuses", value: null },
  ...statuses.map((value) => ({ label: driverStatusLabel[value], value })),
];

function DriversPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const drivers = useQuery(driverListQuery(search));
  const setSearch = (next: Partial<DriverListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });

  return (
    <>
      <PageHeader
        title="Drivers"
        description="Internal records for assigning legs. Drivers don't log in."
        actions={<DriverDialog />}
      />
      <TransportNav />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search drivers by name, phone or plate"
            placeholder="Search drivers"
          />
          <Select
            items={statusItems}
            value={search.status ?? null}
            onValueChange={(value) => setSearch({ status: statuses.find((s) => s === value) })}
          >
            <SelectTrigger aria-label="Status" className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {statusItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
        <DriversArea
          query={drivers}
          filtered={Boolean(search.q || search.status)}
          onClearFilters={() => setSearch({ q: undefined, status: undefined })}
        />
        {drivers.data && drivers.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={DRIVERS_PAGE_SIZE}
            total={drivers.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

type DriversAreaProps = {
  query: UseQueryResult<{ data: DriverDto[] }>;
  filtered: boolean;
  onClearFilters: () => void;
};

function DriversArea({ query, filtered, onClearFilters }: DriversAreaProps) {
  if (query.isPending) return <DriversTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState error={query.error} title="Drivers didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.data.length > 0) return <DriversTable rows={query.data.data} />;
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">{filtered ? <SearchXIcon /> : <CarIcon />}</EmptyMedia>
        <EmptyTitle>{filtered ? "No drivers match" : "No drivers yet"}</EmptyTitle>
        <EmptyDescription>
          {filtered
            ? "Try another search, or clear the filters."
            : "Add a driver with their phone and vehicle so you can assign legs."}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {filtered ? (
          <Button variant="outline" onClick={onClearFilters}>
            Clear filters
          </Button>
        ) : (
          <DriverDialog />
        )}
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function DriversTable({ rows }: { rows: DriverDto[] | null }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Driver</TableHead>
          <TableHead>Phone</TableHead>
          <TableHead>Vehicle</TableHead>
          <TableHead className="text-right">Legs this month</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-6">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 4 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="px-6" colSpan={6}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((driver) => (
              <TableRow key={driver.id}>
                <TableCell className="min-w-48 pl-6 whitespace-normal">
                  <span className="flex items-center gap-3">
                    <Avatar aria-hidden="true">
                      <AvatarFallback>{initials(driver.name)}</AvatarFallback>
                    </Avatar>
                    <span className="font-medium">{driver.name}</span>
                  </span>
                </TableCell>
                <TableCell>{driver.phone}</TableCell>
                <TableCell className="min-w-48 whitespace-normal">
                  <span className="block">{driver.vehicle ?? "Not given"}</span>
                  {driver.plate && (
                    <span className="block text-xs text-muted-foreground">{driver.plate}</span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{driver.legsThisMonth}</TableCell>
                <TableCell>
                  <DriverStatusBadge value={driver.status} />
                </TableCell>
                <TableCell className="pr-6 text-right">
                  <DriverDialog driver={driver} />
                </TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
```

`initials` is a private helper in `web/src/components/admin-shell.tsx` (line 42). Move it to `web/src/lib/format.ts`, export it, and import it in both files.

- [ ] **Step 6: Regenerate the routes, run the tests, commit**

Run: `bun run build:web && bun run --cwd web test test/drivers.test.tsx test/transport-requests.test.tsx && bun run typecheck && bun run lint`
Expected: PASS.

```bash
git add web
git commit -m "feat(web): A33 driver management

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 10: A34 Driver assignment

**Files:**
- Create: `web/src/features/transport/overlap.ts`, `web/src/features/transport/day-plan.ts`, `web/src/features/transport/day-board.tsx`, `web/src/components/unsaved-changes.tsx`, `web/src/routes/admin/_staff/transport/assignment.tsx`
- Modify: `web/src/features/transport/trip-queries.ts`, `transport-nav.tsx`, `driver-dialog.tsx`, `web/src/lib/format.ts`, `web/test/app.tsx`, `web/test/fixtures.ts`, `web/test/drivers.test.tsx`
- Test: `web/test/day-plan.test.ts`, `web/test/driver-assignment.test.tsx`

**Interfaces:**
- Consumes: `GET /transport/legs?date=`, `POST /transport/assignments` (Task 4).
- Produces: `dayQuery(date)`, `TransportDay`, `DayLeg` in `trip-queries.ts`; `<UnsavedChanges when={boolean} />`; `addDays(date, days)`, `formatLongDay(date)` in `web/src/lib/format.ts`; test helper `chooseOption(trigger, value)`; fixture `dayLegRecord`.

- [ ] **Step 1: Write the test helper and fixture**

Append to `web/test/app.tsx`. The helper was checked against the installed Base UI 1.9.0: clicking options does nothing in happy-dom, but the Select's hidden input accepts a value the way browser autofill sets one.

```tsx
// Chooses an option in a shadcn Select by its value. happy-dom can't drive the popup, so this
// uses the Select's own hidden input, which browsers use for autofill.
export function chooseOption(trigger: HTMLElement, value: string) {
  const input = trigger.parentElement?.querySelector("input[aria-hidden]");
  if (!(input instanceof HTMLInputElement)) throw new Error("This isn't a Select trigger");
  fireEvent.change(input, { target: { value } });
}
```

Append to `web/test/fixtures.ts`:

```ts
// A ride as GET /api/v1/transport/legs lists it.
export function dayLegRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "l1",
    version: 1,
    transportBookingId: "t1",
    reference: "TR-1031",
    guestName: "Grace Albury",
    passengers: 4,
    direction: "arrival",
    serviceDate: "2027-03-14",
    pickupTime: "14:10",
    durationMinutes: 60,
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas, Cable Beach",
    status: "pending",
    driver: null as { id: string; name: string } | null,
    note: null as string | null,
    driverPayableMinor: null as number | null,
    ...overrides,
  };
}
```

- [ ] **Step 2: Write the failing plan tests**

`day-plan.ts` holds A34's rules without any React. Create `web/test/day-plan.test.ts`:

```ts
import { expect, test } from "bun:test";
import { freeDriver, minutesBetween, overlapsOn, type PlannedLeg } from "@/features/transport/day-plan";
import { endTimeOf, legsOverlap } from "@/features/transport/overlap";

const planned = (overrides: Partial<PlannedLeg> = {}): PlannedLeg => ({
  id: "l1",
  serviceDate: "2026-12-18",
  pickupTime: "13:30",
  durationMinutes: 50,
  driverId: "ricardo",
  guestName: "Owen Rahming",
  reference: "TR-1025",
  finished: false,
  moved: false,
  ...overrides,
});
const grace = (overrides: Partial<PlannedLeg> = {}) =>
  planned({
    id: "l2",
    pickupTime: "14:10",
    durationMinutes: 60,
    guestName: "Grace Albury",
    reference: "TR-1031",
    ...overrides,
  });
const flagged = (legs: PlannedLeg[]) =>
  [...overlapsOn(legs)].map(([id, other]) => [id, other.id]);

test("the same overlap rules as the API", () => {
  expect(legsOverlap(planned(), grace())).toBe(true);
  expect(legsOverlap(planned(), grace({ pickupTime: "14:20" }))).toBe(false);
  const late = planned({ serviceDate: "2026-12-31", pickupTime: "23:30", durationMinutes: 90 });
  expect(endTimeOf(late)).toBe("01:00");
  expect(legsOverlap(late, grace({ serviceDate: "2027-01-01", pickupTime: "00:45" }))).toBe(true);
});

test("only a leg staff just changed is flagged, and the later one when both changed", () => {
  // Saved like this before, so someone already confirmed it.
  expect(flagged([planned(), grace()])).toEqual([]);
  expect(flagged([planned(), grace({ moved: true })])).toEqual([["l2", "l1"]]);
  expect(flagged([planned({ moved: true }), grace()])).toEqual([["l1", "l2"]]);
  expect(flagged([planned({ moved: true }), grace({ moved: true })])).toEqual([["l2", "l1"]]);
});

test("another driver, no driver or a finished leg never overlaps", () => {
  expect(flagged([planned(), grace({ moved: true, driverId: "keno" })])).toEqual([]);
  expect(flagged([planned({ driverId: null }), grace({ moved: true, driverId: null })])).toEqual([]);
  expect(flagged([planned({ finished: true }), grace({ moved: true })])).toEqual([]);
});

test("the suggested driver is the first one who is free then", () => {
  const drivers = [
    { id: "dion", name: "Dion Clarke" },
    { id: "keno", name: "Keno Smith" },
    { id: "ricardo", name: "Ricardo Fox" },
  ];
  const legs = [planned(), grace({ moved: true }), planned({ id: "l3", driverId: "dion" })];
  expect(freeDriver(grace(), legs, drivers)?.name).toBe("Keno Smith");
  expect(freeDriver(grace(), legs, drivers.slice(0, 1))).toBeUndefined();
});

test("an end time becomes a length, also past midnight", () => {
  expect(minutesBetween("14:10", "15:10")).toBe(60);
  expect(minutesBetween("23:30", "00:30")).toBe(60);
  expect(minutesBetween("14:10", "14:10")).toBeNull();
  expect(minutesBetween("14:10", "14:20")).toBeNull(); // under 15 minutes
  expect(minutesBetween("14:10", "02:11")).toBeNull(); // over 12 hours
  expect(minutesBetween("14:10", "")).toBeNull();
});
```

Run: `bun run --cwd web test test/day-plan.test.ts`
Expected: FAIL, the modules don't exist.

- [ ] **Step 3: Write the plan rules**

Create `web/src/features/transport/overlap.ts` with the same code as `api/src/transport/overlap.ts`, and this first comment instead:

```ts
// The API has the same file (api/src/transport/overlap.ts) and checks again on save. Keep the two
// and their tests in step.
```

Create `web/src/features/transport/day-plan.ts`:

```ts
import { legsOverlap, legWindow, type TimedLeg } from "./overlap";

// A34's rules. The API applies the same ones on save (api/src/transport/assignments.ts).

// A leg as it would be after saving.
export type PlannedLeg = TimedLeg & {
  id: string;
  driverId: string | null;
  guestName: string;
  reference: string;
  // Done, so it no longer takes the driver's time.
  finished: boolean;
  // Staff changed its driver or length and haven't saved yet.
  moved: boolean;
};

const MIN_MINUTES = 15;
const MAX_MINUTES = 720;
const DAY_MINUTES = 24 * 60;

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// The length of a ride from its pickup and end times. An end before the pickup is the next day.
// Null when the end is missing or the length is out of range.
export function minutesBetween(pickup: string, end: string) {
  if (!end) return null;
  const minutes = (minutesOf(end) - minutesOf(pickup) + DAY_MINUTES) % DAY_MINUTES;
  return minutes >= MIN_MINUTES && minutes <= MAX_MINUTES ? minutes : null;
}

const busyTogether = (a: PlannedLeg, b: PlannedLeg) =>
  a.id !== b.id &&
  a.driverId !== null &&
  a.driverId === b.driverId &&
  !a.finished &&
  !b.finished &&
  legsOverlap(a, b);

const comesLater = (a: PlannedLeg, b: PlannedLeg) => {
  const difference = legWindow(a).start - legWindow(b).start;
  return difference > 0 || (difference === 0 && a.id > b.id);
};

// Which changed legs overlap another ride of their driver, and which ride that is. When both
// legs of a pair changed, only the later one is flagged.
export function overlapsOn(legs: PlannedLeg[]) {
  const overlaps = new Map<string, PlannedLeg>();
  for (const leg of legs) {
    if (!leg.moved) continue;
    const other = legs.find(
      (item) => busyTogether(leg, item) && !(item.moved && comesLater(item, leg)),
    );
    if (other) overlaps.set(leg.id, other);
  }
  return overlaps;
}

type Driver = { id: string; name: string };

// The first driver, in list order, with no ride during this one.
export const freeDriver = (leg: PlannedLeg, legs: PlannedLeg[], drivers: Driver[]) =>
  drivers.find(
    (driver) => !legs.some((other) => busyTogether({ ...leg, driverId: driver.id }, other)),
  );
```

Run the test again. Expected: PASS.

- [ ] **Step 4: Write the failing page tests**

Create `web/test/driver-assignment.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  apiError,
  chooseOption,
  fakeApi,
  json,
  noContent,
  renderApp,
  signedInAs,
  staffUser,
} from "./app";
import { dayLegRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const DAY = "GET /api/v1/transport/legs";
const SAVE = "POST /api/v1/transport/assignments";
const URL = "/admin/transport/assignment?date=2027-03-14";
const ricardo = { id: "ricardo", name: "Ricardo Fox", vehicle: "Toyota HiAce, 12 seats" };
const keno = { id: "keno", name: "Keno Smith", vehicle: "Honda Odyssey, 7 seats" };
const day = (legs: object[], drivers: object[] = [keno, ricardo]) => () =>
  json({ data: { date: "2027-03-14", legs, drivers } });

const owen = (overrides: Record<string, unknown> = {}) =>
  dayLegRecord({
    id: "l0",
    reference: "TR-1025",
    guestName: "Owen Rahming",
    pickupTime: "13:30",
    durationMinutes: 50,
    status: "assigned",
    driver: { id: "ricardo", name: "Ricardo Fox" },
    ...overrides,
  });
const driverOf = (guest: string) =>
  screen.getByRole("combobox", { name: new RegExp(`^Driver for ${guest}`) });
const row = (guest: string) => driverOf(guest).closest("li") as HTMLElement;
const saveButton = () =>
  screen.getByRole("button", { name: "Save assignments" }) as HTMLButtonElement;
const posted = () => api?.requests.filter((r) => r.method === "POST") ?? [];

test("a day shows its rides in order, with the drivers' load", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen(), dayLegRecord()]) });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  expect(screen.getByRole("heading", { name: "Sunday, March 14, 2027" })).toBeDefined();
  expect(screen.getByText("2 legs")).toBeDefined();
  expect(within(row("Grace Albury")).getByText("2:10 PM")).toBeDefined();
  expect(
    (within(row("Grace Albury")).getByLabelText(/^Expected end/) as HTMLInputElement).value,
  ).toBe("15:10");
  expect(
    within(row("Grace Albury")).getByText("LPIA arrivals → Westwind Villas, Cable Beach"),
  ).toBeDefined();
  const drivers = screen.getByRole("region", { name: "Drivers that day" });
  expect(within(drivers).getByText("1 leg")).toBeDefined();
  expect(within(drivers).getByText("1:30 PM to 2:20 PM")).toBeDefined();
  expect(within(drivers).getByText("Free")).toBeDefined();
  expect(saveButton().disabled).toBe(true);
  expect(api.requests.find((r) => r.path === "/api/v1/transport/legs")?.query.get("date")).toBe(
    "2027-03-14",
  );
});

test("saving sends only the changed rides", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen(), dayLegRecord()]), [SAVE]: () => noContent() });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(within(row("Grace Albury")).getByRole("button", { name: /^Add note/ }));
  fireEvent.change(within(row("Grace Albury")).getByLabelText(/^Note/), {
    target: { value: "Bring a child seat" },
  });
  fireEvent.click(saveButton());
  fireEvent.click(saveButton());
  expect(await screen.findByText("Assignments saved. Let the drivers know.")).toBeDefined();
  expect(posted().map((r) => r.body)).toEqual([
    {
      legs: [
        {
          id: "l1",
          version: 1,
          driverId: "keno",
          durationMinutes: 60,
          note: "Bring a child seat",
          confirmOverlap: false,
        },
      ],
    },
  ]);
});

test("an overlap is flagged as it is chosen, suggests who is free, and needs a tick", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen(), dayLegRecord()]), [SAVE]: () => noContent() });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "ricardo");
  expect(
    await screen.findByText("Ricardo Fox is busy until 2:20 PM with Owen Rahming (TR-1025)."),
  ).toBeDefined();
  expect(
    screen.getByText("Choose Keno Smith, who is free then, or confirm the overlap."),
  ).toBeDefined();

  fireEvent.click(saveButton());
  expect(await screen.findByText("Change or confirm the flagged legs first.")).toBeDefined();
  expect(posted()).toHaveLength(0);

  fireEvent.click(screen.getByRole("checkbox", { name: "Assign anyway" }));
  fireEvent.click(saveButton());
  await waitFor(() => expect(posted()).toHaveLength(1));
  expect(posted()[0]?.body).toMatchObject({
    legs: [{ id: "l1", driverId: "ricardo", confirmOverlap: true }],
  });
});

test("an overlap only the API sees shows on its row and can be confirmed", async () => {
  const message = "Keno Smith is busy from 12:15 AM with Early Guest (TR-1040).";
  let calls = 0;
  api = fakeApi({
    ...session,
    [DAY]: day([dayLegRecord({ pickupTime: "23:45" })]),
    [SAVE]: () => {
      calls += 1;
      return calls === 1
        ? apiError(409, "DRIVER_OVERLAP", "Nothing was saved.", { l1: [message] })
        : noContent();
    },
  });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(saveButton());
  expect(await within(row("Grace Albury")).findByText(message)).toBeDefined();
  fireEvent.click(screen.getByRole("checkbox", { name: "Assign anyway" }));
  fireEvent.click(saveButton());
  expect(await screen.findByText("Assignments saved. Let the drivers know.")).toBeDefined();
});

test("a bad end time is caught without a request", async () => {
  api = fakeApi({ ...session, [DAY]: day([dayLegRecord()]) });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  fireEvent.change(screen.getByLabelText(/^Expected end/), { target: { value: "14:15" } });
  expect(
    await screen.findByText("Set an end time 15 minutes to 12 hours after the pickup."),
  ).toBeDefined();
  fireEvent.click(saveButton());
  expect(posted()).toHaveLength(0);
});

test("changing a paid driver warns that the pay is cleared", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen({ driverPayableMinor: 3500 })]) });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Owen Rahming"), "keno");
  expect(
    await screen.findByText("Saving clears Ricardo Fox's pay of $35.00 for this leg."),
  ).toBeDefined();
});

test("a finished ride shows its driver and can't be changed", async () => {
  api = fakeApi({ ...session, [DAY]: day([owen({ status: "completed" })]) });
  renderApp(URL);
  const list = await screen.findByRole("list", { name: "Legs" });
  expect(within(list).getByText("Ricardo Fox")).toBeDefined();
  expect(within(list).getByText("Done")).toBeDefined();
  expect(within(list).queryByRole("combobox")).toBeNull();
});

test("changing the day with unsaved choices asks first", async () => {
  api = fakeApi({ ...session, [DAY]: day([dayLegRecord()]) });
  const { router } = renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Next day" }));
  expect(await screen.findByText("Leave without saving?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Stay" }));
  expect(router.state.location.search).toMatchObject({ date: "2027-03-14" });
  fireEvent.click(await screen.findByRole("button", { name: "Next day" }));
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ date: "2027-03-15" }));
});

test("a day someone else changed offers to load their version", async () => {
  api = fakeApi({
    ...session,
    [DAY]: day([dayLegRecord()]),
    [SAVE]: () => apiError(409, "VERSION_CONFLICT", "Someone else changed this record."),
  });
  renderApp(URL);
  await screen.findByRole("list", { name: "Legs" });
  chooseOption(driverOf("Grace Albury"), "keno");
  await waitFor(() => expect(saveButton().disabled).toBe(false));
  fireEvent.click(saveButton());
  fireEvent.click(await screen.findByRole("button", { name: "Load their changes" }));
  await waitFor(() => expect(saveButton().disabled).toBe(true));
});

test("an empty day, no drivers and a failed load each say what to do", async () => {
  api = fakeApi({ ...session, [DAY]: day([]) });
  renderApp(URL);
  expect(await screen.findByText("No legs on this day")).toBeDefined();
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [DAY]: day([dayLegRecord()], []) });
  renderApp(URL);
  expect(await screen.findByText("No active drivers yet.")).toBeDefined();
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [DAY]: () => apiError(400, "BAD_REQUEST", "That didn't work.") });
  renderApp(URL);
  expect(await screen.findByText("This day didn't load")).toBeDefined();
});
```

In `web/test/drivers.test.tsx`, extend "a driver with upcoming legs stays active" with:

```tsx
  expect(
    within(dialog).getByRole("link", { name: "Open Mar 14, 2027 in Assignment" }).getAttribute("href"),
  ).toBe("/admin/transport/assignment?date=2027-03-14");
```

Run: `bun run --cwd web test test/driver-assignment.test.tsx test/drivers.test.tsx`
Expected: FAIL; the route doesn't exist.

- [ ] **Step 5: Add the format helpers and the query**

Append to `web/src/lib/format.ts`:

```ts
// The calendar date `days` after `date`. Negative goes back.
export function addDays(date: string, days: number) {
  const day = toUtcDate(date);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
}

// "Friday, December 18, 2026"
const longDayFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "full" });
export const formatLongDay = (date: string) => longDayFormat.format(toUtcDate(date));
```

Append to `trip-queries.ts`:

```ts
export type TransportDay = InferResponseType<typeof client.transport.legs.$get>["data"];
export type DayLeg = TransportDay["legs"][number];

export const dayQuery = (date: string) =>
  queryOptions({
    queryKey: ["transport", "day", date],
    queryFn: async () => (await readJson(client.transport.legs.$get({ query: { date } }))).data,
  });
```

- [ ] **Step 6: Write the unsaved-changes guard**

Create `web/src/components/unsaved-changes.tsx`:

```tsx
import { useBlocker } from "@tanstack/react-router";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

// Asks before leaving a page, or changing its address, while `when` is true. Closing the tab
// gets the browser's own question.
export function UnsavedChanges({ when }: { when: boolean }) {
  const blocker = useBlocker({
    shouldBlockFn: () => when,
    enableBeforeUnload: () => when,
    withResolver: true,
  });
  return (
    <AlertDialog
      open={blocker.status === "blocked"}
      onOpenChange={(open) => {
        if (!open) blocker.reset?.();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>What you changed here will be lost.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => blocker.reset?.()}>
            Stay
          </Button>
          <Button variant="destructive" onClick={() => blocker.proceed?.()}>
            Leave without saving
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 7: Write the board**

Create `web/src/features/transport/day-board.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TriangleAlertIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { UnsavedChanges } from "@/components/unsaved-changes";
import { ApiError, client, expectOk, fieldError } from "@/lib/api";
import { formatTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { freeDriver, minutesBetween, overlapsOn, type PlannedLeg } from "./day-plan";
import { endTimeOf, legWindow } from "./overlap";
import { refreshTransport } from "./queries";
import type { DayLeg, TransportDay } from "./trip-queries";

// What staff chose for one leg. `end` is the text of the time field.
type Choice = { driverId: string | null; end: string; note: string; confirm: boolean };

const savedChoice = (leg: DayLeg): Choice => ({
  driverId: leg.driver?.id ?? null,
  end: endTimeOf(leg),
  note: leg.note ?? "",
  confirm: false,
});

// An unreadable end time gives null here and an error on the row.
const chosenMinutes = (leg: DayLeg, choice: Choice) => minutesBetween(leg.pickupTime, choice.end);

const isMoved = (leg: DayLeg, choice: Choice) =>
  choice.driverId !== (leg.driver?.id ?? null) ||
  chosenMinutes(leg, choice) !== leg.durationMinutes;

const isChanged = (leg: DayLeg, choice: Choice) =>
  isMoved(leg, choice) || choice.note.trim() !== (leg.note ?? "");

const toPlanned = (leg: DayLeg, choice: Choice): PlannedLeg => ({
  id: leg.id,
  serviceDate: leg.serviceDate,
  pickupTime: leg.pickupTime,
  durationMinutes: chosenMinutes(leg, choice) ?? leg.durationMinutes,
  driverId: choice.driverId,
  guestName: leg.guestName,
  reference: leg.reference,
  finished: leg.status === "completed",
  moved: isMoved(leg, choice),
});

// One day's legs with a driver choice each (design p.44). The page gives it `key={date}`, so
// another day starts with no choices.
export function DayBoard({ day }: { day: TransportDay }) {
  const queryClient = useQueryClient();
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);

  const rows = day.legs.map((leg) => ({ leg, choice: choices[leg.id] ?? savedChoice(leg) }));
  const plan = rows.map(({ leg, choice }) => toPlanned(leg, choice));
  const overlaps = overlapsOn(plan);
  const changed = rows.filter(({ leg, choice }) => isChanged(leg, choice));

  const mutation = useMutation({
    mutationFn: async () => {
      const legs = changed.map(({ leg, choice }) => {
        const durationMinutes = chosenMinutes(leg, choice);
        if (durationMinutes === null) {
          throw new ApiError(422, "VALIDATION_FAILED", "Fix the end times marked below first.");
        }
        return {
          id: leg.id,
          version: leg.version,
          driverId: choice.driverId,
          durationMinutes,
          note: choice.note,
          confirmOverlap: choice.confirm,
        };
      });
      if (legs.some((leg) => overlaps.has(leg.id) && !leg.confirmOverlap)) {
        throw new ApiError(409, "DRIVER_OVERLAP", "Change or confirm the flagged legs first.");
      }
      await expectOk(client.transport.assignments.$post({ json: { legs } }));
    },
    onSuccess: async () => {
      await refreshTransport(queryClient);
      setChoices({});
      toast.add({ type: "success", title: "Assignments saved. Let the drivers know." });
    },
    onSettled: () => {
      saving.current = false;
    },
  });

  const loadLatest = async () => {
    await refreshTransport(queryClient);
    setChoices({});
    mutation.reset();
  };
  const change = (leg: DayLeg, patch: Partial<Choice>) =>
    setChoices((previous) => ({
      ...previous,
      [leg.id]: { ...(previous[leg.id] ?? savedChoice(leg)), ...patch },
    }));
  const overlapFromApi = (legId: string) =>
    mutation.error instanceof ApiError && mutation.error.code === "DRIVER_OVERLAP"
      ? fieldError(mutation.error, legId)
      : undefined;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start">
      <Card className="gap-0 py-0">
        {mutation.error && (
          <div className="px-4 pt-4 md:px-6">
            <FormAlert
              error={mutation.error}
              conflict={{ subject: "day", onReload: loadLatest }}
            />
          </div>
        )}
        <ul aria-label="Legs" className="divide-y">
          {rows.map(({ leg, choice }) => (
            <LegRow
              key={leg.id}
              leg={leg}
              choice={choice}
              plan={plan}
              overlap={overlaps.get(leg.id)}
              overlapFromApi={overlapFromApi(leg.id)}
              drivers={day.drivers}
              onChange={(patch) => change(leg, patch)}
            />
          ))}
        </ul>
        <div className="flex justify-end border-t px-4 py-4 md:px-6">
          <Button
            disabled={changed.length === 0 || mutation.isPending}
            onClick={() => {
              if (saving.current) return;
              saving.current = true;
              mutation.mutate();
            }}
          >
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            Save assignments
          </Button>
        </div>
      </Card>
      <DriversThatDay plan={plan} drivers={day.drivers} />
      <UnsavedChanges when={changed.length > 0} />
    </div>
  );
}

// "busy until 2:20 PM" when the other ride starts first, "busy from 2:10 PM" when it doesn't.
function overlapText(driverName: string, leg: PlannedLeg, other: PlannedLeg) {
  const when =
    legWindow(other).start <= legWindow(leg).start
      ? `until ${formatTime(endTimeOf(other))}`
      : `from ${formatTime(other.pickupTime)}`;
  return `${driverName} is busy ${when} with ${other.guestName} (${other.reference}).`;
}

type LegRowProps = {
  leg: DayLeg;
  choice: Choice;
  plan: PlannedLeg[];
  overlap: PlannedLeg | undefined;
  overlapFromApi: string | undefined;
  drivers: TransportDay["drivers"];
  onChange: (patch: Partial<Choice>) => void;
};

function LegRow({
  leg,
  choice,
  plan,
  overlap,
  overlapFromApi,
  drivers,
  onChange,
}: LegRowProps) {
  const id = useId();
  const [noteOpen, setNoteOpen] = useState(Boolean(leg.note));
  const about = `${leg.guestName}, ${formatTime(leg.pickupTime)}`;
  const details = (
    <div className="min-w-0 flex-1 basis-56">
      <p>
        <span className="font-medium">{leg.guestName}</span>{" "}
        <span className="text-muted-foreground">
          · {leg.reference} · {leg.passengers} pax
        </span>
      </p>
      <p className="break-words text-muted-foreground">
        {leg.pickup} → {leg.dropoff}
      </p>
    </div>
  );

  if (leg.status === "completed") {
    return (
      <li className="flex flex-wrap items-start gap-4 px-4 py-4 md:px-6">
        <p className="w-32 font-medium tabular-nums">{formatTime(leg.pickupTime)}</p>
        {details}
        <p className="flex items-center gap-2 sm:w-60">
          {leg.driver?.name}
          <Badge variant="success">Done</Badge>
        </p>
      </li>
    );
  }

  // A driver made inactive later still shows on the leg they already have.
  const choosable =
    leg.driver && !drivers.some((driver) => driver.id === leg.driver?.id)
      ? [...drivers, leg.driver]
      : drivers;
  const items = [
    { label: "Unassigned", value: "none" },
    ...choosable.map((driver) => ({ label: driver.name, value: driver.id })),
  ];
  const driverName = choosable.find((driver) => driver.id === choice.driverId)?.name ?? "";
  const badEnd = chosenMinutes(leg, choice) === null;
  const planned = toPlanned(leg, choice);
  const suggestion = overlap ? freeDriver(planned, plan, drivers) : undefined;
  const overlapMessage = overlap ? overlapText(driverName, planned, overlap) : overlapFromApi;
  const clearedPay =
    leg.driver && leg.driverPayableMinor !== null && choice.driverId !== leg.driver.id
      ? `Saving clears ${leg.driver.name}'s pay of ${formatMoney(leg.driverPayableMinor, "USD")} for this leg.`
      : null;

  return (
    <li className="flex flex-col gap-3 px-4 py-4 md:px-6">
      <div className="flex flex-wrap items-start gap-4">
        <div className="w-32">
          <p className="font-medium tabular-nums">{formatTime(leg.pickupTime)}</p>
          <div className="mt-1 flex items-center gap-2">
            <span aria-hidden="true" className="text-sm text-muted-foreground">
              to
            </span>
            <Input
              type="time"
              aria-label={`Expected end for ${about}`}
              className="h-8 px-2"
              value={choice.end}
              onChange={(event) => onChange({ end: event.target.value })}
              aria-invalid={badEnd}
              aria-describedby={badEnd ? `${id}-end` : undefined}
            />
          </div>
        </div>
        {details}
        <div className="w-full sm:w-60">
          <Select
            items={items}
            value={choice.driverId ?? "none"}
            onValueChange={(value) =>
              onChange({ driverId: value === "none" ? null : value, confirm: false })
            }
          >
            <SelectTrigger
              aria-label={`Driver for ${about}`}
              aria-invalid={Boolean(overlapMessage) && !choice.confirm}
              className="w-full"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </div>
      </div>
      {badEnd && (
        <p id={`${id}-end`} className="text-sm text-destructive">
          Set an end time 15 minutes to 12 hours after the pickup.
        </p>
      )}
      {overlapMessage && (
        <Alert variant="warning" role="status">
          <TriangleAlertIcon />
          <AlertDescription className="flex flex-col gap-2">
            <p>{overlapMessage}</p>
            <p>
              {suggestion
                ? `Choose ${suggestion.name}, who is free then, or confirm the overlap.`
                : "Choose another driver, or confirm the overlap."}
            </p>
            <div className="flex items-center gap-2">
              <Checkbox
                id={`${id}-confirm`}
                checked={choice.confirm}
                onCheckedChange={(confirm) => onChange({ confirm })}
              />
              <Label htmlFor={`${id}-confirm`}>Assign anyway</Label>
            </div>
          </AlertDescription>
        </Alert>
      )}
      {clearedPay && <p className="text-sm text-warning">{clearedPay}</p>}
      {noteOpen ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${id}-note`} className="text-sm">
            Note for {about}
          </Label>
          <Input
            id={`${id}-note`}
            maxLength={500}
            value={choice.note}
            onChange={(event) => onChange({ note: event.target.value })}
          />
        </div>
      ) : (
        <Button
          variant="ghost"
          size="sm"
          className="w-fit"
          aria-label={`Add note for ${about}`}
          onClick={() => setNoteOpen(true)}
        >
          Add note
        </Button>
      )}
    </li>
  );
}

type DriversThatDayProps = { plan: PlannedLeg[]; drivers: TransportDay["drivers"] };

function DriversThatDay({ plan, drivers }: DriversThatDayProps) {
  return (
    <Card role="region" aria-labelledby="day-drivers-title">
      <CardHeader>
        <CardTitle id="day-drivers-title">Drivers that day</CardTitle>
        <CardDescription>Assignment is manual. There is no automatic dispatch.</CardDescription>
      </CardHeader>
      <CardContent>
        {drivers.length === 0 ? (
          <p className="text-muted-foreground">No active drivers yet.</p>
        ) : (
          <ul className="divide-y">
            {drivers.map((driver) => {
              const legs = plan.filter((leg) => leg.driverId === driver.id);
              return (
                <li key={driver.id} className="flex justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{driver.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {driver.vehicle ?? "No vehicle given"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right text-sm">
                    {legs.length === 0 ? (
                      <p className="text-muted-foreground">Free</p>
                    ) : (
                      <>
                        <p>
                          {legs.length} {legs.length === 1 ? "leg" : "legs"}
                        </p>
                        {legs.map((leg) => (
                          <p key={leg.id} className="text-muted-foreground tabular-nums">
                            {formatTime(leg.pickupTime)} to {formatTime(endTimeOf(leg))}
                          </p>
                        ))}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
```

`onValueChange` passes `string | null` for a Select. If TypeScript complains about `value`, write `driverId: value === "none" ? null : (value ?? null)`.

- [ ] **Step 8: Write the page**

Create `web/src/routes/admin/_staff/transport/assignment.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { z } from "zod";
import { DatePicker } from "@/components/date-picker";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { DayBoard } from "@/features/transport/day-board";
import { TransportNav } from "@/features/transport/transport-nav";
import { dayQuery } from "@/features/transport/trip-queries";
import { isGone } from "@/lib/api";
import { addDays, formatLongDay, todayInNassau } from "@/lib/format";

// A34 Driver assignment (design p.44). Without a date in the address it shows today.
export const Route = createFileRoute("/admin/_staff/transport/assignment")({
  validateSearch: z.object({ date: z.iso.date().optional().catch(undefined) }),
  component: AssignmentPage,
});

function AssignmentPage() {
  const date = Route.useSearch().date ?? todayInNassau();
  const navigate = useNavigate({ from: Route.fullPath });
  const day = useQuery(dayQuery(date));
  const go = (next: string) => navigate({ search: { date: next } });
  const count = day.data?.legs.length;

  return (
    <>
      <PageHeader
        title="Driver assignment"
        description="Choose a driver for each leg. Overlaps are flagged before you save."
      />
      <TransportNav />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          aria-label="Previous day"
          onClick={() => go(addDays(date, -1))}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label="Next day"
          onClick={() => go(addDays(date, 1))}
        >
          <ChevronRightIcon />
        </Button>
        <h2 className="text-lg font-semibold">{formatLongDay(date)}</h2>
        {count !== undefined && (
          <span className="text-muted-foreground">
            {count} {count === 1 ? "leg" : "legs"}
          </span>
        )}
        <div className="ml-auto">
          <label htmlFor="assignment-date" className="sr-only">
            Go to a date
          </label>
          <DatePicker
            id="assignment-date"
            className="w-40"
            value={date}
            onChange={(next) => {
              if (next) go(next);
            }}
          />
        </div>
      </div>
      <DayArea key={date} date={date} />
    </>
  );
}

function DayArea({ date }: { date: string }) {
  const day = useQuery(dayQuery(date));
  if (day.isPending) {
    return (
      <div role="status">
        <span className="sr-only">Loading the day's legs</span>
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }
  if (day.isLoadingError || (day.isRefetchError && isGone(day.error))) {
    return (
      <Card>
        <ErrorState
          error={day.error}
          title="This day didn't load"
          onRetry={() => day.refetch()}
        />
      </Card>
    );
  }
  if (day.data.legs.length === 0) {
    return (
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CalendarIcon />
            </EmptyMedia>
            <EmptyTitle>No legs on this day</EmptyTitle>
            <EmptyDescription>
              Pick another date, or record a quote acceptance to add legs.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      {day.data.drivers.length === 0 && (
        <Alert>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            Add a driver before you assign these legs.
            <Link
              to="/admin/transport/drivers"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              Go to drivers
            </Link>
          </AlertDescription>
        </Alert>
      )}
      <DayBoard day={day.data} />
    </div>
  );
}
```

In `transport-nav.tsx`, add `{ to: "/admin/transport/assignment", label: "Assignment" },` between Requests and Drivers.

- [ ] **Step 9: Link the driver refusal to the day**

In `driver-dialog.tsx`, import `Link` from `@tanstack/react-router` and `formatCalendarDate` from `@/lib/format`. After `<FormAlert … />`, add:

```tsx
        {driver?.nextLegOn &&
          mutation.error instanceof ApiError &&
          mutation.error.code === "DRIVER_HAS_LEGS" && (
            <Link
              to="/admin/transport/assignment"
              search={{ date: driver.nextLegOn }}
              className="w-fit font-medium underline underline-offset-4"
            >
              Open {formatCalendarDate(driver.nextLegOn)} in Assignment
            </Link>
          )}
```

- [ ] **Step 10: Regenerate the routes, run the tests, commit**

Run: `bun run build:web && bun run --cwd web test && bun run typecheck && bun run lint`
Expected: PASS.

```bash
git add web
git commit -m "feat(web): A34 driver assignment with live overlap checks

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 11: A32 Transportation booking, and recording acceptance on A30

**Files:**
- Create: `web/src/components/confirm-button.tsx`, `web/src/features/transport/transfer-page.tsx`, `leg-card.tsx`, `transfer-timeline.tsx`, `operational-status-card.tsx`, `trip-booking-card.tsx` (all in `web/src/features/transport/`), `web/src/routes/admin/_staff/transport/bookings/$transferId/index.tsx`
- Modify: `web/src/features/transport/trip-queries.ts`, `labels.tsx`, `request-panel.tsx`, `web/test/fixtures.ts`
- Test: `web/test/transfer.test.tsx`, `web/test/transport-requests.test.tsx`

**Interfaces:**
- Consumes: Task 2's `POST /transport/bookings`; Task 5's detail shape and routes; `chooseOption` (Task 10).
- Produces:
  - `transferQuery(id)`, `Transfer`, `TransferLeg`, `TransferStatus`, `LegStatus` in `trip-queries.ts`.
  - `<TransferPage transferId title>{(transfer) => …}</TransferPage>`: loading, not found and failed states for A32 and A35.
  - `<ConfirmButton>`: a button that asks, runs an action, and reports a failure in a toast.
  - `LegStatusBadge`, `TransferStatusBadge`; fixture `transferRecord`.

- [ ] **Step 1: Write the fixture and the failing tests**

Append to `web/test/fixtures.ts`:

```ts
// One leg of a transfer, as GET /api/v1/transport/bookings/:id returns it.
export function transferLegRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "l1",
    version: 1,
    direction: "arrival",
    serviceDate: "2026-03-14",
    pickupTime: "14:10",
    durationMinutes: 60,
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas, Cable Beach",
    status: "assigned",
    driver: {
      id: "dr1",
      name: "Dion Clarke",
      vehicle: "Chevrolet Suburban, 7 seats",
      plate: "NP 7710",
    } as object | null,
    note: null as string | null,
    driverPayableMinor: null as number | null,
    ...overrides,
  };
}

// Grace's transfer: the arrival (Mar 14, 2026) has Dion; the return (Mar 19) has no driver yet.
// The dates are in the past, so both legs can be marked done.
export function transferRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "t1",
    version: 1,
    status: "scheduled",
    reference: "TR-1031",
    requestId: "r1",
    guestName: "Grace Albury",
    transferType: "round_trip",
    pickup: "LPIA",
    dropoff: "Westwind Villas, Cable Beach",
    passengers: 4,
    bags: 6,
    requestedAt: "2026-03-01T13:52:00.000Z",
    quoteSentAt: "2026-03-01T20:02:00.000Z",
    acceptedAt: "2026-03-02T14:30:00.000Z",
    acceptedByName: "Simone Knowles",
    chargeMinor: 14000,
    currency: "USD",
    legs: [
      transferLegRecord(),
      transferLegRecord({
        id: "l2",
        direction: "departure",
        serviceDate: "2026-03-19",
        pickupTime: "11:00",
        pickup: "Westwind Villas, Cable Beach",
        dropoff: "LPIA departures",
        status: "pending",
        driver: null,
      }),
    ],
    tripBooking: null as object | null,
    expenses: [] as object[],
    attachments: [] as object[],
    figures: { driverPayableMinor: 0, expensesMinor: 0, profitMinor: 14000, missingPayables: 2 },
    completedOn: null as string | null,
    completionNotes: null as string | null,
    cancelledAt: null as string | null,
    cancelledByName: null as string | null,
    cancelReason: null as string | null,
    ...overrides,
  };
}
```

Create `web/test/transfer.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  apiError,
  chooseOption,
  fakeApi,
  json,
  noContent,
  renderApp,
  signedInAs,
  staffUser,
} from "./app";
import { bookingRecord, listOf, transferLegRecord, transferRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const DETAIL = "GET /api/v1/transport/bookings/t1";
const PATCH = "PATCH /api/v1/transport/bookings/t1";
const URL = "/admin/transport/bookings/t1";
const transfer =
  (overrides: Record<string, unknown> = {}) =>
  () =>
    json({ data: transferRecord(overrides) });
const region = (name: string) => screen.findByRole("region", { name });
const sent = (method: string) => api?.requests.filter((r) => r.method === method) ?? [];

test("the page shows the legs, the timeline, and that nothing is paid or linked", async () => {
  api = fakeApi({ ...session, [DETAIL]: transfer() });
  renderApp(URL);
  expect(await screen.findByRole("heading", { name: "TR-1031 · Grace Albury" })).toBeDefined();

  const arrival = await region("Arrival");
  expect(within(arrival).getByText("Mar 14, 2026, pickup 2:10 PM")).toBeDefined();
  expect(within(arrival).getByText("Dion Clarke")).toBeDefined();
  expect(within(arrival).getByText("Chevrolet Suburban, 7 seats · NP 7710")).toBeDefined();
  expect(within(arrival).getByText("Assigned")).toBeDefined();
  expect(within(await region("Return")).getByText("Unassigned")).toBeDefined();

  const booking = await region("Booking");
  expect(within(booking).getByText("Guest, no client account")).toBeDefined();
  expect(within(booking).getByText("$140.00 (2 legs)")).toBeDefined();
  expect(within(booking).getByText("No payment recorded")).toBeDefined();
  // The list adds its own defaults (page, status) to the address.
  expect(within(booking).getByRole("link", { name: "View request" }).getAttribute("href")).toMatch(
    /^\/admin\/transport\/requests\?.*request=r1/,
  );

  const status = await region("Status");
  expect(within(status).getByText("Quote sent, $140.00")).toBeDefined();
  expect(within(status).getByText("Mar 2, 2026, 9:30 AM · recorded by Simone Knowles")).toBeDefined();
  expect(within(status).getByText("Arrival assigned, return pending")).toBeDefined();
  // The first leg without a driver decides the day.
  expect(screen.getByRole("link", { name: "Assign drivers" }).getAttribute("href")).toBe(
    "/admin/transport/assignment?date=2026-03-19",
  );
});

test("marking a leg done and undoing it send that leg's version", async () => {
  let done = false;
  api = fakeApi({
    ...session,
    [DETAIL]: () =>
      json({
        data: transferRecord({
          legs: [transferLegRecord(done ? { status: "completed", version: 2 } : {})],
          transferType: "arrival",
        }),
      }),
    "POST /api/v1/transport/legs/l1/done": () => {
      done = true;
      return noContent();
    },
    "POST /api/v1/transport/legs/l1/undo": () => {
      done = false;
      return noContent();
    },
  });
  renderApp(URL);
  fireEvent.click(within(await region("Arrival")).getByRole("button", { name: "Mark done" }));
  fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
  await screen.findByRole("button", { name: "Mark done" });
  expect(sent("POST").map((r) => r.body)).toEqual([{ version: 1 }, { version: 2 }]);
});

test("a leg that hasn't happened can't be marked done yet", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({ legs: [transferLegRecord({ serviceDate: "2099-03-14" })] }),
  });
  renderApp(URL);
  const arrival = await region("Arrival");
  const button = within(arrival).getByRole("button", { name: "Mark done" }) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  expect(within(arrival).getByText("Available from Mar 14, 2099")).toBeDefined();
});

test("one leg can be cancelled after a question, but not the only one", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer(),
    "POST /api/v1/transport/legs/l2/cancel": () => noContent(),
  });
  renderApp(URL);
  fireEvent.click(within(await region("Return")).getByRole("button", { name: "Cancel leg" }));
  expect(await screen.findByText(/The client charge stays \$140\.00/)).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Cancel this leg" }));
  await waitFor(() => expect(sent("POST")).toHaveLength(1));
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [DETAIL]: transfer({ legs: [transferLegRecord()] }) });
  renderApp(URL);
  expect(
    within(await region("Arrival")).queryByRole("button", { name: "Cancel leg" }),
  ).toBeNull();
});

test("the operational status saves as it is chosen", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer(),
    [PATCH]: transfer({ status: "in_progress", version: 2 }),
  });
  renderApp(URL);
  chooseOption(await screen.findByRole("combobox", { name: "Status" }), "in_progress");
  await waitFor(() => expect(sent("PATCH")).toHaveLength(1));
  expect(sent("PATCH")[0]?.body).toEqual({ status: "in_progress", version: 1 });
});

test("cancelling the transfer asks for a reason first", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer(),
    "POST /api/v1/transport/bookings/t1/cancel": transfer({ status: "cancelled", version: 2 }),
  });
  renderApp(URL);
  chooseOption(await screen.findByRole("combobox", { name: "Status" }), "cancelled");
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel transfer" }));
  expect(await within(dialog).findByText("Give a reason for cancelling.")).toBeDefined();
  expect(sent("POST")).toHaveLength(0);
  fireEvent.change(within(dialog).getByLabelText("Reason"), {
    target: { value: "Flight cancelled" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel transfer" }));
  expect(await screen.findByText("Transfer cancelled.")).toBeDefined();
  expect(sent("POST")[0]?.body).toEqual({ reason: "Flight cancelled", version: 1 });
});

test("a cancelled transfer is read only and says who cancelled it and why", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({
      status: "cancelled",
      cancelledAt: "2026-03-10T14:00:00.000Z",
      cancelledByName: "Simone Knowles",
      cancelReason: "Flight cancelled",
      legs: [transferLegRecord({ status: "cancelled" })],
    }),
  });
  renderApp(URL);
  const status = await region("Status");
  expect(within(status).getByText(/by Simone Knowles: Flight cancelled/)).toBeDefined();
  expect(screen.queryByRole("combobox", { name: "Status" })).toBeNull();
  expect(screen.queryByRole("link", { name: "Assign drivers" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Mark done" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Link a booking" })).toBeNull();
});

test("staff link a trip booking and remove it", async () => {
  const tripBooking = {
    id: "b1",
    reference: "BK-1048",
    title: "Exuma long weekend",
    client: { id: "c1", name: "Andre Cartwright" },
  };
  let linked = false;
  api = fakeApi({
    ...session,
    [DETAIL]: () => json({ data: transferRecord({ tripBooking: linked ? tripBooking : null }) }),
    "GET /api/v1/bookings": () => json(listOf([bookingRecord({ title: "Exuma long weekend" })])),
    [PATCH]: () => {
      linked = !linked;
      return json({ data: transferRecord() });
    },
  });
  renderApp(URL);
  fireEvent.click(await screen.findByRole("button", { name: "Link a booking" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Booking"), { target: { value: "exuma" } });
  fireEvent.click(await within(dialog).findByRole("radio", { name: /Exuma long weekend/ }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Link booking" }));
  const card = await region("Booking");
  expect(
    (await within(card).findByRole("link", { name: "BK-1048 · Exuma long weekend" })).getAttribute(
      "href",
    ),
  ).toBe("/admin/bookings/b1");
  expect(within(card).getByRole("link", { name: "Andre Cartwright" })).toBeDefined();
  fireEvent.click(within(card).getByRole("button", { name: "Remove link" }));
  expect(await within(card).findByText("Guest, no client account")).toBeDefined();
  expect(sent("PATCH").map((r) => r.body)).toEqual([
    { bookingId: "b1", version: 1 },
    { bookingId: null, version: 1 },
  ]);
});

test("a missing transfer and a failed load say so", async () => {
  api = fakeApi({ ...session, [DETAIL]: () => apiError(404, "NOT_FOUND", "Not found.") });
  renderApp(URL);
  expect(await screen.findByText("We couldn't find this transfer")).toBeDefined();
  api.restore();
  cleanup();

  api = fakeApi({ ...session, [DETAIL]: () => apiError(400, "BAD_REQUEST", "That didn't work.") });
  renderApp(URL);
  expect(await screen.findByText("This transfer didn't load")).toBeDefined();
});
```

In `web/test/transport-requests.test.tsx`, import `transferRecord`. In "an accepted request can't be declined or requoted", add:

```tsx
  expect(within(panel).getByRole("link", { name: "Open transfer" }).getAttribute("href")).toBe(
    "/admin/transport/bookings/t1",
  );
```

and append:

```tsx
const quotedRequest = (quote: Record<string, unknown> = {}) => ({
  "GET /api/v1/transport/requests": list([]),
  "GET /api/v1/transport/requests/r1": detail({
    status: quote.status === "expired" ? "expired" : "quoted",
    quote: transportQuoteRecord({
      status: "sent",
      version: 2,
      sentAt: "2026-12-09T15:02:00.000Z",
      ...quote,
    }),
  }),
});

test("recording acceptance asks first, then opens the new transfer", async () => {
  api = fakeApi({
    ...session,
    ...quotedRequest(),
    "POST /api/v1/transport/bookings": () => json({ data: { id: "t1" } }, 201),
    "GET /api/v1/transport/bookings/t1": () => json({ data: transferRecord() }),
  });
  const { router } = renderApp("/admin/transport/requests?request=r1");
  fireEvent.click(await screen.findByRole("button", { name: "Record acceptance" }));
  expect(await screen.findByText("Did Grace Albury accept $170.00?")).toBeDefined();
  expect(screen.queryByText(/This quote was valid until/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Yes, they accepted" }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/admin/transport/bookings/t1"),
  );
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    quoteId: "q1",
    version: 2,
  });
});

test("an expired quote can be accepted, and the dialog says it had expired", async () => {
  api = fakeApi({
    ...session,
    ...quotedRequest({ status: "expired", validUntil: "2026-12-11" }),
  });
  renderApp("/admin/transport/requests?request=r1");
  fireEvent.click(await screen.findByRole("button", { name: "Record acceptance" }));
  expect(
    await screen.findByText(
      "This quote was valid until Dec 11, 2026. Recording acceptance keeps the $170.00 price.",
    ),
  ).toBeDefined();
});

test("a draft quote can't be accepted", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": detail({ quote: transportQuoteRecord() }),
  });
  renderApp("/admin/transport/requests?request=r1");
  expect(await screen.findByRole("link", { name: "Edit quote" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Record acceptance" })).toBeNull();
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/transfer.test.tsx test/transport-requests.test.tsx`
Expected: FAIL; the route and the button don't exist.

- [ ] **Step 3: Write the query and labels**

Append to `trip-queries.ts`:

```ts
export type Transfer = InferResponseType<
  (typeof client.transport.bookings)[":id"]["$get"]
>["data"];
export type TransferLeg = Transfer["legs"][number];
export type TransferStatus = Transfer["status"];
export type LegStatus = TransferLeg["status"];

// A32 and A35. Screens say "transfer"; the API calls it a transport booking (spec, "Terms").
export const transferQuery = (id: string) =>
  queryOptions({
    queryKey: ["transport", "transfers", id],
    queryFn: async () =>
      (await readJson(client.transport.bookings[":id"].$get({ param: { id } }))).data,
  });
```

In `labels.tsx`, extend the type import to `import type { DriverStatus, LegStatus, TransferStatus } from "./trip-queries";` and add:

```tsx
const legStatus: Record<LegStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: "Pending", variant: "warning" },
  assigned: { label: "Assigned", variant: "info" },
  completed: { label: "Done", variant: "success" },
  cancelled: { label: "Cancelled", variant: "outline" },
};

export function LegStatusBadge({ value }: { value: LegStatus }) {
  return <Badge variant={legStatus[value].variant}>{legStatus[value].label}</Badge>;
}

export const transferStatusLabel: Record<TransferStatus, string> = {
  scheduled: "Scheduled",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
};

const transferStatusVariant: Record<TransferStatus, BadgeVariant> = {
  scheduled: "info",
  in_progress: "warning",
  completed: "success",
  cancelled: "outline",
};

export function TransferStatusBadge({ value }: { value: TransferStatus }) {
  return <Badge variant={transferStatusVariant[value]}>{transferStatusLabel[value]}</Badge>;
}
```

- [ ] **Step 4: Write the confirm button**

Create `web/src/components/confirm-button.tsx`. A32 and A35 use it for five actions:

```tsx
import { useMutation } from "@tanstack/react-query";
import { type ComponentProps, type ReactNode, useState } from "react";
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
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";

type ButtonProps = ComponentProps<typeof Button>;

type ConfirmButtonProps = {
  children: ReactNode;
  // For a button whose text alone doesn't say what it acts on, like "Remove" in a list.
  label?: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  title: string;
  description: ReactNode;
  confirm: string;
  destructive?: boolean;
  // Runs on confirm. The dialog closes when it finishes; a failure stays open behind a toast.
  action: () => Promise<unknown>;
  failure: string;
};

// A button that asks before it acts.
export function ConfirmButton({
  children,
  label,
  variant = "outline",
  size,
  title,
  description,
  confirm,
  destructive = false,
  action,
  failure,
}: ConfirmButtonProps) {
  const [open, setOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: action,
    onSuccess: () => setOpen(false),
    onError: (error) =>
      toast.add({ type: "error", title: failure, description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant={variant} size={size} aria-label={label} />}>
        {children}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
          <AlertDialogDescription render={<div className="flex flex-col gap-2" />}>
            {description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {confirm}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

The dismiss button says "Go back" because "Cancel" next to "Cancel this leg" would be unclear.

- [ ] **Step 5: Add "Record acceptance" and "Open transfer" to A30**

In `request-panel.tsx`, import `ConfirmButton` and `useNavigate`, and add:

```tsx
// Until Stage 4 lets guests accept on C23, they tell Ka'Mello and staff record it here.
function RecordAcceptance({ request, quote }: { request: TransportRequestDetail; quote: TransportQuote }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const charge = formatMoney(quote.chargeMinor, quote.currency);
  const record = async () => {
    const { data } = await readJson(
      client.transport.bookings.$post({ json: { quoteId: quote.id, version: quote.version } }),
    );
    await refreshTransport(queryClient);
    toast.add({ type: "success", title: "Acceptance recorded. Now assign the drivers." });
    await navigate({
      to: "/admin/transport/bookings/$transferId",
      params: { transferId: data.id },
    });
  };
  return (
    <ConfirmButton
      variant="default"
      title={`Did ${request.guestName} accept ${charge}?`}
      description={
        <>
          <p>Do this once the guest has told you they accept. The quote can't be changed after.</p>
          <ul className="list-disc pl-4">
            {quote.legs.map((leg) => (
              <li key={leg.direction}>
                {legLabel(leg.direction, quote.legs.length)}: {formatCalendarDate(leg.serviceDate)},{" "}
                {formatTime(leg.pickupTime)}
              </li>
            ))}
          </ul>
          {quote.status === "expired" && (
            <p className="font-medium text-foreground">
              {`This quote was valid until ${formatCalendarDate(quote.validUntil)}. Recording acceptance keeps the ${charge} price.`}
            </p>
          )}
        </>
      }
      confirm="Yes, they accepted"
      action={record}
      failure="The acceptance wasn't recorded"
    >
      Record acceptance
    </ConfirmButton>
  );
}
```

Import `legLabel` from `./labels` and `type TransportQuote` from `./queries`. In the footer, replace the accepted branch with a link, and make "Edit quote" secondary once a quote is with the guest:

```tsx
        ) : request.transportBookingId ? (
          <Link
            to="/admin/transport/bookings/$transferId"
            params={{ transferId: request.transportBookingId }}
            className={buttonVariants()}
          >
            Open transfer
          </Link>
        ) : (
          <>
            <DeclineButton request={request} />
            <Link
              to="/admin/transport/$requestId/quote"
              params={{ requestId: request.id }}
              className={buttonVariants({ variant: quote?.sentAt ? "outline" : "default" })}
            >
              {quote ? "Edit quote" : "Create quote"}
            </Link>
            {quote && (quote.status === "sent" || quote.status === "expired") && (
              <RecordAcceptance request={request} quote={quote} />
            )}
          </>
        )}
```

- [ ] **Step 6: Write the page wrapper**

Create `web/src/features/transport/transfer-page.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchXIcon } from "lucide-react";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { isGone } from "@/lib/api";
import { type Transfer, transferQuery } from "./trip-queries";

type TransferPageProps = {
  transferId: string;
  // Shown until the transfer loads.
  title: string;
  children: (transfer: Transfer) => ReactNode;
};

// Loads one transfer for A32 and A35, and handles loading, not found and failure.
export function TransferPage({ transferId, title, children }: TransferPageProps) {
  const query = useQuery(transferQuery(transferId));
  if (query.isPending) {
    return (
      <>
        <PageHeader title={title} />
        <div role="status" className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <span className="sr-only">Loading the transfer</span>
          <Skeleton className="h-96 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        <PageHeader title={title} />
        <Card>
          <ErrorState
            error={query.error}
            title="This transfer didn't load"
            onRetry={() => query.refetch()}
            notFound={
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <SearchXIcon />
                  </EmptyMedia>
                  <EmptyTitle>We couldn't find this transfer</EmptyTitle>
                  <EmptyDescription>Open it again from the requests list.</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Link
                    to="/admin/transport/requests"
                    className={buttonVariants({ variant: "outline" })}
                  >
                    Go to requests
                  </Link>
                </EmptyContent>
              </Empty>
            }
          />
        </Card>
      </>
    );
  }
  return children(query.data);
}
```

- [ ] **Step 7: Write the leg card**

Create `web/src/features/transport/leg-card.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ConfirmButton } from "@/components/confirm-button";
import { DetailList } from "@/components/detail-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, expectOk } from "@/lib/api";
import { formatCalendarDate, formatTime, todayInNassau } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { LegStatusBadge, legLabel } from "./labels";
import { refreshTransport } from "./queries";
import type { Transfer, TransferLeg } from "./trip-queries";

// One ride of a transfer, with its own status (design p.42).
export function LegCard({ transfer, leg }: { transfer: Transfer; leg: TransferLeg }) {
  const title = legLabel(leg.direction, transfer.legs.length);
  const open = transfer.status === "scheduled" || transfer.status === "in_progress";
  const titleId = `leg-${leg.id}-title`;
  return (
    <Card role="region" aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle id={titleId}>{title}</CardTitle>
        <CardDescription>
          {formatCalendarDate(leg.serviceDate)}, pickup {formatTime(leg.pickupTime)}
        </CardDescription>
        <CardAction>
          <LegStatusBadge value={leg.status} />
        </CardAction>
      </CardHeader>
      <CardContent>
        <DetailList
          rows={[
            ["Route", `${leg.pickup} → ${leg.dropoff}`],
            [
              "Driver",
              leg.driver?.name ?? (
                <Badge key="driver" variant="destructive">
                  Unassigned
                </Badge>
              ),
            ],
            ["Vehicle", vehicleText(leg.driver)],
            ["Note", leg.note ?? "None"],
          ]}
        />
      </CardContent>
      {open && leg.status !== "cancelled" && <LegActions transfer={transfer} leg={leg} />}
    </Card>
  );
}

function vehicleText(driver: TransferLeg["driver"]) {
  const parts = [driver?.vehicle, driver?.plate].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Not given";
}

function LegActions({ transfer, leg }: { transfer: Transfer; leg: TransferLeg }) {
  const queryClient = useQueryClient();
  const done = leg.status === "completed";
  const route = client.transport.legs[":id"];
  const request = { param: { id: leg.id }, json: { version: leg.version } };
  const toggle = useMutation({
    mutationFn: () => expectOk(done ? route.undo.$post(request) : route.done.$post(request)),
    // Also after a failure: someone else may have changed the leg, so show its current state.
    onSettled: () => refreshTransport(queryClient),
    onError: (error) =>
      toast.add({ type: "error", title: "The leg wasn't changed", description: error.message }),
  });
  const waiting = leg.serviceDate > todayInNassau();
  const hint = done
    ? null
    : leg.status === "pending"
      ? "Assign a driver first"
      : waiting
        ? `Available from ${formatCalendarDate(leg.serviceDate)}`
        : null;
  const canCancel =
    !done && transfer.legs.some((other) => other.id !== leg.id && other.status !== "cancelled");
  const title = legLabel(leg.direction, transfer.legs.length).toLowerCase();

  return (
    <CardFooter className="flex-wrap justify-end gap-2 border-t">
      {hint && <p className="mr-auto text-sm text-muted-foreground">{hint}</p>}
      {canCancel && (
        <ConfirmButton
          variant="ghost"
          size="sm"
          title={`Cancel the ${title} leg?`}
          description={`The other leg stays. The client charge stays ${formatMoney(transfer.chargeMinor, transfer.currency)}. This can't be undone.`}
          confirm="Cancel this leg"
          destructive
          action={async () => {
            await expectOk(route.cancel.$post(request));
            await refreshTransport(queryClient);
          }}
          failure="The leg wasn't cancelled"
        >
          Cancel leg
        </ConfirmButton>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={Boolean(hint) || toggle.isPending}
        onClick={() => toggle.mutate()}
      >
        {toggle.isPending && <Spinner data-icon="inline-start" />}
        {done ? "Undo" : "Mark done"}
      </Button>
    </CardFooter>
  );
}
```

- [ ] **Step 8: Write the timeline**

Create `web/src/features/transport/transfer-timeline.tsx`:

```tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCalendarDate, formatDateTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { legLabel } from "./labels";
import type { LegStatus, Transfer } from "./trip-queries";

type Step = { title: string; detail: string; done: boolean };

const legWord: Record<LegStatus, string> = {
  pending: "pending",
  assigned: "assigned",
  completed: "done",
  cancelled: "cancelled",
};

// "Arrival assigned, return pending"
function legsText({ legs }: Transfer) {
  const text = legs
    .map((leg) => `${legLabel(leg.direction, legs.length).toLowerCase()} ${legWord[leg.status]}`)
    .join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function stepsOf(transfer: Transfer): Step[] {
  const charge = formatMoney(transfer.chargeMinor, transfer.currency);
  const steps: Step[] = [
    { title: "Request received", detail: formatDateTime(transfer.requestedAt), done: true },
    {
      title: `Quote sent, ${charge}`,
      detail: transfer.quoteSentAt ? formatDateTime(transfer.quoteSentAt) : "Date not recorded",
      done: true,
    },
    {
      title: "Accepted",
      detail: `${formatDateTime(transfer.acceptedAt)} · recorded by ${transfer.acceptedByName}`,
      done: true,
    },
  ];
  if (transfer.status === "cancelled") {
    const when = transfer.cancelledAt ? formatDateTime(transfer.cancelledAt) : "";
    return [
      ...steps,
      {
        title: "Cancelled",
        detail: `${when} by ${transfer.cancelledByName}: ${transfer.cancelReason}`,
        done: true,
      },
    ];
  }
  return [
    ...steps,
    {
      title: "Drivers assigned",
      detail: legsText(transfer),
      done: transfer.legs.every((leg) => leg.status !== "pending"),
    },
    {
      title: "Completed",
      detail: transfer.completedOn
        ? formatCalendarDate(transfer.completedOn)
        : "After the last leg, from Expenses and completion",
      done: transfer.status === "completed",
    },
  ];
}

// Where the transfer is, from request to completed trip (design p.42).
export function TransferTimeline({ transfer }: { transfer: Transfer }) {
  return (
    <Card role="region" aria-labelledby="timeline-title">
      <CardHeader>
        <CardTitle id="timeline-title">Status</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="flex flex-col">
          {stepsOf(transfer).map((step) => (
            <li
              key={step.title}
              className="relative flex gap-3 pb-6 last:pb-0 not-last:before:absolute not-last:before:top-4 not-last:before:bottom-0 not-last:before:left-[5px] not-last:before:w-px not-last:before:bg-border"
            >
              <span
                aria-hidden="true"
                className={cn(
                  "mt-1.5 size-[11px] shrink-0 rounded-full border-2",
                  step.done ? "border-chart-1 bg-chart-1" : "border-muted-foreground/40 bg-card",
                )}
              />
              <div className="min-w-0">
                <p className="font-medium">
                  {step.title}
                  {!step.done && <span className="sr-only"> (not yet)</span>}
                </p>
                <p className="text-sm break-words text-muted-foreground">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
```

The test looks for "recorded by" and "Arrival assigned, return pending" as full strings, so keep each `detail` in one text node.

- [ ] **Step 9: Write the status card**

Create `web/src/features/transport/operational-status-card.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { client, fieldError, readJson } from "@/lib/api";
import { requireValues, useFocusFirstInvalid } from "@/lib/form";
import { TransferStatusBadge, transferStatusLabel } from "./labels";
import { refreshTransport } from "./queries";
import type { Transfer } from "./trip-queries";

const statusItems = (["scheduled", "in_progress", "completed", "cancelled"] as const).map(
  (value) => ({ value, label: transferStatusLabel[value] }),
);

// Staff set Scheduled, In progress and Cancelled here. Completed comes from A35, which needs
// costs and a date (spec, "Statuses").
export function OperationalStatusCard({ transfer }: { transfer: Transfer }) {
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const open = transfer.status === "scheduled" || transfer.status === "in_progress";
  const save = useMutation({
    mutationFn: (status: "scheduled" | "in_progress") =>
      readJson(
        client.transport.bookings[":id"].$patch({
          param: { id: transfer.id },
          json: { status, version: transfer.version },
        }),
      ),
    onSettled: () => refreshTransport(queryClient),
    onError: (error) =>
      toast.add({ type: "error", title: "The status wasn't changed", description: error.message }),
  });

  return (
    <Card role="region" aria-labelledby="operational-title">
      <CardHeader>
        <CardTitle id="operational-title">Operational status</CardTitle>
      </CardHeader>
      <CardContent>
        {open ? (
          <Field>
            <FieldLabel htmlFor="operational-status">Status</FieldLabel>
            <Select
              items={statusItems}
              // Shows the new choice while it saves, so it doesn't jump back and forth.
              value={save.isPending ? save.variables : transfer.status}
              onValueChange={(value) => {
                if (value === "cancelled") setCancelling(true);
                else if (value === "scheduled" || value === "in_progress") save.mutate(value);
              }}
            >
              <SelectTrigger
                id="operational-status"
                aria-label="Status"
                className="w-full"
                disabled={save.isPending}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {statusItems.map((item) => (
                    <SelectItem
                      key={item.value}
                      value={item.value}
                      disabled={item.value === "completed"}
                    >
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <FieldDescription>Completed is set from Expenses and completion.</FieldDescription>
          </Field>
        ) : (
          <TransferStatusBadge value={transfer.status} />
        )}
      </CardContent>
      <Dialog open={cancelling} onOpenChange={setCancelling}>
        <DialogContent>
          {cancelling && (
            <CancelTransferForm transfer={transfer} onDone={() => setCancelling(false)} />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function CancelTransferForm({ transfer, onDone }: { transfer: Transfer; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [reason, setReason] = useState("");
  const cancel = useMutation({
    mutationFn: async () => {
      requireValues({ reason }, { reason: "Give a reason for cancelling." });
      return readJson(
        client.transport.bookings[":id"].cancel.$post({
          param: { id: transfer.id },
          json: { reason, version: transfer.version },
        }),
      );
    },
    onSuccess: async () => {
      await refreshTransport(queryClient);
      toast.add({ type: "success", title: "Transfer cancelled." });
      onDone();
    },
  });
  useFocusFirstInvalid(formRef, cancel.error);
  const reasonError = fieldError(cancel.error, "reason");
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!cancel.isPending) cancel.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Cancel {transfer.reference}?</DialogTitle>
        <DialogDescription>
          Its legs are cancelled and it leaves the profit figures. The guest isn't told, so contact
          them and the drivers yourself. This can't be undone.
        </DialogDescription>
      </DialogHeader>
      <FormAlert
        error={cancel.error}
        conflict={{ subject: "transfer", onReload: () => refreshTransport(queryClient) }}
      />
      <Field data-invalid={Boolean(reasonError)}>
        <FieldLabel htmlFor="cancel-reason">Reason</FieldLabel>
        <Textarea
          id="cancel-reason"
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={Boolean(reasonError)}
        />
        <FieldError>{reasonError}</FieldError>
      </Field>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Go back</DialogClose>
        <Button type="submit" variant="destructive" disabled={cancel.isPending}>
          {cancel.isPending && <Spinner data-icon="inline-start" />}
          Cancel transfer
        </Button>
      </DialogFooter>
    </form>
  );
}
```

- [ ] **Step 10: Write the booking card**

Create `web/src/features/transport/trip-booking-card.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { DetailList } from "@/components/detail-list";
import { FormAlert } from "@/components/form-alert";
import { SearchPicker } from "@/components/search-picker";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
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
import { bookingOptionsQuery } from "@/features/bookings/queries";
import { client, fieldError, readJson, validationError } from "@/lib/api";
import { formatMoney } from "@/lib/money";
import { refreshTransport } from "./queries";
import type { Transfer } from "./trip-queries";

const textLink = "font-medium underline underline-offset-4";

function useLinkBooking(transfer: Transfer, onDone?: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    // null removes the link; undefined means nothing was chosen yet.
    mutationFn: async (bookingId: string | null | undefined) => {
      if (bookingId === undefined) throw validationError({ bookingId: ["Choose a booking."] });
      return readJson(
        client.transport.bookings[":id"].$patch({
          param: { id: transfer.id },
          json: { bookingId, version: transfer.version },
        }),
      );
    },
    onSuccess: async () => {
      await refreshTransport(queryClient);
      onDone?.();
    },
  });
}

// The linked trip booking, the price and what is known about payment (design p.42).
export function TripBookingCard({ transfer }: { transfer: Transfer }) {
  const { tripBooking, legs } = transfer;
  const editable = transfer.status !== "cancelled";
  const unlink = useLinkBooking(transfer);
  return (
    <Card role="region" aria-labelledby="trip-booking-title">
      <CardHeader>
        <CardTitle id="trip-booking-title">Booking</CardTitle>
      </CardHeader>
      <CardContent>
        <DetailList
          rows={[
            [
              "Linked booking",
              tripBooking ? (
                <Link
                  key="booking"
                  to="/admin/bookings/$bookingId"
                  params={{ bookingId: tripBooking.id }}
                  className={textLink}
                >
                  {`${tripBooking.reference} · ${tripBooking.title}`}
                </Link>
              ) : (
                "None"
              ),
            ],
            [
              "Client",
              tripBooking ? (
                <Link
                  key="client"
                  to="/admin/clients/$clientId"
                  params={{ clientId: tripBooking.client.id }}
                  className={textLink}
                >
                  {tripBooking.client.name}
                </Link>
              ) : (
                "Guest, no client account"
              ),
            ],
            [
              "Quote",
              `${formatMoney(transfer.chargeMinor, transfer.currency)} (${legs.length} ${legs.length === 1 ? "leg" : "legs"})`,
            ],
            // True for every transfer until Stage 4 can take a payment.
            ["Payment", "No payment recorded"],
            ["Receipt", "None"],
          ]}
        />
        {unlink.error && (
          <p role="alert" className="mt-3 text-sm text-destructive">
            The link wasn't removed. {unlink.error.message}
          </p>
        )}
      </CardContent>
      <CardFooter className="flex-wrap gap-2 border-t">
        <Link
          to="/admin/transport/requests"
          search={{ request: transfer.requestId }}
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          View request
        </Link>
        {editable && <LinkBookingDialog transfer={transfer} />}
        {editable && tripBooking && (
          <Button
            variant="ghost"
            size="sm"
            disabled={unlink.isPending}
            onClick={() => unlink.mutate(null)}
          >
            Remove link
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

function LinkBookingDialog({ transfer }: { transfer: Transfer }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" />}>
        {transfer.tripBooking ? "Change booking" : "Link a booking"}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {open && <LinkBookingForm transfer={transfer} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function LinkBookingForm({ transfer, onDone }: { transfer: Transfer; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [bookingId, setBookingId] = useState<string>();
  const link = useLinkBooking(transfer, () => {
    toast.add({ type: "success", title: "Booking linked." });
    onDone();
  });
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!link.isPending) link.mutate(bookingId);
      }}
    >
      <DialogHeader>
        <DialogTitle>Link a trip booking</DialogTitle>
        <DialogDescription>
          For a guest who is also a client with a trip. The transfer's price isn't added to the
          booking's total.
        </DialogDescription>
      </DialogHeader>
      <FormAlert
        error={link.error}
        conflict={{ subject: "transfer", onReload: () => refreshTransport(queryClient) }}
      />
      <SearchPicker
        name="trip-booking"
        label="Booking"
        placeholder="Search reference, trip or client"
        hint="Type a booking reference, trip or client name to find it."
        noMatches="No booking matches. Archived bookings can't be linked."
        loadErrorText="Bookings didn't load."
        search={bookingOptionsQuery}
        renderOption={(option) => ({
          title: `${option.reference} · ${option.title}`,
          detail: option.clientName,
        })}
        onPick={(option) => setBookingId(option.id)}
        error={fieldError(link.error, "bookingId")}
      />
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={link.isPending}>
          {link.isPending && <Spinner data-icon="inline-start" />}
          Link booking
        </Button>
      </DialogFooter>
    </form>
  );
}
```

- [ ] **Step 11: Write the page**

Create `web/src/routes/admin/_staff/transport/bookings/$transferId/index.tsx`:

```tsx
import { createFileRoute, Link } from "@tanstack/react-router";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { routeText, TransferStatusBadge, transferTypeLabel } from "@/features/transport/labels";
import { LegCard } from "@/features/transport/leg-card";
import { OperationalStatusCard } from "@/features/transport/operational-status-card";
import { TransferPage } from "@/features/transport/transfer-page";
import { TransferTimeline } from "@/features/transport/transfer-timeline";
import { TripBookingCard } from "@/features/transport/trip-booking-card";
import type { Transfer } from "@/features/transport/trip-queries";

// A32 Transportation booking (design p.42).
export const Route = createFileRoute("/admin/_staff/transport/bookings/$transferId/")({
  component: TransferDetailPage,
});

function TransferDetailPage() {
  const { transferId } = Route.useParams();
  return (
    <TransferPage transferId={transferId} title="Transfer">
      {(transfer) => <TransferDetail transfer={transfer} />}
    </TransferPage>
  );
}

function TransferDetail({ transfer }: { transfer: Transfer }) {
  const open = transfer.status === "scheduled" || transfer.status === "in_progress";
  // The day that needs a driver, or the first day when every leg has one.
  const day = transfer.legs.find((leg) => leg.status === "pending") ?? transfer.legs[0];
  return (
    <>
      <PageHeader
        back={
          <BackLink to="/admin/transport/requests" search={{ status: "all" }}>
            Requests
          </BackLink>
        }
        title={`${transfer.reference} · ${transfer.guestName}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {transferTypeLabel[transfer.transferType]} · {routeText(transfer)}
            <TransferStatusBadge value={transfer.status} />
          </span>
        }
        actions={
          open &&
          day && (
            <Link
              to="/admin/transport/assignment"
              search={{ date: day.serviceDate }}
              className={buttonVariants()}
            >
              Assign drivers
            </Link>
          )
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-6">
          <div className="grid gap-6 md:grid-cols-2">
            {transfer.legs.map((leg) => (
              <LegCard key={leg.id} transfer={transfer} leg={leg} />
            ))}
          </div>
          <TransferTimeline transfer={transfer} />
        </div>
        <div className="flex flex-col gap-6">
          <TripBookingCard transfer={transfer} />
          <OperationalStatusCard transfer={transfer} />
        </div>
      </div>
    </>
  );
}
```

- [ ] **Step 12: Regenerate the routes, run the tests, commit**

Run: `bun run build:web && bun run --cwd web test && bun run typecheck && bun run lint`
Expected: PASS.

```bash
git add web
git commit -m "feat(web): record quote acceptance, and the A32 transfer page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 12: A35 Expenses and completion

**Files:**
- Create: `web/src/features/transport/costs.ts`, `costs-form.tsx`, `expenses-section.tsx`, `attachments-section.tsx` (all in `web/src/features/transport/`), `web/src/routes/admin/_staff/transport/bookings/$transferId/costs.tsx`
- Modify: `web/src/features/transport/labels.tsx`, `operational-status-card.tsx`, `web/src/lib/form.ts`
- Test: `web/test/transfer-costs.test.ts`, `web/test/transfer-costs-page.test.tsx`

**Interfaces:**
- Consumes: Task 6's routes; `TransferPage`, `ConfirmButton`, `Transfer` (Task 11); `UnsavedChanges`, `InternalBadge`.
- Produces: `tripFigures(chargeMinor, legs, expenseAmounts)`, the same as the API's; `marginPercent(profitMinor, chargeMinor)`; `expenseCategoryLabel`.

- [ ] **Step 1: Write the failing arithmetic tests**

Create `web/test/transfer-costs.test.ts`. The first four tests are the API's own (`api/test/transport-costs.test.ts`), so the two formulas can't drift apart:

```ts
import { expect, test } from "bun:test";
import { marginPercent, tripFigures } from "@/features/transport/costs";
import type { LegStatus } from "@/features/transport/trip-queries";

const leg = (driverPayableMinor: number | null, status: LegStatus = "assigned") => ({
  status,
  driverPayableMinor,
});

test("profit is the charge less every driver's pay and every expense", () => {
  expect(tripFigures(14000, [leg(3500), leg(3500)], [1200, 500])).toEqual({
    driverPayableMinor: 7000,
    expensesMinor: 1700,
    profitMinor: 5300,
    missingPayables: 0,
  });
});

test("a missing payable is counted as missing, and 0 is not missing", () => {
  expect(tripFigures(14000, [leg(3500), leg(null)], [])).toMatchObject({
    profitMinor: 10500,
    missingPayables: 1,
  });
  expect(tripFigures(14000, [leg(3500), leg(0)], [])).toMatchObject({ missingPayables: 0 });
});

test("profit can be negative", () => {
  expect(tripFigures(5000, [leg(6000)], [1])).toMatchObject({ profitMinor: -1001 });
});

test("a cancelled leg needs no payable, but one that was entered still counts", () => {
  expect(tripFigures(14000, [leg(3500), leg(null, "cancelled")], [])).toMatchObject({
    profitMinor: 10500,
    missingPayables: 0,
  });
  expect(tripFigures(14000, [leg(3500), leg(1000, "cancelled")], [])).toMatchObject({
    profitMinor: 9500,
    missingPayables: 0,
  });
});

test("the margin is a whole percent, and 0 when nothing was charged", () => {
  expect(marginPercent(5300, 14000)).toBe(38);
  expect(marginPercent(-1001, 5000)).toBe(-20);
  expect(marginPercent(0, 0)).toBe(0);
});
```

Run: `bun run --cwd web test test/transfer-costs.test.ts`
Expected: FAIL, the module doesn't exist.

- [ ] **Step 2: Write `costs.ts`**

Create `web/src/features/transport/costs.ts`:

```ts
import type { LegStatus } from "./trip-queries";

type PaidLeg = { status: LegStatus; driverPayableMinor: number | null };

const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);

// Estimated profit = client charge − driver payable − recorded expenses, in cents. The same
// formula as the API (api/src/transport/costs.ts), so A35 can update while staff type. Keep the
// two and their tests in step.
export function tripFigures(chargeMinor: number, legs: PaidLeg[], expenseAmounts: number[]) {
  const driverPayableMinor = sum(legs.map((leg) => leg.driverPayableMinor ?? 0));
  const expensesMinor = sum(expenseAmounts);
  return {
    driverPayableMinor,
    expensesMinor,
    profitMinor: chargeMinor - driverPayableMinor - expensesMinor,
    missingPayables: legs.filter(
      (leg) => leg.status !== "cancelled" && leg.driverPayableMinor === null,
    ).length,
  };
}

// Profit as a whole percent of the charge, for display.
export const marginPercent = (profitMinor: number, chargeMinor: number) =>
  chargeMinor === 0 ? 0 : Math.round((profitMinor / chargeMinor) * 100);
```

Run the test again. Expected: PASS.

- [ ] **Step 3: Write the failing page tests**

Create `web/test/transfer-costs-page.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { todayInNassau } from "@/lib/format";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { transferLegRecord, transferRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const DETAIL = "GET /api/v1/transport/bookings/t1";
const PATCH = "PATCH /api/v1/transport/bookings/t1";
const COMPLETE = "POST /api/v1/transport/bookings/t1/complete";
const URL = "/admin/transport/bookings/t1/costs";

const keno = { id: "dr2", name: "Keno Smith", vehicle: null, plate: null };
const legs = (arrival: number | null = null, back: number | null = null) => [
  transferLegRecord({ driverPayableMinor: arrival }),
  transferLegRecord({
    id: "l2",
    version: 4,
    direction: "departure",
    serviceDate: "2026-03-19",
    driver: keno,
    driverPayableMinor: back,
  }),
];
const fuel = { id: "e1", category: "fuel", amountMinor: 1200, note: "Both legs" };
const parking = { id: "e2", category: "parking", amountMinor: 500, note: null };
const transfer =
  (overrides: Record<string, unknown> = {}) =>
  () =>
    json({ data: transferRecord({ legs: legs(), expenses: [fuel, parking], ...overrides }) });

const ARRIVAL = "Arrival · Dion Clarke";
const RETURN = "Return · Keno Smith";
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const profit = () => screen.getByRole("region", { name: "Estimated profit" });
const sent = (method: string) => api?.requests.filter((r) => r.method === method) ?? [];

test("profit follows the driver pay as staff type, and says what is missing", async () => {
  api = fakeApi({ ...session, [DETAIL]: transfer() });
  renderApp(URL);
  expect(await screen.findByRole("heading", { name: "Expenses and completion" })).toBeDefined();
  expect(within(profit()).getByText("Internal")).toBeDefined();
  expect(
    within(profit()).getByText("Driver payable is missing for 2 legs, so this will drop."),
  ).toBeDefined();

  type(ARRIVAL, "35");
  type(RETURN, "35.00");
  expect(within(profit()).getByText("−$70.00")).toBeDefined();
  expect(within(profit()).getByText("−$17.00")).toBeDefined();
  expect(within(profit()).getByText("$53.00")).toBeDefined();
  expect(within(profit()).getByText(/38% margin/)).toBeDefined();
  expect(within(profit()).queryByText(/is missing/)).toBeNull();
});

test("saving sends only what changed, with each leg's version", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer(),
    [PATCH]: transfer({ legs: legs(null, 0), version: 2 }),
  });
  renderApp(URL);
  await screen.findByLabelText(RETURN);
  const save = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  type(RETURN, "0");
  type("Completion notes", "Waited at arrivals.");
  fireEvent.click(save);
  fireEvent.click(save);
  expect(
    await screen.findByText("Costs saved. The trip stays open until you mark it completed."),
  ).toBeDefined();
  expect(sent("PATCH").map((r) => r.body)).toEqual([
    {
      version: 1,
      driverPayables: [{ legId: "l2", version: 4, amountMinor: 0 }],
      completionNotes: "Waited at arrivals.",
    },
  ]);
});

test("an amount that isn't money is caught without a request", async () => {
  api = fakeApi({ ...session, [DETAIL]: transfer() });
  renderApp(URL);
  await screen.findByLabelText(ARRIVAL);
  type(ARRIVAL, "abc");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(
    await screen.findByText("Enter the driver's pay in dollars, like 35.00."),
  ).toBeDefined();
  expect(sent("PATCH")).toHaveLength(0);
});

test("a leg without a driver has no pay field, only a way to assign one", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({
      legs: [transferLegRecord({ status: "pending", driver: null })],
    }),
  });
  renderApp(URL);
  const link = await screen.findByRole("link", { name: "Assign a driver first" });
  expect(link.getAttribute("href")).toBe("/admin/transport/assignment?date=2026-03-14");
  expect(screen.queryByLabelText(/^Arrival ·/)).toBeNull();
});

test("marking completed sends the whole form, then the page shows it completed", async () => {
  let completed = false;
  const done = {
    status: "completed",
    version: 2,
    completedOn: todayInNassau(),
    legs: legs(3500, 3500),
  };
  api = fakeApi({
    ...session,
    [DETAIL]: () => (completed ? transfer(done)() : transfer()()),
    [COMPLETE]: () => {
      completed = true;
      return transfer(done)();
    },
  });
  renderApp(URL);
  await screen.findByLabelText(ARRIVAL);
  type(ARRIVAL, "35");
  type(RETURN, "35");
  fireEvent.click(screen.getByRole("button", { name: "Mark completed" }));
  expect(await screen.findByText("Trip completed.")).toBeDefined();
  expect(sent("POST")[0]?.body).toEqual({
    version: 1,
    completedOn: todayInNassau(),
    driverPayables: [
      { legId: "l1", version: 1, amountMinor: 3500 },
      { legId: "l2", version: 4, amountMinor: 3500 },
    ],
  });
  expect(await screen.findByRole("button", { name: "Reopen trip" })).toBeDefined();
  expect(screen.queryByRole("button", { name: "Mark completed" })).toBeNull();
});

test("what is missing shows on its own field", async () => {
  const message = "Enter what the driver is owed, even if it's 0.00.";
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({ legs: legs(3500) }),
    [COMPLETE]: () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        "payable.l2": [message],
        completedOn: ["The completed date can't be in the future."],
      }),
  });
  renderApp(URL);
  await screen.findByLabelText(RETURN);
  fireEvent.click(screen.getByRole("button", { name: "Mark completed" }));
  expect(await screen.findByText(message)).toBeDefined();
  expect(screen.getByText("The completed date can't be in the future.")).toBeDefined();
  expect(screen.getByLabelText(RETURN).getAttribute("aria-invalid")).toBe("true");
});

test("an expense is added from the dialog and removed after a question", async () => {
  let expenses: object[] = [];
  let version = 1;
  const current = () => transfer({ expenses, version })();
  api = fakeApi({
    ...session,
    [DETAIL]: current,
    "POST /api/v1/transport/bookings/t1/expenses": () => {
      expenses = [fuel];
      version = 2;
      return current();
    },
    "DELETE /api/v1/transport/expenses/e1": () => {
      expenses = [];
      version = 3;
      return noContent();
    },
  });
  renderApp(URL);
  expect(await screen.findByText("No expenses yet.")).toBeDefined();
  // Typed, not saved: adding an expense must not lose it.
  type(ARRIVAL, "35");
  fireEvent.click(screen.getByRole("button", { name: "Add expense" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Add expense" }));
  expect(await within(dialog).findByText("Enter the amount in dollars, like 12.00.")).toBeDefined();
  fireEvent.change(within(dialog).getByLabelText("Amount"), { target: { value: "12" } });
  fireEvent.change(within(dialog).getByLabelText("Note"), { target: { value: "Both legs" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Add expense" }));
  expect(await screen.findByRole("cell", { name: "Fuel" })).toBeDefined();
  expect(sent("POST")[0]?.body).toEqual({
    version: 1,
    category: "fuel",
    amountMinor: 1200,
    note: "Both legs",
  });
  expect((screen.getByLabelText(ARRIVAL) as HTMLInputElement).value).toBe("35");

  fireEvent.click(await screen.findByRole("button", { name: "Remove Fuel, $12.00" }));
  fireEvent.click(await screen.findByRole("button", { name: "Remove expense" }));
  expect(await screen.findByText("No expenses yet.")).toBeDefined();
});

test("a file uploads as soon as it is chosen, and a refused one says why", async () => {
  const receipt = {
    id: "a1",
    fileName: "parking-receipt.jpg",
    mimeType: "image/jpeg",
    sizeBytes: 131072,
    uploadedByName: "Simone Knowles",
    createdAt: "2026-03-19T20:00:00.000Z",
  };
  let uploads = 0;
  api = fakeApi({
    ...session,
    [DETAIL]: () => transfer({ attachments: uploads > 1 ? [receipt] : [] })(),
    "POST /api/v1/transport/bookings/t1/attachments": () => {
      uploads += 1;
      return uploads === 1
        ? apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
            file: ["Upload a PDF, JPG or PNG file."],
          })
        : transfer({ attachments: [receipt] })();
    },
  });
  renderApp(URL);
  const input = await screen.findByLabelText("Attachments");
  const choose = (name: string) =>
    fireEvent.change(input, { target: { files: [new File(["x"], name)] } });
  choose("notes.txt");
  expect(await screen.findByText("Upload a PDF, JPG or PNG file.")).toBeDefined();
  choose("parking-receipt.jpg");
  expect(await screen.findByText("parking-receipt.jpg")).toBeDefined();
  expect((sent("POST")[1]?.form?.get("file") as File).name).toBe("parking-receipt.jpg");
});

test("someone else's change is announced instead of overwritten", async () => {
  let theirs = false;
  api = fakeApi({
    ...session,
    [DETAIL]: () =>
      transfer(theirs ? { completionNotes: "Keno was early.", version: 2 } : {})(),
  });
  const { router } = renderApp(URL);
  await screen.findByLabelText(ARRIVAL);
  type("Completion notes", "Waited at arrivals.");
  theirs = true;
  await router.options.context.queryClient.refetchQueries({ queryKey: ["transport"] });
  expect(
    await screen.findByText("Someone else changed this trip while you were editing."),
  ).toBeDefined();
  expect((screen.getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Load their changes" }));
  await waitFor(() =>
    expect((screen.getByLabelText("Completion notes") as HTMLTextAreaElement).value).toBe(
      "Keno was early.",
    ),
  );
});

test("a cancelled trip is read only and gives the reason", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: transfer({
      status: "cancelled",
      cancelReason: "Flight cancelled",
      cancelledByName: "Simone Knowles",
      cancelledAt: "2026-03-10T14:00:00.000Z",
    }),
  });
  renderApp(URL);
  expect(
    await screen.findByText("This transfer was cancelled: Flight cancelled"),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Add expense" })).toBeNull();
  expect((screen.getByLabelText(ARRIVAL) as HTMLInputElement).disabled).toBe(true);
});
```

Run: `bun run --cwd web test test/transfer-costs-page.test.tsx`
Expected: FAIL; the route doesn't exist.

- [ ] **Step 4: Add the labels**

In `labels.tsx`, add `Transfer` to the type import from `./trip-queries`, and:

```tsx
export type ExpenseCategory = Transfer["expenses"][number]["category"];

export const expenseCategories = [
  "fuel",
  "tolls",
  "parking",
  "airport_fee",
  "other",
] as const satisfies readonly ExpenseCategory[];

export const expenseCategoryLabel: Record<ExpenseCategory, string> = {
  fuel: "Fuel",
  tolls: "Tolls",
  parking: "Parking",
  airport_fee: "Airport fee",
  other: "Other",
};
```

- [ ] **Step 5: Write the expenses section**

Create `web/src/features/transport/expenses-section.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/components/ui/toast";
import { client, expectOk, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { formatMoney, parseMoney } from "@/lib/money";
import { type ExpenseCategory, expenseCategories, expenseCategoryLabel } from "./labels";
import { refreshTransport } from "./queries";
import type { Transfer } from "./trip-queries";

type SectionProps = { transfer: Transfer; editable: boolean };

// Expenses save at once, apart from the form around them (spec, "Costs and profit").
export function ExpensesSection({ transfer, editable }: SectionProps) {
  const queryClient = useQueryClient();
  return (
    <section aria-labelledby="expenses-title" className="flex flex-col gap-3">
      <h3 id="expenses-title" className="font-semibold">
        Expenses
      </h3>
      {transfer.expenses.length === 0 ? (
        <p className="text-muted-foreground">No expenses yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              {editable && (
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {transfer.expenses.map((expense) => {
              const label = expenseCategoryLabel[expense.category];
              const amount = formatMoney(expense.amountMinor, transfer.currency);
              return (
                <TableRow key={expense.id}>
                  <TableCell>{label}</TableCell>
                  <TableCell className="min-w-40 break-words whitespace-normal text-muted-foreground">
                    {expense.note}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{amount}</TableCell>
                  {editable && (
                    <TableCell className="text-right">
                      <ConfirmButton
                        variant="ghost"
                        size="sm"
                        label={`Remove ${label}, ${amount}`}
                        title={`Remove this ${amount} expense?`}
                        description="It stops counting against the profit. The record is kept with your name and the date."
                        confirm="Remove expense"
                        destructive
                        action={async () => {
                          await expectOk(
                            client.transport.expenses[":id"].$delete({ param: { id: expense.id } }),
                          );
                          await refreshTransport(queryClient);
                        }}
                        failure="The expense wasn't removed"
                      >
                        Remove
                      </ConfirmButton>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
      {editable && <AddExpenseDialog transfer={transfer} />}
    </section>
  );
}

function AddExpenseDialog({ transfer }: { transfer: Transfer }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" className="w-fit" />}>
        <PlusIcon data-icon="inline-start" />
        Add expense
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        {open && <AddExpenseForm transfer={transfer} onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

const categoryOptions = expenseCategories.map((value) => ({
  value,
  label: expenseCategoryLabel[value],
}));

function AddExpenseForm({ transfer, onDone }: { transfer: Transfer; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [category, setCategory] = useState<ExpenseCategory>("fuel");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);
  const mutation = useMutation({
    mutationFn: async () => {
      const amountMinor = parseMoney(amount);
      if (amountMinor === null) {
        throw validationError({ amountMinor: ["Enter the amount in dollars, like 12.00."] });
      }
      return readJson(
        client.transport.bookings[":id"].expenses.$post({
          param: { id: transfer.id },
          json: { version: transfer.version, category, amountMinor, note },
        }),
      );
    },
    onSuccess: async () => {
      await refreshTransport(queryClient);
      toast.add({ type: "success", title: "Expense added. Estimated profit updated." });
      onDone();
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (name: string) => fieldError(mutation.error, name);
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (saving.current) return;
        saving.current = true;
        mutation.mutate();
      }}
    >
      <DialogHeader>
        <DialogTitle>Add an expense</DialogTitle>
        <DialogDescription>
          What {transfer.reference} cost Ka'Mello, apart from the driver's pay.
        </DialogDescription>
      </DialogHeader>
      <FormAlert
        error={mutation.error}
        conflict={{ subject: "trip", onReload: () => refreshTransport(queryClient) }}
      />
      <RadioChoices
        legend="Category"
        name="expense-category"
        options={categoryOptions}
        value={category}
        onChange={setCategory}
        error={error("category")}
      />
      <Field data-invalid={Boolean(error("amountMinor"))}>
        <FieldLabel htmlFor="expense-amount">Amount</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>{transfer.currency}</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            id="expense-amount"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            aria-invalid={Boolean(error("amountMinor"))}
          />
        </InputGroup>
        <FieldError>{error("amountMinor")}</FieldError>
      </Field>
      <Field data-invalid={Boolean(error("note"))}>
        <FieldLabel htmlFor="expense-note">Note</FieldLabel>
        <Input
          id="expense-note"
          maxLength={500}
          autoComplete="off"
          value={note}
          onChange={(event) => setNote(event.target.value)}
          aria-invalid={Boolean(error("note"))}
        />
        <FieldError>{error("note")}</FieldError>
      </Field>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Add expense
        </Button>
      </DialogFooter>
    </form>
  );
}
```

- [ ] **Step 6: Write the attachments section**

Create `web/src/features/transport/attachments-section.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ConfirmButton } from "@/components/confirm-button";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, expectOk, fieldError, readJson, validationError } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";
import { refreshTransport } from "./queries";
import type { Transfer } from "./trip-queries";

// The API refuses larger files too; checking here saves uploading 10 MB just to hear no.
const MAX_BYTES = 10 * 1024 * 1024;

type Attachment = Transfer["attachments"][number];

// Receipts and notes, always staff only. A file uploads as soon as it is chosen.
export function AttachmentsSection({
  transfer,
  editable,
}: {
  transfer: Transfer;
  editable: boolean;
}) {
  const queryClient = useQueryClient();
  const upload = useMutation({
    mutationFn: (file: File) => {
      if (file.size > MAX_BYTES) {
        throw validationError({ file: ["Choose a file of 10 MB or less."] });
      }
      return readJson(
        client.transport.bookings[":id"].attachments.$post({
          param: { id: transfer.id },
          form: { file },
        }),
      );
    },
    onSuccess: () => refreshTransport(queryClient),
  });
  // A refused file's reason, or the whole error when no field is to blame (offline, conflict).
  const problem = upload.error && (fieldError(upload.error, "file") ?? upload.error.message);

  return (
    <div className="flex flex-col gap-3">
      {editable ? (
        <Field data-invalid={Boolean(problem)}>
          <FieldLabel htmlFor="transfer-attachment">Attachments</FieldLabel>
          <Input
            id="transfer-attachment"
            type="file"
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            disabled={upload.isPending}
            aria-invalid={Boolean(problem)}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              if (file) upload.mutate(file);
              // Empties the field, so choosing the same file again after a failure still works.
              event.currentTarget.value = "";
            }}
          />
          {problem ? (
            <FieldError>{problem}</FieldError>
          ) : (
            <FieldDescription>
              {upload.isPending
                ? "Uploading…"
                : "Optional. Receipts or notes: PDF, JPG or PNG, up to 10 MB."}
            </FieldDescription>
          )}
        </Field>
      ) : (
        <p className="font-medium">Attachments</p>
      )}
      {transfer.attachments.length === 0 ? (
        !editable && <p className="text-muted-foreground">None</p>
      ) : (
        <ul className="divide-y">
          {transfer.attachments.map((attachment) => (
            <AttachmentRow key={attachment.id} attachment={attachment} editable={editable} />
          ))}
        </ul>
      )}
    </div>
  );
}

function AttachmentRow({ attachment, editable }: { attachment: Attachment; editable: boolean }) {
  const queryClient = useQueryClient();
  const route = client.transport.attachments[":id"];
  const param = { id: attachment.id };
  const download = useMutation({
    mutationFn: async () => (await readJson(route.download.$get({ param }))).data.url,
    // The link answers with Content-Disposition: attachment, so the page stays where it is.
    onSuccess: (url) => window.location.assign(url),
    onError: (error) =>
      toast.add({ type: "error", title: "The download didn't start", description: error.message }),
  });
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <div className="min-w-0">
        <p className="break-words">{attachment.fileName}</p>
        <p className="text-xs text-muted-foreground">
          {formatBytes(attachment.sizeBytes)} · added {formatDate(attachment.createdAt)} by{" "}
          {attachment.uploadedByName}
        </p>
      </div>
      <div className="flex gap-1">
        <Button
          variant="ghost"
          size="sm"
          disabled={download.isPending}
          aria-label={`Download ${attachment.fileName}`}
          onClick={() => download.mutate()}
        >
          {download.isPending && <Spinner data-icon="inline-start" />}
          Download
        </Button>
        {editable && (
          <ConfirmButton
            variant="ghost"
            size="sm"
            label={`Archive ${attachment.fileName}`}
            title={`Archive ${attachment.fileName}?`}
            description="It disappears from this trip. The file is kept with the trip's history."
            confirm="Archive file"
            destructive
            action={async () => {
              await expectOk(route.$delete({ param }));
              await refreshTransport(queryClient);
            }}
            failure="The file wasn't archived"
          >
            Archive
          </ConfirmButton>
        )}
      </div>
    </li>
  );
}
```

- [ ] **Step 7: Write the form**

In `web/src/lib/form.ts`, `useFocusFirstInvalid` only needs an element to search in. Change its first parameter to `formRef: RefObject<HTMLElement | null>`; every current caller still fits.

Create `web/src/features/transport/costs-form.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { CircleAlertIcon, InfoIcon } from "lucide-react";
import { useRef, useState } from "react";
import { ConfirmButton } from "@/components/confirm-button";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { InternalBadge } from "@/components/internal-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { UnsavedChanges } from "@/components/unsaved-changes";
import { client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { todayInNassau } from "@/lib/format";
import { formatMoney, parseMoney, toMoneyInput } from "@/lib/money";
import { AttachmentsSection } from "./attachments-section";
import { marginPercent, tripFigures } from "./costs";
import { ExpensesSection } from "./expenses-section";
import { legLabel } from "./labels";
import { refreshTransport } from "./queries";
import { type Transfer, type TransferLeg, transferQuery } from "./trip-queries";

// $100,000.00, the API's limit.
const MAX_PAYABLE_MINOR = 10_000_000;

type Draft = {
  // What is typed for each leg, by leg id. Empty means not entered.
  payables: Record<string, string>;
  completedOn: string;
  notes: string;
};

const payableText = (leg: TransferLeg) =>
  leg.driverPayableMinor === null ? "" : toMoneyInput(leg.driverPayableMinor);

const startingDraft = (transfer: Transfer): Draft => ({
  payables: Object.fromEntries(transfer.legs.map((leg) => [leg.id, payableText(leg)])),
  completedOn: transfer.completedOn ?? todayInNassau(),
  notes: transfer.completionNotes ?? "",
});

// Everything this form edits, as saved. Adding an expense or a file changes the transfer but not
// this, so it never disturbs what staff have typed.
const savedState = (transfer: Transfer) =>
  JSON.stringify([
    transfer.status,
    transfer.completedOn,
    transfer.completionNotes,
    transfer.legs.map((leg) => [leg.id, leg.version]),
  ]);

type Payable = { legId: string; version: number; amountMinor: number | null };

// The payables that differ from what is saved. An unreadable amount is a problem on its field.
function changedPayables(transfer: Transfer, draft: Draft) {
  const problems: FieldErrors = {};
  const payables: Payable[] = [];
  for (const leg of transfer.legs) {
    const text = (draft.payables[leg.id] ?? "").trim();
    const amountMinor = text === "" ? null : parseMoney(text);
    if (text !== "" && amountMinor === null) {
      problems[`payable.${leg.id}`] = ["Enter the driver's pay in dollars, like 35.00."];
    } else if (amountMinor !== null && amountMinor > MAX_PAYABLE_MINOR) {
      problems[`payable.${leg.id}`] = ["Keep the driver's pay at $100,000.00 or less."];
    } else if (amountMinor !== leg.driverPayableMinor) {
      payables.push({ legId: leg.id, version: leg.version, amountMinor });
    }
  }
  return { problems, payables };
}

// A35 Expenses and completion (design p.45).
export function CostsForm({ transfer }: { transfer: Transfer }) {
  const queryClient = useQueryClient();
  const fieldsRef = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState(() => startingDraft(transfer));
  // The transfer as it was when this draft started. Changes are measured against it.
  const [base, setBase] = useState(transfer);
  // TanStack Query sets isPending on a later tick, so a fast second click would still see false.
  const saving = useRef(false);

  const completed = transfer.status === "completed";
  const editable = transfer.status !== "cancelled";
  const { problems, payables } = changedPayables(base, draft);
  const notesChanged = draft.notes.trim() !== (base.completionNotes ?? "");
  // Until the trip is completed the date is only a suggestion, so it isn't an unsaved change.
  const dateChanged = base.status === "completed" && draft.completedOn !== base.completedOn;
  const changed =
    payables.length > 0 || Object.keys(problems).length > 0 || notesChanged || dateChanged;

  const startOver = (latest: Transfer) => {
    setDraft(startingDraft(latest));
    setBase(latest);
  };

  const mutation = useMutation({
    mutationFn: async (intent: "save" | "complete") => {
      if (Object.keys(problems).length > 0) throw validationError(problems);
      const param = { id: transfer.id };
      const notes = notesChanged ? { completionNotes: draft.notes } : {};
      const { version } = transfer;
      if (intent === "complete") {
        const json = { version, completedOn: draft.completedOn, driverPayables: payables, ...notes };
        return (
          await readJson(client.transport.bookings[":id"].complete.$post({ param, json }))
        ).data;
      }
      const json = {
        version,
        ...(payables.length > 0 ? { driverPayables: payables } : {}),
        ...notes,
        ...(dateChanged ? { completedOn: draft.completedOn } : {}),
      };
      return (await readJson(client.transport.bookings[":id"].$patch({ param, json }))).data;
    },
    onSuccess: async (saved, intent) => {
      await refreshTransport(queryClient);
      startOver(saved);
      toast.add({
        type: "success",
        title:
          intent === "complete"
            ? "Trip completed."
            : completed
              ? "Changes saved."
              : "Costs saved. The trip stays open until you mark it completed.",
      });
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  // Someone else changed what this form edits. Not while this form's own save is finishing. With
  // nothing typed, follow the new values; otherwise say so (below).
  const outdated = !mutation.isPending && savedState(base) !== savedState(transfer);
  if (outdated && !changed) startOver(transfer);
  useFocusFirstInvalid(fieldsRef, mutation.error);
  const submit = (intent: "save" | "complete") => {
    if (saving.current) return;
    saving.current = true;
    mutation.mutate(intent);
  };
  const busy = (intent: "save" | "complete") =>
    mutation.isPending && mutation.variables === intent;
  const error = (name: string) => fieldError(mutation.error, name);
  const loadTheirs = async () => {
    const latest = await queryClient.fetchQuery({ ...transferQuery(transfer.id), staleTime: 0 });
    mutation.reset();
    startOver(latest);
  };

  const figures = tripFigures(
    transfer.chargeMinor,
    transfer.legs.map((leg) => ({
      status: leg.status,
      driverPayableMinor: parseMoney(draft.payables[leg.id] ?? ""),
    })),
    transfer.expenses.map((expense) => expense.amountMinor),
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
      <Card>
        <CardHeader>
          <CardTitle>Costs and completion</CardTitle>
        </CardHeader>
        {/* No <form>: React sends the expense dialog's submit event up through its parents, so an
            outer form would save as well. */}
        <CardContent ref={fieldsRef} className="flex flex-col gap-6">
          {!editable && (
            <Alert>
              <InfoIcon />
              <AlertDescription>
                {`This transfer was cancelled: ${transfer.cancelReason}`}
              </AlertDescription>
            </Alert>
          )}
          {outdated && changed ? (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Someone else changed this trip while you were editing.</AlertTitle>
              <AlertDescription className="flex flex-col items-start">
                <p>Load their changes, then make yours again.</p>
                <Button variant="outline" size="sm" onClick={() => startOver(transfer)}>
                  Load their changes
                </Button>
              </AlertDescription>
            </Alert>
          ) : (
            <FormAlert
              error={mutation.error}
              conflict={{ subject: "trip", onReload: loadTheirs }}
            />
          )}
          <div className="grid gap-5 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="client-charge">Client charge</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>{transfer.currency}</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  id="client-charge"
                  readOnly
                  value={toMoneyInput(transfer.chargeMinor)}
                />
              </InputGroup>
              <FieldDescription>From the accepted quote.</FieldDescription>
            </Field>
          </div>
          <fieldset>
            <legend className="mb-3 font-semibold">Driver payable</legend>
            <div className="grid gap-5 sm:grid-cols-2">
              {transfer.legs.map((leg) => (
                <PayableField
                  key={leg.id}
                  leg={leg}
                  label={legLabel(leg.direction, transfer.legs.length)}
                  currency={transfer.currency}
                  value={draft.payables[leg.id] ?? ""}
                  error={error(`payable.${leg.id}`)}
                  disabled={!editable}
                  onChange={(text) =>
                    setDraft((previous) => ({
                      ...previous,
                      payables: { ...previous.payables, [leg.id]: text },
                    }))
                  }
                />
              ))}
            </div>
          </fieldset>
          <ExpensesSection transfer={transfer} editable={editable} />
          <div className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(error("completedOn"))}>
              <FieldLabel htmlFor="completed-on">Completed on</FieldLabel>
              {editable ? (
                <DatePicker
                  id="completed-on"
                  value={draft.completedOn}
                  onChange={(completedOn) => setDraft((previous) => ({ ...previous, completedOn }))}
                  max={todayInNassau()}
                  aria-invalid={Boolean(error("completedOn"))}
                />
              ) : (
                <p id="completed-on">Not completed</p>
              )}
              {error("completedOn") ? (
                <FieldError>{error("completedOn")}</FieldError>
              ) : (
                editable &&
                !completed && (
                  <FieldDescription>Saved when you mark the trip completed.</FieldDescription>
                )
              )}
            </Field>
            <AttachmentsSection transfer={transfer} editable={editable} />
          </div>
          <Field data-invalid={Boolean(error("completionNotes"))}>
            <FieldLabel htmlFor="completion-notes">Completion notes</FieldLabel>
            <Textarea
              id="completion-notes"
              maxLength={2000}
              disabled={!editable}
              value={draft.notes}
              onChange={(event) =>
                setDraft((previous) => ({ ...previous, notes: event.target.value }))
              }
              aria-invalid={Boolean(error("completionNotes"))}
            />
            <FieldError>{error("completionNotes")}</FieldError>
          </Field>
        </CardContent>
        {editable && (
          <CardFooter className="flex-wrap justify-end gap-2 border-t">
            {completed && !changed && <ReopenButton transfer={transfer} />}
            <Button
              variant={completed ? "default" : "outline"}
              disabled={!changed || outdated || mutation.isPending}
              onClick={() => submit("save")}
            >
              {busy("save") && <Spinner data-icon="inline-start" />}
              Save
            </Button>
            {!completed && (
              <Button
                disabled={(outdated && changed) || mutation.isPending}
                onClick={() => submit("complete")}
              >
                {busy("complete") && <Spinner data-icon="inline-start" />}
                Mark completed
              </Button>
            )}
          </CardFooter>
        )}
      </Card>
      <ProfitCard transfer={transfer} figures={figures} />
      <UnsavedChanges when={editable && changed} />
    </div>
  );
}

type PayableFieldProps = {
  leg: TransferLeg;
  // "Arrival", "Return" or "Departure".
  label: string;
  currency: string;
  value: string;
  error: string | undefined;
  disabled: boolean;
  onChange: (text: string) => void;
};

function PayableField({
  leg,
  label,
  currency,
  value,
  error,
  disabled,
  onChange,
}: PayableFieldProps) {
  if (!leg.driver) {
    return (
      <div className="flex flex-col gap-1">
        <p className="font-medium">{label}</p>
        {leg.status === "cancelled" ? (
          <p className="text-muted-foreground">Cancelled</p>
        ) : (
          <Link
            to="/admin/transport/assignment"
            search={{ date: leg.serviceDate }}
            className="w-fit font-medium underline underline-offset-4"
          >
            Assign a driver first
          </Link>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    );
  }
  const id = `payable-${leg.id}`;
  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel htmlFor={id}>{`${label} · ${leg.driver.name}`}</FieldLabel>
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText>{currency}</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          inputMode="decimal"
          autoComplete="off"
          disabled={disabled}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={Boolean(error)}
        />
      </InputGroup>
      {error ? (
        <FieldError>{error}</FieldError>
      ) : (
        leg.status === "cancelled" && (
          <FieldDescription>Cancelled. Fill this in only if the driver is owed.</FieldDescription>
        )
      )}
    </Field>
  );
}

function ReopenButton({ transfer }: { transfer: Transfer }) {
  const queryClient = useQueryClient();
  return (
    <ConfirmButton
      variant="ghost"
      title="Reopen this trip?"
      description="It goes back to In progress and its completed date is cleared. Its legs stay done."
      confirm="Reopen"
      action={async () => {
        await readJson(
          client.transport.bookings[":id"].reopen.$post({
            param: { id: transfer.id },
            json: { version: transfer.version },
          }),
        );
        await refreshTransport(queryClient);
      }}
      failure="The trip wasn't reopened"
    >
      Reopen trip
    </ConfirmButton>
  );
}

type ProfitCardProps = { transfer: Transfer; figures: ReturnType<typeof tripFigures> };

function ProfitCard({ transfer, figures }: ProfitCardProps) {
  const money = (minor: number) => formatMoney(minor, transfer.currency);
  // A zero cost shows as "$0.00", not "−$0.00".
  const cost = (minor: number) => money(minor === 0 ? 0 : -minor);
  const missing = figures.missingPayables;
  return (
    <Card role="region" aria-labelledby="profit-title">
      <CardHeader>
        <CardTitle id="profit-title">Estimated profit</CardTitle>
        <CardAction>
          <InternalBadge />
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-y-2 tabular-nums">
          <dt className="text-muted-foreground">Client charge</dt>
          <dd className="text-right">{money(transfer.chargeMinor)}</dd>
          <dt className="text-muted-foreground">Driver payable</dt>
          <dd className="text-right">{cost(figures.driverPayableMinor)}</dd>
          <dt className="text-muted-foreground">Expenses</dt>
          <dd className="text-right">{cost(figures.expensesMinor)}</dd>
          <dt className="border-t pt-2 font-semibold">Profit</dt>
          <dd className="border-t pt-2 text-right font-semibold">{money(figures.profitMinor)}</dd>
        </dl>
        {missing > 0 && (
          <p className="text-sm text-warning">
            {`Driver payable is missing for ${missing} ${missing === 1 ? "leg" : "legs"}, so this will drop.`}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          {`${marginPercent(figures.profitMinor, transfer.chargeMinor)}% margin. Collected cash isn't part of this estimate.`}
        </p>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 8: Write the page and link it from A32**

Create `web/src/routes/admin/_staff/transport/bookings/$transferId/costs.tsx`:

```tsx
import { createFileRoute } from "@tanstack/react-router";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { CostsForm } from "@/features/transport/costs-form";
import { transferTypeLabel } from "@/features/transport/labels";
import { TransferPage } from "@/features/transport/transfer-page";

// A35 Expenses and completion (design p.45).
export const Route = createFileRoute("/admin/_staff/transport/bookings/$transferId/costs")({
  component: CostsPage,
});

function CostsPage() {
  const { transferId } = Route.useParams();
  return (
    <TransferPage transferId={transferId} title="Expenses and completion">
      {(transfer) => (
        <>
          <PageHeader
            back={
              <BackLink to="/admin/transport/bookings/$transferId" params={{ transferId }}>
                {transfer.reference}
              </BackLink>
            }
            title="Expenses and completion"
            description={`${transfer.reference} · ${transfer.guestName} · ${transferTypeLabel[transfer.transferType]}`}
          />
          <CostsForm transfer={transfer} />
        </>
      )}
    </TransferPage>
  );
}
```

In `operational-status-card.tsx`, add a footer after `CardContent`, importing `CardFooter`, `Link` and `buttonVariants`:

```tsx
      <CardFooter className="justify-end border-t">
        <Link
          to="/admin/transport/bookings/$transferId/costs"
          params={{ transferId: transfer.id }}
          className={buttonVariants({ variant: "outline" })}
        >
          Expenses and completion
        </Link>
      </CardFooter>
```

- [ ] **Step 9: Regenerate the routes, run the tests, commit**

Run: `bun run build:web && bun run --cwd web test && bun run typecheck && bun run lint`
Expected: PASS.

```bash
git add web
git commit -m "feat(web): A35 driver pay, expenses, attachments and completion

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 13: A28 Transportation dashboard

**Files:**
- Create: `web/src/components/figure-card.tsx`, `web/src/features/transport/dashboard-cards.tsx`, `web/src/features/transport/week-bars.tsx`
- Modify: `web/src/routes/admin/_staff/transport/index.tsx` (the redirect becomes A28), `web/src/features/transport/trip-queries.ts`, `transport-nav.tsx`, `web/src/routes/admin/_staff/transport/requests.tsx`, `web/src/lib/format.ts`, `web/src/routes/admin/_staff/commission/index.tsx`, `web/src/features/commission/dashboard-charts.tsx`, `web/test/fixtures.ts`, `web/test/transport-requests.test.tsx`
- Create: `web/src/features/transport/copy-form-link.tsx`
- Test: `web/test/transport-dashboard.test.tsx`

**Interfaces:**
- Consumes: Task 7's summary; `marginPercent` (Task 12).
- Produces: `FigureCard` and `Sparkline` from `@/components/figure-card`; `transportSummaryQuery`, `TransportSummary`; `<CopyFormLink />`; `formatShortDay(date)` ("Fri, Dec 18"), `formatMonthDay(date)` ("Dec 18") and `monthName(month)` ("November") in `format.ts`.

- [ ] **Step 1: Write the fixture and the failing tests**

Append to `web/test/fixtures.ts`:

```ts
// GET /api/v1/transport/summary, with the design's own figures (p.38).
export function transportSummaryRecord(overrides: Record<string, unknown> = {}) {
  const week = (weekStart: string, chargeMinor = 0, pay = 0, expenses = 0) => ({
    weekStart,
    chargeMinor,
    driverPayableMinor: pay,
    expensesMinor: expenses,
    profitMinor: chargeMinor - pay - expenses,
  });
  const none = [0, 0, 0, 0, 0, 0, 0];
  return {
    currency: "USD",
    hasAnyRequests: true,
    requests: { open: 2, newToday: 1, quoted: 1 },
    awaitingPayment: {
      count: 1,
      next: { transportBookingId: "t9", guestName: "Sophie Laurent", date: "2026-12-09" },
    },
    upcomingLegs: { count: 9, withoutDriver: 1, firstWithoutDriverOn: "2026-12-18" },
    lastMonth: {
      month: "2026-11",
      trips: 31,
      chargeMinor: 458000,
      profitMinor: 166000,
      missingPay: 0,
      firstMissingId: null as string | null,
    },
    funnel: { requests: 64, quoted: 51, accepted: 37, completed: 29 },
    pickups: [none, none, none, none, none, [2, 5, 9, 7, 2, 1, 0], [0, 0, 0, 0, 0, 0, 1]],
    weeks: [
      week("2026-10-12", 80000, 42000, 9000),
      week("2026-10-19", 98000, 51000, 12000),
      week("2026-10-26", 71000, 38000, 7000),
      week("2026-11-02", 115000, 60000, 14000),
      week("2026-11-09", 105000, 56000, 11000),
      week("2026-11-16", 124000, 64000, 15000),
      week("2026-11-23", 50000, 60000, 1000),
      week("2026-11-30"),
    ],
    nextDay: {
      date: "2026-12-18",
      legs: [
        dayLegRecord({
          id: "l1",
          pickupTime: "07:15",
          guestName: "Andre Cartwright",
          driver: { id: "dr1", name: "Dion Clarke" },
          status: "assigned",
        }),
        dayLegRecord({ id: "l2", pickupTime: "14:10" }),
      ],
    } as object | null,
    ...overrides,
  };
}
```

In `web/test/transport-requests.test.tsx`, delete the test "the old address goes to the requests list".

Create `web/test/transport-dashboard.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { screen, within } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { dayLegRecord, transportSummaryRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const SUMMARY = "GET /api/v1/transport/summary";
const show = (overrides: Record<string, unknown> = {}) => {
  api = fakeApi({
    ...session,
    [SUMMARY]: () => json({ data: transportSummaryRecord(overrides) }),
  });
  return renderApp("/admin/transport");
};
const region = (name: string) => screen.findByRole("region", { name });

test("the four figures each say what is behind them", async () => {
  show();
  expect(await screen.findByRole("heading", { name: "Transportation" })).toBeDefined();
  expect(screen.getByText("1 new today, 1 quote waiting")).toBeDefined();
  expect(screen.getByRole("link", { name: "Sophie Laurent, Dec 9, 2026" }).getAttribute("href")).toBe(
    "/admin/transport/bookings/t9",
  );
  expect(screen.getByRole("link", { name: "1 without a driver" }).getAttribute("href")).toBe(
    "/admin/transport/assignment?date=2026-12-18",
  );
  expect(screen.getByText("Estimated profit, November")).toBeDefined();
  expect(screen.getByText("$1,660.00")).toBeDefined();
  expect(screen.getByText("36% of client charges")).toBeDefined();
});

test("profit that still misses driver pay says so and links to the trip", async () => {
  const { lastMonth } = transportSummaryRecord();
  show({ lastMonth: { ...lastMonth, missingPay: 2, firstMissingId: "t7" } });
  const link = await screen.findByRole("link", { name: "2 trips have no driver pay yet" });
  expect(link.getAttribute("href")).toBe("/admin/transport/bookings/t7/costs");
});

test("the funnel names the biggest drop and doesn't claim that nobody paid", async () => {
  show();
  const funnel = await region("From request to completed trip");
  expect(
    within(funnel).getByText(
      "45% of requests end as completed trips. The biggest drop is quoted to accepted (14 lost). Last 90 days.",
    ),
  ).toBeDefined();
  const steps = within(funnel)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
  expect(steps).toEqual([
    "Requests64",
    "Quoted5180% of requests",
    "Accepted3773% of quoted",
    "Paid—Counts start with online payments",
    "Completed2978% of accepted",
  ]);
});

test("the pickup grid has every slot and names the busiest", async () => {
  show();
  const card = await region("When pickups happen");
  expect(
    within(card).getByText("Saturday 11:00 to 14:00 is the busiest window. Last 90 days."),
  ).toBeDefined();
  const saturday = within(card).getByRole("row", { name: /^Sat/ });
  expect(within(saturday).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
    "2",
    "5",
    "9",
    "7",
    "2",
    "1",
    "0",
  ]);
  expect(within(card).getByRole("columnheader", { name: "23–5" })).toBeDefined();
});

test("the weekly numbers are in a table too, a loss included", async () => {
  show();
  const card = await region("Weekly transport revenue");
  // All eight weeks: $2,030.00 of profit on $6,430.00 of charges.
  expect(
    within(card).getByText(
      "Estimated profit is 32% of client charges over these weeks. The week of Nov 30 is to date.",
    ),
  ).toBeDefined();
  const loss = within(card).getByRole("row", { name: /^Nov 23/ });
  expect(within(loss).getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
    "$500.00",
    "$600.00",
    "$10.00",
    "−$110.00",
  ]);
});

test("the next legs show who has a driver, and link to that day", async () => {
  show();
  const card = await region("Next legs, Fri, Dec 18");
  expect(within(card).getByText("Dion Clarke")).toBeDefined();
  expect(within(card).getByText("Unassigned")).toBeDefined();
  expect(within(card).getByRole("link", { name: "Assign" }).getAttribute("href")).toBe(
    "/admin/transport/assignment?date=2026-12-18",
  );
});

test("more than four legs are counted, not listed", async () => {
  const legs = Array.from({ length: 6 }, (_, i) =>
    dayLegRecord({ id: `l${i}`, guestName: `Guest ${i}` }),
  );
  show({ nextDay: { date: "2026-12-18", legs } });
  const card = await region("Next legs, Fri, Dec 18");
  expect(within(card).getByText("2 more")).toBeDefined();
  expect(within(card).queryByText("Guest 4")).toBeNull();
});

test("cards with nothing to show say so", async () => {
  const empty = [0, 0, 0, 0, 0, 0, 0];
  const { weeks } = transportSummaryRecord();
  show({
    awaitingPayment: { count: 0, next: null },
    upcomingLegs: { count: 0, withoutDriver: 0, firstWithoutDriverOn: null },
    lastMonth: {
      month: "2026-11",
      trips: 0,
      chargeMinor: 0,
      profitMinor: 0,
      missingPay: 0,
      firstMissingId: null,
    },
    funnel: { requests: 0, quoted: 0, accepted: 0, completed: 0 },
    pickups: Array.from({ length: 7 }, () => empty),
    weeks: weeks.map((week) => ({
      weekStart: week.weekStart,
      chargeMinor: 0,
      driverPayableMinor: 0,
      expensesMinor: 0,
      profitMinor: 0,
    })),
    nextDay: null,
  });
  expect(await screen.findByText("No requests in the last 90 days.")).toBeDefined();
  expect(screen.getByText("No pickups in the last 90 days.")).toBeDefined();
  expect(screen.getByText("No trips in these eight weeks.")).toBeDefined();
  expect(screen.getByText("No legs ahead. Accepted quotes add them.")).toBeDefined();
  expect(screen.getByText("No trips in November")).toBeDefined();
});

test("a new agency sees where requests come from", async () => {
  show({ hasAnyRequests: false });
  expect(await screen.findByText("No transport activity yet")).toBeDefined();
  expect(screen.getByRole("button", { name: "Copy public form link" })).toBeDefined();
});

test("a failed load offers a retry", async () => {
  api = fakeApi({
    ...session,
    [SUMMARY]: () => apiError(400, "BAD_REQUEST", "That didn't work."),
  });
  renderApp("/admin/transport");
  expect(await screen.findByText("Transport figures didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});
```

Run: `bun run --cwd web test test/transport-dashboard.test.tsx`
Expected: FAIL; `/admin/transport` still redirects.

- [ ] **Step 2: Share the figure card**

Create `web/src/components/figure-card.tsx` and move into it, unchanged:

- `sparkConfig` and `Sparkline` from `web/src/features/commission/dashboard-charts.tsx`, with the comment above `Sparkline`.
- `FigureCardProps` and `FigureCard` from `web/src/routes/admin/_staff/commission/index.tsx`, exported.

It needs these imports:

```tsx
import type { ReactNode } from "react";
import { Area, AreaChart } from "recharts";
import { Card, CardContent } from "@/components/ui/card";
import { type ChartConfig, ChartContainer } from "@/components/ui/chart";
```

In the commission page, import `FigureCard` from `@/components/figure-card` and drop `Sparkline` and `ReactNode` from its imports. In `dashboard-charts.tsx`, drop `Area` and `AreaChart`.

Run: `bun run --cwd web test test/commission-dashboard.test.tsx && bun run typecheck`
Expected: PASS with no change to the test.

- [ ] **Step 3: Share the form link, add the query and formats**

Create `web/src/features/transport/copy-form-link.tsx`, moving the code out of `requests.tsx`, which then imports it. Both screens use the one label, so it needs no prop:

```tsx
import { CopyButton } from "@/components/copy-button";

// The public request form (C22), for staff to share. A28 and A29 offer it.
export function CopyFormLink() {
  return (
    <CopyButton
      text={`${window.location.origin}/transfer`}
      label="Copy public form link"
      copiedMessage="Form link copied."
    />
  );
}
```

In `requests.tsx`, replace both `<CopyFormLink label="Copy public form link" />` with `<CopyFormLink />`.

Append to `trip-queries.ts`:

```ts
export type TransportSummary = InferResponseType<
  typeof client.transport.summary.$get
>["data"];

export const transportSummaryQuery = queryOptions({
  queryKey: ["transport", "summary"],
  queryFn: async () => (await readJson(client.transport.summary.$get())).data,
});
```

Append to `web/src/lib/format.ts`:

```ts
// "Fri, Dec 18"
const shortDayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});
export const formatShortDay = (date: string) => shortDayFormat.format(toUtcDate(date));

// "Dec 18"
const monthDayFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
});
export const formatMonthDay = (date: string) => monthDayFormat.format(toUtcDate(date));

// "2026-11" becomes "November".
const monthNameFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long" });
export const monthName = (month: string) => monthNameFormat.format(toUtcDate(`${month}-01`));
```

In `transport-nav.tsx`, make `{ to: "/admin/transport", label: "Dashboard" },` the first page.

- [ ] **Step 4: Write the weekly bars**

Create `web/src/features/transport/week-bars.tsx`:

```tsx
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, XAxis, YAxis } from "recharts";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { formatMoney, formatMoneyCompact } from "@/lib/money";

const config = {
  driverPayableMinor: { label: "Driver payable", color: "var(--chart-4)" },
  expensesMinor: { label: "Expenses", color: "var(--chart-2)" },
  profitMinor: { label: "Estimated profit", color: "var(--chart-1)" },
} satisfies ChartConfig;

type Part = keyof typeof config;
export type WeekPoint = { label: string; chargeMinor: number } & Record<Part, number>;

const tooltipRow = (value: unknown, name: unknown) => (
  <div className="flex w-full items-center justify-between gap-4">
    <span className="text-muted-foreground">{config[name as Part]?.label}</span>
    <span className="font-medium tabular-nums">{formatMoney(Number(value), "USD")}</span>
  </div>
);

// Each week's client charge, split into driver pay, expenses and profit. A loss goes below zero,
// so the three parts still add up to the charge. Hidden from screen readers and the Tab order,
// like the commission charts: the same numbers are in a table beside it.
export function WeekBars({ data }: { data: WeekPoint[] }) {
  return (
    <ChartContainer config={config} className="aspect-auto h-64 w-full" aria-hidden="true">
      <BarChart
        data={data}
        stackOffset="sign"
        accessibilityLayer={false}
        margin={{ top: 24, right: 16 }}
      >
        <CartesianGrid vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(value: number) => formatMoneyCompact(value)}
        />
        <ReferenceLine y={0} stroke="var(--border)" />
        <ChartTooltip content={<ChartTooltipContent formatter={tooltipRow} />} />
        <Bar
          dataKey="driverPayableMinor"
          stackId="week"
          fill="var(--color-driverPayableMinor)"
          isAnimationActive={false}
        />
        <Bar
          dataKey="expensesMinor"
          stackId="week"
          fill="var(--color-expensesMinor)"
          isAnimationActive={false}
        />
        <Bar
          dataKey="profitMinor"
          stackId="week"
          fill="var(--color-profitMinor)"
          isAnimationActive={false}
        >
          <LabelList
            dataKey="chargeMinor"
            position="top"
            className="fill-foreground"
            formatter={(value: unknown) =>
              Number(value) === 0 ? "" : formatMoneyCompact(Number(value))
            }
          />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}
```

- [ ] **Step 5: Write the cards**

Create `web/src/features/transport/dashboard-cards.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatMonthDay, formatShortDay, formatTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { cn } from "@/lib/utils";
import { marginPercent } from "./costs";
import type { TransportSummary } from "./trip-queries";
import { WeekBars } from "./week-bars";

const percentOf = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

type ChartCardProps = {
  id: string;
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
};

function ChartCard({ id, title, description, action, children }: ChartCardProps) {
  return (
    <Card role="region" aria-labelledby={id}>
      <CardHeader>
        <CardTitle id={id}>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
        {action && <CardAction>{action}</CardAction>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

const Nothing = ({ children }: { children: string }) => (
  <p className="text-muted-foreground">{children}</p>
);

type Step = { name: string; value: number | null; note: string };

// How far the last 90 days' requests got (design p.38). Paid has no number until Stage 4 takes
// payments: a zero would claim nobody paid. Completed is compared with accepted until then.
export function FunnelCard({ funnel }: { funnel: TransportSummary["funnel"] }) {
  const { requests, quoted, accepted, completed } = funnel;
  const title = "From request to completed trip";
  if (requests === 0) {
    return (
      <ChartCard id="funnel-title" title={title}>
        <Nothing>No requests in the last 90 days.</Nothing>
      </ChartCard>
    );
  }
  const drops = [
    { text: "requests to quoted", lost: requests - quoted },
    { text: "quoted to accepted", lost: quoted - accepted },
    { text: "accepted to completed", lost: accepted - completed },
  ];
  const worst = drops.reduce((a, b) => (b.lost > a.lost ? b : a));
  const ends = `${percentOf(completed, requests)}% of requests end as completed trips.`;
  const drop = worst.lost > 0 ? ` The biggest drop is ${worst.text} (${worst.lost} lost).` : "";
  const steps: Step[] = [
    { name: "Requests", value: requests, note: "" },
    { name: "Quoted", value: quoted, note: `${percentOf(quoted, requests)}% of requests` },
    { name: "Accepted", value: accepted, note: `${percentOf(accepted, quoted)}% of quoted` },
    { name: "Paid", value: null, note: "Counts start with online payments" },
    { name: "Completed", value: completed, note: `${percentOf(completed, accepted)}% of accepted` },
  ];
  return (
    <ChartCard id="funnel-title" title={title} description={`${ends}${drop} Last 90 days.`}>
      <ol className="flex flex-col gap-2">
        {steps.map((step) => (
          <li
            key={step.name}
            className="grid grid-cols-[5.5rem_minmax(0,1fr)_7rem] items-center gap-3"
          >
            <span>{step.name}</span>
            <span
              className={cn(
                "mx-auto flex h-8 min-w-10 items-center justify-center rounded-md font-semibold tabular-nums",
                step.value === null ? "border border-dashed" : "bg-chart-2",
              )}
              style={{ width: `${step.value === null ? 10 : percentOf(step.value, requests)}%` }}
            >
              {step.value ?? "—"}
            </span>
            <span className="text-sm text-muted-foreground">{step.note}</span>
          </li>
        ))}
      </ol>
    </ChartCard>
  );
}

const DAYS = [
  { short: "Mon", long: "Monday" },
  { short: "Tue", long: "Tuesday" },
  { short: "Wed", long: "Wednesday" },
  { short: "Thu", long: "Thursday" },
  { short: "Fri", long: "Friday" },
  { short: "Sat", long: "Saturday" },
  { short: "Sun", long: "Sunday" },
];
// The API's slots. The design stops at 23:00; the last one keeps late-night pickups in view.
const SLOTS = ["5–8", "8–11", "11–14", "14–17", "17–20", "20–23", "23–5"];
const slotText = (slot: string) => slot.replace("–", ":00 to ").concat(":00");

// Pickups by weekday and time of day, darker for more (design p.38).
export function PickupsCard({ pickups }: { pickups: TransportSummary["pickups"] }) {
  const title = "When pickups happen";
  const most = Math.max(0, ...pickups.flat());
  if (most === 0) {
    return (
      <ChartCard id="pickups-title" title={title}>
        <Nothing>No pickups in the last 90 days.</Nothing>
      </ChartCard>
    );
  }
  const day = pickups.findIndex((row) => row.includes(most));
  const slot = pickups[day]?.indexOf(most) ?? 0;
  const busiest = `${DAYS[day]?.long} ${slotText(SLOTS[slot] ?? "")}`;
  return (
    <ChartCard
      id="pickups-title"
      title={title}
      description={`${busiest} is the busiest window. Last 90 days.`}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-96 border-separate border-spacing-1 text-center text-sm tabular-nums">
          <thead>
            <tr>
              <td />
              {SLOTS.map((label) => (
                <th key={label} scope="col" className="font-normal text-muted-foreground">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pickups.map((row, index) => (
              <tr key={DAYS[index]?.short}>
                <th scope="row" className="pr-2 text-left font-normal text-muted-foreground">
                  {DAYS[index]?.short}
                </th>
                {row.map((value, slotIndex) => (
                  <td
                    key={SLOTS[slotIndex]}
                    className="h-8 rounded-sm bg-muted"
                    // Up to 70% gold, so the dark number stays readable on the darkest cell.
                    style={
                      value > 0
                        ? {
                            backgroundColor: `color-mix(in oklab, var(--chart-1) ${Math.round((value / most) * 60) + 10}%, var(--card))`,
                          }
                        : undefined
                    }
                  >
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartCard>
  );
}

const weekParts = [
  { name: "Driver payable", swatch: "bg-chart-4" },
  { name: "Expenses", swatch: "bg-chart-2" },
  { name: "Estimated profit", swatch: "bg-chart-1" },
];

// Eight weeks of client charges and where they went (design p.38).
export function WeeksCard({ weeks }: { weeks: TransportSummary["weeks"] }) {
  const title = "Weekly transport revenue";
  const charge = weeks.reduce((sum, week) => sum + week.chargeMinor, 0);
  const profit = weeks.reduce((sum, week) => sum + week.profitMinor, 0);
  if (charge === 0) {
    return (
      <ChartCard id="weeks-title" title={title}>
        <Nothing>No trips in these eight weeks.</Nothing>
      </ChartCard>
    );
  }
  const current = weeks.at(-1);
  const toDate = current ? ` The week of ${formatMonthDay(current.weekStart)} is to date.` : "";
  return (
    <ChartCard
      id="weeks-title"
      title={title}
      description={`Estimated profit is ${marginPercent(profit, charge)}% of client charges over these weeks.${toDate}`}
    >
      <div className="flex flex-col gap-3">
        <WeekBars
          data={weeks.map((week) => ({ ...week, label: formatMonthDay(week.weekStart) }))}
        />
        <ul className="flex flex-wrap gap-4 text-sm text-muted-foreground">
          {weekParts.map((part) => (
            <li key={part.name} className="flex items-center gap-2">
              <span aria-hidden="true" className={cn("size-2.5 rounded-sm", part.swatch)} />
              {part.name}
            </li>
          ))}
        </ul>
        {/* The chart's numbers, for screen readers. */}
        <table className="sr-only">
          <caption>{title}</caption>
          <thead>
            <tr>
              <th scope="col">Week of</th>
              <th scope="col">Client charges</th>
              <th scope="col">Driver payable</th>
              <th scope="col">Expenses</th>
              <th scope="col">Estimated profit</th>
            </tr>
          </thead>
          <tbody>
            {weeks.map((week) => (
              <tr key={week.weekStart}>
                <th scope="row">{formatMonthDay(week.weekStart)}</th>
                <td>{formatMoney(week.chargeMinor, "USD")}</td>
                <td>{formatMoney(week.driverPayableMinor, "USD")}</td>
                <td>{formatMoney(week.expensesMinor, "USD")}</td>
                <td>{formatMoney(week.profitMinor, "USD")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </ChartCard>
  );
}

const SHOWN_LEGS = 4;

// The next day that has unfinished legs (design p.38).
export function NextLegsCard({ nextDay }: { nextDay: TransportSummary["nextDay"] }) {
  if (!nextDay) {
    return (
      <ChartCard id="next-legs-title" title="Next legs">
        <Nothing>No legs ahead. Accepted quotes add them.</Nothing>
      </ChartCard>
    );
  }
  const hidden = nextDay.legs.length - SHOWN_LEGS;
  return (
    <ChartCard
      id="next-legs-title"
      title={`Next legs, ${formatShortDay(nextDay.date)}`}
      action={
        <Link
          to="/admin/transport/assignment"
          search={{ date: nextDay.date }}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Assign
        </Link>
      }
    >
      <ul className="divide-y">
        {nextDay.legs.slice(0, SHOWN_LEGS).map((leg) => (
          <li key={leg.id} className="flex gap-3 py-3">
            <span className="w-18 shrink-0 font-medium tabular-nums">
              {formatTime(leg.pickupTime)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{leg.guestName}</span>
              <span className="block text-sm break-words text-muted-foreground">
                {leg.pickup} → {leg.dropoff}
              </span>
            </span>
            {leg.driver ? (
              <span className="text-sm text-muted-foreground">{leg.driver.name}</span>
            ) : (
              <Badge variant="destructive">Unassigned</Badge>
            )}
          </li>
        ))}
      </ul>
      {hidden > 0 && <p className="pt-3 text-sm text-muted-foreground">{hidden} more</p>}
    </ChartCard>
  );
}
```

- [ ] **Step 6: Replace the redirect with the page**

Replace all of `web/src/routes/admin/_staff/transport/index.tsx` with:

```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CarIcon } from "lucide-react";
import { FigureCard } from "@/components/figure-card";
import { InternalBadge } from "@/components/internal-badge";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { CopyFormLink } from "@/features/transport/copy-form-link";
import { marginPercent } from "@/features/transport/costs";
import {
  FunnelCard,
  NextLegsCard,
  PickupsCard,
  WeeksCard,
} from "@/features/transport/dashboard-cards";
import { TransportNav } from "@/features/transport/transport-nav";
import { type TransportSummary, transportSummaryQuery } from "@/features/transport/trip-queries";
import { isGone } from "@/lib/api";
import { formatCalendarDate, monthName } from "@/lib/format";
import { formatMoney } from "@/lib/money";

// A28 Transportation dashboard (design p.38).
export const Route = createFileRoute("/admin/_staff/transport/")({
  component: TransportDashboardPage,
});

function TransportDashboardPage() {
  const summary = useQuery(transportSummaryQuery);
  return (
    <>
      <PageHeader
        title="Transportation"
        description={
          <span className="flex flex-wrap items-center gap-2">
            Airport transfers. Quotes, drivers and costs are managed by staff.
            <InternalBadge />
          </span>
        }
        actions={
          <Link to="/admin/transport/requests" className={buttonVariants()}>
            Requests
          </Link>
        }
      />
      <TransportNav />
      <DashboardBody query={summary} />
    </>
  );
}

function DashboardBody({ query }: { query: UseQueryResult<TransportSummary> }) {
  if (query.isPending) return <DashboardSkeleton />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <Card>
        <ErrorState
          error={query.error}
          title="Transport figures didn't load"
          onRetry={() => query.refetch()}
        />
      </Card>
    );
  }
  const summary = query.data;
  if (!summary.hasAnyRequests) {
    return (
      <Card>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CarIcon />
            </EmptyMedia>
            <EmptyTitle>No transport activity yet</EmptyTitle>
            <EmptyDescription>Guest requests from the public form appear here.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <CopyFormLink />
          </EmptyContent>
        </Empty>
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <Figures summary={summary} />
      <div className="grid gap-6 lg:grid-cols-2">
        <FunnelCard funnel={summary.funnel} />
        <PickupsCard pickups={summary.pickups} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-start">
        <WeeksCard weeks={summary.weeks} />
        <NextLegsCard nextDay={summary.nextDay} />
      </div>
    </div>
  );
}

const textLink = "underline underline-offset-4 hover:text-foreground";

function Figures({ summary }: { summary: TransportSummary }) {
  const { requests, awaitingPayment, upcomingLegs } = summary;
  const { next } = awaitingPayment;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <FigureCard label="Open requests" value={String(requests.open)}>
        {requests.newToday} new today, {requests.quoted}{" "}
        {requests.quoted === 1 ? "quote" : "quotes"} waiting
      </FigureCard>
      <FigureCard label="Awaiting payment" value={String(awaitingPayment.count)}>
        {next ? (
          <Link
            to="/admin/transport/bookings/$transferId"
            params={{ transferId: next.transportBookingId }}
            className={textLink}
          >
            {`${next.guestName}, ${formatCalendarDate(next.date)}`}
          </Link>
        ) : (
          "No transfers ahead"
        )}
      </FigureCard>
      <FigureCard label="Legs in the next 21 days" value={String(upcomingLegs.count)}>
        {upcomingLegs.firstWithoutDriverOn ? (
          <Link
            to="/admin/transport/assignment"
            search={{ date: upcomingLegs.firstWithoutDriverOn }}
            className="font-medium text-destructive underline underline-offset-4"
          >
            {`${upcomingLegs.withoutDriver} without a driver`}
          </Link>
        ) : upcomingLegs.count > 0 ? (
          "Every leg has a driver"
        ) : (
          "Nothing scheduled"
        )}
      </FigureCard>
      <ProfitFigure summary={summary} />
    </div>
  );
}

function ProfitFigure({ summary }: { summary: TransportSummary }) {
  const { lastMonth, weeks } = summary;
  const month = monthName(lastMonth.month);
  return (
    <FigureCard
      label={`Estimated profit, ${month}`}
      value={formatMoney(lastMonth.profitMinor, summary.currency)}
      trend={weeks.map((week) => week.profitMinor)}
    >
      {lastMonth.trips === 0
        ? `No trips in ${month}`
        : `${marginPercent(lastMonth.profitMinor, lastMonth.chargeMinor)}% of client charges`}
      {lastMonth.firstMissingId && (
        <Link
          to="/admin/transport/bookings/$transferId/costs"
          params={{ transferId: lastMonth.firstMissingId }}
          className="block text-warning underline underline-offset-4"
        >
          {`${lastMonth.missingPay} ${lastMonth.missingPay === 1 ? "trip has" : "trips have"} no driver pay yet`}
        </Link>
      )}
    </FigureCard>
  );
}

function DashboardSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading transport figures</span>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {["requests", "payment", "legs", "profit"].map((card) => (
          <Skeleton key={card} className="h-32" />
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-80" />
        <Skeleton className="h-80" />
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}
```

- [ ] **Step 7: Run the tests and commit**

Run: `bun run build:web && bun run --cwd web test && bun run typecheck && bun run lint`
Expected: PASS.

```bash
git add web
git commit -m "feat(web): A28 transportation dashboard

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 14: Real browser walkthrough, design check and docs

**Files:**
- Modify: `docs/ROADMAP.md`, `DECISIONS.local.md`
- Fix files: only what the walkthrough or the design check finds

This task proves in a real browser what the tests fake: the API, the database, R2 and the screens together.

- [ ] **Step 1: Run every check**

```bash
bun run db:up
bun run --cwd api db:migrate
bun run --cwd api db:check
bun run test
bun run lint
bun run typecheck
```

Expected: all pass. Record the API and web test counts for the summary. The migration also runs on the dev database's existing Stage 2 quotes and legs; open A29 and one old quote afterwards to see that they still load.

- [ ] **Step 2: Start the app and sign in**

Start `bun run dev:api` and `bun run dev:web` in the background. Sign in as a local owner. If no local owner's password is known, create one: `OWNER_EMAIL=transport-check@kamello.test OWNER_NAME="Transport Check" OWNER_PASSWORD='<a new 16+ character password>' bun run --cwd api seed:owner`, and keep the password in the session scratchpad only.

`api/.env` has a live Brevo key. Send every quote in this walkthrough with "Copy link", never by email.

- [ ] **Step 3: Walk Grace's trip with agent-browser**

Use the `agent-browser` skill (never the browse MCP). Take screenshots into `/home/abdul-rehman/kamello-stage3b-screenshots/` at 1280px and 390px wide.

1. A33: add Dion Clarke (Chevrolet Suburban, NP 7710) and Keno Smith with no vehicle. Try to add a driver with no phone.
2. C22: submit a round trip for Grace Albury, arriving today and leaving today, so her legs can be marked done in this session. A29 shows it as New.
3. A31: quote $140.00 with the arrival at 14:10 and the return at 18:00 today, valid until tomorrow. Copy the link and open it in a signed-out window: it shows the price and how to accept.
4. A30: Record acceptance. Check the dialog's price and legs, confirm, and land on A32. The guest's link now says "You accepted this quote" with no Decline. A31 for the request is read-only.
5. A32: legs are Unassigned, Payment says "No payment recorded", and "Assign drivers" opens today.
6. A34: submit, quote and accept a second one-way guest picked up at 14:30 today. Give Dion both 14:10 and 14:30: the later row warns and suggests Keno. Save without ticking: nothing saves. Take Keno instead, then give the 18:00 return to Keno. Change one end time, add a note, save, reload, and confirm all of it stayed. Choose a driver, press Next day, and confirm the "Leave without saving?" question works both ways.
7. A33: "Legs this month" counts them. Make Keno inactive: refused, with the link to the day.
8. A32: mark the arrival done, undo it, mark it done again. Link a trip booking and remove it. Switch to In progress.
9. A35: enter $35.00 and $35.00, add Fuel $12.00 and Parking $5.00. Profit reads $53.00 and 38%. Add an expense while a pay field holds unsaved text: the text stays. Remove an expense and add it back. Upload a real PDF and a renamed text file (refused), download the PDF from R2, archive it. Mark completed with one pay field empty: the message sits on that field. Fill it, complete, reopen, complete again.
10. A28: the week of today shows $140.00, with $53.00 of profit inside it (the hidden table has exact numbers). The funnel counts the requests and shows a dash for Paid. Next legs shows the second guest. A29 filtered to Completed lists Grace.
11. A second transfer: cancel its return leg, then complete it without that leg. A third: cancel the whole transfer with a reason; every screen shows it read-only, and A28's profit doesn't move.
12. Expired quote: in the dev database, set one sent quote's `valid_until` to yesterday. A30 shows Expired, and Record acceptance names the date and the price.
13. Two windows on one A35: save notes in the first, type in the second, focus it. It announces the change and doesn't overwrite.
14. Sign in as a client: `/api/v1/transport/summary`, `/api/v1/drivers` and one `/api/v1/transport/bookings/<id>` answer 403. The guest's quote response (network tab) has no driver, cost or profit field.
15. Keyboard pass on A28, A32, A33, A34 and A35: every control reachable with Tab, focus visible, dialogs keep focus and return it on Escape, the charts skipped by Tab, and the driver selects usable with arrow keys.

If a step fails, fix the code with a test that fails without the fix, rerun Step 1, and repeat the step. Leave the dev data in place and list it in the summary.

- [ ] **Step 4: Design check**

Load the `impeccable` skill and compare each screen with its design page (p.38, 42, 43, 44, 45). Staff pages need a session, so take the screenshots with agent-browser at 1280px and 390px and run `impeccable detect` over the changed files (decision log, 10 Dec). Check in particular:

- A28: a loss week's bar below zero and where its label sits, the pickup grid's contrast on its darkest cell, and the funnel at 390px.
- A34: rows at 390px, where the driver select drops under the details.
- A32 and A35: long place names, long notes and a long file name.

Fix every finding the new screens cause, with a test where it is behavior. A finding that comes from existing app-wide components is reported, not fixed here.

- [ ] **Step 5: Update the roadmap**

In `docs/ROADMAP.md`, Stage 3 "Transport":

- Tick all four boxes.
- Add under them: `- Staff record a guest's acceptance on A30 until C23 takes it in Stage 4. Drivers can be assigned before payment, which is looked at again in Stage 4. Driver pay is per leg. A29 moved to /admin/transport/requests.`

In Stage 4, "Checkout and payments", extend the C23 line: `- [ ] C23 Transport quote and payment (guest scoped link). "Accept and pay" calls acceptQuote (api/src/transport/acceptance.ts); accepted_by then needs to allow null. Add the Paid step and payment filter to A28.`

- [ ] **Step 6: Log decisions made during the build**

Add an entry to `DECISIONS.local.md` under the build date for every choice made while building that this plan did not fix (with who decided and why), and for every walkthrough or design fix.

- [ ] **Step 7: Commit**

```bash
git add docs/ROADMAP.md docs/superpowers
git commit -m "docs: mark Stage 3b transport operations as built

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

`DECISIONS.local.md` is git-ignored and is not committed. Do not push or open a pull request unless the user asks.

---

## Spec coverage

| Spec section | Task |
|---|---|
| Recording acceptance: one transfer per quote, expired quotes, locks, fixed price | 1, 2, 11 |
| Statuses: request, quote, transfer, leg; cancelling a transfer or one leg | 1, 2, 5, 8, 11 |
| Payment: assign before payment, "No payment recorded" | 4, 11 |
| Linked trip booking | 5, 11 |
| Drivers: fields, inactive, upcoming-legs refusal, legs this month | 3, 9, 10 |
| Assignment, expected length, overlaps, notes, cleared pay | 4, 10 |
| Costs and profit | 5, 6, 12 |
| Completing, late changes, reopening | 6, 12 |
| Attachments | 6, 12 |
| Dashboard figures | 7, 13 |
| Audit events | 2 to 6 |
| Access: owner and admin only, 401 and 403, nothing new in public responses | 2 to 7 (`transport-operations-access.test.ts`), 2 (public shape) |
| A28 | 13 |
| A29, A30, A31 and C23 changes | 8, 11 |
| A32 | 11 |
| A33 | 9 |
| A34 | 10 |
| A35 | 12 |
| Browser walkthrough and screenshots | 14 |
