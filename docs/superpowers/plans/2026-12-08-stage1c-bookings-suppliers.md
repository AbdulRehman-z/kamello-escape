# Stage 1c: Bookings, Suppliers, Components and Passengers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff manage suppliers and bookings: create a booking for a client, add its components and passengers, change totals with a recorded reason, and archive what is no longer needed (screens A13–A19, A22, A23, plus a Bookings card on A10).

**Architecture:** Four new API modules follow the clients module: Hono routers behind `requireStaff()`, Zod validation through `validate()`, Drizzle queries in transactions that also write audit events, and optimistic version checks. Booking adjustments are an append-only table guarded by the same trigger function as `audit_events`. The web app adds screens under `/admin/bookings` and `/admin/suppliers` that call the API through the typed Hono client, with TanStack Query for server data.

**Tech Stack:** Bun 1.4, Hono 4.13, Drizzle ORM 0.45 (`drizzle-orm/bun-sql`), drizzle-kit 0.31, Zod 4, PostgreSQL 18 (podman), Vite 8, React 19, TanStack Router 1.171, TanStack Query 5, shadcn 4.24 (Base UI, already installed components only). Tests: `bun test` (API against the real test database; web with happy-dom and Testing Library).

**Spec:** `docs/superpowers/specs/2026-12-08-stage1c-bookings-suppliers-design.md`. Read it first. It holds every decision with its PRD reference. Also `AGENTS.md` and `docs/ROADMAP.md` Stage 1.

## Global Constraints

- Use `type`, never `interface`. No `any`. No non-null assertions (`!`). Validate external input with Zod and derive types from it.
- Money is integer minor units (cents) plus an ISO currency code. Never floating point. Bookings accept `USD` only. Totals and costs range from 0 to 100,000,000,000 minor units.
- Clients never see supplier costs, commission or profit. Every route in this plan is staff-only (`requireStaff()`), so no client-facing shapes are added.
- Financial records and audit events are never hard deleted through the app. Removing a component hides it; removing a passenger erases it, and its audit event holds no name or date of birth.
- Every screen handles loading (skeletons), empty, error with retry, not found, version conflict, double submits, long text, large numbers and an expired session.
- Validation messages are written for people and shown exactly as the API sends them.
- Dates show in America/Nassau time. Calendar dates (`YYYY-MM-DD`) are stored as Postgres `date` and shown without a time zone shift.
- Use shadcn components and the tokens in `web/src/styles.css`. A link that looks like a button is a `<Link>` with `buttonVariants()`.
- Use `podman`/`podman-compose`, never Docker.
- No new dependency and no new shadcn component: the plan uses only what is installed.
- Code, comments and docs in plain prose. Comments explain why, not what.

## Decisions this plan makes (flag them if you disagree)

The spec's decisions were approved on 8 Dec 2026. The plan adds these, recorded in `DECISIONS.local.md`:

1. **Installed components only.** Supplier add/edit and passenger edit open in the existing `Sheet` side panel, which is a modal dialog. "Show archived" is a `Checkbox`. The A14 client picker is a search box with up to 8 matching active clients as radio buttons. The spec says the same.
2. **Nested routes live in the bookings router.** `GET/POST /bookings/:id/components` and `/passengers` are defined in `api/src/bookings/routes.ts` and call handlers from `components.ts` and `passengers.ts`. A Hono sub-app mounted at a path with a parameter would not type that parameter.
3. **`parseId` is imported from `api/src/clients/queries.ts`,** as the invitations module already does, instead of moving it.
4. **A total change writes the adjustment and the audit event in the same transaction as the edit,** and the database checks that `delta_minor = new_total_minor - previous_total_minor`.

## What this plan does not cover

- A20 documents and R2 (Plan 1d). A21 cancellation, the `cancelled` status, the Balance column and `POST /bookings/{id}/adjustments` (Stage 4).
- A23's commission rules card (Stage 3) and payment summary (A24, conditional).
- Client portal booking views (Stage 3).

## File map

```
api/src/db/schema.ts                    + suppliers, bookings, booking_adjustments,
                                          booking_components, passengers, enums, sequence   (Task 1)
api/drizzle/0003_*.sql, 0004_*.sql      generated tables + append-only trigger             (Task 1)
api/test/setup.ts                       truncate the new tables                            (Task 1)
api/test/schema.test.ts                 + database rules                                   (Task 1)

api/src/suppliers/queries.ts            findSupplier, requireActiveSupplier                (Task 2)
api/src/suppliers/routes.ts             /api/v1/suppliers (+ related bookings in Task 4)   (Tasks 2, 4)
api/test/suppliers.test.ts                                                                  (Task 2)

api/src/bookings/queries.ts             shared lookups, list items, date and field checks  (Task 3)
api/src/bookings/routes.ts              /api/v1/bookings (+ nested lists in Task 4)         (Tasks 3, 4)
api/test/bookings.test.ts                                                                   (Task 3)

api/src/bookings/components.ts          component handlers + /api/v1/components             (Task 4)
api/src/bookings/passengers.ts          passenger handlers + /api/v1/passengers             (Task 4)
api/test/components.test.ts             components and a supplier's related bookings       (Task 4)
api/test/passengers.test.ts                                                                 (Task 4)
api/src/app.ts                          mounts the four routers                             (Tasks 2–4)

web/src/lib/money.ts, format.ts         cents to text and back, calendar dates              (Task 5)
web/src/components/search-box.tsx       moved out of the client list                        (Task 5)
web/src/components/radio-choices.tsx    short choice lists as radio buttons                 (Task 5)
web/src/features/bookings/*             queries, labels, fields, client picker, table,
                                          actions, cards, component and passenger forms     (Tasks 5, 6, 8, 9, 10)
web/src/routes/admin/_staff/bookings/   A13–A15 (5), A16 (6), A17–A18 (8), A19 (9)
web/src/features/suppliers/*            queries, labels, side panel, archive/restore        (Tasks 7, 8)
web/src/routes/admin/_staff/suppliers/  A22, A23                                            (Task 7)
web/src/components/admin-shell.tsx      Bookings (Task 5) and Suppliers (Task 7) links
web/src/routes/admin/_staff/clients/$clientId/index.tsx  + Bookings card                    (Task 10)
web/test/*                              fixtures + one test file per area                   (Tasks 5–10)
docs/ROADMAP.md                                                                             (Task 11)
```

The web tasks build booking screens before supplier screens: A23 reuses the bookings table and links to booking pages, so those must exist first.

## Commands used throughout

From the repo root:

- Start the database: `bun run db:up`
- API tests: `bun run --cwd api test` (one file: `bun run --cwd api test test/bookings.test.ts`)
- Web tests: `bun run --cwd web test` (one file: `bun run --cwd web test test/suppliers.test.tsx`)
- Regenerate the route tree after adding route files: `bun run build:web`
- Format what you wrote (Biome's line width is 100): `bunx biome check --write api/src api/test web/src web/test`
- Before each commit: `bun run lint && bun run typecheck`

---

### Task 1: Schema and migrations

**Files:**
- Modify: `api/src/db/schema.ts`
- Create: `api/drizzle/0003_bookings_and_suppliers.sql` (generated), `api/drizzle/0004_append_only_booking_adjustments.sql` (generated empty, then filled)
- Modify: `api/test/setup.ts`
- Test: `api/test/schema.test.ts`

**Interfaces:**
- Produces (exported from `api/src/db/schema.ts`): tables `suppliers`, `bookings`, `bookingAdjustments`, `bookingComponents`, `passengers`; enums `supplierCategory`, `supplierStatus`, `bookingType`, `bookingStatus`, `componentType`, `componentStatus`, `passengerType`; sequence `bookingReferenceSeq`; constant `MAX_MINOR = 100_000_000_000`.
- Column names later tasks use: `suppliers.{name, category, contactName, email, phone, reference, notes, status}`; `bookings.{reference, clientId, title, type, destination, startDate, endDate, passengerCount, totalMinor, currency, notes, status, archivedAt, archivedBy, createdBy}`; `bookingAdjustments.{bookingId, previousTotalMinor, newTotalMinor, deltaMinor, currency, reason, actorUserId, createdAt}`; `bookingComponents.{bookingId, supplierId, type, details, reference, startDate, endDate, status, costMinor, removedAt, removedBy}`; `passengers.{bookingId, fullName, type, dateOfBirth, isLead}`. Dates are `date` columns read as `"YYYY-MM-DD"` strings. Money columns are `bigint` read as `number`.

- [x] **Step 1: Write the failing schema tests**

Append to `api/test/schema.test.ts` (keep the existing tests and the `rejectedBy` helper). Add these imports to the existing import lines: `bookingAdjustments, bookings, passengers` from `../src/db/schema`, and `import { makeUser } from "./helpers";`.

```ts
// A client, a staff user and one booking, inserted directly so these tests check the
// database's own rules, not the API's.
async function seedBooking() {
  const staff = await makeUser("admin");
  const [client] = await db
    .insert(clients)
    .values({ name: "Ann Major", email: "ann@example.com" })
    .returning();
  if (!client) throw new Error("client insert returned nothing");
  const [booking] = await db
    .insert(bookings)
    .values({
      clientId: client.id,
      title: "Western Caribbean cruise",
      type: "cruise",
      destination: "Cozumel",
      startDate: "2027-03-14",
      endDate: "2027-03-21",
      passengerCount: 2,
      totalMinor: 684000,
      currency: "USD",
      createdBy: staff.id,
    })
    .returning();
  if (!booking) throw new Error("booking insert returned nothing");
  return { staff, booking };
}

test("booking references start at BK-1001 and count up", async () => {
  const result = await db.execute<{ start: number }>(
    sql`SELECT start_value::int AS start FROM pg_sequences WHERE sequencename = 'booking_reference_seq'`,
  );
  expect([...result]).toEqual([{ start: 1001 }]);
  const { booking } = await seedBooking();
  expect(booking.reference).toMatch(/^BK-\d{4,}$/);
});

test("a booking cannot end before it starts", async () => {
  const { booking } = await seedBooking();
  await expect(
    db
      .update(bookings)
      .set({ endDate: "2027-03-01" })
      .where(eq(bookings.id, booking.id))
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/bookings_dates_in_order/));
});

test("booking adjustments cannot be updated or deleted, and the difference must add up", async () => {
  const { staff, booking } = await seedBooking();
  const [adjustment] = await db
    .insert(bookingAdjustments)
    .values({
      bookingId: booking.id,
      previousTotalMinor: 684000,
      newTotalMinor: 698000,
      deltaMinor: 14000,
      currency: "USD",
      reason: "Cabin upgrade",
      actorUserId: staff.id,
    })
    .returning();
  if (!adjustment) throw new Error("adjustment insert returned nothing");

  await expect(
    db
      .update(bookingAdjustments)
      .set({ reason: "changed" })
      .where(eq(bookingAdjustments.id, adjustment.id))
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db.delete(bookingAdjustments).where(eq(bookingAdjustments.id, adjustment.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db
      .insert(bookingAdjustments)
      .values({
        bookingId: booking.id,
        previousTotalMinor: 698000,
        newTotalMinor: 700000,
        deltaMinor: 1,
        currency: "USD",
        reason: "Wrong difference",
        actorUserId: staff.id,
      })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/booking_adjustments_delta_matches/));
});

test("a booking has at most one lead passenger", async () => {
  const { booking } = await seedBooking();
  await db
    .insert(passengers)
    .values({ bookingId: booking.id, fullName: "Ann Major", type: "adult", isLead: true });
  await expect(
    db
      .insert(passengers)
      .values({ bookingId: booking.id, fullName: "Bob Major", type: "adult", isLead: true })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/passengers_one_lead_per_booking/));
});
```

- [x] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd api test test/schema.test.ts`
Expected: FAIL. TypeScript/Bun reports that `bookings`, `bookingAdjustments` and `passengers` are not exported from `../src/db/schema`.

- [x] **Step 3: Add the tables to the schema**

In `api/src/db/schema.ts`, extend the `drizzle-orm/pg-core` import to:

```ts
import {
  bigint,
  boolean,
  char,
  check,
  customType,
  date,
  type AnyPgColumn,
  index,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
```

Append to the end of the file:

```ts
// Money in minor units (cents for USD). Postgres stores 64-bit integers; Drizzle reads them as
// JavaScript numbers, which are exact for every amount the checks below allow.
export const MAX_MINOR = 100_000_000_000;
const minor = () => bigint({ mode: "number" });
const minorInRange = (column: AnyPgColumn) =>
  sql`${column} BETWEEN 0 AND ${sql.raw(String(MAX_MINOR))}`;

// Calendar dates (travel dates, birth dates) have no time zone. Read them as "YYYY-MM-DD".
const calendarDate = () => date({ mode: "string" });

export const supplierCategory = pgEnum("supplier_category", [
  "airline",
  "cruise_line",
  "hotel",
  "resort",
  "tour_operator",
  "transport",
  "host_agency",
  "other",
]);
export const supplierStatus = pgEnum("supplier_status", ["active", "archived"]);

export const suppliers = pgTable(
  "suppliers",
  {
    id: id(),
    name: text().notNull(),
    category: supplierCategory().notNull(),
    contactName: text(),
    email: text(),
    phone: text(),
    // Ka'Mello's account or agency ID with this supplier.
    reference: text(),
    notes: text(),
    status: supplierStatus().notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check("suppliers_email_lowercase", sql`${t.email} = lower(${t.email})`),
    index().on(t.status),
    index().on(t.name),
  ],
);

// Readable booking references: BK-1001, BK-1002, ... A rolled-back insert leaves a gap.
export const bookingReferenceSeq = pgSequence("booking_reference_seq", { startWith: 1001 });

export const bookingType = pgEnum("booking_type", ["hotel", "resort", "cruise", "package"]);
// "cancelled" arrives with A21 cancellation in Stage 4.
export const bookingStatus = pgEnum("booking_status", ["draft", "pending", "confirmed", "completed"]);

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    reference: text()
      .notNull()
      .unique()
      .default(sql`'BK-' || nextval('booking_reference_seq')`),
    clientId: uuid()
      .notNull()
      .references(() => clients.id),
    title: text().notNull(),
    type: bookingType().notNull(),
    destination: text().notNull(),
    startDate: calendarDate().notNull(),
    endDate: calendarDate().notNull(),
    passengerCount: integer().notNull(),
    totalMinor: minor().notNull(),
    // Fixed when the booking is created, so component costs are always in this currency.
    currency: char({ length: 3 }).notNull(),
    // Staff only. Never shown to the client.
    notes: text(),
    status: bookingStatus().notNull().default("draft"),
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
    check("bookings_dates_in_order", sql`${t.endDate} >= ${t.startDate}`),
    check("bookings_passenger_count_range", sql`${t.passengerCount} BETWEEN 1 AND 999`),
    check("bookings_total_range", minorInRange(t.totalMinor)),
    index().on(t.clientId),
    index().on(t.status),
    index().on(t.startDate),
    index().on(t.createdAt),
  ],
);

// Append-only. A trigger (migration 0004) rejects UPDATE and DELETE.
export const bookingAdjustments = pgTable(
  "booking_adjustments",
  {
    id: id(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id),
    previousTotalMinor: minor().notNull(),
    newTotalMinor: minor().notNull(),
    deltaMinor: minor().notNull(),
    currency: char({ length: 3 }).notNull(),
    reason: text().notNull(),
    actorUserId: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    check(
      "booking_adjustments_delta_matches",
      sql`${t.deltaMinor} = ${t.newTotalMinor} - ${t.previousTotalMinor}`,
    ),
    index().on(t.bookingId),
  ],
);

export const componentType = pgEnum("component_type", [
  "flight",
  "hotel",
  "cruise",
  "transport",
  "other",
]);
// Labels staff set by hand. They never mean a supplier confirmed or was paid automatically.
export const componentStatus = pgEnum("component_status", [
  "pending",
  "partially_paid",
  "paid",
  "booked",
  "confirmed",
]);

export const bookingComponents = pgTable(
  "booking_components",
  {
    id: id(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id),
    supplierId: uuid()
      .notNull()
      .references(() => suppliers.id),
    type: componentType().notNull(),
    details: text().notNull(),
    reference: text(),
    startDate: calendarDate().notNull(),
    endDate: calendarDate(),
    status: componentStatus().notNull().default("pending"),
    // Supplier cost. Staff only.
    costMinor: minor(),
    // Removing a component hides it. The row stays because it can carry a supplier cost.
    removedAt: timestamp({ withTimezone: true }),
    removedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check(
      "booking_components_dates_in_order",
      sql`${t.endDate} IS NULL OR ${t.endDate} >= ${t.startDate}`,
    ),
    check("booking_components_cost_range", sql`${t.costMinor} IS NULL OR ${minorInRange(t.costMinor)}`),
    index().on(t.bookingId),
    index().on(t.supplierId),
  ],
);

export const passengerType = pgEnum("passenger_type", ["adult", "child", "infant"]);

export const passengers = pgTable(
  "passengers",
  {
    id: id(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id),
    // As on the passport. No passport or other ID numbers are stored.
    fullName: text().notNull(),
    type: passengerType().notNull(),
    dateOfBirth: calendarDate(),
    isLead: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    index().on(t.bookingId),
    uniqueIndex("passengers_one_lead_per_booking")
      .on(t.bookingId)
      .where(sql`${t.isLead}`),
  ],
);
```

- [x] **Step 4: Generate the table migration and check its order**

Run: `cd api && bun run db:generate --name bookings_and_suppliers`
Expected: creates `api/drizzle/0003_bookings_and_suppliers.sql` and `meta/0003_snapshot.json`.

Open the SQL file. `CREATE SEQUENCE "public"."booking_reference_seq"` must appear before `CREATE TABLE "bookings"`, because the `reference` default calls it. drizzle-kit writes enums and sequences before tables. If it does not here, move the `CREATE SEQUENCE` statement (with its `--> statement-breakpoint`) above the first `CREATE TABLE`.

- [x] **Step 5: Add the append-only trigger migration**

Run: `cd api && bun run db:generate --custom --name append_only_booking_adjustments`
Expected: creates an empty `api/drizzle/0004_append_only_booking_adjustments.sql`.

Write into it (the `reject_change()` function already exists from migration 0001):

```sql
CREATE TRIGGER booking_adjustments_append_only
  BEFORE UPDATE OR DELETE ON booking_adjustments
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

- [x] **Step 6: Clear the new tables between tests**

In `api/test/setup.ts`, replace the `TRUNCATE` statement with:

```ts
  await db.execute(
    sql`TRUNCATE passengers, booking_components, booking_adjustments, bookings, suppliers, audit_events, invitations, clients, verifications, accounts, sessions, users CASCADE`,
  );
```

TRUNCATE skips row-level triggers, so the append-only adjustments table can be cleared too (the existing comment above it already says why).

- [x] **Step 7: Run the schema tests**

Run: `bun run --cwd api test test/schema.test.ts`
Expected: PASS, 7 tests.

- [x] **Step 8: Run all checks**

Run: `bun run --cwd api db:check && bun run --cwd api test && bun run lint && bun run typecheck`
Expected: all pass. `db:check` reports no collisions.

- [x] **Step 9: Commit**

```bash
git add api/src/db/schema.ts api/drizzle api/test/setup.ts api/test/schema.test.ts
git commit -m "feat(api): add supplier, booking, adjustment, component and passenger tables"
```

---
### Task 2: Suppliers API

**Files:**
- Create: `api/src/suppliers/queries.ts`, `api/src/suppliers/routes.ts`
- Modify: `api/src/app.ts`
- Test: `api/test/suppliers.test.ts`

**Interfaces:**
- Consumes: `suppliers`, `supplierCategory`, `supplierStatus` (Task 1); `requireStaff`, `validate`, `listQuery`, `likePattern`, `offset`, `pageMeta`, `writeAudit`, `AppError`, `notFound`, `versionConflict`, `parseId` (existing).
- Produces:
  - `findSupplier(id: string, tx?: Tx | typeof db): Promise<SupplierRow>`, throws 404.
  - `requireActiveSupplier(tx: Tx, id: string): Promise<void>`, throws 422 with `fieldErrors.supplierId` when the supplier is missing or archived.
  - `supplierRoutes` mounted at `/api/v1/suppliers`: `GET /` (query `page, limit, q, status, category`), `POST /`, `GET /:id`, `PATCH /:id` (body includes `version`; `status: "active"` restores), `POST /:id/archive`.
  - Supplier DTO: `{ id, name, category, contactName, email, phone, reference, notes, status, createdAt, updatedAt, version }`. Optional fields are `string | null`.

- [x] **Step 1: Write the failing tests**

Create `api/test/suppliers.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { db } from "../src/db/client";
import { auditEvents } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
});

const create = (body: Record<string, unknown>, cookie = staff) =>
  json("POST", "/api/v1/suppliers", { category: "cruise_line", ...body }, cookie);
const get = (path: string) => api(path, { headers: { cookie: staff } });

test("supplier routes are for staff only", async () => {
  expect((await api("/api/v1/suppliers")).status).toBe(401);
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/suppliers", { headers: { cookie } })).status).toBe(403);
});

test("staff creates a supplier; blank optional fields are stored as null", async () => {
  const res = await create({
    name: "Coral Line Cruises",
    contactName: " Rita Vasquez ",
    email: "Groups@CoralLine.example",
    phone: "",
    reference: "CL-BS-20417",
    notes: "  ",
  });
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    name: "Coral Line Cruises",
    category: "cruise_line",
    contactName: "Rita Vasquez",
    email: "groups@coralline.example",
    phone: null,
    reference: "CL-BS-20417",
    notes: null,
    status: "active",
    version: 1,
  });
  const events = await db.select().from(auditEvents);
  expect(events.map((e) => e.action)).toContain("supplier.created");
});

test("validation messages are written for people", async () => {
  const res = await create({ name: " ", category: "spaceline", email: "nope" });
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.name).toEqual(["Enter the supplier's name."]);
  expect(fieldErrors.category).toEqual(["Choose a category."]);
  expect(fieldErrors.email).toEqual(["Enter an email address like name@example.com."]);
});

test("list searches name, contact and reference, filters, and sorts by name", async () => {
  await create({ name: "Harbourline Suites", category: "hotel", contactName: "Maya Chen" });
  await create({ name: "Azure Bay Resort", category: "resort", reference: "AZB-77" });
  await create({ name: "Coral Line Cruises" });

  const all = await (await get("/api/v1/suppliers")).json();
  expect(all.data.map((s: { name: string }) => s.name)).toEqual([
    "Azure Bay Resort",
    "Coral Line Cruises",
    "Harbourline Suites",
  ]);
  const byContact = await (await get("/api/v1/suppliers?q=maya")).json();
  expect(byContact.data.map((s: { name: string }) => s.name)).toEqual(["Harbourline Suites"]);
  const byReference = await (await get("/api/v1/suppliers?q=azb")).json();
  expect(byReference.data.map((s: { name: string }) => s.name)).toEqual(["Azure Bay Resort"]);
  const byCategory = await (await get("/api/v1/suppliers?category=hotel")).json();
  expect(byCategory.meta.total).toBe(1);
});

test("edit with a stale version is a 409", async () => {
  const { data } = await (await create({ name: "Caribe Air", category: "airline" })).json();
  const first = await json("PATCH", `/api/v1/suppliers/${data.id}`, { version: 1, phone: "+1 242 555 0188" }, staff);
  expect(first.status).toBe(200);
  expect((await first.json()).data).toMatchObject({ phone: "+1 242 555 0188", version: 2 });
  const stale = await json("PATCH", `/api/v1/suppliers/${data.id}`, { version: 1, name: "X" }, staff);
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("archive hides a supplier from the active filter; restoring brings it back", async () => {
  const { data } = await (await create({ name: "Sunstate Vacations", category: "tour_operator" })).json();
  const archived = await api(`/api/v1/suppliers/${data.id}/archive`, {
    method: "POST",
    headers: { cookie: staff },
  });
  expect(archived.status).toBe(204);
  const active = await (await get("/api/v1/suppliers?status=active")).json();
  expect(active.meta.total).toBe(0);

  const restored = await json("PATCH", `/api/v1/suppliers/${data.id}`, { version: 2, status: "active" }, staff);
  expect((await restored.json()).data).toMatchObject({ status: "active", version: 3 });
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toEqual(expect.arrayContaining(["supplier.archived", "supplier.restored"]));
});

test("an unknown or malformed supplier id is a 404", async () => {
  expect((await get("/api/v1/suppliers/not-a-uuid")).status).toBe(404);
  expect((await get("/api/v1/suppliers/00000000-0000-4000-8000-000000000000")).status).toBe(404);
});
```

- [x] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd api test test/suppliers.test.ts`
Expected: FAIL. Every request answers 404 `NOT_FOUND` ("That address does not exist."), so the first assertion (`401`) fails.

- [x] **Step 3: Write the supplier lookups**

Create `api/src/suppliers/queries.ts`:

```ts
import { eq } from "drizzle-orm";
import { db, type Tx } from "../db/client";
import { suppliers } from "../db/schema";
import { AppError, notFound } from "../http/errors";

export async function findSupplier(id: string, tx: Tx | typeof db = db) {
  const [row] = await tx.select().from(suppliers).where(eq(suppliers.id, id));
  if (!row) throw notFound();
  return row;
}

const supplierFieldError = (message: string) =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", { supplierId: [message] });

// A component may only point at a supplier staff can still book with. The supplier comes from
// a form field, so a missing or archived one is a field problem (422), not a missing page (404).
export async function requireActiveSupplier(tx: Tx, id: string) {
  const [row] = await tx
    .select({ status: suppliers.status })
    .from(suppliers)
    .where(eq(suppliers.id, id));
  if (!row) throw supplierFieldError("Choose a supplier.");
  if (row.status === "archived") {
    throw supplierFieldError("This supplier is archived. Choose an active supplier.");
  }
}
```

- [x] **Step 4: Write the supplier routes**

Create `api/src/suppliers/routes.ts`:

```ts
import { and, asc, count, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import { supplierCategory, suppliers, supplierStatus } from "../db/schema";
import { notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { findSupplier } from "./queries";

type SupplierRow = typeof suppliers.$inferSelect;

const toSupplierDto = (row: SupplierRow) => ({
  id: row.id,
  name: row.name,
  category: row.category,
  contactName: row.contactName,
  email: row.email,
  phone: row.phone,
  reference: row.reference,
  notes: row.notes,
  status: row.status,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  version: row.version,
});

// Optional text. A blank value stores null, so the edit form can clear the field.
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => value || null)
    .optional();

const emailFormat = z.email();
const phoneFormat = /^\+?[0-9 ()-]{7,20}$/;

const createBody = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter the supplier's name.")
    .max(200, "Keep the name under 200 characters."),
  category: z.enum(supplierCategory.enumValues, { error: "Choose a category." }),
  contactName: optionalText(200, "Keep the contact name under 200 characters."),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .refine(
      (value) => value === "" || emailFormat.safeParse(value).success,
      "Enter an email address like name@example.com.",
    )
    .transform((value) => value || null)
    .optional(),
  phone: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || phoneFormat.test(value),
      "Enter a phone number with country code, like +1 242 555 0142.",
    )
    .transform((value) => value || null)
    .optional(),
  reference: optionalText(100, "Keep the reference under 100 characters."),
  notes: optionalText(2000, "Keep the notes under 2,000 characters."),
});

const patchBody = createBody.partial().extend({
  version: z.number().int().positive(),
  // "archived" goes through POST /:id/archive so it is always audited as an archive.
  status: z.literal("active").optional(),
});

const listParams = listQuery.extend({
  status: z.enum(supplierStatus.enumValues).optional(),
  category: z.enum(supplierCategory.enumValues).optional(),
});

export const supplierRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status, category } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(
        ilike(suppliers.name, pattern),
        ilike(suppliers.contactName, pattern),
        ilike(suppliers.email, pattern),
        ilike(suppliers.reference, pattern),
      );
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(suppliers.status, status));
    if (category) filters.push(eq(suppliers.category, category));
    const where = and(...filters);

    const [rows, [totalRow]] = await Promise.all([
      db
        .select()
        .from(suppliers)
        .where(where)
        .orderBy(asc(suppliers.name), asc(suppliers.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(suppliers).where(where),
    ]);
    return c.json({
      data: rows.map(toSupplierDto),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const row = await db.transaction(async (tx) => {
      const [created] = await tx.insert(suppliers).values(body).returning();
      if (!created) throw new Error("Supplier insert returned no row");
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "supplier.created",
        entityType: "supplier",
        entityId: created.id,
        requestId: c.get("requestId"),
      });
      return created;
    });
    return c.json({ data: toSupplierDto(row) }, 201);
  })
  .get("/:id", async (c) => {
    const row = await findSupplier(parseId(c.req.param("id")));
    return c.json({ data: toSupplierDto(row) });
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    const row = await db.transaction(async (tx) => {
      const current = await findSupplier(id, tx);
      const [updated] = await tx
        .update(suppliers)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(suppliers.id, id), eq(suppliers.version, version)))
        .returning();
      if (!updated) throw versionConflict();
      const restored = current.status === "archived" && updated.status === "active";
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: restored ? "supplier.restored" : "supplier.updated",
        entityType: "supplier",
        entityId: id,
        metadata: { fields: Object.keys(changes) },
        requestId: c.get("requestId"),
      });
      return updated;
    });
    return c.json({ data: toSupplierDto(row) });
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(suppliers)
        // Bump version so an edit opened before the archive cannot silently undo it.
        .set({ status: "archived", version: sql`${suppliers.version} + 1` })
        .where(eq(suppliers.id, id))
        .returning({ id: suppliers.id });
      if (!row) throw notFound();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "supplier.archived",
        entityType: "supplier",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [x] **Step 5: Mount the router**

In `api/src/app.ts`, add `import { supplierRoutes } from "./suppliers/routes";` and chain after the invitations route:

```ts
  .route("/api/v1/invitations", invitationRoutes)
  .route("/api/v1/suppliers", supplierRoutes);
```

(Move the closing `;` from the invitations line to the new last line.)

- [x] **Step 6: Run the tests**

Run: `bun run --cwd api test test/suppliers.test.ts`
Expected: PASS, 7 tests.

- [x] **Step 7: Run all checks and commit**

Run: `bun run --cwd api test && bun run lint && bun run typecheck`
Expected: all pass.

```bash
git add api/src/suppliers api/src/app.ts api/test/suppliers.test.ts
git commit -m "feat(api): add supplier endpoints with search, versioned edits and archive"
```

---
### Task 3: Bookings API with total adjustments

**Files:**
- Create: `api/src/bookings/queries.ts`, `api/src/bookings/routes.ts`
- Modify: `api/src/app.ts`
- Test: `api/test/bookings.test.ts`

**Interfaces:**
- Consumes: `bookings`, `bookingAdjustments`, `bookingType`, `bookingStatus`, `clients`, `users`, `MAX_MINOR` (Task 1); existing helpers as in Task 2.
- Produces (from `api/src/bookings/queries.ts`):
  - `findBooking(id: string, tx?: Tx | typeof db): Promise<{ booking: BookingRow; clientName: string }>`, throws 404.
  - `requireEditableBooking(tx: Tx, id: string): Promise<void>`, throws 404 when missing and 409 `BOOKING_ARCHIVED` when archived.
  - `listBookings(where: SQL | undefined, page: number, limit: number)` returning `{ data: BookingListItem[], meta }`, newest first.
  - `toBookingDto(row)`, `optionalText(max, message)`, `endDateError()`, `datesInOrder(dates)`, `datesMessage` (Zod refinement for "end not before start", used by bookings and components).
- Produces (routes at `/api/v1/bookings`): `GET /` (query `page, limit, q, status, type, clientId, from, to, archived`), `POST /`, `GET /:id`, `PATCH /:id`, `GET /:id/adjustments`, `POST /:id/archive`, `POST /:id/restore`.
  - Booking list item: `{ id, reference, client: { id, name }, title, type, destination, startDate, endDate, passengerCount, totalMinor, currency, status, archivedAt, version }`. Details add `notes, createdAt, updatedAt`.
  - Adjustment: `{ id, previousTotalMinor, newTotalMinor, deltaMinor, currency, reason, actorName, createdAt }`.

- [x] **Step 1: Write the failing tests**

Create `api/test/bookings.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, bookingAdjustments, MAX_MINOR } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let clientId = "";

async function makeClient(name: string, email: string): Promise<string> {
  const res = await json("POST", "/api/v1/clients", { name, email, phone: "+1 242 555 0100" }, staff);
  return (await res.json()).data.id;
}

beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  clientId = await makeClient("Tamika Rolle", "tamika@example.com");
});

const bookingBody = (overrides: Record<string, unknown> = {}) => ({
  clientId,
  title: "Western Caribbean cruise",
  type: "cruise",
  destination: "Cozumel & Roatán",
  startDate: "2027-03-14",
  endDate: "2027-03-21",
  passengerCount: 2,
  totalMinor: 684000,
  currency: "USD",
  status: "draft",
  ...overrides,
});
const create = (overrides: Record<string, unknown> = {}) =>
  json("POST", "/api/v1/bookings", bookingBody(overrides), staff);
const createData = async (overrides: Record<string, unknown> = {}) =>
  (await (await create(overrides)).json()).data;
const patch = (id: string, body: Record<string, unknown>) =>
  json("PATCH", `/api/v1/bookings/${id}`, body, staff);
const get = (path: string) => api(path, { headers: { cookie: staff } });
const post = (path: string) => api(path, { method: "POST", headers: { cookie: staff } });

test("booking routes are for staff only", async () => {
  expect((await api("/api/v1/bookings")).status).toBe(401);
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/bookings", { headers: { cookie } })).status).toBe(403);
});

test("staff creates a booking with the next BK reference and an audit event", async () => {
  const res = await create();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    client: { id: clientId, name: "Tamika Rolle" },
    title: "Western Caribbean cruise",
    totalMinor: 684000,
    currency: "USD",
    status: "draft",
    archivedAt: null,
    notes: null,
    version: 1,
  });
  expect(data.reference).toMatch(/^BK-\d{4,}$/);

  const second = await createData({ title: "Exuma long weekend", status: "pending" });
  const number = (reference: string) => Number(reference.slice(3));
  expect(number(second.reference)).toBe(number(data.reference) + 1);
  expect(second.status).toBe("pending");

  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions.filter((a) => a === "booking.created")).toHaveLength(2);
});

test("validation messages are written for people", async () => {
  const res = await create({
    title: " ",
    passengerCount: 0,
    totalMinor: 12.5,
    currency: "BSD",
    status: "confirmed",
  });
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.title).toEqual(["Enter the trip title."]);
  expect(fieldErrors.passengerCount).toEqual(["A booking needs at least 1 passenger."]);
  expect(fieldErrors.totalMinor).toEqual(["Enter the total in whole cents."]);
  expect(fieldErrors.currency).toEqual(["Bookings are in US dollars (USD)."]);
  expect(fieldErrors.status).toEqual(["A new booking starts as a draft or pending."]);
  expect((await (await get("/api/v1/bookings")).json()).meta.total).toBe(0);
});

// Zod checks the date order only once every field is valid, so this runs on its own.
test("a new booking cannot end before it starts", async () => {
  const res = await create({ endDate: "2027-03-01" });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.endDate).toEqual([
    "End date can't be before the start date.",
  ]);
});

test("an archived client cannot get a new booking", async () => {
  await post(`/api/v1/clients/${clientId}/archive`);
  const res = await create();
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.clientId).toEqual([
    "This client is archived. Restore them before adding a booking.",
  ]);
});

test("a large total is stored exactly", async () => {
  const data = await createData({ totalMinor: MAX_MINOR });
  const fetched = await (await get(`/api/v1/bookings/${data.id}`)).json();
  expect(fetched.data.totalMinor).toBe(MAX_MINOR);
  expect((await create({ totalMinor: MAX_MINOR + 1 })).status).toBe(422);
});

test("changing the total of a draft needs no reason and writes no adjustment", async () => {
  const data = await createData();
  const res = await patch(data.id, { version: 1, totalMinor: 700000 });
  expect(res.status).toBe(200);
  expect((await res.json()).data.totalMinor).toBe(700000);
  expect(await db.$count(bookingAdjustments)).toBe(0);
});

test("moving out of draft and changing the total in one save needs no reason", async () => {
  const data = await createData();
  const res = await patch(data.id, { version: 1, status: "pending", totalMinor: 700000 });
  expect(res.status).toBe(200);
  expect(await db.$count(bookingAdjustments)).toBe(0);
});

test("outside draft, a total change needs a reason and records one adjustment", async () => {
  const data = await createData({ status: "pending" });
  const missing = await patch(data.id, { version: 1, totalMinor: 698000 });
  expect(missing.status).toBe(422);
  expect((await missing.json()).error.fieldErrors.reason).toEqual([
    "Give a reason for changing the total. It is kept with the booking's history.",
  ]);

  const res = await patch(data.id, { version: 1, totalMinor: 698000, reason: "Cabin upgrade" });
  expect(res.status).toBe(200);
  const rows = await db
    .select()
    .from(bookingAdjustments)
    .where(eq(bookingAdjustments.bookingId, data.id));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    previousTotalMinor: 684000,
    newTotalMinor: 698000,
    deltaMinor: 14000,
    currency: "USD",
    reason: "Cabin upgrade",
  });

  const history = await (await get(`/api/v1/bookings/${data.id}/adjustments`)).json();
  expect(history.data).toHaveLength(1);
  expect(history.data[0]).toMatchObject({ deltaMinor: 14000, actorName: "Test admin" });
});

test("a status change is audited with the old and new status", async () => {
  const data = await createData({ status: "pending" });
  await patch(data.id, { version: 1, status: "draft" });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "booking.updated"));
  expect(event?.metadata).toMatchObject({ status: { from: "pending", to: "draft" } });
});

test("an end date before the stored start date is refused", async () => {
  const data = await createData();
  const res = await patch(data.id, { version: 1, endDate: "2027-03-10" });
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.endDate).toEqual([
    "End date can't be before the start date.",
  ]);
});

test("edit with a stale version is a 409", async () => {
  const data = await createData();
  expect((await patch(data.id, { version: 1, title: "A" })).status).toBe(200);
  const stale = await patch(data.id, { version: 1, title: "B" });
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("an archived booking is hidden, refuses edits, and can be restored", async () => {
  const data = await createData();
  expect((await post(`/api/v1/bookings/${data.id}/archive`)).status).toBe(204);

  expect((await (await get("/api/v1/bookings")).json()).meta.total).toBe(0);
  const archived = await (await get("/api/v1/bookings?archived=true")).json();
  expect(archived.data.map((b: { id: string }) => b.id)).toEqual([data.id]);

  const refused = await patch(data.id, { version: 2, title: "Changed" });
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.code).toBe("BOOKING_ARCHIVED");

  expect((await post(`/api/v1/bookings/${data.id}/restore`)).status).toBe(204);
  const restored = await patch(data.id, { version: 3, title: "Changed" });
  expect(restored.status).toBe(200);
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toEqual(expect.arrayContaining(["booking.archived", "booking.restored"]));
});

test("list searches reference, title, destination and client name, and filters", async () => {
  const otherClient = await makeClient("Kirk Hanna", "kirk@example.com");
  const cruise = await createData();
  await createData({
    clientId: otherClient,
    title: "Harbour Island retreat",
    type: "resort",
    destination: "Harbour Island",
    startDate: "2027-01-29",
    endDate: "2027-02-01",
    status: "pending",
  });

  const total = async (query: string) =>
    (await (await get(`/api/v1/bookings?${query}`)).json()).meta.total;
  expect(await total("q=kirk")).toBe(1);
  expect(await total(`q=${cruise.reference}`)).toBe(1);
  expect(await total("q=roat")).toBe(1);
  expect(await total("type=resort")).toBe(1);
  expect(await total("status=draft")).toBe(1);
  expect(await total(`clientId=${clientId}`)).toBe(1);
  expect(await total("from=2027-02-01&to=2027-12-31")).toBe(1);
  expect(await total("from=2027-01-01&to=2027-01-31")).toBe(1);
});
```

- [x] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd api test test/bookings.test.ts`
Expected: FAIL. The client is created (that route exists), but the first booking assertion fails: `/api/v1/bookings` answers 404.

- [x] **Step 3: Write the shared booking lookups**

Create `api/src/bookings/queries.ts`:

```ts
import { count, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, type Tx } from "../db/client";
import { bookings, clients } from "../db/schema";
import { AppError, notFound } from "../http/errors";
import { offset, pageMeta } from "../http/list";

type BookingRow = typeof bookings.$inferSelect;
type BookingWithClient = { booking: BookingRow; clientName: string };

// Every booking list shows the client's name, so lists select the booking and that one column.
const withClientName = { booking: bookings, clientName: clients.name };

export function toBookingListItem({ booking, clientName }: BookingWithClient) {
  return {
    id: booking.id,
    reference: booking.reference,
    client: { id: booking.clientId, name: clientName },
    title: booking.title,
    type: booking.type,
    destination: booking.destination,
    startDate: booking.startDate,
    endDate: booking.endDate,
    passengerCount: booking.passengerCount,
    totalMinor: booking.totalMinor,
    currency: booking.currency,
    status: booking.status,
    archivedAt: booking.archivedAt,
    version: booking.version,
  };
}

export function toBookingDto(row: BookingWithClient) {
  return {
    ...toBookingListItem(row),
    notes: row.booking.notes,
    createdAt: row.booking.createdAt,
    updatedAt: row.booking.updatedAt,
  };
}

export async function findBooking(id: string, tx: Tx | typeof db = db) {
  const [row] = await tx
    .select(withClientName)
    .from(bookings)
    .innerJoin(clients, eq(clients.id, bookings.clientId))
    .where(eq(bookings.id, id));
  if (!row) throw notFound();
  return row;
}

// One page of bookings, newest first. Used by the bookings list and a supplier's related bookings.
export async function listBookings(where: SQL | undefined, page: number, limit: number) {
  const [rows, [totalRow]] = await Promise.all([
    db
      .select(withClientName)
      .from(bookings)
      .innerJoin(clients, eq(clients.id, bookings.clientId))
      .where(where)
      .orderBy(desc(bookings.createdAt), desc(bookings.id))
      .limit(limit)
      .offset(offset(page, limit)),
    db
      .select({ total: count() })
      .from(bookings)
      .innerJoin(clients, eq(clients.id, bookings.clientId))
      .where(where),
  ]);
  return { data: rows.map(toBookingListItem), meta: pageMeta(page, limit, totalRow?.total ?? 0) };
}

export const bookingArchived = () =>
  new AppError(
    409,
    "BOOKING_ARCHIVED",
    "This booking is archived. Restore it before making changes.",
  );

// Components and passengers can only change while their booking is not archived.
export async function requireEditableBooking(tx: Tx, id: string) {
  const [row] = await tx
    .select({ archivedAt: bookings.archivedAt })
    .from(bookings)
    .where(eq(bookings.id, id));
  if (!row) throw notFound();
  if (row.archivedAt) throw bookingArchived();
}

const fieldProblem = (field: string, message: string) =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", { [field]: [message] });

export const endDateError = () =>
  fieldProblem("endDate", "End date can't be before the start date.");

// The client comes from a form field, so a missing or archived one is a field problem (422).
// Inactive clients can still get bookings; only archived ones are closed.
export async function requireOpenClient(tx: Tx, id: string) {
  const [row] = await tx.select({ status: clients.status }).from(clients).where(eq(clients.id, id));
  if (!row) throw fieldProblem("clientId", "Choose a client.");
  if (row.status === "archived") {
    throw fieldProblem("clientId", "This client is archived. Restore them before adding a booking.");
  }
}

// The end date may be missing (an edit that leaves it alone, or a one-day component); only a
// known end date before the start date is wrong. On edit, handlers also check stored dates.
export const datesInOrder = (dates: { startDate?: string; endDate?: string | null }) =>
  !dates.startDate || !dates.endDate || dates.endDate >= dates.startDate;
export const datesMessage = {
  message: "End date can't be before the start date.",
  path: ["endDate"],
};

// Optional text. A blank value stores null, so edit forms can clear the field.
export const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => value || null)
    .optional();
```

- [x] **Step 4: Write the booking routes**

Create `api/src/bookings/routes.ts`:

```ts
import { and, desc, eq, gte, ilike, isNotNull, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import {
  bookingAdjustments,
  bookings,
  bookingStatus,
  bookingType,
  clients,
  MAX_MINOR,
  users,
} from "../db/schema";
import { AppError, versionConflict } from "../http/errors";
import { likePattern, listQuery } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import {
  bookingArchived,
  datesInOrder,
  datesMessage,
  endDateError,
  findBooking,
  listBookings,
  optionalText,
  requireOpenClient,
  toBookingDto,
} from "./queries";

// Currency and tax rules are still open (Handover PRD §7). Add a code here once approved.
const currencies = ["USD"] as const;

const bookingFields = {
  title: z
    .string()
    .trim()
    .min(1, "Enter the trip title.")
    .max(200, "Keep the title under 200 characters."),
  type: z.enum(bookingType.enumValues, { error: "Choose a booking type." }),
  destination: z
    .string()
    .trim()
    .min(1, "Enter the destination.")
    .max(200, "Keep the destination under 200 characters."),
  startDate: z.iso.date({ error: "Enter the start date." }),
  endDate: z.iso.date({ error: "Enter the end date." }),
  passengerCount: z
    .number({ error: "Enter the number of passengers." })
    .int("Enter a whole number of passengers.")
    .min(1, "A booking needs at least 1 passenger.")
    .max(999, "Enter 999 passengers or fewer."),
  totalMinor: z
    .number({ error: "Enter the booking total." })
    .int("Enter the total in whole cents.")
    .min(0, "The total can't be negative.")
    .max(MAX_MINOR, "Enter a total below $1,000,000,000.00."),
  notes: optionalText(2000, "Keep the notes under 2,000 characters."),
};

const createBody = z
  .object({
    clientId: z.uuid({ error: "Choose a client." }),
    ...bookingFields,
    currency: z.enum(currencies, { error: "Bookings are in US dollars (USD)." }),
    status: z.enum(["draft", "pending"], { error: "A new booking starts as a draft or pending." }),
  })
  .refine(datesInOrder, datesMessage);

const patchBody = z
  .object(bookingFields)
  .partial()
  .extend({
    status: z.enum(bookingStatus.enumValues, { error: "Choose a status." }).optional(),
    // Required only when the total changes outside Draft. Checked in the handler.
    reason: z.string().trim().max(1000, "Keep the reason under 1,000 characters.").optional(),
    version: z.number().int().positive(),
  })
  .refine(datesInOrder, datesMessage);

const listParams = listQuery.extend({
  status: z.enum(bookingStatus.enumValues).optional(),
  type: z.enum(bookingType.enumValues).optional(),
  clientId: z.uuid().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  // "true" lists archived bookings only. Without it, archived bookings are hidden.
  archived: z.enum(["true"]).optional(),
});

const reasonRequired = () =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
    reason: ["Give a reason for changing the total. It is kept with the booking's history."],
  });

export const bookingRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status, type, clientId, from, to, archived } = c.req.valid("query");
    const filters: SQL[] = [
      archived ? isNotNull(bookings.archivedAt) : isNull(bookings.archivedAt),
    ];
    if (q) {
      const pattern = likePattern(q);
      const match = or(
        ilike(bookings.reference, pattern),
        ilike(bookings.title, pattern),
        ilike(bookings.destination, pattern),
        ilike(clients.name, pattern),
      );
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(bookings.status, status));
    if (type) filters.push(eq(bookings.type, type));
    if (clientId) filters.push(eq(bookings.clientId, clientId));
    if (from) filters.push(gte(bookings.startDate, from));
    if (to) filters.push(lte(bookings.startDate, to));
    return c.json(await listBookings(and(...filters), page, limit));
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const id = await db.transaction(async (tx) => {
      await requireOpenClient(tx, body.clientId);
      const [created] = await tx
        .insert(bookings)
        .values({ ...body, createdBy: actor.id })
        .returning({ id: bookings.id, reference: bookings.reference });
      if (!created) throw new Error("Booking insert returned no row");
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking.created",
        entityType: "booking",
        entityId: created.id,
        metadata: { reference: created.reference },
        requestId: c.get("requestId"),
      });
      return created.id;
    });
    return c.json({ data: toBookingDto(await findBooking(id)) }, 201);
  })
  .get("/:id", async (c) => {
    return c.json({ data: toBookingDto(await findBooking(parseId(c.req.param("id")))) });
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, reason, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { booking } = await findBooking(id, tx);
      if (booking.archivedAt) throw bookingArchived();
      if (booking.version !== version) throw versionConflict();
      if ((changes.endDate ?? booking.endDate) < (changes.startDate ?? booking.startDate)) {
        throw endDateError();
      }
      // While a booking is a draft, staff are still pricing it. After that, every total
      // change needs a reason and leaves a permanent adjustment (Handover PRD §4).
      const totalChanged =
        changes.totalMinor !== undefined && changes.totalMinor !== booking.totalMinor;
      const needsAdjustment = totalChanged && booking.status !== "draft";
      if (needsAdjustment && !reason) throw reasonRequired();

      const [updated] = await tx
        .update(bookings)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(bookings.id, id), eq(bookings.version, version)))
        .returning({ totalMinor: bookings.totalMinor });
      if (!updated) throw versionConflict();

      if (needsAdjustment && reason) {
        await tx.insert(bookingAdjustments).values({
          bookingId: id,
          previousTotalMinor: booking.totalMinor,
          newTotalMinor: updated.totalMinor,
          deltaMinor: updated.totalMinor - booking.totalMinor,
          currency: booking.currency,
          reason,
          actorUserId: actor.id,
        });
      }
      const metadata: Record<string, unknown> = { fields: Object.keys(changes) };
      if (changes.status && changes.status !== booking.status) {
        metadata.status = { from: booking.status, to: changes.status };
      }
      if (totalChanged) metadata.totalMinor = { from: booking.totalMinor, to: updated.totalMinor };
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking.updated",
        entityType: "booking",
        entityId: id,
        metadata,
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: toBookingDto(await findBooking(id)) });
  })
  .get("/:id/adjustments", async (c) => {
    const id = parseId(c.req.param("id"));
    await findBooking(id);
    const rows = await db
      .select({ adjustment: bookingAdjustments, actorName: users.name })
      .from(bookingAdjustments)
      .innerJoin(users, eq(users.id, bookingAdjustments.actorUserId))
      .where(eq(bookingAdjustments.bookingId, id))
      .orderBy(desc(bookingAdjustments.createdAt), desc(bookingAdjustments.id));
    return c.json({
      data: rows.map(({ adjustment, actorName }) => ({
        id: adjustment.id,
        previousTotalMinor: adjustment.previousTotalMinor,
        newTotalMinor: adjustment.newTotalMinor,
        deltaMinor: adjustment.deltaMinor,
        currency: adjustment.currency,
        reason: adjustment.reason,
        actorName,
        createdAt: adjustment.createdAt,
      })),
    });
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { booking } = await findBooking(id, tx);
      if (booking.archivedAt) return; // already archived: nothing changes
      await tx
        .update(bookings)
        // Bump version so an edit opened before the archive cannot silently go through.
        .set({ archivedAt: new Date(), archivedBy: actor.id, version: sql`${bookings.version} + 1` })
        .where(eq(bookings.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking.archived",
        entityType: "booking",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  })
  .post("/:id/restore", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { booking } = await findBooking(id, tx);
      if (!booking.archivedAt) return; // not archived: nothing changes
      await tx
        .update(bookings)
        .set({ archivedAt: null, archivedBy: null, version: sql`${bookings.version} + 1` })
        .where(eq(bookings.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking.restored",
        entityType: "booking",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [x] **Step 5: Mount the router**

In `api/src/app.ts`, add `import { bookingRoutes } from "./bookings/routes";` and chain after the suppliers route:

```ts
  .route("/api/v1/suppliers", supplierRoutes)
  .route("/api/v1/bookings", bookingRoutes);
```

- [x] **Step 6: Run the tests**

Run: `bun run --cwd api test test/bookings.test.ts`
Expected: PASS, 14 tests.

- [x] **Step 7: Check that the reason rule is really tested**

Temporarily change `booking.status !== "draft"` to `true` in the PATCH handler and run the file again. Expected: "changing the total of a draft needs no reason..." and "moving out of draft..." FAIL. Then change it to `false`. Expected: "outside draft, a total change needs a reason..." FAILS. Undo the change and confirm the file passes again.

- [x] **Step 8: Run all checks and commit**

Run: `bun run --cwd api test && bun run lint && bun run typecheck`
Expected: all pass.

```bash
git add api/src/bookings api/src/app.ts api/test/bookings.test.ts
git commit -m "feat(api): add booking endpoints with BK references, total adjustments and archive"
```

---
### Task 4: Components, passengers and a supplier's related bookings (API)

**Files:**
- Create: `api/src/bookings/components.ts`, `api/src/bookings/passengers.ts`
- Modify: `api/src/bookings/routes.ts` (nested list and add routes), `api/src/suppliers/routes.ts` (`GET /:id/bookings`), `api/src/app.ts`
- Test: `api/test/components.test.ts`, `api/test/passengers.test.ts`

**Interfaces:**
- Consumes: `bookingComponents`, `passengers`, `componentType`, `componentStatus`, `passengerType`, `suppliers`, `bookings`, `MAX_MINOR` (Task 1); `requireActiveSupplier`, `findSupplier` (Task 2); `findBooking`, `requireEditableBooking`, `listBookings`, `optionalText`, `endDateError`, `datesInOrder`, `datesMessage` (Task 3).
- Produces:
  - `api/src/bookings/components.ts`: `createComponentBody` (Zod), `listComponents(bookingId: string)`, `addComponent(bookingId: string, body, actorId: string, requestId: string)`, `componentRoutes` at `/api/v1/components` with `PATCH /:id`, `DELETE /:id`.
  - `api/src/bookings/passengers.ts`: `createPassengerBody` (Zod), `listPassengers(bookingId: string)`, `addPassenger(bookingId: string, body, actorId: string, requestId: string)`, `passengerRoutes` at `/api/v1/passengers` with `PATCH /:id`, `DELETE /:id`.
  - New booking routes: `GET/POST /api/v1/bookings/:id/components`, `GET/POST /api/v1/bookings/:id/passengers`.
  - New supplier route: `GET /api/v1/suppliers/:id/bookings` (query `page, limit`), same shape as `GET /api/v1/bookings`.
  - Component DTO: `{ id, bookingId, supplier: { id, name }, type, details, reference, startDate, endDate, status, costMinor, createdAt, updatedAt, version }`.
  - Passenger DTO: `{ id, bookingId, fullName, type, dateOfBirth, isLead, createdAt, updatedAt, version }`.

- [x] **Step 1: Write the failing component tests**

Create `api/test/components.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, bookingComponents } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let bookingId = "";
let supplierId = "";

const post = (path: string, body?: unknown) =>
  body === undefined
    ? api(path, { method: "POST", headers: { cookie: staff } })
    : json("POST", path, body, staff);
const get = (path: string) => api(path, { headers: { cookie: staff } });

async function makeSupplier(name: string): Promise<string> {
  const res = await post("/api/v1/suppliers", { name, category: "cruise_line" });
  return (await res.json()).data.id;
}

async function makeBooking(clientId: string): Promise<string> {
  const res = await post("/api/v1/bookings", {
    clientId,
    title: "Western Caribbean cruise",
    type: "cruise",
    destination: "Cozumel",
    startDate: "2027-03-14",
    endDate: "2027-03-21",
    passengerCount: 2,
    totalMinor: 684000,
    currency: "USD",
    status: "pending",
  });
  return (await res.json()).data.id;
}

beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  const client = await post("/api/v1/clients", {
    name: "Tamika Rolle",
    email: "tamika@example.com",
    phone: "+1 242 555 0100",
  });
  bookingId = await makeBooking((await client.json()).data.id);
  supplierId = await makeSupplier("Coral Line Cruises");
});

const componentBody = (overrides: Record<string, unknown> = {}) => ({
  supplierId,
  type: "cruise",
  details: "Coral Serenade, 7 nights, balcony cabin 8142",
  reference: "CL-77812",
  startDate: "2027-03-14",
  endDate: "2027-03-21",
  status: "partially_paid",
  costMinor: 512400,
  ...overrides,
});
const add = (overrides: Record<string, unknown> = {}) =>
  post(`/api/v1/bookings/${bookingId}/components`, componentBody(overrides));
const addData = async (overrides: Record<string, unknown> = {}) =>
  (await (await add(overrides)).json()).data;

test("component routes are for staff only", async () => {
  expect((await api(`/api/v1/bookings/${bookingId}/components`)).status).toBe(401);
  const component = await addData();
  const res = await api(`/api/v1/components/${component.id}`, { method: "DELETE" });
  expect(res.status).toBe(401);
});

test("staff adds a component with its supplier and internal cost", async () => {
  const res = await add();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    bookingId,
    supplier: { id: supplierId, name: "Coral Line Cruises" },
    type: "cruise",
    status: "partially_paid",
    costMinor: 512400,
    version: 1,
  });
  const list = await (await get(`/api/v1/bookings/${bookingId}/components`)).json();
  expect(list.data.map((c: { id: string }) => c.id)).toEqual([data.id]);
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("booking_component.added");
});

test("a one-day component needs no end date, but an end date must not come first", async () => {
  const oneDay = await add({ type: "flight", endDate: null, costMinor: null });
  expect(oneDay.status).toBe(201);
  expect((await oneDay.json()).data).toMatchObject({ endDate: null, costMinor: null });
  const backwards = await add({ endDate: "2027-03-01" });
  expect(backwards.status).toBe(422);
  expect((await backwards.json()).error.fieldErrors.endDate).toEqual([
    "End date can't be before the start date.",
  ]);
});

test("new components need an active supplier", async () => {
  const unknown = await add({ supplierId: "00000000-0000-4000-8000-000000000000" });
  expect((await unknown.json()).error.fieldErrors.supplierId).toEqual(["Choose a supplier."]);
  await post(`/api/v1/suppliers/${supplierId}/archive`);
  const archived = await add();
  expect(archived.status).toBe(422);
  expect((await archived.json()).error.fieldErrors.supplierId).toEqual([
    "This supplier is archived. Choose an active supplier.",
  ]);
});

test("a component keeps its archived supplier, but cannot switch to one", async () => {
  const component = await addData();
  const other = await makeSupplier("Azure Bay Resort");
  await post(`/api/v1/suppliers/${supplierId}/archive`);
  await post(`/api/v1/suppliers/${other}/archive`);

  const keep = await json("PATCH", `/api/v1/components/${component.id}`, { version: 1, status: "paid" }, staff);
  expect(keep.status).toBe(200);
  const change = await json("PATCH", `/api/v1/components/${component.id}`, { version: 2, supplierId: other }, staff);
  expect(change.status).toBe(422);
});

test("edit with a stale version is a 409", async () => {
  const component = await addData();
  const path = `/api/v1/components/${component.id}`;
  expect((await json("PATCH", path, { version: 1, reference: "A" }, staff)).status).toBe(200);
  const stale = await json("PATCH", path, { version: 1, reference: "B" }, staff);
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("removing a component hides it but keeps the row", async () => {
  const component = await addData();
  const path = `/api/v1/components/${component.id}`;
  const removed = await api(path, { method: "DELETE", headers: { cookie: staff } });
  expect(removed.status).toBe(204);

  const list = await (await get(`/api/v1/bookings/${bookingId}/components`)).json();
  expect(list.data).toEqual([]);
  expect((await json("PATCH", path, { version: 2, reference: "X" }, staff)).status).toBe(404);
  const [row] = await db.select().from(bookingComponents).where(eq(bookingComponents.id, component.id));
  expect(row?.removedAt).toBeInstanceOf(Date);
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("booking_component.removed");
});

test("components of an archived booking cannot change", async () => {
  const component = await addData();
  await post(`/api/v1/bookings/${bookingId}/archive`);
  const path = `/api/v1/components/${component.id}`;
  expect((await add()).status).toBe(409);
  expect((await json("PATCH", path, { version: 1, reference: "X" }, staff)).status).toBe(409);
  const removed = await api(path, { method: "DELETE", headers: { cookie: staff } });
  expect(removed.status).toBe(409);
  expect((await removed.json()).error.code).toBe("BOOKING_ARCHIVED");
});

test("a supplier's related bookings come from its current components", async () => {
  const related = async () => (await get(`/api/v1/suppliers/${supplierId}/bookings`)).json();
  expect((await related()).meta.total).toBe(0);

  const component = await addData();
  const withComponent = await related();
  expect(withComponent.data.map((b: { id: string }) => b.id)).toEqual([bookingId]);

  await api(`/api/v1/components/${component.id}`, { method: "DELETE", headers: { cookie: staff } });
  expect((await related()).meta.total).toBe(0);

  await addData();
  await post(`/api/v1/bookings/${bookingId}/archive`);
  expect((await related()).meta.total).toBe(0);
});
```

- [x] **Step 2: Write the failing passenger tests**

Create `api/test/passengers.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, passengers } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let bookingId = "";

beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  const client = await json(
    "POST",
    "/api/v1/clients",
    { name: "Tamika Rolle", email: "tamika@example.com", phone: "+1 242 555 0100" },
    staff,
  );
  const booking = await json(
    "POST",
    "/api/v1/bookings",
    {
      clientId: (await client.json()).data.id,
      title: "Western Caribbean cruise",
      type: "cruise",
      destination: "Cozumel",
      startDate: "2027-03-14",
      endDate: "2027-03-21",
      passengerCount: 2,
      totalMinor: 684000,
      currency: "USD",
      status: "pending",
    },
    staff,
  );
  bookingId = (await booking.json()).data.id;
});

const add = (body: Record<string, unknown>) =>
  json("POST", `/api/v1/bookings/${bookingId}/passengers`, { type: "adult", ...body }, staff);
const addData = async (body: Record<string, unknown>) => (await (await add(body)).json()).data;
const list = async () =>
  (await (await api(`/api/v1/bookings/${bookingId}/passengers`, { headers: { cookie: staff } })).json()).data;

test("passenger routes are for staff only", async () => {
  expect((await api(`/api/v1/bookings/${bookingId}/passengers`)).status).toBe(401);
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  const res = await api(`/api/v1/bookings/${bookingId}/passengers`, { headers: { cookie } });
  expect(res.status).toBe(403);
});

test("staff adds passengers; date of birth is optional and the lead is listed first", async () => {
  const jason = await add({ fullName: "Jason Rolle" });
  expect(jason.status).toBe(201);
  expect((await jason.json()).data).toMatchObject({ dateOfBirth: null, isLead: false, version: 1 });
  await addData({ fullName: "Tamika Rolle", dateOfBirth: "1988-04-17", isLead: true });
  const names = (await list()).map((p: { fullName: string }) => p.fullName);
  expect(names).toEqual(["Tamika Rolle", "Jason Rolle"]);
});

test("validation messages are written for people", async () => {
  const res = await add({ fullName: " ", type: "pet", dateOfBirth: "2999-01-01" });
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.fullName).toEqual(["Enter the passenger's full name as on their passport."]);
  expect(fieldErrors.type).toEqual(["Choose adult, child or infant."]);
  expect(fieldErrors.dateOfBirth).toEqual(["Date of birth can't be in the future."]);
});

test("marking a new lead clears the old one", async () => {
  const tamika = await addData({ fullName: "Tamika Rolle", isLead: true });
  const jason = await addData({ fullName: "Jason Rolle" });

  const res = await json("PATCH", `/api/v1/passengers/${jason.id}`, { version: 1, isLead: true }, staff);
  expect(res.status).toBe(200);
  const leads = (await list()).filter((p: { isLead: boolean }) => p.isLead);
  expect(leads.map((p: { id: string }) => p.id)).toEqual([jason.id]);
  const [old] = await db.select().from(passengers).where(eq(passengers.id, tamika.id));
  expect(old).toMatchObject({ isLead: false, version: 2 });

  // Saving the current lead again does not trip over its own lead flag.
  const again = await json("PATCH", `/api/v1/passengers/${jason.id}`, { version: 2, isLead: true }, staff);
  expect(again.status).toBe(200);
});

test("edit with a stale version is a 409", async () => {
  const jason = await addData({ fullName: "Jason Rolle" });
  const path = `/api/v1/passengers/${jason.id}`;
  expect((await json("PATCH", path, { version: 1, type: "child" }, staff)).status).toBe(200);
  const stale = await json("PATCH", path, { version: 1, type: "infant" }, staff);
  expect(stale.status).toBe(409);
});

test("removing a passenger erases them, and the audit event names no one", async () => {
  const tamika = await addData({ fullName: "Tamika Rolle", dateOfBirth: "1988-04-17" });
  const res = await api(`/api/v1/passengers/${tamika.id}`, {
    method: "DELETE",
    headers: { cookie: staff },
  });
  expect(res.status).toBe(204);
  expect(await db.$count(passengers)).toBe(0);
  const events = await db.select().from(auditEvents).where(eq(auditEvents.entityType, "passenger"));
  expect(events.map((e) => e.action)).toEqual(["passenger.added", "passenger.removed"]);
  const recorded = JSON.stringify(events.map((e) => e.metadata));
  expect(recorded).not.toContain("Tamika");
  expect(recorded).not.toContain("1988");
});

test("passengers of an archived booking cannot change", async () => {
  const jason = await addData({ fullName: "Jason Rolle" });
  await api(`/api/v1/bookings/${bookingId}/archive`, { method: "POST", headers: { cookie: staff } });
  const path = `/api/v1/passengers/${jason.id}`;
  expect((await add({ fullName: "Tamika Rolle" })).status).toBe(409);
  expect((await json("PATCH", path, { version: 1, type: "child" }, staff)).status).toBe(409);
  const removed = await api(path, { method: "DELETE", headers: { cookie: staff } });
  expect(removed.status).toBe(409);
});
```

- [x] **Step 3: Run both files to see them fail**

Run: `bun run --cwd api test test/components.test.ts test/passengers.test.ts`
Expected: FAIL. The nested routes do not exist yet, so the first assertions get 404 instead of 401.

- [x] **Step 4: Write the component handlers and routes**

Create `api/src/bookings/components.ts`:

```ts
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { bookingComponents, componentStatus, componentType, MAX_MINOR, suppliers } from "../db/schema";
import { notFound, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { requireActiveSupplier } from "../suppliers/queries";
import {
  datesInOrder,
  datesMessage,
  endDateError,
  findBooking,
  optionalText,
  requireEditableBooking,
} from "./queries";

type ComponentRow = typeof bookingComponents.$inferSelect;
type ComponentWithSupplier = { component: ComponentRow; supplierName: string };

const withSupplierName = { component: bookingComponents, supplierName: suppliers.name };

const toComponentDto = ({ component, supplierName }: ComponentWithSupplier) => ({
  id: component.id,
  bookingId: component.bookingId,
  supplier: { id: component.supplierId, name: supplierName },
  type: component.type,
  details: component.details,
  reference: component.reference,
  startDate: component.startDate,
  endDate: component.endDate,
  status: component.status,
  costMinor: component.costMinor,
  createdAt: component.createdAt,
  updatedAt: component.updatedAt,
  version: component.version,
});

const componentFields = {
  supplierId: z.uuid({ error: "Choose a supplier." }),
  type: z.enum(componentType.enumValues, { error: "Choose a component type." }),
  details: z
    .string()
    .trim()
    .min(1, "Describe the service, like the flight route or the room.")
    .max(500, "Keep the details under 500 characters."),
  reference: optionalText(100, "Keep the reference under 100 characters."),
  startDate: z.iso.date({ error: "Enter the start date." }),
  endDate: z.iso.date({ error: "Enter a valid end date." }).nullable().optional(),
  status: z.enum(componentStatus.enumValues, { error: "Choose a status." }),
  costMinor: z
    .number({ error: "Enter the cost." })
    .int("Enter the cost in whole cents.")
    .min(0, "The cost can't be negative.")
    .max(MAX_MINOR, "Enter a cost below $1,000,000,000.00.")
    .nullable()
    .optional(),
};

export const createComponentBody = z.object(componentFields).refine(datesInOrder, datesMessage);
type CreateComponentBody = z.infer<typeof createComponentBody>;

const patchComponentBody = z
  .object(componentFields)
  .partial()
  .extend({ version: z.number().int().positive() })
  .refine(datesInOrder, datesMessage);

// Removed components answer 404: to staff they no longer exist.
async function findComponent(tx: Tx | typeof db, id: string) {
  const [row] = await tx
    .select(withSupplierName)
    .from(bookingComponents)
    .innerJoin(suppliers, eq(suppliers.id, bookingComponents.supplierId))
    .where(and(eq(bookingComponents.id, id), isNull(bookingComponents.removedAt)));
  if (!row) throw notFound();
  return row;
}

export async function listComponents(bookingId: string) {
  await findBooking(bookingId);
  const rows = await db
    .select(withSupplierName)
    .from(bookingComponents)
    .innerJoin(suppliers, eq(suppliers.id, bookingComponents.supplierId))
    .where(and(eq(bookingComponents.bookingId, bookingId), isNull(bookingComponents.removedAt)))
    .orderBy(
      asc(bookingComponents.startDate),
      asc(bookingComponents.createdAt),
      asc(bookingComponents.id),
    );
  return rows.map(toComponentDto);
}

export async function addComponent(
  bookingId: string,
  body: CreateComponentBody,
  actorId: string,
  requestId: string,
) {
  const id = await db.transaction(async (tx) => {
    await requireEditableBooking(tx, bookingId);
    await requireActiveSupplier(tx, body.supplierId);
    const [created] = await tx
      .insert(bookingComponents)
      .values({ ...body, bookingId })
      .returning({ id: bookingComponents.id });
    if (!created) throw new Error("Component insert returned no row");
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "booking_component.added",
      entityType: "booking_component",
      entityId: created.id,
      metadata: { bookingId },
      requestId,
    });
    return created.id;
  });
  return toComponentDto(await findComponent(db, id));
}

export const componentRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .patch("/:id", validate("json", patchComponentBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { component } = await findComponent(tx, id);
      await requireEditableBooking(tx, component.bookingId);
      if (component.version !== version) throw versionConflict();
      // A component may keep a supplier that was archived later, but not switch to one.
      if (changes.supplierId && changes.supplierId !== component.supplierId) {
        await requireActiveSupplier(tx, changes.supplierId);
      }
      const startDate = changes.startDate ?? component.startDate;
      const endDate = changes.endDate === undefined ? component.endDate : changes.endDate;
      if (endDate && endDate < startDate) throw endDateError();

      const [updated] = await tx
        .update(bookingComponents)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(bookingComponents.id, id), eq(bookingComponents.version, version)))
        .returning({ id: bookingComponents.id });
      if (!updated) throw versionConflict();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking_component.updated",
        entityType: "booking_component",
        entityId: id,
        metadata: { bookingId: component.bookingId, fields: Object.keys(changes) },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: toComponentDto(await findComponent(db, id)) });
  })
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { component } = await findComponent(tx, id);
      await requireEditableBooking(tx, component.bookingId);
      // Hidden, not deleted: a component can carry a supplier cost, which is financial history.
      await tx
        .update(bookingComponents)
        .set({
          removedAt: new Date(),
          removedBy: actor.id,
          version: sql`${bookingComponents.version} + 1`,
        })
        .where(eq(bookingComponents.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "booking_component.removed",
        entityType: "booking_component",
        entityId: id,
        metadata: { bookingId: component.bookingId },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [x] **Step 5: Write the passenger handlers and routes**

Create `api/src/bookings/passengers.ts`:

```ts
import { and, asc, desc, eq, ne, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { passengers, passengerType } from "../db/schema";
import { notFound, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { findBooking, requireEditableBooking } from "./queries";

type PassengerRow = typeof passengers.$inferSelect;

const toPassengerDto = (row: PassengerRow) => ({
  id: row.id,
  bookingId: row.bookingId,
  fullName: row.fullName,
  type: row.type,
  dateOfBirth: row.dateOfBirth,
  isLead: row.isLead,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  version: row.version,
});

// Today in UTC. Near midnight this can be a day ahead of Nassau, which only matters for a
// baby born that evening.
const todayUtc = () => new Date().toISOString().slice(0, 10);

const passengerFields = {
  fullName: z
    .string()
    .trim()
    .min(1, "Enter the passenger's full name as on their passport.")
    .max(200, "Keep the name under 200 characters."),
  type: z.enum(passengerType.enumValues, { error: "Choose adult, child or infant." }),
  // Optional: suppliers usually ask for it only for children and infants.
  dateOfBirth: z.iso
    .date({ error: "Enter a valid date of birth." })
    .refine((value) => value <= todayUtc(), "Date of birth can't be in the future.")
    .nullable()
    .optional(),
  isLead: z.boolean().optional(),
};

export const createPassengerBody = z.object(passengerFields);
type CreatePassengerBody = z.infer<typeof createPassengerBody>;

const patchPassengerBody = z
  .object(passengerFields)
  .partial()
  .extend({ version: z.number().int().positive() });

async function findPassenger(tx: Tx | typeof db, id: string) {
  const [row] = await tx.select().from(passengers).where(eq(passengers.id, id));
  if (!row) throw notFound();
  return row;
}

// A booking has one lead traveller (a unique index enforces it). Clear the old lead first.
async function clearLead(tx: Tx, bookingId: string, keepId?: string) {
  const filters: SQL[] = [eq(passengers.bookingId, bookingId), eq(passengers.isLead, true)];
  if (keepId) filters.push(ne(passengers.id, keepId));
  await tx
    .update(passengers)
    .set({ isLead: false, version: sql`${passengers.version} + 1` })
    .where(and(...filters));
}

export async function listPassengers(bookingId: string) {
  await findBooking(bookingId);
  const rows = await db
    .select()
    .from(passengers)
    .where(eq(passengers.bookingId, bookingId))
    .orderBy(desc(passengers.isLead), asc(passengers.createdAt), asc(passengers.id));
  return rows.map(toPassengerDto);
}

export async function addPassenger(
  bookingId: string,
  body: CreatePassengerBody,
  actorId: string,
  requestId: string,
) {
  const row = await db.transaction(async (tx) => {
    await requireEditableBooking(tx, bookingId);
    if (body.isLead) await clearLead(tx, bookingId);
    const [created] = await tx
      .insert(passengers)
      .values({ ...body, bookingId })
      .returning();
    if (!created) throw new Error("Passenger insert returned no row");
    // Audit events never hold the passenger's name or date of birth.
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "passenger.added",
      entityType: "passenger",
      entityId: created.id,
      metadata: { bookingId },
      requestId,
    });
    return created;
  });
  return toPassengerDto(row);
}

export const passengerRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .patch("/:id", validate("json", patchPassengerBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    const row = await db.transaction(async (tx) => {
      const current = await findPassenger(tx, id);
      await requireEditableBooking(tx, current.bookingId);
      if (current.version !== version) throw versionConflict();
      if (changes.isLead) await clearLead(tx, current.bookingId, id);
      const [updated] = await tx
        .update(passengers)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(passengers.id, id), eq(passengers.version, version)))
        .returning();
      if (!updated) throw versionConflict();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "passenger.updated",
        entityType: "passenger",
        entityId: id,
        metadata: { bookingId: current.bookingId, fields: Object.keys(changes) },
        requestId: c.get("requestId"),
      });
      return updated;
    });
    return c.json({ data: toPassengerDto(row) });
  })
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const current = await findPassenger(tx, id);
      await requireEditableBooking(tx, current.bookingId);
      // Erased, not hidden: a passenger is personal data, not a money record (Handover PRD A19).
      await tx.delete(passengers).where(eq(passengers.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "passenger.removed",
        entityType: "passenger",
        entityId: id,
        metadata: { bookingId: current.bookingId },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [x] **Step 6: Add the nested routes to the bookings router**

In `api/src/bookings/routes.ts`, add these imports:

```ts
import { addComponent, createComponentBody, listComponents } from "./components";
import { addPassenger, createPassengerBody, listPassengers } from "./passengers";
```

and chain these routes after `.get("/:id/adjustments", ...)`:

```ts
  .get("/:id/components", async (c) => {
    return c.json({ data: await listComponents(parseId(c.req.param("id"))) });
  })
  .post("/:id/components", validate("json", createComponentBody), async (c) => {
    const bookingId = parseId(c.req.param("id"));
    const data = await addComponent(
      bookingId,
      c.req.valid("json"),
      c.get("user").id,
      c.get("requestId"),
    );
    return c.json({ data }, 201);
  })
  .get("/:id/passengers", async (c) => {
    return c.json({ data: await listPassengers(parseId(c.req.param("id"))) });
  })
  .post("/:id/passengers", validate("json", createPassengerBody), async (c) => {
    const bookingId = parseId(c.req.param("id"));
    const data = await addPassenger(
      bookingId,
      c.req.valid("json"),
      c.get("user").id,
      c.get("requestId"),
    );
    return c.json({ data }, 201);
  })
```

- [x] **Step 7: Add a supplier's related bookings**

In `api/src/suppliers/routes.ts`, extend the imports:

```ts
import { and, asc, count, eq, ilike, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import { listBookings } from "../bookings/queries";
import { bookingComponents, bookings, supplierCategory, suppliers, supplierStatus } from "../db/schema";
```

and chain this route after `.get("/:id", ...)`:

```ts
  // A23: non-archived bookings with at least one current component from this supplier.
  .get("/:id/bookings", validate("query", listQuery), async (c) => {
    const id = parseId(c.req.param("id"));
    await findSupplier(id);
    const { page, limit } = c.req.valid("query");
    const usesSupplier = inArray(
      bookings.id,
      db
        .select({ id: bookingComponents.bookingId })
        .from(bookingComponents)
        .where(and(eq(bookingComponents.supplierId, id), isNull(bookingComponents.removedAt))),
    );
    return c.json(await listBookings(and(usesSupplier, isNull(bookings.archivedAt)), page, limit));
  })
```

- [x] **Step 8: Mount the two routers**

In `api/src/app.ts`, add:

```ts
import { componentRoutes } from "./bookings/components";
import { passengerRoutes } from "./bookings/passengers";
```

and chain after the bookings route:

```ts
  .route("/api/v1/bookings", bookingRoutes)
  .route("/api/v1/components", componentRoutes)
  .route("/api/v1/passengers", passengerRoutes);
```

- [x] **Step 9: Run the tests**

Run: `bun run --cwd api test test/components.test.ts test/passengers.test.ts`
Expected: PASS, 9 component tests and 7 passenger tests.

- [x] **Step 10: Check that the two removal rules are really tested**

Temporarily replace the component `DELETE` handler's `tx.update(...)` with `await tx.delete(bookingComponents).where(eq(bookingComponents.id, id));`. Expected: "removing a component hides it but keeps the row" FAILS. Undo. Temporarily add `fullName: current.fullName` to the `passenger.removed` metadata. Expected: "removing a passenger erases them..." FAILS. Undo. Both files pass again.

- [x] **Step 11: Run all checks and commit**

Run: `bun run --cwd api test && bun run lint && bun run typecheck`
Expected: all pass.

```bash
git add api/src api/test/components.test.ts api/test/passengers.test.ts
git commit -m "feat(api): add booking components, passengers and a supplier's related bookings"
```

---
### Task 5: Booking list, create and details (A13, A14, A15)

**Files:**
- Create: `web/src/lib/money.ts`, `web/src/components/search-box.tsx`, `web/src/components/radio-choices.tsx`
- Create: `web/src/features/bookings/queries.ts`, `labels.tsx`, `booking-fields.tsx`, `client-picker.tsx`, `bookings-table.tsx`, `booking-actions.tsx`, `booking-not-found.tsx`, `adjustments-card.tsx`
- Create: `web/src/routes/admin/_staff/bookings/index.tsx`, `new.tsx`, `$bookingId/index.tsx`
- Modify: `web/src/lib/format.ts`, `web/src/routes/admin/_staff/clients/index.tsx` (use the shared search box), `web/src/components/admin-shell.tsx` (Bookings link), `web/src/routeTree.gen.ts` (regenerated)
- Test: `web/test/money.test.ts`, `web/test/bookings.test.tsx`; modify `web/test/fixtures.ts`

**Interfaces:**
- Consumes: the booking API from Tasks 3–4 through `client.bookings...`; `client.clients.$get` and `clientQuery` (existing).
- Produces:
  - `web/src/lib/money.ts`: `parseMoney(text: string): number | null`, `formatMoney(minor: number, currency: string): string`, `formatMoneyChange(minor: number, currency: string): string`, `toMoneyInput(minor: number): string`.
  - `web/src/lib/format.ts`: `formatCalendarDate(date: string)`, `formatDateRange(start: string, end: string | null)`.
  - `web/src/components/search-box.tsx`: `SearchBox({ value, onSearch, label, placeholder })`.
  - `web/src/components/radio-choices.tsx`: `RadioChoices({ legend, name, options, defaultValue?, error?, className? })`, a labelled group of native radio buttons.
  - `web/src/features/bookings/queries.ts`: types `BookingDto`, `BookingListItem`, `BookingStatus`, `BookingType`, `AdjustmentDto`, `BookingListSearch`; `BOOKINGS_PAGE_SIZE`; `bookingListQuery(search)`, `bookingQuery(id)`, `adjustmentsQuery(id)`, `clientOptionsQuery(q)`, `refreshBooking(queryClient)`.
  - `web/src/features/bookings/labels.tsx`: `bookingTypes`, `bookingTypeLabel`, `bookingStatuses`, `bookingStatusLabel`, `BookingStatusBadge`.
  - `web/src/features/bookings/bookings-table.tsx`: `BookingsTable({ rows, showClient? })` where `rows: BookingListItem[] | null` (null draws skeleton rows).
  - `web/src/features/bookings/booking-fields.tsx`: `BookingFields`, `readBookingFields(form)`.
  - `web/src/features/bookings/booking-not-found.tsx`: `BookingNotFound`.
  - Routes `/admin/bookings`, `/admin/bookings/new` (search `clientId?`), `/admin/bookings/$bookingId`.

- [x] **Step 1: Write the failing money and date tests**

Create `web/test/money.test.ts`:

```ts
import { expect, test } from "bun:test";
import { formatCalendarDate, formatDateRange } from "@/lib/format";
import { formatMoney, formatMoneyChange, parseMoney, toMoneyInput } from "@/lib/money";

test("parseMoney turns typed dollars into cents without floating point", () => {
  expect(parseMoney("6,840.5")).toBe(684050);
  expect(parseMoney(" $4980 ")).toBe(498000);
  expect(parseMoney("0.1")).toBe(10);
  expect(parseMoney("1,000,000,000.00")).toBe(100_000_000_000);
  for (const bad of ["", "abc", "4,98", "12.345", "1,2345", "-5"]) {
    expect(parseMoney(bad)).toBeNull();
  }
});

test("formatMoney shows cents as dollars", () => {
  expect(formatMoney(684050, "USD")).toBe("$6,840.50");
  expect(formatMoney(5, "USD")).toBe("$0.05");
  expect(formatMoney(100_000_000_000, "USD")).toBe("$1,000,000,000.00");
  expect(formatMoney(1205, "BSD")).toBe("BSD 12.05");
  expect(formatMoneyChange(14000, "USD")).toBe("+$140.00");
  expect(formatMoneyChange(-14000, "USD")).toBe("−$140.00");
  expect(toMoneyInput(684050)).toBe("6840.50");
});

test("calendar dates keep their day whatever the time zone", () => {
  expect(formatCalendarDate("2027-03-14")).toBe("Mar 14, 2027");
  expect(formatDateRange("2027-03-14", "2027-03-21")).toBe("Mar 14 – 21, 2027");
  expect(formatDateRange("2027-03-14", null)).toBe("Mar 14, 2027");
});
```

- [x] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/money.test.ts`
Expected: FAIL with "Cannot find module '@/lib/money'".

- [x] **Step 3: Write the money and date helpers**

Create `web/src/lib/money.ts`:

```ts
// Amounts travel as integer minor units (cents). These helpers turn cents into text and back
// with string and integer steps only, so no floating point rounding can creep in.

// "4980", "4,980" or "4,980.5", with an optional "$". At most 15 digits of dollars, so the
// result is always an exact JavaScript integer.
const AMOUNT = /^(\d{1,3}(,\d{3}){0,4}|\d{1,15})(\.\d{1,2})?$/;

// "6,840.5" becomes 684050. Anything that is not a plain amount gives null.
export function parseMoney(text: string): number | null {
  const amount = text.trim().replace(/^\$/, "");
  if (!AMOUNT.test(amount)) return null;
  const [dollars = "", cents = ""] = amount.replaceAll(",", "").split(".");
  return Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
}

// 684050 becomes "$6,840.50". Other currencies show their code: "BSD 12.05".
export function formatMoney(minor: number, currency: string) {
  const sign = minor < 0 ? "−" : "";
  const absolute = Math.abs(minor);
  const dollars = Math.floor(absolute / 100).toLocaleString("en-US");
  const cents = String(absolute % 100).padStart(2, "0");
  const symbol = currency === "USD" ? "$" : `${currency} `;
  return `${sign}${symbol}${dollars}.${cents}`;
}

// A difference, always signed: "+$140.00" or "−$140.00".
export function formatMoneyChange(minor: number, currency: string) {
  return `${minor < 0 ? "−" : "+"}${formatMoney(Math.abs(minor), currency)}`;
}

// The value an edit form starts with: 684050 becomes "6840.50".
export function toMoneyInput(minor: number) {
  return `${Math.floor(minor / 100)}.${String(minor % 100).padStart(2, "0")}`;
}
```

In `web/src/lib/format.ts`, append:

```ts
// Calendar dates ("2027-03-14") have no time zone. Format them in UTC so the day never shifts.
const calendarFormat = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "medium" });
const toUtcDate = (date: string) => new Date(`${date}T00:00:00Z`);

// "Mar 14, 2027"
export const formatCalendarDate = (date: string) => calendarFormat.format(toUtcDate(date));

// "Mar 14 – 21, 2027", or one date when there is no end.
export function formatDateRange(start: string, end: string | null) {
  if (!end || end === start) return formatCalendarDate(start);
  return calendarFormat.formatRange(toUtcDate(start), toUtcDate(end));
}
```

Run: `bun run --cwd web test test/money.test.ts`
Expected: PASS, 3 tests.

- [x] **Step 4: Add booking fixtures**

Append to `web/test/fixtures.ts`:

```ts
// A booking as GET /api/v1/bookings/:id returns it. List items are the same minus the last three.
export function bookingRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "b1",
    reference: "BK-1048",
    client: { id: "c1", name: "Marcus Pinder" },
    title: "Western Caribbean cruise",
    type: "cruise",
    destination: "Cozumel & Roatán",
    startDate: "2027-03-14",
    endDate: "2027-03-21",
    passengerCount: 2,
    totalMinor: 684000,
    currency: "USD",
    status: "pending",
    archivedAt: null,
    version: 1,
    notes: "Client wants a late checkout.",
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    ...overrides,
  };
}

export function adjustmentRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "adj1",
    previousTotalMinor: 684000,
    newTotalMinor: 698000,
    deltaMinor: 14000,
    currency: "USD",
    reason: "Cabin upgrade",
    actorName: "Simone Knowles",
    createdAt: "2026-12-08T15:00:00.000Z",
    ...overrides,
  };
}
```

- [x] **Step 5: Write the failing screen tests**

Create `web/test/bookings.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { adjustmentRecord, bookingRecord, clientRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("the list shows each booking with its reference, dates and total", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings": () => json(listOf([bookingRecord()])),
  });
  renderApp("/admin/bookings");
  const link = await screen.findByRole("link", { name: "Western Caribbean cruise" });
  expect(link.getAttribute("href")).toBe("/admin/bookings/b1");
  expect(screen.getByText("BK-1048")).toBeDefined();
  expect(screen.getByText("Mar 14 – 21, 2027")).toBeDefined();
  expect(screen.getByText("$6,840.00")).toBeDefined();
  expect(screen.getByText("Pending")).toBeDefined();
});

test("an empty list says what to do next; a filtered one offers to clear filters", async () => {
  api = fakeApi({ ...session, "GET /api/v1/bookings": () => json(listOf([])) });
  const { router } = renderApp("/admin/bookings");
  expect(await screen.findByText("No bookings yet")).toBeDefined();
  await router.navigate({ to: "/admin/bookings", search: { page: 1, status: "draft" } });
  expect(await screen.findByText("No bookings match")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(await screen.findByText("No bookings yet")).toBeDefined();
});

test("show archived asks the API for archived bookings only", async () => {
  api = fakeApi({ ...session, "GET /api/v1/bookings": () => json(listOf([])) });
  renderApp("/admin/bookings");
  fireEvent.click(await screen.findByRole("checkbox", { name: "Show archived" }));
  await waitFor(() =>
    expect(api?.requests.some((r) => r.query.get("archived") === "true")).toBe(true),
  );
});

test("a failed list load explains and retries", async () => {
  let calls = 0;
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings": () => {
      calls += 1;
      return calls === 1
        ? apiError(400, "BAD_REQUEST", "The request could not be read.")
        : json(listOf([bookingRecord()]));
    },
  });
  renderApp("/admin/bookings");
  expect(await screen.findByText("Bookings didn't load")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("link", { name: "Western Caribbean cruise" })).toBeDefined();
});

test("create: pick a client, fill the trip, and the total is sent in cents", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => json(listOf([clientRecord()])),
    "POST /api/v1/bookings": () => json({ data: bookingRecord() }, 201),
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
  });
  const { router } = renderApp("/admin/bookings/new");
  fireEvent.click(await screen.findByRole("radio", { name: /Marcus Pinder/ }));
  fill("Trip title", "Western Caribbean cruise");
  fill("Destination", "Cozumel & Roatán");
  fireEvent.click(screen.getByRole("radio", { name: "Cruise" }));
  fill("Start date", "2027-03-14");
  fill("End date", "2027-03-21");
  fill("Passengers", "2");
  fill("Booking total", "6,840");
  fireEvent.click(screen.getByRole("button", { name: "Create booking" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/bookings/b1"));
  const post = api.requests.find((r) => r.method === "POST");
  expect(post?.body).toMatchObject({
    clientId: "c1",
    title: "Western Caribbean cruise",
    type: "cruise",
    startDate: "2027-03-14",
    endDate: "2027-03-21",
    passengerCount: 2,
    totalMinor: 684000,
    currency: "USD",
    status: "pending",
  });
});

test("create: a total that is not an amount is caught before sending", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients": () => json(listOf([clientRecord()])),
  });
  renderApp("/admin/bookings/new");
  await screen.findByRole("radio", { name: /Marcus Pinder/ });
  fill("Booking total", "4,98");
  fill("Passengers", "2");
  fireEvent.click(screen.getByRole("button", { name: "Save as draft" }));
  expect(await screen.findByText("Enter an amount like 4,980.00.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("create: an end date before the start date is flagged while typing", async () => {
  api = fakeApi({ ...session, "GET /api/v1/clients": () => json(listOf([])) });
  renderApp("/admin/bookings/new");
  await screen.findByText("No active clients match");
  fill("Start date", "2027-03-14");
  fill("End date", "2027-03-01");
  expect(await screen.findByText("End date can't be before the start date.")).toBeDefined();
});

test("create from a client profile starts with that client chosen", async () => {
  // The page only accepts a real UUID in ?clientId=.
  const id = "11111111-1111-4111-8111-111111111111";
  api = fakeApi({
    ...session,
    [`GET /api/v1/clients/${id}`]: () => json({ data: clientRecord({ id }) }),
    "GET /api/v1/clients": () => json(listOf([])),
  });
  renderApp(`/admin/bookings/new?clientId=${id}`);
  const radio = await screen.findByRole("radio", { name: /Marcus Pinder/ });
  expect((radio as HTMLInputElement).checked).toBe(true);
});

test("details show the trip and the history of total changes", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [adjustmentRecord()] }),
  });
  renderApp("/admin/bookings/b1");
  expect(await screen.findByRole("heading", { name: "Western Caribbean cruise" })).toBeDefined();
  expect(screen.getByRole("link", { name: "Marcus Pinder" }).getAttribute("href")).toBe(
    "/admin/clients/c1",
  );
  expect(screen.getByText("Client wants a late checkout.")).toBeDefined();
  const history = screen.getByRole("region", { name: "Total changes" });
  expect(within(history).getByText("+$140.00")).toBeDefined();
  expect(within(history).getByText("Cabin upgrade")).toBeDefined();
});

test("archiving asks first, then shows the booking as archived with Restore", async () => {
  let archived = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () =>
      json({
        data: bookingRecord(archived ? { archivedAt: "2026-12-08T16:00:00.000Z", version: 2 } : {}),
      }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "POST /api/v1/bookings/b1/archive": () => {
      archived = true;
      return noContent();
    },
  });
  renderApp("/admin/bookings/b1");
  fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
  expect(await screen.findByText("Archive BK-1048?")).toBeDefined();
  expect(api.requests.some((r) => r.path.endsWith("/archive"))).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Archive booking" }));
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.getAllByRole("button", { name: "Restore" }).length).toBeGreaterThan(0);
});

test("a missing booking shows not-found with a way back", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b9": () => apiError(404, "NOT_FOUND", "We could not find that record."),
    "GET /api/v1/bookings/b9/adjustments": () =>
      apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/bookings/b9");
  expect(await screen.findByText("Booking not found")).toBeDefined();
  expect(screen.getByRole("link", { name: "Back to bookings" }).getAttribute("href")).toBe(
    "/admin/bookings",
  );
});
```

- [x] **Step 6: Run them to see them fail**

Run: `bun run --cwd web test test/bookings.test.tsx`
Expected: FAIL. The router has no `/admin/bookings` route, so the first test never finds the link (Testing Library times out with "Unable to find role="link"").

- [x] **Step 7: Move the search box into a shared component**

Create `web/src/components/search-box.tsx` (moved unchanged from the clients list, with the label and placeholder as props):

```tsx
import { SearchIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState } from "react";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";

type SearchBoxProps = {
  value: string;
  onSearch: (q: string) => void;
  label: string;
  placeholder: string;
};

// Waits until typing pauses before searching, so every keystroke is not a request.
export function SearchBox({ value, onSearch, label, placeholder }: SearchBoxProps) {
  const [text, setText] = useState(value);
  // Follow the address when it changes from outside, such as "Clear filters".
  useEffect(() => setText(value), [value]);
  const search = useEffectEvent((q: string) => {
    if (q !== value) onSearch(q);
  });
  useEffect(() => {
    const timer = setTimeout(() => search(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <InputGroup className="w-full max-w-sm">
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        aria-label={label}
        placeholder={placeholder}
        maxLength={200}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
    </InputGroup>
  );
}
```

In `web/src/routes/admin/_staff/clients/index.tsx`:
- Delete the local `SearchBox` function and the comment above it.
- Add `import { SearchBox } from "@/components/search-box";`.
- Change the usage to `<SearchBox value={search.q ?? ""} onSearch={(q) => setSearch({ q: q || undefined })} label="Search clients by name or email" placeholder="Search name or email" />`.
- Remove the now unused imports: `useEffect`, `useEffectEvent`, `useState` (the whole `react` import line), `SearchIcon` from `lucide-react`, and the `@/components/ui/input-group` import.

Run: `bun run --cwd web test test/clients-list.test.tsx`
Expected: PASS (unchanged behaviour).

- [x] **Step 8: Write the booking queries and labels**

Create `web/src/features/bookings/queries.ts`:

```ts
import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type BookingList = InferResponseType<typeof client.bookings.$get>;
export type BookingListItem = BookingList["data"][number];
export type BookingDto = InferResponseType<(typeof client.bookings)[":id"]["$get"]>["data"];
export type BookingStatus = BookingDto["status"];
export type BookingType = BookingDto["type"];
export type AdjustmentDto = InferResponseType<
  (typeof client.bookings)[":id"]["adjustments"]["$get"]
>["data"][number];

export const BOOKINGS_PAGE_SIZE = 25;

export type BookingListSearch = {
  page: number;
  q?: string;
  status?: BookingStatus;
  type?: BookingType;
  from?: string;
  to?: string;
  archived?: boolean;
};

export const bookingListQuery = (search: BookingListSearch) =>
  queryOptions({
    queryKey: ["bookings", "list", search],
    queryFn: () =>
      readJson(
        client.bookings.$get({
          query: {
            page: String(search.page),
            limit: String(BOOKINGS_PAGE_SIZE),
            q: search.q,
            status: search.status,
            type: search.type,
            from: search.from,
            to: search.to,
            archived: search.archived ? "true" : undefined,
          },
        }),
      ),
    // Keep showing the current page while the next one loads.
    placeholderData: keepPreviousData,
  });

export const bookingQuery = (id: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", id],
    queryFn: async () => (await readJson(client.bookings[":id"].$get({ param: { id } }))).data,
  });

export const adjustmentsQuery = (id: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", id, "adjustments"],
    queryFn: async () =>
      (await readJson(client.bookings[":id"].adjustments.$get({ param: { id } }))).data,
  });

// A14's client picker: up to 8 active clients matching the search, newest first.
export const clientOptionsQuery = (q: string) =>
  queryOptions({
    queryKey: ["clients", "options", q],
    queryFn: async () =>
      (
        await readJson(
          client.clients.$get({ query: { status: "active", limit: "8", q: q || undefined } }),
        )
      ).data,
    placeholderData: keepPreviousData,
  });

// Everything under "bookings": lists, details, components, passengers and adjustments.
export const refreshBookings = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["bookings"] });
```

Create `web/src/features/bookings/labels.tsx`:

```tsx
import { Badge } from "@/components/ui/badge";
import type { BookingStatus, BookingType } from "./queries";

type BadgeVariant = "success" | "info" | "warning" | "secondary" | "outline";

export const bookingTypes = ["hotel", "resort", "cruise", "package"] as const satisfies readonly BookingType[];

export const bookingTypeLabel: Record<BookingType, string> = {
  hotel: "Hotel",
  resort: "Resort",
  cruise: "Cruise",
  package: "Package",
};

export const bookingStatuses = [
  "draft",
  "pending",
  "confirmed",
  "completed",
] as const satisfies readonly BookingStatus[];

const status: Record<BookingStatus, { label: string; variant: BadgeVariant }> = {
  draft: { label: "Draft", variant: "secondary" },
  pending: { label: "Pending", variant: "warning" },
  confirmed: { label: "Confirmed", variant: "success" },
  completed: { label: "Completed", variant: "outline" },
};

export const bookingStatusLabel = (value: BookingStatus) => status[value].label;

export function BookingStatusBadge({ value }: { value: BookingStatus }) {
  return <Badge variant={status[value].variant}>{status[value].label}</Badge>;
}

export function ArchivedBadge() {
  return <Badge variant="warning">Archived</Badge>;
}
```

- [x] **Step 9: Write the bookings table, not-found and actions**

Create `web/src/features/bookings/bookings-table.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateRange } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { ArchivedBadge, BookingStatusBadge, bookingTypeLabel } from "./labels";
import type { BookingListItem } from "./queries";

type BookingsTableProps = {
  // null draws skeleton rows while the first page loads.
  rows: BookingListItem[] | null;
  // The client profile's own card leaves the client column out.
  showClient?: boolean;
};

export function BookingsTable({ rows, showClient = true }: BookingsTableProps) {
  const columns = showClient ? 6 : 5;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Booking</TableHead>
          {showClient && <TableHead>Client</TableHead>}
          <TableHead>Type</TableHead>
          <TableHead>Travel dates</TableHead>
          <TableHead className="text-right">Total</TableHead>
          <TableHead className="pr-6">Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 6 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={columns}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="max-w-[320px] pl-6">
                  <Link
                    to="/admin/bookings/$bookingId"
                    params={{ bookingId: row.id }}
                    className="block truncate font-medium underline-offset-4 hover:underline"
                  >
                    {row.title}
                  </Link>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {row.reference}
                  </span>
                </TableCell>
                {showClient && (
                  <TableCell className="max-w-[220px] truncate">{row.client.name}</TableCell>
                )}
                <TableCell>{bookingTypeLabel[row.type]}</TableCell>
                <TableCell className="whitespace-nowrap">
                  {formatDateRange(row.startDate, row.endDate)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">
                  {formatMoney(row.totalMinor, row.currency)}
                </TableCell>
                <TableCell className="pr-6">
                  {row.archivedAt ? <ArchivedBadge /> : <BookingStatusBadge value={row.status} />}
                </TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
```

Create `web/src/features/bookings/booking-not-found.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

export function BookingNotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Booking not found</EmptyTitle>
        <EmptyDescription>The link may be wrong, or the address was mistyped.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/bookings" className={buttonVariants()}>
          Back to bookings
        </Link>
      </EmptyContent>
    </Empty>
  );
}
```

Create `web/src/features/bookings/booking-actions.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
import { client, expectOk } from "@/lib/api";
import { type BookingDto, refreshBookings } from "./queries";

export function ArchiveBookingButton({ booking }: { booking: BookingDto }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () =>
      expectOk(client.bookings[":id"].archive.$post({ param: { id: booking.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: `${booking.reference} is archived.` });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The booking wasn't archived", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Archive</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive {booking.reference}?</AlertDialogTitle>
          <AlertDialogDescription>
            It disappears from the bookings list and can't be changed. Nothing is deleted, and you
            can restore it later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={archive.isPending} onClick={() => archive.mutate()}>
            {archive.isPending && <Spinner data-icon="inline-start" />}
            Archive booking
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function RestoreBookingButton({ booking }: { booking: BookingDto }) {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () =>
      expectOk(client.bookings[":id"].restore.$post({ param: { id: booking.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: `${booking.reference} is restored.` });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The booking wasn't restored", description: error.message }),
  });
  return (
    <Button variant="outline" disabled={restore.isPending} onClick={() => restore.mutate()}>
      {restore.isPending && <Spinner data-icon="inline-start" />}
      Restore
    </Button>
  );
}
```

- [x] **Step 10: Write the shared booking fields and the client picker**

Short choice lists (booking type, component type, passenger type) are radio buttons, as in the prototype: every option is visible, and a plain form submit carries the value. Create `web/src/components/radio-choices.tsx`:

```tsx
import { FieldError, FieldLegend, FieldSet } from "@/components/ui/field";

type RadioChoicesProps<Value extends string> = {
  legend: string;
  name: string;
  options: readonly { value: Value; label: string }[];
  defaultValue?: Value;
  error?: string;
  className?: string;
};

// A labelled group of native radio buttons styled as tiles.
export function RadioChoices<Value extends string>({
  legend,
  name,
  options,
  defaultValue,
  error,
  className,
}: RadioChoicesProps<Value>) {
  return (
    <FieldSet data-invalid={Boolean(error)} className={className}>
      <FieldLegend variant="label" className="mb-0">
        {legend}
      </FieldLegend>
      <div className="-mt-3 flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex h-10 cursor-pointer items-center gap-2 rounded-md border px-3 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              defaultChecked={option.value === defaultValue}
              aria-invalid={Boolean(error)}
              className="size-4 accent-primary"
            />
            {option.label}
          </label>
        ))}
      </div>
      <FieldError className="-mt-3">{error}</FieldError>
    </FieldSet>
  );
}
```


Create `web/src/features/bookings/booking-fields.tsx`:

```tsx
import { useState } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
import { Textarea } from "@/components/ui/textarea";
import { RadioChoices } from "@/components/radio-choices";
import { type FieldErrors, fieldError, validationError } from "@/lib/api";
import { readText } from "@/lib/form";
import { parseMoney, toMoneyInput } from "@/lib/money";
import { bookingTypeLabel, bookingTypes } from "./labels";
import type { BookingDto } from "./queries";

const typeOptions = bookingTypes.map((value) => ({ value, label: bookingTypeLabel[value] }));

// What the create (A14) and edit (A16) forms send. Problems the browser can see (an amount it
// can't read, a blank passenger count, no type) stop here without a request.
export function readBookingFields(form: FormData) {
  const totalText = readText(form, "total");
  const totalMinor = parseMoney(totalText);
  const passengerText = readText(form, "passengerCount").trim();
  const problems: FieldErrors = {};
  if (totalMinor === null) {
    problems.totalMinor = [
      totalText.trim() ? "Enter an amount like 4,980.00." : "Enter the booking total.",
    ];
  }
  if (!passengerText) problems.passengerCount = ["Enter the number of passengers."];
  const typeText = readText(form, "type");
  const type = bookingTypes.find((value) => value === typeText);
  if (!type) problems.type = ["Choose a booking type."];
  if (totalMinor === null || !type || Object.keys(problems).length > 0) {
    throw validationError(problems);
  }
  return {
    title: readText(form, "title"),
    destination: readText(form, "destination"),
    type,
    startDate: readText(form, "startDate"),
    endDate: readText(form, "endDate"),
    passengerCount: Number(passengerText),
    totalMinor,
    notes: readText(form, "notes"),
  };
}

type BookingFieldsProps = {
  defaults?: BookingDto;
  error: unknown;
  // Lets the edit form notice a changed total and ask for a reason.
  onTotalChange?: (text: string) => void;
};

export function BookingFields({ defaults, error, onTotalChange }: BookingFieldsProps) {
  const [startDate, setStartDate] = useState(defaults?.startDate ?? "");
  const [endDate, setEndDate] = useState(defaults?.endDate ?? "");
  const datesBackwards = Boolean(startDate && endDate && endDate < startDate);
  const errors = {
    title: fieldError(error, "title"),
    destination: fieldError(error, "destination"),
    type: fieldError(error, "type"),
    startDate: fieldError(error, "startDate"),
    endDate: datesBackwards
      ? "End date can't be before the start date."
      : fieldError(error, "endDate"),
    passengerCount: fieldError(error, "passengerCount"),
    totalMinor: fieldError(error, "totalMinor"),
    notes: fieldError(error, "notes"),
  };
  return (
    <>
      <Field data-invalid={Boolean(errors.title)}>
        <FieldLabel htmlFor="title">Trip title</FieldLabel>
        <Input
          id="title"
          name="title"
          autoComplete="off"
          maxLength={200}
          defaultValue={defaults?.title}
          aria-invalid={Boolean(errors.title)}
        />
        {errors.title ? (
          <FieldError>{errors.title}</FieldError>
        ) : (
          <FieldDescription>Clients will see this title in their portal.</FieldDescription>
        )}
      </Field>
      <Field data-invalid={Boolean(errors.destination)}>
        <FieldLabel htmlFor="destination">Destination</FieldLabel>
        <Input
          id="destination"
          name="destination"
          autoComplete="off"
          maxLength={200}
          defaultValue={defaults?.destination}
          aria-invalid={Boolean(errors.destination)}
        />
        <FieldError>{errors.destination}</FieldError>
      </Field>
      <RadioChoices
        legend="Type"
        name="type"
        options={typeOptions}
        defaultValue={defaults?.type}
        error={errors.type}
        className="md:col-span-2"
      />
      <Field data-invalid={Boolean(errors.passengerCount)}>
        <FieldLabel htmlFor="passengerCount">Passengers</FieldLabel>
        <Input
          id="passengerCount"
          name="passengerCount"
          type="number"
          inputMode="numeric"
          min={1}
          max={999}
          defaultValue={defaults?.passengerCount}
          aria-invalid={Boolean(errors.passengerCount)}
        />
        <FieldError>{errors.passengerCount}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.startDate)}>
        <FieldLabel htmlFor="startDate">Start date</FieldLabel>
        <Input
          id="startDate"
          name="startDate"
          type="date"
          value={startDate}
          onChange={(event) => setStartDate(event.target.value)}
          aria-invalid={Boolean(errors.startDate)}
        />
        <FieldError>{errors.startDate}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.endDate)}>
        <FieldLabel htmlFor="endDate">End date</FieldLabel>
        <Input
          id="endDate"
          name="endDate"
          type="date"
          min={startDate || undefined}
          value={endDate}
          onChange={(event) => setEndDate(event.target.value)}
          aria-invalid={Boolean(errors.endDate)}
        />
        <FieldError>{errors.endDate}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.totalMinor)}>
        <FieldLabel htmlFor="total">Booking total</FieldLabel>
        <InputGroup>
          <InputGroupAddon>
            <InputGroupText>USD</InputGroupText>
          </InputGroupAddon>
          <InputGroupInput
            id="total"
            name="total"
            inputMode="decimal"
            autoComplete="off"
            placeholder="4,980.00"
            defaultValue={defaults ? toMoneyInput(defaults.totalMinor) : undefined}
            onChange={(event) => onTotalChange?.(event.target.value)}
            aria-invalid={Boolean(errors.totalMinor)}
          />
        </InputGroup>
        {errors.totalMinor ? (
          <FieldError>{errors.totalMinor}</FieldError>
        ) : (
          <FieldDescription>What the client pays in total.</FieldDescription>
        )}
      </Field>
      <Field data-invalid={Boolean(errors.notes)} className="md:col-span-2">
        <FieldLabel htmlFor="notes">Internal notes</FieldLabel>
        <Textarea
          id="notes"
          name="notes"
          maxLength={2000}
          defaultValue={defaults?.notes ?? ""}
          aria-invalid={Boolean(errors.notes)}
        />
        {errors.notes ? (
          <FieldError>{errors.notes}</FieldError>
        ) : (
          <FieldDescription>Staff only. Clients never see these notes.</FieldDescription>
        )}
      </Field>
    </>
  );
}
```

Create `web/src/features/bookings/client-picker.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { SearchIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Skeleton } from "@/components/ui/skeleton";
import type { ClientDto } from "@/features/clients/queries";
import { clientOptionsQuery } from "./queries";

export type ClientOption = Pick<ClientDto, "id" | "name" | "email">;

type ClientPickerProps = {
  initial?: ClientOption;
  error?: string;
};

// A14: search active clients by name or email and choose one. The choice is a radio button
// named "clientId", so it submits with the rest of the form.
export function ClientPicker({ initial, error }: ClientPickerProps) {
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<ClientOption | undefined>(initial);
  // Wait until typing pauses before searching.
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const matches = useQuery(clientOptionsQuery(q));
  // The chosen client stays on top while staff search for something else.
  const options = [
    ...(picked ? [picked] : []),
    ...(matches.data ?? []).filter((option) => option.id !== picked?.id),
  ];

  return (
    <Field data-invalid={Boolean(error)} className="md:col-span-2">
      <FieldLabel htmlFor="client-search">Client</FieldLabel>
      <InputGroup className="max-w-md">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput
          id="client-search"
          type="search"
          placeholder="Search name or email"
          maxLength={200}
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-invalid={Boolean(error)}
        />
      </InputGroup>
      <fieldset aria-label="Matching clients" className="flex flex-col gap-2">
        {options.map((option) => (
          <label
            key={option.id}
            className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-[3px] has-focus-visible:ring-ring/50"
          >
            <input
              type="radio"
              name="clientId"
              value={option.id}
              checked={picked?.id === option.id}
              onChange={() => setPicked(option)}
              className="size-4 accent-primary"
            />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium">{option.name}</span>
              <span className="truncate text-xs text-muted-foreground">{option.email}</span>
            </span>
          </label>
        ))}
        {matches.isPending && !picked && (
          <div role="status" className="flex flex-col gap-2">
            <span className="sr-only">Loading clients</span>
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        )}
        {matches.isError && (
          <p className="flex items-center gap-3 text-destructive">
            Clients didn't load.
            <Button variant="outline" size="sm" onClick={() => matches.refetch()}>
              Try again
            </Button>
          </p>
        )}
        {matches.isSuccess && options.length === 0 && (
          <div className="text-muted-foreground">
            <p className="font-medium text-foreground">No active clients match</p>
            <p>
              Check the spelling, or{" "}
              <Link to="/admin/clients/new" className="underline underline-offset-4">
                add the client first
              </Link>
              .
            </p>
          </div>
        )}
      </fieldset>
      <FieldError>{error}</FieldError>
    </Field>
  );
}
```

- [x] **Step 11: Write the total changes card**

Create `web/src/features/bookings/adjustments-card.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { ErrorState } from "@/components/query-states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/format";
import { formatMoney, formatMoneyChange } from "@/lib/money";
import { adjustmentsQuery } from "./queries";

// A15: every change to the total made after the booking left Draft, newest first.
export function AdjustmentsCard({ bookingId }: { bookingId: string }) {
  const query = useQuery(adjustmentsQuery(bookingId));
  return (
    <Card className="h-fit" role="region" aria-labelledby="adjustments-title">
      <CardHeader>
        <CardTitle id="adjustments-title">Total changes</CardTitle>
        <CardDescription>Changes made after the booking leaves Draft, with their reason.</CardDescription>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-16" />
        ) : query.isError ? (
          <ErrorState
            error={query.error}
            title="The history didn't load"
            onRetry={() => query.refetch()}
          />
        ) : query.data.length === 0 ? (
          <p className="text-muted-foreground">No changes to the total yet.</p>
        ) : (
          <ol className="flex flex-col gap-4">
            {query.data.map((item) => (
              <li key={item.id} className="flex flex-col gap-1 border-b pb-4 last:border-b-0 last:pb-0">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium tabular-nums">
                    {formatMoneyChange(item.deltaMinor, item.currency)}
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatMoney(item.previousTotalMinor, item.currency)} to{" "}
                    {formatMoney(item.newTotalMinor, item.currency)}
                  </span>
                </div>
                <p className="break-words">{item.reason}</p>
                <p className="text-xs text-muted-foreground">
                  {item.actorName}, {formatDateTime(item.createdAt)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
```

- [x] **Step 12: Write the A13 list page**

Create `web/src/routes/admin/_staff/bookings/index.tsx`:

```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { PlusIcon, LuggageIcon } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Button, buttonVariants } from "@/components/ui/button";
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
import { BookingsTable } from "@/features/bookings/bookings-table";
import {
  bookingStatuses,
  bookingStatusLabel,
  bookingTypeLabel,
  bookingTypes,
} from "@/features/bookings/labels";
import {
  BOOKINGS_PAGE_SIZE,
  type BookingList,
  type BookingListSearch,
  bookingListQuery,
} from "@/features/bookings/queries";

// A13 All bookings
export const Route = createFileRoute("/admin/_staff/bookings/")({
  // A hand-edited address with a bad value falls back to the default instead of failing.
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(bookingStatuses).optional().catch(undefined),
    type: z.enum(bookingTypes).optional().catch(undefined),
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    archived: z.boolean().optional().catch(undefined),
  }),
  component: BookingsPage,
});

const statusItems = [
  { label: "All statuses", value: null },
  ...bookingStatuses.map((value) => ({ label: bookingStatusLabel(value), value })),
];
const typeItems = [
  { label: "All types", value: null },
  ...bookingTypes.map((value) => ({ label: bookingTypeLabel[value], value })),
];

function BookingsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const bookings = useQuery(bookingListQuery(search));
  const setSearch = (next: Partial<BookingListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });
  const filtered = Boolean(
    search.q || search.status || search.type || search.from || search.to || search.archived,
  );

  const total = bookings.data?.meta.total;
  return (
    <>
      <PageHeader
        title="Bookings"
        description={
          total === undefined
            ? "Trips you've booked for clients."
            : `${total.toLocaleString("en-US")} ${total === 1 ? "booking" : "bookings"}${filtered ? " match" : ""}.`
        }
        actions={
          <Link to="/admin/bookings/new" className={buttonVariants()}>
            <PlusIcon data-icon="inline-start" />
            New booking
          </Link>
        }
      />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-end gap-3 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search bookings by reference, trip, destination or client"
            placeholder="Search reference, trip or client"
          />
          <Select
            items={statusItems}
            value={search.status ?? null}
            onValueChange={(value) => setSearch({ status: bookingStatuses.find((s) => s === value) })}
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
          <Select
            items={typeItems}
            value={search.type ?? null}
            onValueChange={(value) => setSearch({ type: bookingTypes.find((t) => t === value) })}
          >
            <SelectTrigger aria-label="Type" className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {typeItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Label htmlFor="from" className="text-muted-foreground">
              Starts from
            </Label>
            <Input
              id="from"
              type="date"
              className="w-40"
              value={search.from ?? ""}
              onChange={(event) => setSearch({ from: event.target.value || undefined })}
            />
            <Label htmlFor="to" className="text-muted-foreground">
              to
            </Label>
            <Input
              id="to"
              type="date"
              className="w-40"
              value={search.to ?? ""}
              onChange={(event) => setSearch({ to: event.target.value || undefined })}
            />
          </div>
          <div className="flex h-10 items-center gap-2">
            <Checkbox
              id="archived"
              checked={search.archived ?? false}
              onCheckedChange={(checked) => setSearch({ archived: checked || undefined })}
            />
            <Label htmlFor="archived">Show archived</Label>
          </div>
        </div>
        <BookingsTableArea
          query={bookings}
          filtered={filtered}
          onClearFilters={() =>
            setSearch({
              q: undefined,
              status: undefined,
              type: undefined,
              from: undefined,
              to: undefined,
              archived: undefined,
            })
          }
        />
        {bookings.data && bookings.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={BOOKINGS_PAGE_SIZE}
            total={bookings.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

type TableAreaProps = {
  query: UseQueryResult<BookingList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function BookingsTableArea({ query, filtered, onClearFilters }: TableAreaProps) {
  if (query.isPending) return <BookingsTable rows={null} />;
  if (query.isError) {
    return (
      <ErrorState error={query.error} title="Bookings didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.data.length > 0) return <BookingsTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No bookings match</EmptyTitle>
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
          <LuggageIcon />
        </EmptyMedia>
        <EmptyTitle>No bookings yet</EmptyTitle>
        <EmptyDescription>
          Create a booking for a client. Then add its components and passengers.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/bookings/new" className={buttonVariants()}>
          <PlusIcon data-icon="inline-start" />
          New booking
        </Link>
      </EmptyContent>
    </Empty>
  );
}
```

- [x] **Step 13: Write the A14 create page**

Create `web/src/routes/admin/_staff/bookings/new.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import { z } from "zod";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { PageHeader } from "@/components/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { BookingFields, readBookingFields } from "@/features/bookings/booking-fields";
import { ClientPicker } from "@/features/bookings/client-picker";
import { refreshBookings } from "@/features/bookings/queries";
import { clientQuery } from "@/features/clients/queries";
import { client, fieldError, readJson } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";

// A14 Create booking. Opened from a client profile, ?clientId= chooses that client.
export const Route = createFileRoute("/admin/_staff/bookings/new")({
  validateSearch: z.object({ clientId: z.uuid().optional().catch(undefined) }),
  component: NewBookingPage,
});

const nextSteps = [
  ["Add components", "The flight, hotel, cruise or transport, each with its supplier."],
  ["Add passengers", "Names as on their passports."],
];

function NewBookingPage() {
  const { clientId } = Route.useSearch();
  const preset = useQuery({ ...clientQuery(clientId ?? ""), enabled: Boolean(clientId) });
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  // Which button was pressed: "Save as draft" or "Create booking".
  const statusRef = useRef<"draft" | "pending">("pending");

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const fields = readBookingFields(form);
      const { data } = await readJson(
        client.bookings.$post({
          json: {
            ...fields,
            clientId: readText(form, "clientId"),
            currency: "USD",
            status: statusRef.current,
          },
        }),
      );
      return data;
    },
    onSuccess: async (created) => {
      await refreshBookings(queryClient);
      toast.add({
        type: "success",
        title:
          created.status === "draft"
            ? `Draft ${created.reference} saved. Clients can't see drafts.`
            : `Booking ${created.reference} created.`,
      });
      navigate({ to: "/admin/bookings/$bookingId", params: { bookingId: created.id } });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const waitingForPreset = Boolean(clientId) && preset.isPending;

  return (
    <>
      <PageHeader
        back={<BackLink to="/admin/bookings">Bookings</BackLink>}
        title="New booking"
        description="Start with the trip. Components and passengers come next."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Trip details</CardTitle>
          </CardHeader>
          <form
            ref={formRef}
            noValidate
            className="flex flex-col gap-6"
            onSubmit={(event) => {
              event.preventDefault();
              if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
            }}
          >
            <CardContent className="flex flex-col gap-5">
              <FormAlert error={mutation.error} />
              <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
                {waitingForPreset ? (
                  <Skeleton className="h-24 md:col-span-2" />
                ) : (
                  <ClientPicker
                    initial={preset.data}
                    error={fieldError(mutation.error, "clientId")}
                  />
                )}
                <BookingFields error={mutation.error} />
              </FieldGroup>
            </CardContent>
            <CardFooter className="justify-end gap-2 border-t">
              <Link to="/admin/bookings" className={buttonVariants({ variant: "ghost" })}>
                Cancel
              </Link>
              <Button
                type="submit"
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  statusRef.current = "draft";
                }}
              >
                Save as draft
              </Button>
              <Button
                type="submit"
                disabled={mutation.isPending}
                onClick={() => {
                  statusRef.current = "pending";
                }}
              >
                {mutation.isPending && <Spinner data-icon="inline-start" />}
                {mutation.isPending ? "Saving…" : "Create booking"}
              </Button>
            </CardFooter>
          </form>
        </Card>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>After you create it</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="flex flex-col gap-4">
              {nextSteps.map(([title, detail], index) => (
                <li key={title} className="grid grid-cols-[1.5rem_1fr] gap-x-2">
                  <span className="font-medium text-muted-foreground tabular-nums">
                    {index + 1}.
                  </span>
                  <span className="font-medium">{title}</span>
                  <span className="col-start-2 text-xs text-muted-foreground">{detail}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
```

- [x] **Step 14: Write the A15 details page**

Create `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArchiveIcon } from "lucide-react";
import type { ReactNode } from "react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AdjustmentsCard } from "@/features/bookings/adjustments-card";
import { ArchiveBookingButton, RestoreBookingButton } from "@/features/bookings/booking-actions";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { ArchivedBadge, BookingStatusBadge, bookingTypeLabel } from "@/features/bookings/labels";
import { type BookingDto, bookingQuery } from "@/features/bookings/queries";
import { formatDateRange } from "@/lib/format";
import { formatMoney } from "@/lib/money";

// A15 Booking details. Documents, the payment plan, commission and cancellation join this page
// in the stages that build them.
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/")({
  component: BookingDetailsPage,
});

function BookingDetailsPage() {
  const { bookingId } = Route.useParams();
  const query = useQuery(bookingQuery(bookingId));
  const back = <BackLink to="/admin/bookings">Bookings</BackLink>;

  if (query.isPending) return <DetailsSkeleton back={back} />;
  if (query.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This booking didn't load"
          onRetry={() => query.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const booking = query.data;
  const archived = booking.archivedAt !== null;
  return (
    <>
      <PageHeader
        back={back}
        title={booking.title}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="tabular-nums">{booking.reference}</span>
            <span aria-hidden="true">·</span>
            <Link
              to="/admin/clients/$clientId"
              params={{ clientId: booking.client.id }}
              className="font-medium text-foreground underline-offset-4 hover:underline"
            >
              {booking.client.name}
            </Link>
            <span aria-hidden="true">·</span>
            <span>{formatDateRange(booking.startDate, booking.endDate)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {booking.passengerCount} {booking.passengerCount === 1 ? "passenger" : "passengers"}
            </span>
            {archived ? <ArchivedBadge /> : <BookingStatusBadge value={booking.status} />}
          </span>
        }
        actions={<BookingActions booking={booking} />}
      />
      {archived && (
        <Alert className="mb-6">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>Restore it to make changes.</AlertDescription>
          <AlertAction>
            <RestoreBookingButton booking={booking} />
          </AlertAction>
        </Alert>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-6">
          <TripCard booking={booking} />
        </div>
        <div className="flex flex-col gap-6">
          <AdjustmentsCard bookingId={booking.id} />
        </div>
      </div>
    </>
  );
}

// Archived bookings show Restore in the notice instead; their other actions are hidden.
function BookingActions({ booking }: { booking: BookingDto }) {
  if (booking.archivedAt) return null;
  return <ArchiveBookingButton booking={booking} />;
}

function TripCard({ booking }: { booking: BookingDto }) {
  const rows: [string, string][] = [
    ["Type", bookingTypeLabel[booking.type]],
    ["Destination", booking.destination],
    ["Travel dates", formatDateRange(booking.startDate, booking.endDate)],
    ["Passengers", String(booking.passengerCount)],
    ["Total", formatMoney(booking.totalMinor, booking.currency)],
    ["Internal notes", booking.notes ?? "None"],
  ];
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Trip</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium break-words whitespace-pre-line tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function DetailsSkeleton({ back }: { back: ReactNode }) {
  return (
    <LoadingPage label="Loading booking" back={back}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Skeleton className="h-64" />
        <Skeleton className="h-48" />
      </div>
    </LoadingPage>
  );
}
```

- [x] **Step 15: Add Bookings to the sidebar**

In `web/src/components/admin-shell.tsx`, change the icon import to `import { ChevronsUpDownIcon, LogOutIcon, LuggageIcon, UsersIcon } from "lucide-react";` and add a second menu item after the Clients item:

```tsx
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/bookings", fuzzy: true }))}
                    render={<Link to="/admin/bookings" />}
                  >
                    <LuggageIcon />
                    Bookings
                  </SidebarMenuButton>
                </SidebarMenuItem>
```

- [x] **Step 16: Regenerate the route tree and run the tests**

Run: `bun run build:web`
Expected: build succeeds and `web/src/routeTree.gen.ts` now lists the three booking routes.

Run: `bun run --cwd web test test/bookings.test.tsx test/money.test.ts test/clients-list.test.tsx`
Expected: PASS (11 booking tests, 3 money tests, the existing client list tests).

- [x] **Step 17: Run all checks and commit**

Run: `bunx biome check --write web/src web/test && bun run lint && bun run typecheck && bun run --cwd web test`
Expected: all pass.

```bash
git add web/src web/test
git commit -m "feat(web): add the booking list, create booking and booking details"
```

---
### Task 6: Edit booking (A16)

**Files:**
- Create: `web/src/routes/admin/_staff/bookings/$bookingId/edit.tsx`
- Modify: `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx` (Edit link), `web/src/routeTree.gen.ts` (regenerated)
- Test: `web/test/booking-edit.test.tsx`

**Interfaces:**
- Consumes: `bookingQuery`, `refreshBookings`, `BookingDto`, `bookingStatuses`, `bookingStatusLabel`, `BookingNotFound` (Task 5); `BookingFields`, `readBookingFields` (Task 5); `parseMoney`, `formatMoney`, `formatMoneyChange`, `toMoneyInput` (Task 5); `PATCH /api/v1/bookings/:id` (Task 3).
- Produces: route `/admin/bookings/$bookingId/edit`.

- [x] **Step 1: Write the failing tests**

Create `web/test/booking-edit.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("booking details link to the edit page", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1");
  const link = await screen.findByRole("link", { name: "Edit" });
  expect(link.getAttribute("href")).toBe("/admin/bookings/b1/edit");
});

test("outside draft, a new total asks for a reason and shows the difference", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord({ status: "pending" }) }),
    "PATCH /api/v1/bookings/b1": () => json({ data: bookingRecord({ totalMinor: 698000, version: 2 }) }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
  });
  const { router } = renderApp("/admin/bookings/b1/edit");
  await screen.findByRole("heading", { name: "Edit booking" });
  expect(screen.queryByLabelText("Reason for changing the total")).toBeNull();

  fill("Booking total", "6,980.00");
  expect(await screen.findByLabelText("Reason for changing the total")).toBeDefined();
  expect(screen.getByText("+$140.00")).toBeDefined();
  fill("Reason for changing the total", "Cabin upgrade");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/bookings/b1"));
  const patch = api.requests.find((r) => r.method === "PATCH");
  expect(patch?.body).toMatchObject({
    totalMinor: 698000,
    reason: "Cabin upgrade",
    status: "pending",
    version: 1,
  });
});

test("a draft's total changes without a reason", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord({ status: "draft" }) }),
  });
  renderApp("/admin/bookings/b1/edit");
  await screen.findByRole("heading", { name: "Edit booking" });
  fill("Booking total", "6,980.00");
  await waitFor(() => expect(screen.queryByLabelText("Reason for changing the total")).toBeNull());
});

test("an edit that lost a race says so and offers the other version", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () => json({ data: bookingRecord() }),
    "PATCH /api/v1/bookings/b1": () =>
      apiError(409, "VERSION_CONFLICT", "Someone else changed this record."),
  });
  renderApp("/admin/bookings/b1/edit");
  await screen.findByRole("heading", { name: "Edit booking" });
  fill("Trip title", "Caribbean cruise");
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(
    await screen.findByText("Someone else changed this booking while you were editing."),
  ).toBeDefined();
  expect(screen.getByRole("button", { name: "Load their changes" })).toBeDefined();
});

test("an archived booking can't be edited", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/bookings/b1": () =>
      json({ data: bookingRecord({ archivedAt: "2026-12-08T16:00:00.000Z" }) }),
  });
  renderApp("/admin/bookings/b1/edit");
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
});
```

- [x] **Step 2: Run them to see them fail**

Run: `bun run --cwd web test test/booking-edit.test.tsx`
Expected: FAIL. The details page has no "Edit" link yet, and `/admin/bookings/b1/edit` is not a route.

- [x] **Step 3: Write the edit page**

Create `web/src/routes/admin/_staff/bookings/$bookingId/edit.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArchiveIcon, CircleAlertIcon } from "lucide-react";
import { useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { BookingFields, readBookingFields } from "@/features/bookings/booking-fields";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { bookingStatuses, bookingStatusLabel } from "@/features/bookings/labels";
import { type BookingDto, bookingQuery, refreshBookings } from "@/features/bookings/queries";
import { ApiError, client, fieldError, readJson } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { formatMoney, formatMoneyChange, parseMoney, toMoneyInput } from "@/lib/money";

// A16 Edit booking
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/edit")({
  component: EditBookingPage,
});

function EditBookingPage() {
  const { bookingId } = Route.useParams();
  const query = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId" params={{ bookingId }}>
      Back to booking
    </BackLink>
  );

  if (query.isPending) {
    return (
      <LoadingPage label="Loading booking" back={back}>
        <Skeleton className="h-96 max-w-3xl" />
      </LoadingPage>
    );
  }
  if (query.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This booking didn't load"
          onRetry={() => query.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const booking = query.data;
  return (
    <>
      <PageHeader
        back={back}
        title="Edit booking"
        description={`${booking.reference} · ${booking.title}. Changes are recorded in the audit log.`}
      />
      {booking.archivedAt ? (
        <Alert className="max-w-3xl">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>Restore it from the booking page before editing.</AlertDescription>
        </Alert>
      ) : (
        // A new version (after "Load their changes") remounts the form with fresh values.
        <EditForm key={booking.version} booking={booking} onReload={() => query.refetch()} />
      )}
    </>
  );
}

const statusItems = bookingStatuses.map((value) => ({ label: bookingStatusLabel(value), value }));

function EditForm({ booking, onReload }: { booking: BookingDto; onReload: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [totalText, setTotalText] = useState(toMoneyInput(booking.totalMinor));
  const newTotal = parseMoney(totalText);
  // Outside Draft, a changed total needs a reason (Handover PRD §4).
  const needsReason =
    booking.status !== "draft" && newTotal !== null && newTotal !== booking.totalMinor;

  const mutation = useMutation({
    mutationFn: (form: FormData) => {
      const status = bookingStatuses.find((value) => value === readText(form, "status"));
      return readJson(
        client.bookings[":id"].$patch({
          param: { id: booking.id },
          json: {
            ...readBookingFields(form),
            status,
            reason: needsReason ? readText(form, "reason") : undefined,
            version: booking.version,
          },
        }),
      );
    },
    onSuccess: async () => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: "Changes saved." });
      navigate({ to: "/admin/bookings/$bookingId", params: { bookingId: booking.id } });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const conflict = mutation.error instanceof ApiError && mutation.error.code === "VERSION_CONFLICT";
  const reasonError = fieldError(mutation.error, "reason");

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card>
        <form
          ref={formRef}
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
          }}
        >
          <CardContent className="flex flex-col gap-5">
            {conflict ? (
              <Alert variant="destructive">
                <CircleAlertIcon />
                <AlertTitle>Someone else changed this booking while you were editing.</AlertTitle>
                <AlertDescription>Load their changes, then make yours again.</AlertDescription>
                <AlertAction>
                  <Button variant="outline" size="sm" onClick={onReload}>
                    Load their changes
                  </Button>
                </AlertAction>
              </Alert>
            ) : (
              <FormAlert error={mutation.error} />
            )}
            <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
              <Field className="md:col-span-2">
                <FieldLabel>Client</FieldLabel>
                <FieldDescription>
                  {booking.client.name}. A booking stays with its client; the currency (
                  {booking.currency}) is fixed too.
                </FieldDescription>
              </Field>
              <BookingFields defaults={booking} error={mutation.error} onTotalChange={setTotalText} />
              <Field>
                <FieldLabel htmlFor="status">Status</FieldLabel>
                <Select name="status" items={statusItems} defaultValue={booking.status}>
                  <SelectTrigger id="status" className="w-full">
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
                <FieldDescription>Clients can't see drafts. Cancelling comes later.</FieldDescription>
              </Field>
              {needsReason && (
                <Field data-invalid={Boolean(reasonError)} className="md:col-span-2">
                  <FieldLabel htmlFor="reason">Reason for changing the total</FieldLabel>
                  <Textarea
                    id="reason"
                    name="reason"
                    maxLength={1000}
                    aria-invalid={Boolean(reasonError)}
                  />
                  {reasonError ? (
                    <FieldError>{reasonError}</FieldError>
                  ) : (
                    <FieldDescription>
                      Kept with the booking's history. It can't be edited later.
                    </FieldDescription>
                  )}
                </Field>
              )}
            </FieldGroup>
          </CardContent>
          <CardFooter className="justify-end gap-2 border-t">
            <Link
              to="/admin/bookings/$bookingId"
              params={{ bookingId: booking.id }}
              className={buttonVariants({ variant: "ghost" })}
            >
              Cancel
            </Link>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Spinner data-icon="inline-start" />}
              {mutation.isPending ? "Saving…" : "Save changes"}
            </Button>
          </CardFooter>
        </form>
      </Card>
      {needsReason && newTotal !== null && (
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Total change</CardTitle>
            <CardDescription>Saving records this change with your reason.</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 tabular-nums">
              <dt className="text-muted-foreground">Current total</dt>
              <dd>{formatMoney(booking.totalMinor, booking.currency)}</dd>
              <dt className="text-muted-foreground">New total</dt>
              <dd>{formatMoney(newTotal, booking.currency)}</dd>
              <dt className="font-medium">Difference</dt>
              <dd className="font-medium">
                {formatMoneyChange(newTotal - booking.totalMinor, booking.currency)}
              </dd>
            </dl>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
```

- [x] **Step 4: Link to it from the details page**

In `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx`:
- Add `PencilIcon` to the `lucide-react` import and `import { buttonVariants } from "@/components/ui/button";`.
- Replace the body of `BookingActions` with:

```tsx
  if (booking.archivedAt) return null;
  return (
    <>
      <ArchiveBookingButton booking={booking} />
      <Link
        to="/admin/bookings/$bookingId/edit"
        params={{ bookingId: booking.id }}
        className={buttonVariants()}
      >
        <PencilIcon data-icon="inline-start" />
        Edit
      </Link>
    </>
  );
```

- [x] **Step 5: Regenerate the route tree and run the tests**

Run: `bun run build:web && bun run --cwd web test test/booking-edit.test.tsx test/bookings.test.tsx`
Expected: PASS (5 edit tests, 11 booking tests).

- [x] **Step 6: Run all checks and commit**

Run: `bunx biome check --write web/src web/test && bun run lint && bun run typecheck && bun run --cwd web test`
Expected: all pass.

```bash
git add web/src web/test
git commit -m "feat(web): add edit booking with a recorded reason for total changes"
```

---

### Task 7: Suppliers (A22, A23)

**Files:**
- Create: `web/src/features/suppliers/queries.ts`, `labels.ts`, `supplier-sheet.tsx`, `supplier-actions.tsx`, `supplier-not-found.tsx`
- Create: `web/src/routes/admin/_staff/suppliers/index.tsx`, `web/src/routes/admin/_staff/suppliers/$supplierId.tsx`
- Modify: `web/src/components/admin-shell.tsx` (Suppliers link), `web/src/routeTree.gen.ts` (regenerated), `web/test/fixtures.ts`
- Test: `web/test/suppliers.test.tsx`

**Interfaces:**
- Consumes: supplier API (Tasks 2 and 4); `BookingsTable` (Task 5); `SearchBox` (Task 5).
- Produces:
  - `web/src/features/suppliers/queries.ts`: types `SupplierDto`, `SupplierList`, `SupplierCategory`, `SupplierStatus`, `SupplierListSearch`; `SUPPLIERS_PAGE_SIZE`; `supplierListQuery(search)`, `supplierQuery(id)`, `supplierBookingsQuery(id, page)`, `refreshSuppliers(queryClient)`.
  - `web/src/features/suppliers/labels.ts`: `supplierCategories`, `supplierCategoryLabel`.
  - `SupplierSheet({ supplier? })`: the add or edit side panel, with its own trigger button.
  - Routes `/admin/suppliers`, `/admin/suppliers/$supplierId`.

- [x] **Step 1: Add the supplier fixture**

Append to `web/test/fixtures.ts`:

```ts
export function supplierRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "s1",
    name: "Coral Line Cruises",
    category: "cruise_line",
    contactName: "Rita Vasquez",
    email: "groups@coralline.example",
    phone: "+1 954 555 0188",
    reference: "CL-BS-20417",
    notes: null,
    status: "active",
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}
```

- [x] **Step 2: Write the failing tests**

Create `web/test/suppliers.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, listOf, supplierRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

test("the list shows each supplier with its category and contact", async () => {
  api = fakeApi({ ...session, "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])) });
  renderApp("/admin/suppliers");
  const link = await screen.findByRole("link", { name: "Coral Line Cruises" });
  expect(link.getAttribute("href")).toBe("/admin/suppliers/s1");
  expect(screen.getByText("Cruise line")).toBeDefined();
  expect(screen.getByText("Rita Vasquez")).toBeDefined();
});

test("an empty list explains what suppliers are for", async () => {
  api = fakeApi({ ...session, "GET /api/v1/suppliers": () => json(listOf([])) });
  renderApp("/admin/suppliers");
  expect(await screen.findByText("No suppliers yet")).toBeDefined();
  expect(screen.getAllByRole("button", { name: "Add supplier" }).length).toBeGreaterThan(0);
});

test("adding a supplier without a category is caught before sending", async () => {
  api = fakeApi({ ...session, "GET /api/v1/suppliers": () => json(listOf([])) });
  renderApp("/admin/suppliers");
  fireEvent.click((await screen.findAllByRole("button", { name: "Add supplier" }))[0] as HTMLElement);
  fill("Name", "Azure Bay Resort");
  fireEvent.click(screen.getByRole("button", { name: "Save supplier" }));
  expect(await screen.findByText("Choose a category.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("details show the contact and related bookings, and edits send the version", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/suppliers/s1": () => json({ data: supplierRecord() }),
    "GET /api/v1/suppliers/s1/bookings": () => json(listOf([bookingRecord()])),
    "PATCH /api/v1/suppliers/s1": () => json({ data: supplierRecord({ version: 2 }) }),
  });
  renderApp("/admin/suppliers/s1");
  expect(await screen.findByRole("heading", { name: "Coral Line Cruises" })).toBeDefined();
  expect(screen.getByText("CL-BS-20417")).toBeDefined();
  const related = screen.getByRole("region", { name: "Related bookings" });
  expect(
    (await within(related).findByRole("link", { name: "Western Caribbean cruise" })).getAttribute("href"),
  ).toBe("/admin/bookings/b1");

  fireEvent.click(screen.getByRole("button", { name: "Edit" }));
  fill("Phone", "+1 954 555 0199");
  fireEvent.click(screen.getByRole("button", { name: "Save supplier" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  const patch = api.requests.find((r) => r.method === "PATCH");
  expect(patch?.body).toMatchObject({ phone: "+1 954 555 0199", category: "cruise_line", version: 1 });
});

test("archiving asks first, then offers Restore", async () => {
  let archived = false;
  api = fakeApi({
    ...session,
    "GET /api/v1/suppliers/s1": () =>
      json({ data: supplierRecord(archived ? { status: "archived", version: 2 } : {}) }),
    "GET /api/v1/suppliers/s1/bookings": () => json(listOf([])),
    "POST /api/v1/suppliers/s1/archive": () => {
      archived = true;
      return noContent();
    },
  });
  renderApp("/admin/suppliers/s1");
  fireEvent.click(await screen.findByRole("button", { name: "Archive" }));
  expect(await screen.findByText("Archive Coral Line Cruises?")).toBeDefined();
  fireEvent.click(screen.getByRole("button", { name: "Archive supplier" }));
  expect(await screen.findByRole("button", { name: "Restore" })).toBeDefined();
  expect(screen.getByText("No bookings use this supplier yet")).toBeDefined();
});

test("a missing supplier shows not-found with a way back", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/suppliers/s9": () => apiError(404, "NOT_FOUND", "We could not find that record."),
    "GET /api/v1/suppliers/s9/bookings": () =>
      apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/suppliers/s9");
  expect(await screen.findByText("Supplier not found")).toBeDefined();
  expect(screen.getByRole("link", { name: "Back to suppliers" }).getAttribute("href")).toBe(
    "/admin/suppliers",
  );
});
```

- [x] **Step 3: Run them to see them fail**

Run: `bun run --cwd web test test/suppliers.test.tsx`
Expected: FAIL. `/admin/suppliers` is not a route, so the first link is never found.

- [x] **Step 4: Write the supplier queries and labels**

Create `web/src/features/suppliers/queries.ts`:

```ts
import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type SupplierList = InferResponseType<typeof client.suppliers.$get>;
export type SupplierDto = InferResponseType<(typeof client.suppliers)[":id"]["$get"]>["data"];
export type SupplierCategory = SupplierDto["category"];
export type SupplierStatus = SupplierDto["status"];

export const SUPPLIERS_PAGE_SIZE = 25;

export type SupplierListSearch = {
  page: number;
  q?: string;
  status?: SupplierStatus;
  category?: SupplierCategory;
};

export const supplierListQuery = (search: SupplierListSearch) =>
  queryOptions({
    queryKey: ["suppliers", "list", search],
    queryFn: () =>
      readJson(
        client.suppliers.$get({
          query: {
            page: String(search.page),
            limit: String(SUPPLIERS_PAGE_SIZE),
            q: search.q,
            status: search.status,
            category: search.category,
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const supplierQuery = (id: string) =>
  queryOptions({
    queryKey: ["suppliers", "detail", id],
    queryFn: async () => (await readJson(client.suppliers[":id"].$get({ param: { id } }))).data,
  });

export const supplierBookingsQuery = (id: string, page: number) =>
  queryOptions({
    queryKey: ["suppliers", "detail", id, "bookings", page],
    queryFn: () =>
      readJson(
        client.suppliers[":id"].bookings.$get({
          param: { id },
          query: { page: String(page), limit: String(SUPPLIERS_PAGE_SIZE) },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const refreshSuppliers = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["suppliers"] });
```

Create `web/src/features/suppliers/labels.ts`:

```ts
import type { SupplierCategory } from "./queries";

export const supplierCategories = [
  "airline",
  "cruise_line",
  "hotel",
  "resort",
  "tour_operator",
  "transport",
  "host_agency",
  "other",
] as const satisfies readonly SupplierCategory[];

export const supplierCategoryLabel: Record<SupplierCategory, string> = {
  airline: "Airline",
  cruise_line: "Cruise line",
  hotel: "Hotel",
  resort: "Resort",
  tour_operator: "Tour operator",
  transport: "Transport",
  host_agency: "Host agency",
  other: "Other",
};
```

- [x] **Step 5: Write the supplier side panel, actions and not-found**

Create `web/src/features/suppliers/supplier-sheet.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PencilIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ApiError, client, fieldError, readJson, validationError } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { supplierCategories, supplierCategoryLabel } from "./labels";
import { refreshSuppliers, type SupplierDto } from "./queries";

const categoryItems = [
  { label: "Choose a category", value: null },
  ...supplierCategories.map((value) => ({ label: supplierCategoryLabel[value], value })),
];

// The browser can't send a supplier without a category, so it says so without a request.
function readSupplierFields(form: FormData) {
  const categoryText = readText(form, "category");
  const category = supplierCategories.find((value) => value === categoryText);
  if (!category) throw validationError({ category: ["Choose a category."] });
  return {
    name: readText(form, "name"),
    category,
    contactName: readText(form, "contactName"),
    email: readText(form, "email"),
    phone: readText(form, "phone"),
    reference: readText(form, "reference"),
    notes: readText(form, "notes"),
  };
}

// A22 add and A23 edit, in a side panel. Pass `supplier` to edit it.
export function SupplierSheet({ supplier }: { supplier?: SupplierDto }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger render={<Button />}>
        {supplier ? <PencilIcon data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
        {supplier ? "Edit" : "Add supplier"}
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {/* Each opening starts from the saved values. */}
        {open && <SupplierForm supplier={supplier} onDone={() => setOpen(false)} />}
      </SheetContent>
    </Sheet>
  );
}

function SupplierForm({ supplier, onDone }: { supplier?: SupplierDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const fields = readSupplierFields(form);
      if (!supplier) return (await readJson(client.suppliers.$post({ json: fields }))).data;
      return (
        await readJson(
          client.suppliers[":id"].$patch({
            param: { id: supplier.id },
            json: { ...fields, version: supplier.version },
          }),
        )
      ).data;
    },
    onSuccess: async (saved) => {
      await refreshSuppliers(queryClient);
      toast.add({ type: "success", title: supplier ? "Changes saved." : `${saved.name} added.` });
      onDone();
    },
    onError: async (error) => {
      // Fetch the latest version, so the next attempt starts from it.
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        await refreshSuppliers(queryClient);
      }
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const errors = {
    name: fieldError(mutation.error, "name"),
    category: fieldError(mutation.error, "category"),
    contactName: fieldError(mutation.error, "contactName"),
    email: fieldError(mutation.error, "email"),
    phone: fieldError(mutation.error, "phone"),
    reference: fieldError(mutation.error, "reference"),
    notes: fieldError(mutation.error, "notes"),
  };

  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <SheetHeader>
        <SheetTitle>{supplier ? "Edit supplier" : "Add supplier"}</SheetTitle>
        <SheetDescription>
          Components and commission link to suppliers. Contact details are for staff only.
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4 pb-4">
        <FormAlert error={mutation.error} />
        <FieldGroup className="flex flex-col gap-5">
          <Field data-invalid={Boolean(errors.name)}>
            <FieldLabel htmlFor="supplier-name">Name</FieldLabel>
            <Input
              id="supplier-name"
              name="name"
              autoComplete="off"
              maxLength={200}
              defaultValue={supplier?.name}
              aria-invalid={Boolean(errors.name)}
            />
            <FieldError>{errors.name}</FieldError>
          </Field>
          <Field data-invalid={Boolean(errors.category)}>
            <FieldLabel htmlFor="supplier-category">Category</FieldLabel>
            <Select name="category" items={categoryItems} defaultValue={supplier?.category ?? null}>
              <SelectTrigger
                id="supplier-category"
                className="w-full"
                aria-invalid={Boolean(errors.category)}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {categoryItems.map((item) => (
                    <SelectItem key={item.label} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {errors.category ? (
              <FieldError>{errors.category}</FieldError>
            ) : (
              <FieldDescription>Use Host agency for the agency Ka'Mello books through.</FieldDescription>
            )}
          </Field>
          <Field data-invalid={Boolean(errors.contactName)}>
            <FieldLabel htmlFor="supplier-contact">Contact name</FieldLabel>
            <Input
              id="supplier-contact"
              name="contactName"
              autoComplete="off"
              maxLength={200}
              defaultValue={supplier?.contactName ?? ""}
              aria-invalid={Boolean(errors.contactName)}
            />
            <FieldError>{errors.contactName}</FieldError>
          </Field>
          <Field data-invalid={Boolean(errors.email)}>
            <FieldLabel htmlFor="supplier-email">Email</FieldLabel>
            <Input
              id="supplier-email"
              name="email"
              type="email"
              autoComplete="off"
              defaultValue={supplier?.email ?? ""}
              aria-invalid={Boolean(errors.email)}
            />
            <FieldError>{errors.email}</FieldError>
          </Field>
          <Field data-invalid={Boolean(errors.phone)}>
            <FieldLabel htmlFor="supplier-phone">Phone</FieldLabel>
            <Input
              id="supplier-phone"
              name="phone"
              type="tel"
              autoComplete="off"
              maxLength={20}
              defaultValue={supplier?.phone ?? ""}
              aria-invalid={Boolean(errors.phone)}
            />
            <FieldError>{errors.phone}</FieldError>
          </Field>
          <Field data-invalid={Boolean(errors.reference)}>
            <FieldLabel htmlFor="supplier-reference">Account reference</FieldLabel>
            <Input
              id="supplier-reference"
              name="reference"
              autoComplete="off"
              maxLength={100}
              defaultValue={supplier?.reference ?? ""}
              aria-invalid={Boolean(errors.reference)}
            />
            {errors.reference ? (
              <FieldError>{errors.reference}</FieldError>
            ) : (
              <FieldDescription>Ka'Mello's agency or account ID with this supplier.</FieldDescription>
            )}
          </Field>
          <Field data-invalid={Boolean(errors.notes)}>
            <FieldLabel htmlFor="supplier-notes">Notes</FieldLabel>
            <Textarea
              id="supplier-notes"
              name="notes"
              maxLength={2000}
              defaultValue={supplier?.notes ?? ""}
              aria-invalid={Boolean(errors.notes)}
            />
            {errors.notes ? (
              <FieldError>{errors.notes}</FieldError>
            ) : (
              <FieldDescription>Other contacts, booking rules, anything staff should know.</FieldDescription>
            )}
          </Field>
        </FieldGroup>
      </div>
      <SheetFooter className="mt-auto border-t">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {mutation.isPending ? "Saving…" : "Save supplier"}
        </Button>
        <SheetClose render={<Button variant="ghost" />}>Cancel</SheetClose>
      </SheetFooter>
    </form>
  );
}
```

Create `web/src/features/suppliers/supplier-actions.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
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
import { ApiError, client, expectOk, readJson } from "@/lib/api";
import { refreshSuppliers, type SupplierDto } from "./queries";

export function ArchiveOrRestoreSupplier({ supplier }: { supplier: SupplierDto }) {
  return supplier.status === "archived" ? (
    <RestoreButton supplier={supplier} />
  ) : (
    <ArchiveButton supplier={supplier} />
  );
}

function ArchiveButton({ supplier }: { supplier: SupplierDto }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () =>
      expectOk(client.suppliers[":id"].archive.$post({ param: { id: supplier.id } })),
    onSuccess: async () => {
      await refreshSuppliers(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: `${supplier.name} is archived.` });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The supplier wasn't archived", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Archive</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Archive {supplier.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            It can't be chosen for new components. Components that already use it keep it, and you
            can restore it later.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={archive.isPending} onClick={() => archive.mutate()}>
            {archive.isPending && <Spinner data-icon="inline-start" />}
            Archive supplier
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function RestoreButton({ supplier }: { supplier: SupplierDto }) {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () =>
      readJson(
        client.suppliers[":id"].$patch({
          param: { id: supplier.id },
          json: { version: supplier.version, status: "active" },
        }),
      ),
    onSuccess: async () => {
      await refreshSuppliers(queryClient);
      toast.add({ type: "success", title: `${supplier.name} is restored.` });
    },
    onError: async (error) => {
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        await refreshSuppliers(queryClient);
        toast.add({
          type: "warning",
          title: "Someone else changed this supplier",
          description: "The latest details are shown now. Try again.",
        });
        return;
      }
      toast.add({ type: "error", title: "The supplier wasn't restored", description: error.message });
    },
  });
  return (
    <Button variant="outline" disabled={restore.isPending} onClick={() => restore.mutate()}>
      {restore.isPending && <Spinner data-icon="inline-start" />}
      Restore
    </Button>
  );
}
```

Create `web/src/features/suppliers/supplier-not-found.tsx`:

```tsx
import { Link } from "@tanstack/react-router";
import { buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";

export function SupplierNotFound() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>Supplier not found</EmptyTitle>
        <EmptyDescription>The link may be wrong, or the address was mistyped.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/admin/suppliers" className={buttonVariants()}>
          Back to suppliers
        </Link>
      </EmptyContent>
    </Empty>
  );
}
```

- [x] **Step 6: Write the A22 list page**

Create `web/src/routes/admin/_staff/suppliers/index.tsx`:

```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Building2Icon } from "lucide-react";
import { z } from "zod";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
import { Badge } from "@/components/ui/badge";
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
import { supplierCategories, supplierCategoryLabel } from "@/features/suppliers/labels";
import {
  SUPPLIERS_PAGE_SIZE,
  type SupplierDto,
  type SupplierList,
  type SupplierListSearch,
  supplierListQuery,
} from "@/features/suppliers/queries";
import { SupplierSheet } from "@/features/suppliers/supplier-sheet";

const statuses = ["active", "archived"] as const;

// A22 All suppliers
export const Route = createFileRoute("/admin/_staff/suppliers/")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statuses).optional().catch(undefined),
    category: z.enum(supplierCategories).optional().catch(undefined),
  }),
  component: SuppliersPage,
});

const statusItems = [
  { label: "All statuses", value: null },
  { label: "Active", value: "active" },
  { label: "Archived", value: "archived" },
];
const categoryItems = [
  { label: "All categories", value: null },
  ...supplierCategories.map((value) => ({ label: supplierCategoryLabel[value], value })),
];

function SuppliersPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const suppliers = useQuery(supplierListQuery(search));
  const setSearch = (next: Partial<SupplierListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });
  const filtered = Boolean(search.q || search.status || search.category);

  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Airlines, cruise lines, hotels, resorts, tour operators and the host agency."
        actions={<SupplierSheet />}
      />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search suppliers by name, contact or reference"
            placeholder="Search name, contact or reference"
          />
          <Select
            items={categoryItems}
            value={search.category ?? null}
            onValueChange={(value) =>
              setSearch({ category: supplierCategories.find((c) => c === value) })
            }
          >
            <SelectTrigger aria-label="Category" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {categoryItems.map((item) => (
                  <SelectItem key={item.label} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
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
        <SuppliersTableArea
          query={suppliers}
          filtered={filtered}
          onClearFilters={() => setSearch({ q: undefined, status: undefined, category: undefined })}
        />
        {suppliers.data && suppliers.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={SUPPLIERS_PAGE_SIZE}
            total={suppliers.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
    </>
  );
}

type TableAreaProps = {
  query: UseQueryResult<SupplierList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function SuppliersTableArea({ query, filtered, onClearFilters }: TableAreaProps) {
  if (query.isPending) return <SuppliersTable rows={null} />;
  if (query.isError) {
    return (
      <ErrorState error={query.error} title="Suppliers didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.data.length > 0) return <SuppliersTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No suppliers match</EmptyTitle>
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
          <Building2Icon />
        </EmptyMedia>
        <EmptyTitle>No suppliers yet</EmptyTitle>
        <EmptyDescription>
          Add the companies you book with, so booking components can link to them.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <SupplierSheet />
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function SuppliersTable({ rows }: { rows: SupplierDto[] | null }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Supplier</TableHead>
          <TableHead>Category</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead className="pr-6">Reference</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 6 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={4}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="max-w-[320px] pl-6">
                  <span className="flex items-center gap-2">
                    <Link
                      to="/admin/suppliers/$supplierId"
                      params={{ supplierId: row.id }}
                      className="truncate font-medium underline-offset-4 hover:underline"
                    >
                      {row.name}
                    </Link>
                    {row.status === "archived" && <Badge variant="warning">Archived</Badge>}
                  </span>
                </TableCell>
                <TableCell>{supplierCategoryLabel[row.category]}</TableCell>
                <TableCell className="max-w-[260px]">
                  <span className="block truncate">{row.contactName ?? "Not added"}</span>
                  {row.email && (
                    <span className="block truncate text-xs text-muted-foreground">{row.email}</span>
                  )}
                </TableCell>
                <TableCell className="pr-6 tabular-nums">{row.reference ?? "None"}</TableCell>
              </TableRow>
            ))}
      </TableBody>
    </Table>
  );
}
```

- [x] **Step 7: Write the A23 details page**

Create `web/src/routes/admin/_staff/suppliers/$supplierId.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingsTable } from "@/features/bookings/bookings-table";
import { supplierCategoryLabel } from "@/features/suppliers/labels";
import {
  SUPPLIERS_PAGE_SIZE,
  type SupplierDto,
  supplierBookingsQuery,
  supplierQuery,
} from "@/features/suppliers/queries";
import { ArchiveOrRestoreSupplier } from "@/features/suppliers/supplier-actions";
import { SupplierNotFound } from "@/features/suppliers/supplier-not-found";
import { SupplierSheet } from "@/features/suppliers/supplier-sheet";

// A23 Supplier details. Commission rules arrive in Stage 3; a payment summary only if A24 is
// confirmed.
export const Route = createFileRoute("/admin/_staff/suppliers/$supplierId")({
  component: SupplierDetailsPage,
});

function SupplierDetailsPage() {
  const { supplierId } = Route.useParams();
  const query = useQuery(supplierQuery(supplierId));
  const back = <BackLink to="/admin/suppliers">Suppliers</BackLink>;

  if (query.isPending) {
    return (
      <LoadingPage label="Loading supplier" back={back}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Skeleton className="h-64" />
          <Skeleton className="h-48" />
        </div>
      </LoadingPage>
    );
  }
  if (query.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={query.error}
          title="This supplier didn't load"
          onRetry={() => query.refetch()}
          notFound={<SupplierNotFound />}
        />
      </>
    );
  }
  const supplier = query.data;
  return (
    <>
      <PageHeader
        back={back}
        title={supplier.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span>{supplierCategoryLabel[supplier.category]}</span>
            {supplier.status === "archived" && <Badge variant="warning">Archived</Badge>}
          </span>
        }
        actions={
          <>
            <ArchiveOrRestoreSupplier supplier={supplier} />
            <SupplierSheet supplier={supplier} />
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <RelatedBookings supplierId={supplier.id} />
        <div className="flex flex-col gap-6">
          <ContactCard supplier={supplier} />
          {supplier.notes && (
            <Card className="h-fit">
              <CardHeader>
                <CardTitle>Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="break-words whitespace-pre-line">{supplier.notes}</p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

function ContactCard({ supplier }: { supplier: SupplierDto }) {
  const rows: [string, string][] = [
    ["Contact", supplier.contactName ?? "Not added"],
    ["Email", supplier.email ?? "Not added"],
    ["Phone", supplier.phone ?? "Not added"],
    ["Reference", supplier.reference ?? "None"],
  ];
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle>Contact</CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[minmax(6rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="font-medium break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}

function RelatedBookings({ supplierId }: { supplierId: string }) {
  const [page, setPage] = useState(1);
  const query = useQuery(supplierBookingsQuery(supplierId, page));
  return (
    <Card className="h-fit gap-0 pb-0" role="region" aria-labelledby="related-title">
      <CardHeader className="pb-4">
        <CardTitle id="related-title">Related bookings</CardTitle>
        <CardDescription>Bookings with at least one component from this supplier.</CardDescription>
      </CardHeader>
      {query.isPending ? (
        <BookingsTable rows={null} />
      ) : query.isError ? (
        <ErrorState
          error={query.error}
          title="Related bookings didn't load"
          onRetry={() => query.refetch()}
        />
      ) : query.data.data.length === 0 ? (
        <CardContent className="pb-6">
          <p className="font-medium">No bookings use this supplier yet</p>
          <p className="text-muted-foreground">
            A booking appears here once one of its components is booked with this supplier.
          </p>
        </CardContent>
      ) : (
        <>
          <BookingsTable rows={query.data.data} />
          <Pager
            page={page}
            pageSize={SUPPLIERS_PAGE_SIZE}
            total={query.data.meta.total}
            onPageChange={setPage}
          />
        </>
      )}
    </Card>
  );
}
```

- [x] **Step 8: Add Suppliers to the sidebar**

In `web/src/components/admin-shell.tsx`, add `Building2Icon` to the `lucide-react` import and a third menu item after Bookings:

```tsx
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/suppliers", fuzzy: true }))}
                    render={<Link to="/admin/suppliers" />}
                  >
                    <Building2Icon />
                    Suppliers
                  </SidebarMenuButton>
                </SidebarMenuItem>
```

- [x] **Step 9: Regenerate the route tree and run the tests**

Run: `bun run build:web && bun run --cwd web test test/suppliers.test.tsx`
Expected: PASS, 6 tests.

- [x] **Step 10: Run all checks and commit**

Run: `bunx biome check --write web/src web/test && bun run lint && bun run typecheck && bun run --cwd web test`
Expected: all pass.

```bash
git add web/src web/test
git commit -m "feat(web): add the supplier list and supplier details"
```

---
### Task 8: Components (A17, A18)

**Files:**
- Modify: `web/src/features/bookings/labels.tsx`, `web/src/features/bookings/queries.ts`, `web/src/features/suppliers/queries.ts`
- Create: `web/src/features/bookings/component-form.tsx`, `web/src/features/bookings/components-card.tsx`
- Create: `web/src/routes/admin/_staff/bookings/$bookingId/components/index.tsx`, `new.tsx`, `$componentId.tsx`
- Modify: `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx` (Components card), `web/src/routeTree.gen.ts` (regenerated), `web/test/fixtures.ts`
- Test: `web/test/components.test.tsx`

**Interfaces:**
- Consumes: component API (Task 4); `bookingQuery`, `refreshBookings`, `BookingDto`, `BookingNotFound` (Task 5); `parseMoney`, `formatMoney`, `toMoneyInput` (Task 5); `formatDateRange` (Task 5).
- Produces:
  - `labels.tsx`: `componentTypes`, `componentTypeLabel`, `componentStatuses`, `componentStatusLabel`, `ComponentStatusBadge`.
  - `queries.ts`: type `ComponentDto`; `componentsQuery(bookingId)`.
  - `features/suppliers/queries.ts`: `activeSuppliersQuery`.
  - `ComponentForm({ booking, component? })`, `ComponentsCard({ booking })`.
  - Routes `/admin/bookings/$bookingId/components`, `.../components/new`, `.../components/$componentId`.

- [ ] **Step 1: Add the component fixture**

Append to `web/test/fixtures.ts`:

```ts
export function componentRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "k1",
    bookingId: "b1",
    supplier: { id: "s1", name: "Coral Line Cruises" },
    type: "cruise",
    details: "Coral Serenade, 7 nights, balcony cabin 8142",
    reference: "CL-77812",
    startDate: "2027-03-14",
    endDate: "2027-03-21",
    status: "partially_paid",
    costMinor: 512400,
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}
```

- [ ] **Step 2: Write the failing tests**

Create `web/test/components.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, componentRecord, listOf, supplierRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const booking = (overrides: Record<string, unknown> = {}) => ({
  "GET /api/v1/bookings/b1": () => json({ data: bookingRecord(overrides) }),
});

test("the components page lists each part with its supplier, status and internal cost", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () =>
      json({
        data: [
          componentRecord(),
          componentRecord({
            id: "k2",
            type: "flight",
            details: "Nassau (NAS) to Miami (MIA), 2 adults",
            costMinor: 61800,
            endDate: null,
          }),
        ],
      }),
  });
  renderApp("/admin/bookings/b1/components");
  expect(await screen.findByText("Coral Serenade, 7 nights, balcony cabin 8142")).toBeDefined();
  expect(screen.getAllByText("Coral Line Cruises").length).toBe(2);
  expect(screen.getAllByText("Partially paid").length).toBe(2);
  expect(screen.getByText("$5,124.00")).toBeDefined();
  expect(screen.getByText("$5,742.00")).toBeDefined(); // total supplier cost
  expect(screen.getByRole("link", { name: "Add component" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/components/new",
  );
});

test("a booking without components says what to add", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1/components");
  expect(await screen.findByText("No components yet")).toBeDefined();
});

test("an archived booking's components can be read but not changed", async () => {
  api = fakeApi({
    ...session,
    ...booking({ archivedAt: "2026-12-08T16:00:00.000Z" }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
  });
  renderApp("/admin/bookings/b1/components");
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.queryByRole("link", { name: "Add component" })).toBeNull();
  expect(screen.queryByRole("link", { name: /Edit/ })).toBeNull();
});

test("a new component without supplier or type is caught before sending", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
  });
  renderApp("/admin/bookings/b1/components/new");
  await screen.findByLabelText("Service details");
  fill("Service details", "Pre-cruise night");
  fireEvent.click(screen.getByRole("button", { name: "Save component" }));
  expect(await screen.findByText("Choose a supplier.")).toBeDefined();
  expect(screen.getByText("Choose a component type.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("editing a component sends the version and returns to the list", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
    "PATCH /api/v1/components/k1": () => json({ data: componentRecord({ version: 2 }) }),
  });
  const { router } = renderApp("/admin/bookings/b1/components/k1");
  await screen.findByRole("heading", { name: "Edit component" });
  fill("Supplier reference", "CL-77813");
  fill("Supplier cost", "5,200");
  fireEvent.click(screen.getByRole("button", { name: "Save component" }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/admin/bookings/b1/components"),
  );
  const patch = api.requests.find((r) => r.method === "PATCH");
  expect(patch?.body).toMatchObject({
    supplierId: "s1",
    type: "cruise",
    reference: "CL-77813",
    costMinor: 520000,
    endDate: "2027-03-21",
    status: "partially_paid",
    version: 1,
  });
});

test("a cost that is not an amount is caught before sending", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
  });
  renderApp("/admin/bookings/b1/components/k1");
  await screen.findByRole("heading", { name: "Edit component" });
  fill("Supplier cost", "abc");
  fireEvent.click(screen.getByRole("button", { name: "Save component" }));
  expect(await screen.findByText("Enter an amount like 512.00, or leave it blank.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "PATCH")).toBe(false);
});

test("removing a component asks first", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
    "DELETE /api/v1/components/k1": () => noContent(),
  });
  const { router } = renderApp("/admin/bookings/b1/components/k1");
  fireEvent.click(await screen.findByRole("button", { name: "Remove component" }));
  expect(await screen.findByText("Remove this component?")).toBeDefined();
  expect(api.requests.some((r) => r.method === "DELETE")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Remove" }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe("/admin/bookings/b1/components"),
  );
  expect(api.requests.some((r) => r.method === "DELETE")).toBe(true);
});

test("a component that no longer exists shows not-found", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "GET /api/v1/suppliers": () => json(listOf([supplierRecord()])),
  });
  renderApp("/admin/bookings/b1/components/k9");
  expect(await screen.findByText("Component not found")).toBeDefined();
});

test("booking details show the components with a link to manage them", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [componentRecord()] }),
  });
  renderApp("/admin/bookings/b1");
  const card = await screen.findByRole("region", { name: "Components" });
  expect(await within(card).findByText("Coral Serenade, 7 nights, balcony cabin 8142")).toBeDefined();
  expect(within(card).getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/components",
  );
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `bun run --cwd web test test/components.test.tsx`
Expected: FAIL. `/admin/bookings/b1/components` is not a route.

- [ ] **Step 4: Add component labels and queries**

Append to `web/src/features/bookings/labels.tsx` (and add `ComponentDto` to its `./queries` type import):

```tsx
type ComponentType = ComponentDto["type"];
type ComponentStatus = ComponentDto["status"];

export const componentTypes = [
  "flight",
  "hotel",
  "cruise",
  "transport",
  "other",
] as const satisfies readonly ComponentType[];

export const componentTypeLabel: Record<ComponentType, string> = {
  flight: "Flight",
  hotel: "Hotel",
  cruise: "Cruise",
  transport: "Transport",
  other: "Other",
};

export const componentStatuses = [
  "pending",
  "partially_paid",
  "paid",
  "booked",
  "confirmed",
] as const satisfies readonly ComponentStatus[];

const componentStatus: Record<ComponentStatus, { label: string; variant: BadgeVariant }> = {
  pending: { label: "Pending", variant: "secondary" },
  partially_paid: { label: "Partially paid", variant: "warning" },
  paid: { label: "Paid", variant: "info" },
  booked: { label: "Booked", variant: "info" },
  confirmed: { label: "Confirmed", variant: "success" },
};

export const componentStatusLabel = (value: ComponentStatus) => componentStatus[value].label;

export function ComponentStatusBadge({ value }: { value: ComponentStatus }) {
  return <Badge variant={componentStatus[value].variant}>{componentStatus[value].label}</Badge>;
}
```

Append to `web/src/features/bookings/queries.ts`:

```ts
export type ComponentDto = InferResponseType<
  (typeof client.bookings)[":id"]["components"]["$get"]
>["data"][number];

export const componentsQuery = (bookingId: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", bookingId, "components"],
    queryFn: async () =>
      (await readJson(client.bookings[":id"].components.$get({ param: { id: bookingId } }))).data,
  });
```

Append to `web/src/features/suppliers/queries.ts`:

```ts
// The component form's supplier picker.
// ponytail: one page of 100 (the API's limit), sorted by name. Add search to the picker if an
// agency ever has more than 100 active suppliers.
export const activeSuppliersQuery = queryOptions({
  queryKey: ["suppliers", "active-options"],
  queryFn: async () =>
    (await readJson(client.suppliers.$get({ query: { status: "active", limit: "100" } }))).data,
});
```

- [ ] **Step 5: Write the component form**

Create `web/src/features/bookings/component-form.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group";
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
import { RadioChoices } from "@/components/radio-choices";
import { activeSuppliersQuery } from "@/features/suppliers/queries";
import { ApiError, client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { parseMoney, toMoneyInput } from "@/lib/money";
import {
  componentStatuses,
  componentStatusLabel,
  componentTypeLabel,
  componentTypes,
} from "./labels";
import { type BookingDto, type ComponentDto, refreshBookings } from "./queries";

const typeOptions = componentTypes.map((value) => ({ value, label: componentTypeLabel[value] }));
const statusItems = componentStatuses.map((value) => ({
  label: componentStatusLabel(value),
  value,
}));

// What A18 sends. Problems the browser can see stop here without a request.
function readComponentFields(form: FormData) {
  const supplierId = readText(form, "supplierId");
  const type = componentTypes.find((value) => value === readText(form, "type"));
  const status = componentStatuses.find((value) => value === readText(form, "status"));
  const costText = readText(form, "cost").trim();
  const costMinor = costText ? parseMoney(costText) : null;
  const problems: FieldErrors = {};
  if (!supplierId) problems.supplierId = ["Choose a supplier."];
  if (!type) problems.type = ["Choose a component type."];
  if (!status) problems.status = ["Choose a status."];
  if (costText && costMinor === null) {
    problems.costMinor = ["Enter an amount like 512.00, or leave it blank."];
  }
  if (!type || !status || Object.keys(problems).length > 0) throw validationError(problems);
  return {
    supplierId,
    type,
    status,
    details: readText(form, "details"),
    reference: readText(form, "reference"),
    startDate: readText(form, "startDate"),
    endDate: readText(form, "endDate") || null,
    costMinor,
  };
}

type ComponentFormProps = { booking: BookingDto; component?: ComponentDto };

// A18 add and edit. Pass `component` to edit it.
export function ComponentForm({ booking, component }: ComponentFormProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const suppliers = useQuery(activeSuppliersQuery);
  const [startDate, setStartDate] = useState(component?.startDate ?? booking.startDate);
  const [endDate, setEndDate] = useState(component?.endDate ?? "");

  // A component may keep a supplier that was archived after it was added.
  const supplierOptions = [
    ...(component && !suppliers.data?.some((s) => s.id === component.supplier.id)
      ? [component.supplier]
      : []),
    ...(suppliers.data ?? []),
  ];
  const supplierItems = [
    { label: suppliers.isPending ? "Loading suppliers…" : "Choose a supplier", value: null },
    ...supplierOptions.map((supplier) => ({ label: supplier.name, value: supplier.id })),
  ];

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const fields = readComponentFields(form);
      if (!component) {
        return readJson(
          client.bookings[":id"].components.$post({ param: { id: booking.id }, json: fields }),
        );
      }
      return readJson(
        client.components[":id"].$patch({
          param: { id: component.id },
          json: { ...fields, version: component.version },
        }),
      );
    },
    onSuccess: async () => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: component ? "Component saved." : "Component added." });
      navigate({ to: "/admin/bookings/$bookingId/components", params: { bookingId: booking.id } });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const conflict = mutation.error instanceof ApiError && mutation.error.code === "VERSION_CONFLICT";
  const datesBackwards = Boolean(endDate && endDate < startDate);
  const errors = {
    supplierId: fieldError(mutation.error, "supplierId"),
    type: fieldError(mutation.error, "type"),
    details: fieldError(mutation.error, "details"),
    reference: fieldError(mutation.error, "reference"),
    startDate: fieldError(mutation.error, "startDate"),
    endDate: datesBackwards
      ? "End date can't be before the start date."
      : fieldError(mutation.error, "endDate"),
    status: fieldError(mutation.error, "status"),
    costMinor: fieldError(mutation.error, "costMinor"),
  };

  return (
    <Card className="max-w-3xl">
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <CardContent className="flex flex-col gap-5">
          {conflict ? (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>
                Someone else changed this component. Go back to the list to see the latest version.
              </AlertTitle>
            </Alert>
          ) : (
            <FormAlert error={mutation.error} />
          )}
          {suppliers.isError && (
            <Alert variant="destructive">
              <CircleAlertIcon />
              <AlertTitle>Suppliers didn't load. Reload the page to try again.</AlertTitle>
            </Alert>
          )}
          <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
            <Field data-invalid={Boolean(errors.supplierId)}>
              <FieldLabel htmlFor="supplierId">Supplier</FieldLabel>
              <Select
                name="supplierId"
                items={supplierItems}
                defaultValue={component?.supplier.id ?? null}
              >
                <SelectTrigger id="supplierId" className="w-full" aria-invalid={Boolean(errors.supplierId)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {supplierItems.map((item) => (
                      <SelectItem key={item.value ?? "none"} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
              {errors.supplierId ? (
                <FieldError>{errors.supplierId}</FieldError>
              ) : (
                <FieldDescription>
                  Not listed?{" "}
                  <Link to="/admin/suppliers" className="underline underline-offset-4">
                    Add it under Suppliers
                  </Link>
                  .
                </FieldDescription>
              )}
            </Field>
            <RadioChoices
              legend="Type"
              name="type"
              options={typeOptions}
              defaultValue={component?.type}
              error={errors.type}
              className="md:col-span-2"
            />
            <Field data-invalid={Boolean(errors.details)} className="md:col-span-2">
              <FieldLabel htmlFor="details">Service details</FieldLabel>
              <Textarea
                id="details"
                name="details"
                maxLength={500}
                defaultValue={component?.details}
                aria-invalid={Boolean(errors.details)}
              />
              {errors.details ? (
                <FieldError>{errors.details}</FieldError>
              ) : (
                <FieldDescription>For example: Nassau (NAS) to Fort Lauderdale (FLL), 2 adults.</FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.reference)}>
              <FieldLabel htmlFor="reference">Supplier reference</FieldLabel>
              <Input
                id="reference"
                name="reference"
                autoComplete="off"
                maxLength={100}
                defaultValue={component?.reference ?? ""}
                aria-invalid={Boolean(errors.reference)}
              />
              {errors.reference ? (
                <FieldError>{errors.reference}</FieldError>
              ) : (
                <FieldDescription>The confirmation number the supplier gave you.</FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.status)}>
              <FieldLabel htmlFor="status">Status</FieldLabel>
              <Select name="status" items={statusItems} defaultValue={component?.status ?? "pending"}>
                <SelectTrigger id="status" className="w-full" aria-invalid={Boolean(errors.status)}>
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
              {errors.status ? (
                <FieldError>{errors.status}</FieldError>
              ) : (
                <FieldDescription>Set by staff. It doesn't contact the supplier.</FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.startDate)}>
              <FieldLabel htmlFor="startDate">Start date</FieldLabel>
              <Input
                id="startDate"
                name="startDate"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                aria-invalid={Boolean(errors.startDate)}
              />
              <FieldError>{errors.startDate}</FieldError>
            </Field>
            <Field data-invalid={Boolean(errors.endDate)}>
              <FieldLabel htmlFor="endDate">End date</FieldLabel>
              <Input
                id="endDate"
                name="endDate"
                type="date"
                min={startDate || undefined}
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                aria-invalid={Boolean(errors.endDate)}
              />
              {errors.endDate ? (
                <FieldError>{errors.endDate}</FieldError>
              ) : (
                <FieldDescription>Leave blank for a one-day service, like a flight.</FieldDescription>
              )}
            </Field>
            <Field data-invalid={Boolean(errors.costMinor)}>
              <FieldLabel htmlFor="cost">Supplier cost</FieldLabel>
              <InputGroup>
                <InputGroupAddon>
                  <InputGroupText>{booking.currency}</InputGroupText>
                </InputGroupAddon>
                <InputGroupInput
                  id="cost"
                  name="cost"
                  inputMode="decimal"
                  autoComplete="off"
                  defaultValue={
                    component && component.costMinor !== null
                      ? toMoneyInput(component.costMinor)
                      : ""
                  }
                  aria-invalid={Boolean(errors.costMinor)}
                />
              </InputGroup>
              {errors.costMinor ? (
                <FieldError>{errors.costMinor}</FieldError>
              ) : (
                <FieldDescription>Optional. Internal only; clients never see it.</FieldDescription>
              )}
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end gap-2 border-t">
          <Link
            to="/admin/bookings/$bookingId/components"
            params={{ bookingId: booking.id }}
            className={buttonVariants({ variant: "ghost" })}
          >
            Cancel
          </Link>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending && <Spinner data-icon="inline-start" />}
            {mutation.isPending ? "Saving…" : "Save component"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
```

- [ ] **Step 6: Write the components list page (A17)**

Create `web/src/routes/admin/_staff/bookings/$bookingId/components/index.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArchiveIcon, InfoIcon, PlusIcon } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { ComponentStatusBadge, componentTypeLabel } from "@/features/bookings/labels";
import { type BookingDto, bookingQuery, type ComponentDto, componentsQuery } from "@/features/bookings/queries";
import { formatDateRange } from "@/lib/format";
import { formatMoney } from "@/lib/money";

// A17 Booking components
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/components/")({
  component: ComponentsPage,
});

function ComponentsPage() {
  const { bookingId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId" params={{ bookingId }}>
      Back to booking
    </BackLink>
  );

  if (booking.isPending) {
    return (
      <LoadingPage label="Loading components" back={back}>
        <Skeleton className="h-64" />
      </LoadingPage>
    );
  }
  if (booking.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={booking.error}
          title="This booking didn't load"
          onRetry={() => booking.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const archived = booking.data.archivedAt !== null;
  return (
    <>
      <PageHeader
        back={back}
        title="Components"
        description={`${booking.data.reference} · ${booking.data.title}`}
        actions={
          !archived && (
            <Link
              to="/admin/bookings/$bookingId/components/new"
              params={{ bookingId }}
              className={buttonVariants()}
            >
              <PlusIcon data-icon="inline-start" />
              Add component
            </Link>
          )
        }
      />
      {archived ? (
        <Alert className="mb-6">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>Restore it from the booking page to change its components.</AlertDescription>
        </Alert>
      ) : (
        <Alert className="mb-6">
          <InfoIcon />
          <AlertDescription>
            Statuses are set by staff. They record what you did with the supplier and don't confirm
            anything automatically.
          </AlertDescription>
        </Alert>
      )}
      <Card className="gap-0 py-0">
        <ComponentsArea booking={booking.data} />
      </Card>
    </>
  );
}

function ComponentsArea({ booking }: { booking: BookingDto }) {
  const query = useQuery(componentsQuery(booking.id));
  if (query.isPending) return <Skeleton className="m-6 h-40" />;
  if (query.isError) {
    return (
      <ErrorState error={query.error} title="Components didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No components yet</EmptyTitle>
          <EmptyDescription>
            Add the flight, hotel, cruise or transport that make up this trip.
          </EmptyDescription>
        </EmptyHeader>
        {!booking.archivedAt && (
          <EmptyContent>
            <Link
              to="/admin/bookings/$bookingId/components/new"
              params={{ bookingId: booking.id }}
              className={buttonVariants()}
            >
              Add component
            </Link>
          </EmptyContent>
        )}
      </Empty>
    );
  }
  return <ComponentsTable booking={booking} rows={query.data} />;
}

function ComponentsTable({ booking, rows }: { booking: BookingDto; rows: ComponentDto[] }) {
  const totalCost = rows.reduce((sum, row) => sum + (row.costMinor ?? 0), 0);
  const editable = !booking.archivedAt;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Type</TableHead>
          <TableHead>Details</TableHead>
          <TableHead>Supplier</TableHead>
          <TableHead>Reference</TableHead>
          <TableHead>Dates</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="text-right">
            Cost <Badge variant="outline">Internal</Badge>
          </TableHead>
          {editable && (
            <TableHead className="pr-6">
              <span className="sr-only">Actions</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="pl-6">{componentTypeLabel[row.type]}</TableCell>
            <TableCell className="max-w-[320px] break-words whitespace-normal">{row.details}</TableCell>
            <TableCell className="max-w-[200px] truncate">{row.supplier.name}</TableCell>
            <TableCell className="tabular-nums">{row.reference ?? "None"}</TableCell>
            <TableCell className="whitespace-nowrap">{formatDateRange(row.startDate, row.endDate)}</TableCell>
            <TableCell>
              <ComponentStatusBadge value={row.status} />
            </TableCell>
            <TableCell className="text-right whitespace-nowrap tabular-nums">
              {row.costMinor === null ? "Not added" : formatMoney(row.costMinor, booking.currency)}
            </TableCell>
            {editable && (
              <TableCell className="pr-6">
                <Link
                  to="/admin/bookings/$bookingId/components/$componentId"
                  params={{ bookingId: booking.id, componentId: row.id }}
                  className={buttonVariants({ variant: "ghost", size: "sm" })}
                  aria-label={`Edit ${componentTypeLabel[row.type]}: ${row.details}`}
                >
                  Edit
                </Link>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
      <TableFooter>
        <TableRow>
          <TableCell className="pl-6 font-medium" colSpan={6}>
            Total supplier cost
          </TableCell>
          <TableCell className="text-right font-medium tabular-nums">
            {formatMoney(totalCost, booking.currency)}
          </TableCell>
          {editable && <TableCell />}
        </TableRow>
      </TableFooter>
    </Table>
  );
}
```

- [ ] **Step 7: Write the add and edit pages (A18)**

Create `web/src/routes/admin/_staff/bookings/$bookingId/components/new.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArchiveIcon } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { ComponentForm } from "@/features/bookings/component-form";
import { bookingQuery } from "@/features/bookings/queries";

// A18 Add component
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/components/new")({
  component: NewComponentPage,
});

function NewComponentPage() {
  const { bookingId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId/components" params={{ bookingId }}>
      Components
    </BackLink>
  );
  if (booking.isPending) {
    return (
      <LoadingPage label="Loading booking" back={back}>
        <Skeleton className="h-96 max-w-3xl" />
      </LoadingPage>
    );
  }
  if (booking.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={booking.error}
          title="This booking didn't load"
          onRetry={() => booking.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={back}
        title="Add component"
        description={`${booking.data.reference} · ${booking.data.title}`}
      />
      {booking.data.archivedAt ? (
        <Alert className="max-w-3xl">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>Restore it from the booking page to add components.</AlertDescription>
        </Alert>
      ) : (
        <ComponentForm booking={booking.data} />
      )}
    </>
  );
}
```

Create `web/src/routes/admin/_staff/bookings/$bookingId/components/$componentId.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { ArchiveIcon } from "lucide-react";
import { useState } from "react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { ComponentForm } from "@/features/bookings/component-form";
import { componentTypeLabel } from "@/features/bookings/labels";
import {
  bookingQuery,
  type ComponentDto,
  componentsQuery,
  refreshBookings,
} from "@/features/bookings/queries";
import { client, expectOk } from "@/lib/api";

// A18 Edit component. The API has no single-component read, so this finds it in the booking's list.
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/components/$componentId")({
  component: EditComponentPage,
});

function EditComponentPage() {
  const { bookingId, componentId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const components = useQuery(componentsQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId/components" params={{ bookingId }}>
      Components
    </BackLink>
  );

  if (booking.isPending || components.isPending) {
    return (
      <LoadingPage label="Loading component" back={back}>
        <Skeleton className="h-96 max-w-3xl" />
      </LoadingPage>
    );
  }
  if (booking.isError || components.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={booking.error ?? components.error}
          title="This component didn't load"
          onRetry={() => {
            booking.refetch();
            components.refetch();
          }}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const component = components.data.find((row) => row.id === componentId);
  if (!component) {
    return (
      <>
        {back}
        <Empty>
          <EmptyHeader>
            <EmptyTitle>Component not found</EmptyTitle>
            <EmptyDescription>It may have been removed, or the link is wrong.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Link
              to="/admin/bookings/$bookingId/components"
              params={{ bookingId }}
              className={buttonVariants()}
            >
              Back to components
            </Link>
          </EmptyContent>
        </Empty>
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={back}
        title="Edit component"
        description={`${booking.data.reference} · ${componentTypeLabel[component.type]} · ${component.supplier.name}`}
        actions={!booking.data.archivedAt && <RemoveComponent bookingId={bookingId} component={component} />}
      />
      {booking.data.archivedAt ? (
        <Alert className="max-w-3xl">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>Restore it from the booking page to change this component.</AlertDescription>
        </Alert>
      ) : (
        // A new version remounts the form with fresh values.
        <ComponentForm key={component.version} booking={booking.data} component={component} />
      )}
    </>
  );
}

function RemoveComponent({ bookingId, component }: { bookingId: string; component: ComponentDto }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => expectOk(client.components[":id"].$delete({ param: { id: component.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: "Component removed." });
      navigate({ to: "/admin/bookings/$bookingId/components", params: { bookingId } });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The component wasn't removed", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Remove component</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove this component?</AlertDialogTitle>
          <AlertDialogDescription>
            It disappears from the booking and its cost total. The record is kept for the booking's
            history.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending && <Spinner data-icon="inline-start" />}
            Remove
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 8: Add the Components card to booking details**

Create `web/src/features/bookings/components-card.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateRange } from "@/lib/format";
import { ComponentStatusBadge, componentTypeLabel } from "./labels";
import { type BookingDto, componentsQuery } from "./queries";

// A15: the parts of the trip at a glance. Costs stay on the components page.
export function ComponentsCard({ booking }: { booking: BookingDto }) {
  const query = useQuery(componentsQuery(booking.id));
  return (
    <Card className="h-fit" role="region" aria-labelledby="components-title">
      <CardHeader>
        <CardTitle id="components-title">Components</CardTitle>
        <CardAction>
          <Link
            to="/admin/bookings/$bookingId/components"
            params={{ bookingId: booking.id }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Manage
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-24" />
        ) : query.isError ? (
          <ErrorState error={query.error} title="Components didn't load" onRetry={() => query.refetch()} />
        ) : query.data.length === 0 ? (
          <p className="text-muted-foreground">
            No components yet. Add the flight, hotel, cruise or transport for this trip.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {query.data.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-4">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium break-words">{row.details}</span>
                  <span className="text-xs text-muted-foreground">
                    {componentTypeLabel[row.type]} · {row.supplier.name}
                    {row.reference ? ` · ${row.reference}` : ""} ·{" "}
                    {formatDateRange(row.startDate, row.endDate)}
                  </span>
                </span>
                <ComponentStatusBadge value={row.status} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
```

In `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx`, add `import { ComponentsCard } from "@/features/bookings/components-card";` and put `<ComponentsCard booking={booking} />` after `<TripCard booking={booking} />` in the left column.

Then in `web/test/bookings.test.tsx` and `web/test/booking-edit.test.tsx`, every fake that serves `GET /api/v1/bookings/b1` for the details page also needs `"GET /api/v1/bookings/b1/components": () => json({ data: [] })` (and `b9` in the not-found test answers 404 like its siblings), so the card's request has an answer.

- [ ] **Step 9: Regenerate the route tree and run the tests**

Run: `bun run build:web && bun run --cwd web test test/components.test.tsx test/bookings.test.tsx test/booking-edit.test.tsx`
Expected: PASS (9 component tests and the earlier booking tests).

- [ ] **Step 10: Run all checks and commit**

Run: `bunx biome check --write web/src web/test && bun run lint && bun run typecheck && bun run --cwd web test`
Expected: all pass.

```bash
git add web/src web/test
git commit -m "feat(web): add booking components with supplier, status and internal cost"
```

---
### Task 9: Passengers (A19)

**Files:**
- Modify: `web/src/features/bookings/labels.tsx`, `web/src/features/bookings/queries.ts`
- Create: `web/src/features/bookings/passenger-fields.tsx`, `web/src/features/bookings/passengers-card.tsx`
- Create: `web/src/routes/admin/_staff/bookings/$bookingId/passengers.tsx`
- Modify: `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx` (Passengers card), `web/src/routeTree.gen.ts` (regenerated), `web/test/fixtures.ts`, `web/test/bookings.test.tsx`, `web/test/booking-edit.test.tsx`, `web/test/components.test.tsx` (fakes for the new card)
- Test: `web/test/passengers.test.tsx`

**Interfaces:**
- Consumes: passenger API (Task 4); `bookingQuery`, `refreshBookings`, `BookingDto`, `BookingNotFound` (Task 5); `RadioChoices` (Task 5); `formatCalendarDate` (Task 5).
- Produces:
  - `labels.tsx`: `passengerTypes`, `passengerTypeLabel`.
  - `queries.ts`: type `PassengerDto`; `passengersQuery(bookingId)`.
  - `PassengerFields`, `readPassengerFields(form, isLead)`, `PassengersCard({ booking })`.
  - Route `/admin/bookings/$bookingId/passengers`.

- [ ] **Step 1: Add the passenger fixture**

Append to `web/test/fixtures.ts`:

```ts
export function passengerRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "p1",
    bookingId: "b1",
    fullName: "Tamika Rolle",
    type: "adult",
    dateOfBirth: "1988-04-17",
    isLead: true,
    createdAt: "2026-12-07T14:00:00.000Z",
    updatedAt: "2026-12-07T14:00:00.000Z",
    version: 1,
    ...overrides,
  };
}
```

- [ ] **Step 2: Write the failing tests**

Create `web/test/passengers.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, passengerRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const jason = passengerRecord({ id: "p2", fullName: "Jason Rolle", dateOfBirth: null, isLead: false });
const fakes = (overrides: Record<string, unknown> = {}, passengers = [passengerRecord(), jason]) => ({
  ...session,
  "GET /api/v1/bookings/b1": () => json({ data: bookingRecord(overrides) }),
  "GET /api/v1/bookings/b1/passengers": () => json({ data: passengers }),
});

test("passengers are listed with the lead traveller and the count", async () => {
  api = fakeApi(fakes());
  renderApp("/admin/bookings/b1/passengers");
  expect(await screen.findByText("2 of 2 added")).toBeDefined();
  const table = screen.getByRole("table");
  expect(within(table).getByText("Lead traveller")).toBeDefined();
  expect(within(table).getByText("Apr 17, 1988")).toBeDefined();
  expect(within(table).getByText("Not added")).toBeDefined();
  expect(screen.getByText(/Passport numbers are not kept here/)).toBeDefined();
});

test("adding a passenger sends only the name, type, date of birth and lead flag", async () => {
  api = fakeApi({
    ...fakes({}, [passengerRecord()]),
    "POST /api/v1/bookings/b1/passengers": () => json({ data: jason }, 201),
  });
  renderApp("/admin/bookings/b1/passengers");
  fireEvent.change(await screen.findByLabelText("Full name as on passport"), {
    target: { value: "Jason Rolle" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Add passenger" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "POST")).toBe(true));
  const post = api.requests.find((r) => r.method === "POST");
  expect(post?.body).toEqual({
    fullName: "Jason Rolle",
    type: "adult",
    dateOfBirth: null,
    isLead: false,
  });
});

test("editing a passenger happens in a side panel and sends the version", async () => {
  api = fakeApi({
    ...fakes(),
    "PATCH /api/v1/passengers/p2": () => json({ data: { ...jason, type: "child", version: 2 } }),
  });
  renderApp("/admin/bookings/b1/passengers");
  fireEvent.click(await screen.findByRole("button", { name: "Edit Jason Rolle" }));
  const panel = await screen.findByRole("dialog");
  fireEvent.click(within(panel).getByRole("radio", { name: "Child (2–11)" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Save passenger" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toMatchObject({
    fullName: "Jason Rolle",
    type: "child",
    isLead: false,
    version: 1,
  });
});

test("removing a passenger asks first", async () => {
  api = fakeApi({ ...fakes(), "DELETE /api/v1/passengers/p2": () => noContent() });
  renderApp("/admin/bookings/b1/passengers");
  fireEvent.click(await screen.findByRole("button", { name: "Remove Jason Rolle" }));
  expect(await screen.findByText("Remove Jason Rolle?")).toBeDefined();
  expect(api.requests.some((r) => r.method === "DELETE")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Remove passenger" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "DELETE")).toBe(true));
});

test("more passengers than the booking's count is pointed out", async () => {
  api = fakeApi(fakes({ passengerCount: 1 }));
  renderApp("/admin/bookings/b1/passengers");
  expect(await screen.findByText("2 of 1 added")).toBeDefined();
  expect(screen.getByText("More passengers than the booking's count")).toBeDefined();
  expect(screen.getByRole("link", { name: "Edit booking" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/edit",
  );
});

test("an archived booking's passengers can be read but not changed", async () => {
  api = fakeApi(fakes({ archivedAt: "2026-12-08T16:00:00.000Z" }));
  renderApp("/admin/bookings/b1/passengers");
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Add passenger" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Edit Jason Rolle" })).toBeNull();
});

test("booking details show the passengers with a link to manage them", async () => {
  api = fakeApi({
    ...fakes(),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1");
  const card = await screen.findByRole("region", { name: "Passengers" });
  expect(await within(card).findByText("Jason Rolle")).toBeDefined();
  expect(within(card).getByText("2 of 2 added")).toBeDefined();
  expect(within(card).getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/passengers",
  );
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `bun run --cwd web test test/passengers.test.tsx`
Expected: FAIL. `/admin/bookings/b1/passengers` is not a route.

- [ ] **Step 4: Add passenger labels and queries**

Append to `web/src/features/bookings/labels.tsx` (and add `PassengerDto` to its `./queries` type import):

```tsx
type PassengerType = PassengerDto["type"];

export const passengerTypes = ["adult", "child", "infant"] as const satisfies readonly PassengerType[];

export const passengerTypeLabel: Record<PassengerType, string> = {
  adult: "Adult",
  child: "Child (2–11)",
  infant: "Infant (under 2)",
};
```

Append to `web/src/features/bookings/queries.ts`:

```ts
export type PassengerDto = InferResponseType<
  (typeof client.bookings)[":id"]["passengers"]["$get"]
>["data"][number];

export const passengersQuery = (bookingId: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", bookingId, "passengers"],
    queryFn: async () =>
      (await readJson(client.bookings[":id"].passengers.$get({ param: { id: bookingId } }))).data,
  });
```

- [ ] **Step 5: Write the passenger fields**

Create `web/src/features/bookings/passenger-fields.tsx`:

```tsx
import { RadioChoices } from "@/components/radio-choices";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { fieldError, validationError } from "@/lib/api";
import { readText } from "@/lib/form";
import { passengerTypeLabel, passengerTypes } from "./labels";
import type { PassengerDto } from "./queries";

const typeOptions = passengerTypes.map((value) => ({ value, label: passengerTypeLabel[value] }));

// What the add form and the edit panel send: nothing more than A19 needs.
export function readPassengerFields(form: FormData, isLead: boolean) {
  const typeText = readText(form, "type");
  const type = passengerTypes.find((value) => value === typeText);
  if (!type) throw validationError({ type: ["Choose adult, child or infant."] });
  return {
    fullName: readText(form, "fullName"),
    type,
    dateOfBirth: readText(form, "dateOfBirth") || null,
    isLead,
  };
}

type PassengerFieldsProps = {
  // The add form and the edit panel can be on screen together; ids must not clash.
  idPrefix: string;
  defaults?: PassengerDto;
  error: unknown;
  isLead: boolean;
  onLeadChange: (isLead: boolean) => void;
};

export function PassengerFields({ idPrefix, defaults, error, isLead, onLeadChange }: PassengerFieldsProps) {
  const errors = {
    fullName: fieldError(error, "fullName"),
    type: fieldError(error, "type"),
    dateOfBirth: fieldError(error, "dateOfBirth"),
  };
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <Field data-invalid={Boolean(errors.fullName)}>
        <FieldLabel htmlFor={`${idPrefix}-fullName`}>Full name as on passport</FieldLabel>
        <Input
          id={`${idPrefix}-fullName`}
          name="fullName"
          autoComplete="off"
          maxLength={200}
          defaultValue={defaults?.fullName}
          aria-invalid={Boolean(errors.fullName)}
        />
        <FieldError>{errors.fullName}</FieldError>
      </Field>
      <Field data-invalid={Boolean(errors.dateOfBirth)}>
        <FieldLabel htmlFor={`${idPrefix}-dateOfBirth`}>Date of birth</FieldLabel>
        <Input
          id={`${idPrefix}-dateOfBirth`}
          name="dateOfBirth"
          type="date"
          max={today}
          defaultValue={defaults?.dateOfBirth ?? ""}
          aria-invalid={Boolean(errors.dateOfBirth)}
        />
        {errors.dateOfBirth ? (
          <FieldError>{errors.dateOfBirth}</FieldError>
        ) : (
          <FieldDescription>Optional. Usually needed only for children and infants.</FieldDescription>
        )}
      </Field>
      <RadioChoices
        legend="Type"
        name="type"
        options={typeOptions}
        defaultValue={defaults?.type ?? "adult"}
        error={errors.type}
      />
      <Field orientation="horizontal" className="self-end">
        <Checkbox
          id={`${idPrefix}-isLead`}
          checked={isLead}
          onCheckedChange={(checked) => onLeadChange(checked)}
        />
        <FieldLabel htmlFor={`${idPrefix}-isLead`}>Lead traveller</FieldLabel>
      </Field>
    </>
  );
}
```

- [ ] **Step 6: Write the passengers page**

Create `web/src/routes/admin/_staff/bookings/$bookingId/passengers.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArchiveIcon, CircleAlertIcon, LockIcon, PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { BackLink } from "@/components/back-link";
import { FormAlert } from "@/components/form-alert";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Card } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { FieldGroup } from "@/components/ui/field";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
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
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import { passengerTypeLabel } from "@/features/bookings/labels";
import { PassengerFields, readPassengerFields } from "@/features/bookings/passenger-fields";
import {
  type BookingDto,
  bookingQuery,
  type PassengerDto,
  passengersQuery,
  refreshBookings,
} from "@/features/bookings/queries";
import { ApiError, client, expectOk, readJson } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { formatCalendarDate } from "@/lib/format";

// A19 Passenger management
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/passengers")({
  component: PassengersPage,
});

function PassengersPage() {
  const { bookingId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId" params={{ bookingId }}>
      Back to booking
    </BackLink>
  );

  if (booking.isPending) {
    return (
      <LoadingPage label="Loading passengers" back={back}>
        <Skeleton className="h-64" />
      </LoadingPage>
    );
  }
  if (booking.isError) {
    return (
      <>
        {back}
        <ErrorState
          error={booking.error}
          title="This booking didn't load"
          onRetry={() => booking.refetch()}
          notFound={<BookingNotFound />}
        />
      </>
    );
  }
  const archived = booking.data.archivedAt !== null;
  return (
    <>
      <PageHeader
        back={back}
        title="Passengers"
        description={`${booking.data.reference} · ${booking.data.title}`}
      />
      <Alert className="mb-6">
        {archived ? <ArchiveIcon /> : <LockIcon />}
        <AlertTitle>{archived ? "This booking is archived." : "Store only what this booking needs."}</AlertTitle>
        <AlertDescription>
          {archived
            ? "Restore it from the booking page to change its passengers."
            : "Passport numbers are not kept here; they stay with the supplier."}
        </AlertDescription>
      </Alert>
      <Card className="gap-0 py-0">
        <PassengersArea booking={booking.data} />
        {!archived && <AddPassengerForm bookingId={booking.data.id} />}
      </Card>
    </>
  );
}

function PassengersArea({ booking }: { booking: BookingDto }) {
  const query = useQuery(passengersQuery(booking.id));
  if (query.isPending) return <Skeleton className="m-6 h-32" />;
  if (query.isError) {
    return (
      <ErrorState error={query.error} title="Passengers didn't load" onRetry={() => query.refetch()} />
    );
  }
  if (query.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No passengers yet</EmptyTitle>
          <EmptyDescription>
            Add each traveller with their name exactly as it appears on their passport.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  const rows = query.data;
  const editable = !booking.archivedAt;
  return (
    <>
      <div className="flex flex-col gap-4 px-6 pt-5">
        <p className="text-muted-foreground tabular-nums">
          {rows.length} of {booking.passengerCount} added
        </p>
        {rows.length > booking.passengerCount && (
          <Alert>
            <CircleAlertIcon />
            <AlertTitle>More passengers than the booking's count</AlertTitle>
            <AlertDescription>
              The booking is for {booking.passengerCount}. If more people are travelling,{" "}
              <Link
                to="/admin/bookings/$bookingId/edit"
                params={{ bookingId: booking.id }}
                className="underline underline-offset-4"
              >
                Edit booking
              </Link>{" "}
              to update the count.
            </AlertDescription>
          </Alert>
        )}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-6">Name</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Date of birth</TableHead>
            {editable && (
              <TableHead className="pr-6 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell className="max-w-[320px] pl-6">
                <span className="block truncate font-medium">{row.fullName}</span>
                {row.isLead && (
                  <span className="block text-xs text-muted-foreground">Lead traveller</span>
                )}
              </TableCell>
              <TableCell>{passengerTypeLabel[row.type]}</TableCell>
              <TableCell className="whitespace-nowrap">
                {row.dateOfBirth ? formatCalendarDate(row.dateOfBirth) : "Not added"}
              </TableCell>
              {editable && (
                <TableCell className="pr-6 text-right whitespace-nowrap">
                  <EditPassengerSheet passenger={row} />
                  <RemovePassengerButton passenger={row} />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

function AddPassengerForm({ bookingId }: { bookingId: string }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [isLead, setIsLead] = useState(false);
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      readJson(
        client.bookings[":id"].passengers.$post({
          param: { id: bookingId },
          json: readPassengerFields(form, isLead),
        }),
      ),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      formRef.current?.reset();
      setIsLead(false);
      toast.add({ type: "success", title: "Passenger added." });
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-4 border-t px-6 py-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <h2 className="font-semibold">Add passenger</h2>
      <FormAlert error={mutation.error} />
      <FieldGroup className="grid gap-x-6 gap-y-5 md:grid-cols-2">
        <PassengerFields idPrefix="add" error={mutation.error} isLead={isLead} onLeadChange={setIsLead} />
      </FieldGroup>
      <div>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending ? <Spinner data-icon="inline-start" /> : <PlusIcon data-icon="inline-start" />}
          Add passenger
        </Button>
      </div>
    </form>
  );
}

function EditPassengerSheet({ passenger }: { passenger: PassengerDto }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Edit ${passenger.fullName}`} />}
      >
        Edit
      </SheetTrigger>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {open && <EditPassengerForm passenger={passenger} onDone={() => setOpen(false)} />}
      </SheetContent>
    </Sheet>
  );
}

function EditPassengerForm({ passenger, onDone }: { passenger: PassengerDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [isLead, setIsLead] = useState(passenger.isLead);
  const mutation = useMutation({
    mutationFn: (form: FormData) =>
      readJson(
        client.passengers[":id"].$patch({
          param: { id: passenger.id },
          json: { ...readPassengerFields(form, isLead), version: passenger.version },
        }),
      ),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: "Passenger saved." });
      onDone();
    },
    onError: async (error) => {
      // Fetch the latest version, so the next attempt starts from it.
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        await refreshBookings(queryClient);
      }
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <SheetHeader>
        <SheetTitle>Edit passenger</SheetTitle>
        <SheetDescription>Use the name exactly as it appears on the passport.</SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-5 px-4 pb-4">
        <FormAlert error={mutation.error} />
        <FieldGroup className="flex flex-col gap-5">
          <PassengerFields
            idPrefix="edit"
            defaults={passenger}
            error={mutation.error}
            isLead={isLead}
            onLeadChange={setIsLead}
          />
        </FieldGroup>
      </div>
      <SheetFooter className="mt-auto border-t">
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {mutation.isPending ? "Saving…" : "Save passenger"}
        </Button>
        <SheetClose render={<Button variant="ghost" />}>Cancel</SheetClose>
      </SheetFooter>
    </form>
  );
}

function RemovePassengerButton({ passenger }: { passenger: PassengerDto }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const remove = useMutation({
    mutationFn: () => expectOk(client.passengers[":id"].$delete({ param: { id: passenger.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: `${passenger.fullName} removed.` });
    },
    onError: (error) =>
      toast.add({ type: "error", title: "The passenger wasn't removed", description: error.message }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={<Button variant="ghost" size="sm" aria-label={`Remove ${passenger.fullName}`} />}
      >
        Remove
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {passenger.fullName}?</AlertDialogTitle>
          <AlertDialogDescription>
            Their name and date of birth are deleted from this booking. This can't be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
            {remove.isPending && <Spinner data-icon="inline-start" />}
            Remove passenger
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 7: Add the Passengers card to booking details**

Create `web/src/features/bookings/passengers-card.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { passengerTypeLabel } from "./labels";
import { type BookingDto, passengersQuery } from "./queries";

export function PassengersCard({ booking }: { booking: BookingDto }) {
  const query = useQuery(passengersQuery(booking.id));
  return (
    <Card className="h-fit" role="region" aria-labelledby="passengers-title">
      <CardHeader>
        <CardTitle id="passengers-title">Passengers</CardTitle>
        {query.isSuccess && (
          <CardDescription className="tabular-nums">
            {query.data.length} of {booking.passengerCount} added
          </CardDescription>
        )}
        <CardAction>
          <Link
            to="/admin/bookings/$bookingId/passengers"
            params={{ bookingId: booking.id }}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Manage
          </Link>
        </CardAction>
      </CardHeader>
      <CardContent>
        {query.isPending ? (
          <Skeleton className="h-16" />
        ) : query.isError ? (
          <ErrorState error={query.error} title="Passengers didn't load" onRetry={() => query.refetch()} />
        ) : query.data.length === 0 ? (
          <p className="text-muted-foreground">No passengers yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {query.data.map((row) => (
              <li key={row.id} className="flex flex-col">
                <span className="truncate font-medium">{row.fullName}</span>
                <span className="text-xs text-muted-foreground">
                  {passengerTypeLabel[row.type]}
                  {row.isLead ? " · Lead traveller" : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
```

In `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx`, add `import { PassengersCard } from "@/features/bookings/passengers-card";` and put `<PassengersCard booking={booking} />` first in the right column, above `<AdjustmentsCard bookingId={booking.id} />`.

In `web/test/bookings.test.tsx`, `web/test/booking-edit.test.tsx` and the last test of `web/test/components.test.tsx`, every fake that serves the details page also gets `"GET /api/v1/bookings/b1/passengers": () => json({ data: [] })` (404 for `b9`), so the new card's request has an answer.

- [ ] **Step 8: Regenerate the route tree and run the tests**

Run: `bun run build:web && bun run --cwd web test test/passengers.test.tsx test/bookings.test.tsx test/components.test.tsx test/booking-edit.test.tsx`
Expected: PASS (7 passenger tests and the earlier tests).

- [ ] **Step 9: Run all checks and commit**

Run: `bunx biome check --write web/src web/test && bun run lint && bun run typecheck && bun run --cwd web test`
Expected: all pass.

```bash
git add web/src web/test
git commit -m "feat(web): add passenger management with a lead traveller"
```

---

### Task 10: Bookings card on the client profile (A10)

**Files:**
- Modify: `web/src/features/bookings/queries.ts` (client filter)
- Create: `web/src/features/bookings/client-bookings-card.tsx`
- Modify: `web/src/routes/admin/_staff/clients/$clientId/index.tsx`
- Test: `web/test/client-profile.test.tsx`

**Interfaces:**
- Consumes: `bookingListQuery`, `BookingsTable`, `BOOKINGS_PAGE_SIZE` (Task 5); `Pager`; `ClientDto`.
- Produces: `BookingListSearch.clientId?: string`; `ClientBookingsCard({ record })`.

- [ ] **Step 1: Write the failing test**

In `web/test/client-profile.test.tsx`:
- Add `bookingRecord` to the `./fixtures` import.
- Below `const session = ...`, add `const profile = { ...session, "GET /api/v1/bookings": () => json(listOf([])) };` and use `...profile` instead of `...session` in the first two tests (they render the profile, which now loads the client's bookings).
- Append:

```tsx
test("the profile lists the client's bookings and starts a new one for them", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/clients/c1": () => json({ data: clientRecord() }),
    "GET /api/v1/bookings": () => json(listOf([bookingRecord()])),
  });
  renderApp("/admin/clients/c1");
  const card = await screen.findByRole("region", { name: "Bookings" });
  expect(await within(card).findByRole("link", { name: "Western Caribbean cruise" })).toBeDefined();
  expect(within(card).getByRole("link", { name: "New booking" }).getAttribute("href")).toBe(
    "/admin/bookings/new?clientId=c1",
  );
  const request = api.requests.find((r) => r.path === "/api/v1/bookings");
  expect(request?.query.get("clientId")).toBe("c1");
});
```

Add `within` to the `@testing-library/react` import.

- [ ] **Step 2: Run it to see it fail**

Run: `bun run --cwd web test test/client-profile.test.tsx`
Expected: FAIL. The new test finds no "Bookings" region.

- [ ] **Step 3: Let the booking list filter by client**

In `web/src/features/bookings/queries.ts`, add `clientId?: string;` to `BookingListSearch`, and `clientId: search.clientId,` to the `query` object in `bookingListQuery`.

- [ ] **Step 4: Write the card**

Create `web/src/features/bookings/client-bookings-card.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ClientDto } from "@/features/clients/queries";
import { BookingsTable } from "./bookings-table";
import { BOOKINGS_PAGE_SIZE, bookingListQuery } from "./queries";

// A10: the client's bookings (not archived), newest first.
export function ClientBookingsCard({ record }: { record: ClientDto }) {
  const [page, setPage] = useState(1);
  const query = useQuery(bookingListQuery({ page, clientId: record.id }));
  return (
    <Card className="gap-0 pb-0" role="region" aria-labelledby="client-bookings-title">
      <CardHeader className="pb-4">
        <CardTitle id="client-bookings-title">Bookings</CardTitle>
        {record.status !== "archived" && (
          <CardAction>
            <Link
              to="/admin/bookings/new"
              search={{ clientId: record.id }}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <PlusIcon data-icon="inline-start" />
              New booking
            </Link>
          </CardAction>
        )}
      </CardHeader>
      {query.isPending ? (
        <BookingsTable rows={null} showClient={false} />
      ) : query.isError ? (
        <ErrorState error={query.error} title="Bookings didn't load" onRetry={() => query.refetch()} />
      ) : query.data.data.length === 0 ? (
        <CardContent className="pb-6">
          <p className="text-muted-foreground">No bookings yet.</p>
        </CardContent>
      ) : (
        <>
          <BookingsTable rows={query.data.data} showClient={false} />
          {query.data.meta.total > BOOKINGS_PAGE_SIZE && (
            <Pager
              page={page}
              pageSize={BOOKINGS_PAGE_SIZE}
              total={query.data.meta.total}
              onPageChange={setPage}
            />
          )}
        </>
      )}
    </Card>
  );
}
```

- [ ] **Step 5: Show it on the profile**

In `web/src/routes/admin/_staff/clients/$clientId/index.tsx`:
- Add `import { ClientBookingsCard } from "@/features/bookings/client-bookings-card";`.
- After the closing `</div>` of the contact and portal grid, add `<div className="mt-6"><ClientBookingsCard record={record} /></div>`.
- Change the comment above the route to: `// A10 Client profile. Payments, documents and identity checks join this page in the stages that build them.`

The route `/admin/bookings/new` already validates `clientId` as a UUID (Task 5), so the typed `search` prop accepts it.

- [ ] **Step 6: Run the tests**

Run: `bun run --cwd web test test/client-profile.test.tsx`
Expected: PASS, 5 tests.

- [ ] **Step 7: Run all checks and commit**

Run: `bunx biome check --write web/src web/test && bun run lint && bun run typecheck && bun run test`
Expected: all pass (API and web).

```bash
git add web/src web/test
git commit -m "feat(web): show a client's bookings on their profile"
```

---

### Task 11: Visual check and roadmap

**Files:**
- Modify: `docs/ROADMAP.md`

- [ ] **Step 1: Run the design detector**

From `web/`, run Impeccable's detector over the changed UI: `impeccable detect --json --changed`. Fix real findings. Note any you judge to be false positives, with the reason, in the PR description.

- [ ] **Step 2: Take screenshots of every new screen**

Start the API and web dev servers with a seeded owner, create one client, two suppliers, one booking with two components and two passengers, and one archived booking. Capture each screen at both widths with `impeccable shot <url> --viewport 390x844,1280x900 --out <scratchpad dir>`: A13, A14 (with an end date error showing), A15, A16 (with the reason field showing), A17, A18, A19 (with the edit panel open), A22, A23, and A10 with its Bookings card. Check against the prototype (`design/admin-prototype/screens.js` lines 297–460): spacing, 40px controls, ivory page and black sidebar, focus rings when tabbing through each form, no blank screen while loading, long titles truncating in tables. At 390px the tables scroll sideways like the client list (a known, accepted limit from Plan 1b). Fix what looks wrong, then keep the screenshots for the PR.

- [ ] **Step 3: Update the roadmap**

In `docs/ROADMAP.md`, Stage 1:
- Tick A13 All bookings, A14 Create booking, A15 Booking details, A16 Edit booking.
- Tick A17 Booking components, A18 Add/edit component, A19 Passenger management. A20 stays open (Plan 1d).
- Tick A22 All suppliers, A23 Supplier details (basic).
- Change the tables line's note to: "(users, sessions, invitations, clients, audit_events, suppliers, bookings, booking_adjustments, booking_components and passengers done; documents arrives in Plan 1d; roles are a column, see open decisions)".
- Under "API conventions", change the list note to "(done for clients, suppliers and bookings, including `from`/`to` on bookings)" and tick that item.
- Add a line under "Admin screens": "A13 shows Total without a Balance column until payments exist (Stage 4)."

- [ ] **Step 4: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs: update roadmap for Stage 1c"
```

---

## Self-review notes

- **Spec coverage.** Suppliers: data and API in Tasks 1, 2 and 4 (related bookings); A22 and A23 in Task 7. Bookings: data and API in Tasks 1 and 3; A13, A14 and A15 in Task 5; A16 with the reason rule in Task 6. Adjustments: table and trigger in Task 1, written and listed in Task 3, shown in Task 5. Components: Tasks 1, 4 and 8. Passengers: Tasks 1, 4 and 9. A10 card: Task 10. Sidebar: Tasks 5 and 7. Screenshots and roadmap: Task 11. Out-of-scope items (A20, A21, Balance, commission, portal) have no task on purpose.
- **Order.** Each task uses only what earlier tasks created. The spec's build order put supplier screens before booking screens; the plan swaps them because A23 reuses `BookingsTable` and links to booking pages, and only the component form (Task 8) needs supplier data in the web app. The A15 cards arrive with the task that builds their data (components in Task 8, passengers in Task 9), so no task links to a route that does not exist yet.
- **Proof.** Every rule the spec states has a test that fails when the rule breaks: references and the 1001 start (Task 1), date order in the database and the API (Tasks 1, 3, 4), active client and supplier (Tasks 3, 4), the reason rule in all three cases (Task 3, with a deliberate break in Step 7), append-only adjustments and the delta check (Task 1), version conflicts (Tasks 2–4), archived bookings refusing changes (Tasks 3, 4), hide versus erase on removal, including no personal data in the audit (Task 4, with deliberate breaks in Step 10), one lead passenger (Tasks 1, 4), filters and a maximum-size total (Task 3), money parsing without floating point (Task 5), staff-only access on every router (Tasks 2–4).
- **Fixed on paper, not yet run.** The plan was written against the code on `main` at 5cb93ad and checked by reading, not by running it. These points can only be confirmed when the tasks run, and each task's test step will show them:
  - drizzle-kit's statement order for the sequence (Task 1, Step 4 says how to check and fix it);
  - the accessible name of Base UI's checkbox through its `Label` (Task 5, "Show archived" test) and the role of the Sheet panel (`dialog`, Task 9 edit test);
  - Zod 4 skipping the object-level date refinement when other fields fail, which is why the create-validation test leaves the dates valid and a separate test covers the date order;
  - exact test counts given in the "Expected" lines.
