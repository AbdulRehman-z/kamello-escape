# Stage 2: Transport Requests and Quotes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A guest asks for an airport transfer on a public form (C22), staff review it (A29, A30), write and send a quote (A31), and the guest opens the quote from a private link and sees or declines it (C23).

**Architecture:** Three new tables (`transport_requests`, `transport_quotes`, `transport_legs`) and an `api/src/transport/` module with one router for guest endpoints and two for staff (requests, quotes). "Expired" is never stored; one rule, in SQL for lists and in TypeScript for single records, derives it from the quote's valid-until date. The web app adds a public `/transfer` area with its own simple layout and an admin `/admin/transport` area that reuses the existing list, form and panel patterns.

**Tech Stack:** Bun, Hono, Drizzle ORM, PostgreSQL, Zod 4, pg-boss (existing email queue), React 19, TanStack Router and Query, shadcn/ui on Base UI, Bun test with happy-dom.

**Spec:** `docs/superpowers/specs/2026-12-09-stage2-transport-requests-quotes-design.md`

## Global Constraints

- Money is integer minor units plus a three-letter currency. Quotes are `USD` only. Client charge range is 1 to 10,000,000 minor units ($0.01 to $100,000.00). The web app converts text with `parseMoney` / `formatMoney` / `toMoneyInput` from `web/src/lib/money.ts`, never floating point.
- Time zone is always `America/Nassau`. "Today" means today in Nassau. Calendar dates travel as `YYYY-MM-DD`; local times as `HH:MM` (24-hour).
- Transfer types: `arrival`, `departure`, `round_trip`. Request statuses stored: `new`, `quoted`, `declined`. Shown statuses add `expired`. Quote statuses stored: `draft`, `sent`, `declined`.
- References: `TR-1001`, `TR-1002`, ... from sequence `transport_reference_seq`.
- Guest link: `${WEB_ORIGIN}/transfer/quote#token=<43-character base64url token>`. Only the SHA-256 hash is stored (`newToken()` / `hashToken()` in `api/src/auth/tokens.ts`).
- Rate limits: public request submit 5 per IP per 15 minutes; public quote read and decline 30 per IP per 15 minutes; message "Too many requests from this connection. Try again in 15 minutes."
- No vehicle field, no per-leg charge, no decline email, no phone number or office hours, no "call us" text, no A29 bulk decline or export.
- Client-facing (guest) endpoints return only: `reference`, `guestName`, `transferType`, `passengers`, `bags`, `legs`, `chargeMinor`, `currency`, `validUntil`, `noteToGuest`, `status`.
- TypeScript: `type` only, no `interface`, no `any`. Validate every request body with Zod at the boundary.
- Every list and detail screen handles loading, empty, error and not-found states. Every date input uses the shared `DatePicker`; times use `Input type="time"`.
- Tests that fake a failed list or detail load use a 4xx status: the query client retries 5xx answers with a delay, so a 500 makes the test time out (decision log, 8 Dec).
- Tests that spy on `emails.queue` restore the spy (`mockRestore`) in `afterAll`, as `api/test/invitations.test.ts` does: spies outlive their test file (decision log, 8 Dec).
- The code in this plan follows Biome's style, but line wrapping may differ. If `bun run lint` reports only formatting, run `bunx biome check --write .` and lint again.
- Commands: API tests `bun run --cwd api test`, web tests `bun run --cwd web test`, lint `bun run lint`, typecheck `bun run typecheck`, migration check `bun run --cwd api db:check`. The database must be up (`bun run db:up`).
- Commit after each task on a feature branch `feat/stage2-transport`. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

API (`api/`):

- Modify `src/db/schema.ts`: enums, sequence and the three tables.
- Create `drizzle/0008_transport.sql` (generated) and its snapshot in `drizzle/meta/`.
- Create `src/dates.ts`: `AGENCY_TIME_ZONE`, `todayInNassau()`.
- Create `src/http/rate-limit.ts`: in-memory per-IP rate limit middleware.
- Create `src/transport/fields.ts`: shared Zod field builders.
- Create `src/transport/queries.ts`: finders, status rules, DTO mappers.
- Create `src/transport/guest-routes.ts`: `POST /requests`, `GET /quotes/:token`, `POST /quotes/:token/decline` under `/api/v1/public/transport`.
- Create `src/transport/request-routes.ts`: staff list, detail, decline under `/api/v1/transport/requests`.
- Create `src/transport/quote-routes.ts`: staff create, edit, send under `/api/v1/transport/quotes`.
- Modify `src/email/messages.ts`: `transportQuoteEmail()`.
- Modify `src/app.ts`: mount the three routers.
- Modify `test/setup.ts` (truncate new tables) and `test/helpers.ts` (`daysFromToday`, `submitRequest`).
- Create tests: `test/rate-limit.test.ts`, `test/transport-requests.test.ts`, `test/transport-staff.test.ts`, `test/transport-quotes.test.ts`, `test/transport-guest-quote.test.ts`; extend `test/schema.test.ts`.

Web (`web/`):

- Modify `src/lib/format.ts`: `todayInNassau()`, `formatTime()`.
- Modify `src/components/radio-choices.tsx`: optional `onChange`.
- Create `src/features/transport/guest-layout.tsx`, `queries.ts`, `labels.tsx`, `request-panel.tsx`, `quote-form.tsx`.
- Create routes `src/routes/transfer/index.tsx` (C22), `src/routes/transfer/quote.tsx` (C23), `src/routes/admin/_staff/transport/index.tsx` (A29 + A30), `src/routes/admin/_staff/transport/$requestId/quote.tsx` (A31).
- Modify `src/components/admin-shell.tsx`: Transportation link.
- `src/routeTree.gen.ts` regenerates when Vite runs; commit it.
- Create tests: `test/transfer-request.test.tsx`, `test/transport-requests.test.tsx`, `test/transport-quote.test.tsx`, `test/transfer-quote.test.tsx`; add fixtures to `test/fixtures.ts`.

Docs: `docs/ROADMAP.md` (Stage 2 checkboxes), `DECISIONS.local.md`.

---

### Task 1: Transport tables

**Files:**
- Modify: `api/src/db/schema.ts` (imports at the top; append after `documents`)
- Create: `api/drizzle/0008_transport.sql` (generated)
- Modify: `api/test/setup.ts`
- Test: `api/test/schema.test.ts`

**Interfaces:**
- Produces: `transportRequests`, `transportQuotes`, `transportLegs` tables; enums `transferType`, `transportRequestStatus`, `transportQuoteStatus`, `quoteSendMethod`, `legDirection`; types `TransferType`, `LegDirection`; constant `MAX_QUOTE_MINOR = 10_000_000`.

- [ ] **Step 1: Write the failing schema tests**

Append to `api/test/schema.test.ts`. Add `transportLegs, transportQuotes, transportRequests` to its schema import.

```ts
const roundTripRow = {
  transferType: "round_trip" as const,
  guestName: "Grace Albury",
  guestEmail: "grace@example.com",
  arrivalFlight: "CB 214 from Miami",
  arrivalDate: "2027-03-14",
  arrivalTime: "14:10",
  departureFlight: "CB 215 to Miami",
  departureDate: "2027-03-19",
  departureTime: "13:40",
  pickup: "LPIA",
  dropoff: "Westwind Villas, Cable Beach",
  passengers: 4,
};

test("transport requests get TR references and default to new in Nassau time", async () => {
  const [row] = await db.insert(transportRequests).values(roundTripRow).returning();
  expect(row?.reference).toMatch(/^TR-\d{4,}$/);
  expect(row?.status).toBe("new");
  expect(row?.timeZone).toBe("America/Nassau");
});

test("a round trip needs all arrival and departure fields", async () => {
  await expect(
    db.insert(transportRequests).values({ ...roundTripRow, departureTime: null }).execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_requests_departure_fields/));
});

test("an arrival cannot carry departure fields", async () => {
  await expect(
    db.insert(transportRequests).values({ ...roundTripRow, transferType: "arrival" }).execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_requests_departure_fields/));
});

test("transport times must be HH:MM and the return cannot come first", async () => {
  await expect(
    db.insert(transportRequests).values({ ...roundTripRow, arrivalTime: "2pm" }).execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_requests_arrival_time_format/));
  await expect(
    db
      .insert(transportRequests)
      .values({ ...roundTripRow, departureDate: "2027-03-13" })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_requests_dates_in_order/));
});

test("a request has one quote, and a quote has one leg per direction", async () => {
  const staff = await makeUser("admin");
  const [request] = await db.insert(transportRequests).values(roundTripRow).returning();
  if (!request) throw new Error("insert returned nothing");
  const quote = {
    requestId: request.id,
    chargeMinor: 17000,
    currency: "USD",
    validUntil: "2027-03-01",
    createdBy: staff.id,
  };
  const [created] = await db.insert(transportQuotes).values(quote).returning();
  if (!created) throw new Error("insert returned nothing");
  await expect(db.insert(transportQuotes).values(quote).execute()).rejects.toMatchObject(
    rejectedBy(/transport_quotes_requestId_unique/),
  );
  const leg = {
    quoteId: created.id,
    direction: "arrival" as const,
    serviceDate: "2027-03-14",
    pickupTime: "14:10",
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas",
  };
  await db.insert(transportLegs).values(leg);
  await expect(db.insert(transportLegs).values(leg).execute()).rejects.toMatchObject(
    rejectedBy(/transport_legs_quote_direction/),
  );
});

test("a quote charge must be at least one cent", async () => {
  const staff = await makeUser("admin");
  const [request] = await db.insert(transportRequests).values(roundTripRow).returning();
  if (!request) throw new Error("insert returned nothing");
  await expect(
    db
      .insert(transportQuotes)
      .values({
        requestId: request.id,
        chargeMinor: 0,
        currency: "USD",
        validUntil: "2027-03-01",
        createdBy: staff.id,
      })
      .execute(),
  ).rejects.toMatchObject(rejectedBy(/transport_quotes_charge_range/));
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd api test test/schema.test.ts`
Expected: FAIL, `transportRequests` is not exported from the schema.

- [ ] **Step 3: Add the tables**

In `api/src/db/schema.ts`, add `unique` to the `drizzle-orm/pg-core` import list (alphabetical, after `timestamp`). Append at the end of the file:

```ts
// Readable transport references: TR-1001, TR-1002, ... A rolled-back insert leaves a gap.
export const transportReferenceSeq = pgSequence("transport_reference_seq", { startWith: 1001 });

export const transferType = pgEnum("transfer_type", ["arrival", "departure", "round_trip"]);
export type TransferType = (typeof transferType.enumValues)[number];
// "Expired" is never stored: it is worked out from the quote's valid-until date.
// "accepted" and later statuses arrive with quote acceptance in Stage 4.
export const transportRequestStatus = pgEnum("transport_request_status", [
  "new",
  "quoted",
  "declined",
]);
export const transportQuoteStatus = pgEnum("transport_quote_status", ["draft", "sent", "declined"]);
export const quoteSendMethod = pgEnum("quote_send_method", ["email", "link"]);
export const legDirection = pgEnum("leg_direction", ["arrival", "departure"]);
export type LegDirection = (typeof legDirection.enumValues)[number];

// $100,000.00. A single transfer never costs more; anything larger is a typing mistake.
export const MAX_QUOTE_MINOR = 10_000_000;

// "14:10": a local wall-clock time in the request's time zone.
const localTimeFormat = (column: AnyPgColumn) =>
  sql`${column} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`;

// All three values present when the transfer type needs them, all absent otherwise.
const tripFields = (needed: SQL, flight: AnyPgColumn, day: AnyPgColumn, time: AnyPgColumn) =>
  sql`CASE WHEN ${needed} THEN num_nonnulls(${flight}, ${day}, ${time}) = 3 ELSE num_nonnulls(${flight}, ${day}, ${time}) = 0 END`;

// C22 guest requests. Guests have no account, so contact details live on the request.
export const transportRequests = pgTable(
  "transport_requests",
  {
    id: id(),
    reference: text()
      .notNull()
      .unique()
      .default(sql`'TR-' || nextval('transport_reference_seq')`),
    status: transportRequestStatus().notNull().default("new"),
    transferType: transferType().notNull(),
    guestName: text().notNull(),
    guestEmail: text().notNull(),
    guestPhone: text(),
    // The flight times the guest gave. Staff set pickup times on the quote's legs.
    arrivalFlight: text(),
    arrivalDate: calendarDate(),
    arrivalTime: text(),
    departureFlight: text(),
    departureDate: calendarDate(),
    departureTime: text(),
    timeZone: text().notNull().default("America/Nassau"),
    pickup: text().notNull(),
    dropoff: text().notNull(),
    passengers: integer().notNull(),
    bags: integer(),
    notes: text(),
    // declinedBy is the staff member, or null when the guest declined the quote.
    declinedAt: timestamp({ withTimezone: true }),
    declinedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check("transport_requests_email_lowercase", sql`${t.guestEmail} = lower(${t.guestEmail})`),
    check(
      "transport_requests_arrival_fields",
      tripFields(
        sql`${t.transferType} IN ('arrival', 'round_trip')`,
        t.arrivalFlight,
        t.arrivalDate,
        t.arrivalTime,
      ),
    ),
    check(
      "transport_requests_departure_fields",
      tripFields(
        sql`${t.transferType} IN ('departure', 'round_trip')`,
        t.departureFlight,
        t.departureDate,
        t.departureTime,
      ),
    ),
    check("transport_requests_arrival_time_format", localTimeFormat(t.arrivalTime)),
    check("transport_requests_departure_time_format", localTimeFormat(t.departureTime)),
    check("transport_requests_dates_in_order", sql`${t.departureDate} >= ${t.arrivalDate}`),
    check("transport_requests_passengers_range", sql`${t.passengers} BETWEEN 1 AND 99`),
    check("transport_requests_bags_range", sql`${t.bags} IS NULL OR ${t.bags} BETWEEN 0 AND 99`),
    index().on(t.status),
    index().on(t.arrivalDate),
    index().on(t.departureDate),
    index().on(t.createdAt),
  ],
);

// A31 quotes. One per request.
export const transportQuotes = pgTable(
  "transport_quotes",
  {
    id: id(),
    requestId: uuid()
      .notNull()
      .unique()
      .references(() => transportRequests.id),
    status: transportQuoteStatus().notNull().default("draft"),
    // What the guest pays for the whole transfer. Driver pay and expenses arrive in Stage 3.
    chargeMinor: minor().notNull(),
    currency: char({ length: 3 }).notNull(),
    // The quote works until the end of this day in Nassau.
    validUntil: calendarDate().notNull(),
    noteToGuest: text(),
    // SHA-256 of the guest's link token. Null for drafts and after staff decline.
    tokenHash: text().unique(),
    sentAt: timestamp({ withTimezone: true }),
    sentMethod: quoteSendMethod(),
    declinedAt: timestamp({ withTimezone: true }),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check(
      "transport_quotes_charge_range",
      sql`${t.chargeMinor} BETWEEN 1 AND ${sql.raw(String(MAX_QUOTE_MINOR))}`,
    ),
  ],
);

// One car trip on a quote. Stage 3 adds leg status and driver assignment.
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
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    unique("transport_legs_quote_direction").on(t.quoteId, t.direction),
    check("transport_legs_pickup_time_format", localTimeFormat(t.pickupTime)),
    index().on(t.serviceDate),
  ],
);
```

`SQL` is a type from `drizzle-orm`: change the first import line of the file to `import { type SQL, sql } from "drizzle-orm";`.

- [ ] **Step 4: Generate the migration and read it**

Run: `bun run --cwd api db:generate --name transport`
Expected: creates `api/drizzle/0008_transport.sql`. Open it and confirm it has `CREATE SEQUENCE "public"."transport_reference_seq" ... START WITH 1001`, the five `CREATE TYPE` statements, the three tables with every check named above, the unique constraints `transport_quotes_requestId_unique`, `transport_quotes_tokenHash_unique`, `transport_legs_quote_direction`, and the indexes. If the sequence is created after the table that uses it in its default, move the `CREATE SEQUENCE` line to the top of the file.

Then: `bun run --cwd api db:check`
Expected: "Everything's fine".

- [ ] **Step 5: Clear the new tables between tests**

In `api/test/setup.ts`, change the TRUNCATE list to start with the transport tables:

```ts
    sql`TRUNCATE transport_legs, transport_quotes, transport_requests, documents, passengers, booking_components, booking_adjustments, bookings, suppliers, audit_events, invitations, clients, verifications, accounts, sessions, users CASCADE`,
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `bun run --cwd api test test/schema.test.ts`
Expected: PASS, all tests.

- [ ] **Step 7: Commit**

```bash
git checkout -b feat/stage2-transport
git add api/src/db/schema.ts api/drizzle api/test/setup.ts api/test/schema.test.ts
git commit -m "feat(api): add transport request, quote and leg tables"
```

---

### Task 2: Nassau dates and the rate limit middleware

**Files:**
- Create: `api/src/dates.ts`
- Create: `api/src/http/rate-limit.ts`
- Test: `api/test/rate-limit.test.ts`

**Interfaces:**
- Produces: `todayInNassau(now?: Date): string` ("YYYY-MM-DD"); `AGENCY_TIME_ZONE = "America/Nassau"`; `rateLimit(options: { max: number; windowMs: number; message: string })`, a Hono middleware that throws `AppError(429, "RATE_LIMITED", message)`.

- [ ] **Step 1: Write the failing tests**

Create `api/test/rate-limit.test.ts`:

```ts
import { afterEach, expect, setSystemTime, test } from "bun:test";
import { Hono } from "hono";
import { requestId } from "hono/request-id";
import { todayInNassau } from "../src/dates";
import { errorResponse } from "../src/http/errors";
import { rateLimit } from "../src/http/rate-limit";
import type { PublicEnv } from "../src/http/types";

afterEach(() => setSystemTime());

test("today is the Nassau date, not the UTC date", () => {
  // 03:00 UTC on 10 Dec is 22:00 on 9 Dec in Nassau (UTC-5).
  expect(todayInNassau(new Date("2026-12-10T03:00:00Z"))).toBe("2026-12-09");
  expect(todayInNassau(new Date("2026-12-10T06:00:00Z"))).toBe("2026-12-10");
});

function limitedApp() {
  const app = new Hono<PublicEnv>()
    .use(requestId())
    .use(rateLimit({ max: 2, windowMs: 60_000, message: "Slow down." }))
    .get("/", (c) => c.text("ok"));
  app.onError(errorResponse);
  return app;
}

const from = (app: ReturnType<typeof limitedApp>, ip: string) =>
  app.request("/", { headers: { "x-forwarded-for": `${ip}, 10.0.0.1` } });

test("allows max requests per address, then answers 429 with the error shape", async () => {
  const app = limitedApp();
  expect((await from(app, "203.0.113.1")).status).toBe(200);
  expect((await from(app, "203.0.113.1")).status).toBe(200);
  const refused = await from(app, "203.0.113.1");
  expect(refused.status).toBe(429);
  expect((await refused.json()).error).toMatchObject({ code: "RATE_LIMITED", message: "Slow down." });
  // Another address has its own count.
  expect((await from(app, "203.0.113.2")).status).toBe(200);
});

test("the count starts again when the window ends", async () => {
  const app = limitedApp();
  setSystemTime(new Date("2026-12-09T12:00:00Z"));
  await from(app, "203.0.113.3");
  await from(app, "203.0.113.3");
  expect((await from(app, "203.0.113.3")).status).toBe(429);
  setSystemTime(new Date("2026-12-09T12:01:00Z"));
  expect((await from(app, "203.0.113.3")).status).toBe(200);
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd api test test/rate-limit.test.ts`
Expected: FAIL, cannot find module `../src/dates`.

- [ ] **Step 3: Write `dates.ts`**

Create `api/src/dates.ts`:

```ts
// The agency's time zone (Handover §4: "Use agreed timezone"). Dates people type are Nassau dates.
export const AGENCY_TIME_ZONE = "America/Nassau";

// en-CA formats dates as YYYY-MM-DD.
const nassauDate = new Intl.DateTimeFormat("en-CA", { timeZone: AGENCY_TIME_ZONE });

// Today's date in Nassau, like "2026-12-09".
export const todayInNassau = (now = new Date()) => nassauDate.format(now);
```

- [ ] **Step 4: Write the middleware**

Create `api/src/http/rate-limit.ts`:

```ts
import { createMiddleware } from "hono/factory";
import { AppError } from "./errors";
import type { PublicEnv } from "./types";

type Bucket = { count: number; resetAt: number };

// The caller's address: the first X-Forwarded-For entry, which a proxy in front of the API
// sets. Better Auth keys its sign-in limits the same way. Without a proxy the header is
// missing and every caller shares one count, which only happens on a developer's machine.
const callerIp = (headers: Headers) =>
  headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

// Above this many addresses, finished windows are cleared out so the map stays small.
const SWEEP_ABOVE = 1000;

// Allows `max` requests per address in each window, then answers 429 until the window ends.
// ponytail: counts live in this process's memory, like Better Auth's. A restart clears them,
// and two API processes would each allow `max`. Move them to a Postgres table if production
// runs more than one process (spec, decision 3).
export function rateLimit({
  max,
  windowMs,
  message,
}: {
  max: number;
  windowMs: number;
  message: string;
}) {
  const buckets = new Map<string, Bucket>();
  return createMiddleware<PublicEnv>(async (c, next) => {
    const now = Date.now();
    const ip = callerIp(c.req.raw.headers);
    const bucket = buckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      if (buckets.size > SWEEP_ABOVE) sweep(buckets, now);
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
    } else if (bucket.count >= max) {
      throw new AppError(429, "RATE_LIMITED", message);
    } else {
      bucket.count += 1;
    }
    await next();
  });
}

function sweep(buckets: Map<string, Bucket>, now: number) {
  for (const [ip, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(ip);
  }
}
```

- [ ] **Step 5: Run the tests to see them pass**

Run: `bun run --cwd api test test/rate-limit.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 6: Commit**

```bash
git add api/src/dates.ts api/src/http/rate-limit.ts api/test/rate-limit.test.ts
git commit -m "feat(api): add Nassau date helper and per-address rate limit"
```

---

### Task 3: C22 public request endpoint

**Files:**
- Create: `api/src/transport/fields.ts`
- Create: `api/src/transport/guest-routes.ts`
- Modify: `api/src/app.ts`
- Modify: `api/test/helpers.ts`
- Test: `api/test/transport-requests.test.ts`

**Interfaces:**
- Consumes: `transportRequests` (Task 1), `todayInNassau`, `rateLimit` (Task 2).
- Produces: `POST /api/v1/public/transport/requests` answering `201 { data: { reference: string } }`. In `fields.ts`: `localTime(message)`, `upcomingDate(message)`, `requiredText(max, empty, tooLong)`, `optionalText(max, tooLong)`, `RATE_LIMIT_MESSAGE`, `FIFTEEN_MINUTES`. In `guest-routes.ts`: `guestTransportRoutes` (Hono router). In `helpers.ts`: `daysFromToday(days: number): string`, `roundTripBody(overrides?)`, `submitRequest(overrides?): Promise<string>` returning the new request's id.

- [ ] **Step 1: Add test helpers**

Append to `api/test/helpers.ts` (add `import { todayInNassau } from "../src/dates";`, `import { eq } from "drizzle-orm";` and `import { transportRequests } from "../src/db/schema";` to its imports):

```ts
// A Nassau calendar date `days` after today, like "2026-12-12".
export function daysFromToday(days: number) {
  const date = new Date(`${todayInNassau()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

// A valid C22 round-trip request, in the future.
export const roundTripBody = (overrides: Record<string, unknown> = {}) => ({
  transferType: "round_trip",
  guestName: "Grace Albury",
  guestEmail: "Grace.Albury@Example.com",
  guestPhone: "+1 305 555 0187",
  arrivalFlight: "CB 214 from Miami",
  arrivalDate: daysFromToday(9),
  arrivalTime: "14:10",
  departureFlight: "CB 219 to Miami",
  departureDate: daysFromToday(14),
  departureTime: "16:40",
  pickup: "Lynden Pindling International Airport",
  dropoff: "Westwind Villas, Cable Beach",
  passengers: 4,
  bags: 6,
  notes: "One child seat, please.",
  ...overrides,
});

// Submits a guest request through the public endpoint and returns the new request's id.
export async function submitRequest(overrides: Record<string, unknown> = {}) {
  const res = await json("POST", "/api/v1/public/transport/requests", roundTripBody(overrides));
  expect(res.status).toBe(201);
  const { reference } = (await res.json()).data;
  const [row] = await db
    .select({ id: transportRequests.id })
    .from(transportRequests)
    .where(eq(transportRequests.reference, reference));
  if (!row) throw new Error(`request ${reference} was not stored`);
  return row.id;
}
```

- [ ] **Step 2: Write the failing tests**

Create `api/test/transport-requests.test.ts`:

```ts
import { expect, test } from "bun:test";
import { count } from "drizzle-orm";
import { db } from "../src/db/client";
import { transportRequests } from "../src/db/schema";
import { daysFromToday, json, roundTripBody } from "./helpers";

const submit = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  json("POST", "/api/v1/public/transport/requests", body, undefined, headers);

const storedCount = async () =>
  (await db.select({ n: count() }).from(transportRequests))[0]?.n ?? 0;

test("a guest submits a round trip and gets only a reference back", async () => {
  const res = await submit(roundTripBody());
  expect(res.status).toBe(201);
  const body = await res.json();
  expect(Object.keys(body.data)).toEqual(["reference"]);
  expect(body.data.reference).toMatch(/^TR-\d{4,}$/);
  const [row] = await db.select().from(transportRequests);
  expect(row).toMatchObject({
    status: "new",
    transferType: "round_trip",
    guestEmail: "grace.albury@example.com",
    arrivalTime: "14:10",
    departureTime: "16:40",
    timeZone: "America/Nassau",
    passengers: 4,
    bags: 6,
  });
});

test("fields for the other direction are ignored, and blank optional fields are null", async () => {
  const res = await submit(
    roundTripBody({ transferType: "arrival", guestPhone: " ", notes: "", bags: null }),
  );
  expect(res.status).toBe(201);
  const [row] = await db.select().from(transportRequests);
  expect(row).toMatchObject({
    transferType: "arrival",
    departureFlight: null,
    departureDate: null,
    departureTime: null,
    guestPhone: null,
    notes: null,
    bags: null,
  });
});

test("a round trip missing its arrival details lists each field and stores nothing", async () => {
  const res = await submit(
    roundTripBody({ arrivalFlight: "", arrivalDate: undefined, arrivalTime: "2pm" }),
  );
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.arrivalFlight).toEqual(["Enter the arrival flight, like CB 214 from Miami."]);
  expect(fieldErrors.arrivalDate).toEqual(["Pick the arrival date."]);
  expect(fieldErrors.arrivalTime).toEqual(["Enter the landing time."]);
  expect(await storedCount()).toBe(0);
});

test("dates must be today or later, and the departure on or after the arrival", async () => {
  const past = await submit(roundTripBody({ arrivalDate: daysFromToday(-1) }));
  expect((await past.json()).error.fieldErrors.arrivalDate).toEqual([
    "Pick today or a later date.",
  ]);
  const backwards = await submit(
    roundTripBody({ arrivalDate: daysFromToday(5), departureDate: daysFromToday(4) }),
  );
  expect((await backwards.json()).error.fieldErrors.departureDate).toEqual([
    "The departure date must be on or after the arrival date.",
  ]);
  const sameDay = await submit(
    roundTripBody({ arrivalDate: daysFromToday(5), departureDate: daysFromToday(5) }),
  );
  expect(sameDay.status).toBe(201);
});

test("party size and contact details are checked", async () => {
  const res = await submit(
    roundTripBody({ passengers: 0, bags: 100, guestName: " ", guestEmail: "grace@" }),
  );
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.passengers).toEqual(["Enter how many passengers, from 1 to 99."]);
  expect(fieldErrors.bags).toEqual(["Enter the number of bags, from 0 to 99."]);
  expect(fieldErrors.guestName).toEqual(["Enter your full name."]);
  expect(fieldErrors.guestEmail).toEqual([
    "Enter an email like name@example.com. We send your quote there.",
  ]);
});

test("an unknown transfer type is a field error", async () => {
  const res = await submit(roundTripBody({ transferType: "helicopter" }));
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.transferType).toEqual([
    "Choose arrival, departure or round trip.",
  ]);
});

test("the sixth request from one address in 15 minutes is refused", async () => {
  const headers = { "x-forwarded-for": "198.51.100.25" };
  for (let i = 0; i < 5; i += 1) {
    expect((await submit(roundTripBody(), headers)).status).toBe(201);
  }
  const refused = await submit(roundTripBody(), headers);
  expect(refused.status).toBe(429);
  expect((await refused.json()).error.message).toBe(
    "Too many requests from this connection. Try again in 15 minutes.",
  );
});
```

The `json` helper needs a fifth parameter for extra headers. Change it in `api/test/helpers.ts` to:

```ts
export const json = (
  method: string,
  path: string,
  body: unknown,
  cookie?: string,
  headers: Record<string, string> = {},
) =>
  api(path, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}), ...headers },
    body: JSON.stringify(body),
  });
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `bun run --cwd api test test/transport-requests.test.ts`
Expected: FAIL, every request answers 404 (route not found).

- [ ] **Step 4: Write the shared field builders**

Create `api/src/transport/fields.ts`:

```ts
import { z } from "zod";
import { todayInNassau } from "../dates";

export const RATE_LIMIT_MESSAGE = "Too many requests from this connection. Try again in 15 minutes.";
export const FIFTEEN_MINUTES = 15 * 60 * 1000;

// "14:10", 24-hour.
export const localTime = (message: string) =>
  z.string({ error: message }).regex(/^([01]\d|2[0-3]):[0-5]\d$/, message);

// A calendar date that is today or later in Nassau.
export const upcomingDate = (message: string) =>
  z.iso
    .date({ error: message })
    .refine((value) => value >= todayInNassau(), "Pick today or a later date.");

export const requiredText = (max: number, empty: string, tooLong: string) =>
  z.string({ error: empty }).trim().min(1, empty).max(max, tooLong);

// A blank value stores null.
export const optionalText = (max: number, tooLong: string) =>
  z
    .string()
    .trim()
    .max(max, tooLong)
    .transform((value) => value || null)
    .optional();
```

- [ ] **Step 5: Write the public router**

Create `api/src/transport/guest-routes.ts`:

```ts
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db/client";
import { transportRequests } from "../db/schema";
import { rateLimit } from "../http/rate-limit";
import type { PublicEnv } from "../http/types";
import { validate } from "../http/validate";
import {
  FIFTEEN_MINUTES,
  localTime,
  optionalText,
  RATE_LIMIT_MESSAGE,
  requiredText,
  upcomingDate,
} from "./fields";

const emailFormat = z.email();
const EMAIL_MESSAGE = "Enter an email like name@example.com. We send your quote there.";
const PASSENGERS_MESSAGE = "Enter how many passengers, from 1 to 99.";
const BAGS_MESSAGE = "Enter the number of bags, from 0 to 99.";

const flight = (empty: string) =>
  requiredText(100, empty, "Keep the flight under 100 characters.");

const arrivalFields = {
  arrivalFlight: flight("Enter the arrival flight, like CB 214 from Miami."),
  arrivalDate: upcomingDate("Pick the arrival date."),
  arrivalTime: localTime("Enter the landing time."),
};

const departureFields = {
  departureFlight: flight("Enter the departure flight, like CB 219 to Miami."),
  departureDate: upcomingDate("Pick the departure date."),
  departureTime: localTime("Enter the departure time."),
};

const sharedFields = z.object({
  guestName: requiredText(200, "Enter your full name.", "Keep your name under 200 characters."),
  guestEmail: z
    .string({ error: EMAIL_MESSAGE })
    .trim()
    .toLowerCase()
    .refine((value) => emailFormat.safeParse(value).success, EMAIL_MESSAGE),
  guestPhone: optionalText(40, "Keep the phone number under 40 characters."),
  pickup: requiredText(300, "Enter where we pick you up.", "Keep the pickup under 300 characters."),
  dropoff: requiredText(
    300,
    "Enter where we drop you off.",
    "Keep the drop-off under 300 characters.",
  ),
  passengers: z
    .number({ error: PASSENGERS_MESSAGE })
    .int(PASSENGERS_MESSAGE)
    .min(1, PASSENGERS_MESSAGE)
    .max(99, PASSENGERS_MESSAGE),
  bags: z
    .number({ error: BAGS_MESSAGE })
    .int(BAGS_MESSAGE)
    .min(0, BAGS_MESSAGE)
    .max(99, BAGS_MESSAGE)
    .nullable()
    .optional(),
  notes: optionalText(2000, "Keep the notes under 2,000 characters."),
});

// Unknown keys are dropped, so fields for a direction the guest didn't choose are never stored.
const requestBody = z.discriminatedUnion(
  "transferType",
  [
    sharedFields.extend({ transferType: z.literal("arrival"), ...arrivalFields }),
    sharedFields.extend({ transferType: z.literal("departure"), ...departureFields }),
    sharedFields
      .extend({ transferType: z.literal("round_trip"), ...arrivalFields, ...departureFields })
      .refine((body) => body.departureDate >= body.arrivalDate, {
        path: ["departureDate"],
        message: "The departure date must be on or after the arrival date.",
      }),
  ],
  { error: "Choose arrival, departure or round trip." },
);

const submitLimit = rateLimit({
  max: 5,
  windowMs: FIFTEEN_MINUTES,
  message: RATE_LIMIT_MESSAGE,
});

// Guest endpoints: no account. The rate limit runs before validation, so invalid spam counts.
export const guestTransportRoutes = new Hono<PublicEnv>().post(
  "/requests",
  submitLimit,
  validate("json", requestBody),
  async (c) => {
    const [created] = await db
      .insert(transportRequests)
      .values(c.req.valid("json"))
      .returning({ reference: transportRequests.reference });
    if (!created) throw new Error("Transport request insert returned no row");
    return c.json({ data: { reference: created.reference } }, 201);
  },
);
```

- [ ] **Step 6: Mount it**

In `api/src/app.ts`, add `import { guestTransportRoutes } from "./transport/guest-routes";` and, after `.route("/api/v1/admin-users", adminUserRoutes)`, add:

```ts
  .route("/api/v1/public/transport", guestTransportRoutes)
```

- [ ] **Step 7: Run the tests to see them pass**

Run: `bun run --cwd api test test/transport-requests.test.ts`
Expected: PASS, 7 tests. (Zod 4 reports a bad or missing discriminator at `path: ["transferType"]` with the union's `error` message, and a refine on a union member keeps its own path; both were checked with a probe while writing this plan.)

- [ ] **Step 8: Run all API tests, lint and typecheck**

Run: `bun run --cwd api test && bun run lint && bun run typecheck`
Expected: all pass.

- [ ] **Step 9: Commit**

```bash
git add api/src/transport api/src/app.ts api/test/helpers.ts api/test/transport-requests.test.ts
git commit -m "feat(api): accept guest transport requests on a rate-limited public endpoint"
```

---
### Task 4: Staff request list, details and decline (API for A29 and A30)

**Files:**
- Create: `api/src/transport/queries.ts`
- Create: `api/src/transport/request-routes.ts`
- Modify: `api/src/app.ts`
- Test: `api/test/transport-staff.test.ts`

**Interfaces:**
- Consumes: tables (Task 1), `todayInNassau` (Task 2), `submitRequest`, `daysFromToday` (Task 3 helpers).
- Produces in `queries.ts`:
  - `type RequestDisplayStatus = "new" | "quoted" | "expired" | "declined"`
  - `type QuoteDisplayStatus = "draft" | "sent" | "expired" | "declined"`
  - `isPastValidity(validUntil: string): boolean`
  - `displayStatusSql` (Drizzle `SQL<RequestDisplayStatus>`, needs a left join on `transportQuotes`)
  - `findRequest(id, tx?)`, `findQuote(id, tx?)`, `findQuoteWithLegs(requestId, tx?)` returning `{ quote, legs } | null`, `legsOf(quoteId, tx?)`
  - `legsFor(type: TransferType): LegDirection[]`
  - `toRequestDto(row, status)`, `toQuoteDto({ quote, legs })`, `toLegDto(leg)`, `requestDetail(id)`
- Produces routes: `GET /api/v1/transport/requests`, `GET /api/v1/transport/requests/:id`, `PATCH /api/v1/transport/requests/:id`.
- Response shapes (the web app's types come from these through the typed client):
  - List item: `{ id, reference, status: RequestDisplayStatus, transferType, guestName, guestEmail, guestPhone, arrival: { flight, date, time } | null, departure: { flight, date, time } | null, pickup, dropoff, passengers, bags, notes, timeZone, declinedAt, createdAt, version }`
  - Detail: list item plus `declinedByName: string | null` and `quote: QuoteDto | null`
  - `QuoteDto`: `{ id, requestId, status: QuoteDisplayStatus, chargeMinor, currency, validUntil, noteToGuest, sentAt, sentMethod, legs: LegDto[], version }`
  - `LegDto`: `{ direction, serviceDate, pickupTime, pickup, dropoff }`

- [ ] **Step 1: Write the failing tests**

Create `api/test/transport-staff.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportQuotes, transportRequests } from "../src/db/schema";
import { api, daysFromToday, json, makeUser, signIn, submitRequest } from "./helpers";

let staff = "";
let staffId = "";
beforeEach(async () => {
  const admin = await makeUser("admin");
  staffId = admin.id;
  staff = await signIn(admin.email, admin.password);
});

const get = (path: string) => api(path, { headers: { cookie: staff } });
const listOf = async (query = "") =>
  (await (await get(`/api/v1/transport/requests${query}`)).json()) as {
    data: { id: string; reference: string; status: string; guestName: string }[];
    meta: { total: number };
  };

// A sent quote, written straight to the database, so these tests don't depend on Task 5.
async function addSentQuote(requestId: string, validUntil: string) {
  await db.insert(transportQuotes).values({
    requestId,
    status: "sent",
    chargeMinor: 17000,
    currency: "USD",
    validUntil,
    tokenHash: crypto.randomUUID(),
    sentAt: new Date(),
    sentMethod: "link",
    createdBy: staffId,
  });
  await db
    .update(transportRequests)
    .set({ status: "quoted" })
    .where(eq(transportRequests.id, requestId));
}

test("transport request routes are for staff only", async () => {
  const id = await submitRequest();
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  for (const path of ["/api/v1/transport/requests", `/api/v1/transport/requests/${id}`]) {
    expect((await api(path)).status).toBe(401);
    expect((await api(path, { headers: { cookie } })).status).toBe(403);
  }
  const patch = { status: "declined", version: 1 };
  expect((await json("PATCH", `/api/v1/transport/requests/${id}`, patch)).status).toBe(401);
  expect((await json("PATCH", `/api/v1/transport/requests/${id}`, patch, cookie)).status).toBe(403);
});

test("the list is newest first and searches name, email and reference", async () => {
  await submitRequest({ guestName: "Mark Ellis", guestEmail: "mark@example.com" });
  await submitRequest({ guestName: "Sophie Laurent", guestEmail: "sophie@example.com" });

  const all = await listOf();
  expect(all.data.map((r) => r.guestName)).toEqual(["Sophie Laurent", "Mark Ellis"]);
  expect((await listOf("?q=mark%40")).data.map((r) => r.guestName)).toEqual(["Mark Ellis"]);
  const reference = all.data[1]?.reference ?? "";
  expect((await listOf(`?q=${reference}`)).data.map((r) => r.guestName)).toEqual(["Mark Ellis"]);
});

test("type and service-date filters use the arrival date, or the departure date", async () => {
  await submitRequest({ guestName: "Arriving", transferType: "arrival", arrivalDate: daysFromToday(3) });
  await submitRequest({
    guestName: "Leaving",
    transferType: "departure",
    departureDate: daysFromToday(20),
  });
  expect((await listOf("?type=departure")).data.map((r) => r.guestName)).toEqual(["Leaving"]);
  const soon = await listOf(`?from=${daysFromToday(1)}&to=${daysFromToday(10)}`);
  expect(soon.data.map((r) => r.guestName)).toEqual(["Arriving"]);
  const later = await listOf(`?from=${daysFromToday(15)}`);
  expect(later.data.map((r) => r.guestName)).toEqual(["Leaving"]);
});

test("a quoted request past its quote's date shows as expired and filters that way", async () => {
  const live = await submitRequest({ guestName: "Live quote" });
  const stale = await submitRequest({ guestName: "Stale quote" });
  const fresh = await submitRequest({ guestName: "No quote yet" });
  await addSentQuote(live, daysFromToday(0));
  await addSentQuote(stale, daysFromToday(-1));

  const all = await listOf();
  const statusOf = (id: string) => all.data.find((r) => r.id === id)?.status;
  expect(statusOf(live)).toBe("quoted");
  expect(statusOf(stale)).toBe("expired");
  expect(statusOf(fresh)).toBe("new");
  expect((await listOf("?status=expired")).data.map((r) => r.id)).toEqual([stale]);
  expect((await listOf("?status=quoted")).data.map((r) => r.id)).toEqual([live]);
  expect(new Set((await listOf("?status=open")).data.map((r) => r.id))).toEqual(
    new Set([live, fresh]),
  );
  const detail = (await (await get(`/api/v1/transport/requests/${stale}`)).json()).data;
  expect(detail.status).toBe("expired");
  expect(detail.quote.status).toBe("expired");
});

test("details show the trip by direction and no quote yet", async () => {
  const id = await submitRequest();
  const res = await get(`/api/v1/transport/requests/${id}`);
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(data).toMatchObject({
    status: "new",
    transferType: "round_trip",
    guestEmail: "grace.albury@example.com",
    arrival: { flight: "CB 214 from Miami", date: daysFromToday(9), time: "14:10" },
    departure: { flight: "CB 219 to Miami", date: daysFromToday(14), time: "16:40" },
    notes: "One child seat, please.",
    quote: null,
    declinedByName: null,
    version: 1,
  });
  expect((await get(`/api/v1/transport/requests/${crypto.randomUUID()}`)).status).toBe(404);
});

test("staff decline a request: its quote link stops working and the decline is audited", async () => {
  const id = await submitRequest();
  await addSentQuote(id, daysFromToday(3));
  // addSentQuote writes the status directly, so the request is still at version 1.
  const res = await json(
    "PATCH",
    `/api/v1/transport/requests/${id}`,
    { status: "declined", version: 1 },
    staff,
  );
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(data.status).toBe("declined");
  expect(data.declinedByName).toBe("Test admin");
  expect(data.quote.status).toBe("declined");
  const [quote] = await db.select().from(transportQuotes);
  expect(quote?.tokenHash).toBeNull();
  const events = await db.select().from(auditEvents);
  expect(events.map((e) => e.action)).toContain("transport_request.declined");
});

test("declining with a stale version is a 409, and declining twice is refused", async () => {
  const id = await submitRequest();
  const path = `/api/v1/transport/requests/${id}`;
  expect((await json("PATCH", path, { status: "declined", version: 9 }, staff)).status).toBe(409);
  expect((await json("PATCH", path, { status: "declined", version: 1 }, staff)).status).toBe(200);
  const again = await json("PATCH", path, { status: "declined", version: 2 }, staff);
  expect(again.status).toBe(409);
  expect((await again.json()).error.code).toBe("REQUEST_DECLINED");
});

test("only declining is allowed through PATCH", async () => {
  const id = await submitRequest();
  const res = await json(
    "PATCH",
    `/api/v1/transport/requests/${id}`,
    { status: "quoted", version: 1 },
    staff,
  );
  expect(res.status).toBe(422);
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd api test test/transport-staff.test.ts`
Expected: FAIL, the staff routes answer 404.

- [ ] **Step 3: Write the shared queries and mappers**

Create `api/src/transport/queries.ts`:

```ts
import { asc, eq, sql } from "drizzle-orm";
import { todayInNassau } from "../dates";
import { db, type Tx } from "../db/client";
import {
  type LegDirection,
  type TransferType,
  transportLegs,
  transportQuotes,
  transportRequests,
  users,
} from "../db/schema";
import { notFound } from "../http/errors";

type RequestRow = typeof transportRequests.$inferSelect;
type QuoteRow = typeof transportQuotes.$inferSelect;
type LegRow = typeof transportLegs.$inferSelect;
type Handle = Tx | typeof db;

export type RequestDisplayStatus = "new" | "quoted" | "expired" | "declined";
export type QuoteDisplayStatus = "draft" | "sent" | "expired" | "declined";

// A sent quote works until the end of its valid-until day in Nassau (spec, "Quote").
export const isPastValidity = (validUntil: string) => validUntil < todayInNassau();

// The same rule inside a query. Needs transport_quotes left-joined on the request.
export const displayStatusSql = sql<RequestDisplayStatus>`CASE WHEN ${transportRequests.status} = 'quoted' AND ${transportQuotes.validUntil} < (now() AT TIME ZONE 'America/Nassau')::date THEN 'expired' ELSE ${transportRequests.status}::text END`;

// "Expired" is never stored (spec, "Request status").
function requestDisplayStatus(request: RequestRow, quote: QuoteRow | null): RequestDisplayStatus {
  if (request.status === "quoted" && quote && isPastValidity(quote.validUntil)) return "expired";
  return request.status;
}

function quoteDisplayStatus(quote: QuoteRow): QuoteDisplayStatus {
  if (quote.status === "sent" && isPastValidity(quote.validUntil)) return "expired";
  return quote.status;
}

// The legs a request needs, in the order screens show them.
export const legsFor = (type: TransferType): LegDirection[] =>
  type === "round_trip" ? ["arrival", "departure"] : [type];

export async function findRequest(id: string, tx: Handle = db) {
  const [row] = await tx.select().from(transportRequests).where(eq(transportRequests.id, id));
  if (!row) throw notFound();
  return row;
}

export async function findQuote(id: string, tx: Handle = db) {
  const [row] = await tx.select().from(transportQuotes).where(eq(transportQuotes.id, id));
  if (!row) throw notFound();
  return row;
}

// The enum's order (arrival, departure) is the display order.
export const legsOf = (quoteId: string, tx: Handle = db) =>
  tx
    .select()
    .from(transportLegs)
    .where(eq(transportLegs.quoteId, quoteId))
    .orderBy(asc(transportLegs.direction));

export async function findQuoteWithLegs(requestId: string, tx: Handle = db) {
  const [quote] = await tx
    .select()
    .from(transportQuotes)
    .where(eq(transportQuotes.requestId, requestId));
  if (!quote) return null;
  return { quote, legs: await legsOf(quote.id, tx) };
}

// The trip details the guest gave for one direction, or null when they didn't ask for it.
function trip(flight: string | null, date: string | null, time: string | null) {
  return flight && date && time ? { flight, date, time } : null;
}

export function toRequestDto(row: RequestRow, status: RequestDisplayStatus) {
  return {
    id: row.id,
    reference: row.reference,
    status,
    transferType: row.transferType,
    guestName: row.guestName,
    guestEmail: row.guestEmail,
    guestPhone: row.guestPhone,
    arrival: trip(row.arrivalFlight, row.arrivalDate, row.arrivalTime),
    departure: trip(row.departureFlight, row.departureDate, row.departureTime),
    pickup: row.pickup,
    dropoff: row.dropoff,
    passengers: row.passengers,
    bags: row.bags,
    notes: row.notes,
    timeZone: row.timeZone,
    declinedAt: row.declinedAt,
    createdAt: row.createdAt,
    version: row.version,
  };
}

export const toLegDto = (leg: LegRow) => ({
  direction: leg.direction,
  serviceDate: leg.serviceDate,
  pickupTime: leg.pickupTime,
  pickup: leg.pickup,
  dropoff: leg.dropoff,
});

export function toQuoteDto({ quote, legs }: { quote: QuoteRow; legs: LegRow[] }) {
  return {
    id: quote.id,
    requestId: quote.requestId,
    status: quoteDisplayStatus(quote),
    chargeMinor: quote.chargeMinor,
    currency: quote.currency,
    validUntil: quote.validUntil,
    noteToGuest: quote.noteToGuest,
    sentAt: quote.sentAt,
    sentMethod: quote.sentMethod,
    legs: legs.map(toLegDto),
    version: quote.version,
  };
}

async function staffName(userId: string | null) {
  if (!userId) return null;
  const [row] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return row?.name ?? null;
}

// A30: the request, who declined it, and its quote with legs.
export async function requestDetail(id: string) {
  const request = await findRequest(id);
  const quote = await findQuoteWithLegs(id);
  return {
    ...toRequestDto(request, requestDisplayStatus(request, quote?.quote ?? null)),
    declinedByName: await staffName(request.declinedBy),
    quote: quote ? toQuoteDto(quote) : null,
  };
}
```

- [ ] **Step 4: Write the staff request router**

Create `api/src/transport/request-routes.ts`:

```ts
import { and, count, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import { transferType, transportQuotes, transportRequests } from "../db/schema";
import { AppError, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { displayStatusSql, findRequest, requestDetail, toRequestDto } from "./queries";

// The service date: the arrival, or the departure for a departure-only request.
const serviceDate = sql`COALESCE(${transportRequests.arrivalDate}, ${transportRequests.departureDate})`;

const listParams = listQuery.extend({
  // "open" means waiting on staff or the guest: new, or quoted and not expired.
  status: z.enum(["open", "new", "quoted", "expired", "declined"]).optional(),
  type: z.enum(transferType.enumValues).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});

// Stage 2 only declines through PATCH. Other changes arrive with the stages that need them.
const declineBody = z.object({
  status: z.literal("declined", { error: "Only declining a request is supported." }),
  version: z.number().int().positive(),
});

const alreadyDeclined = () =>
  new AppError(409, "REQUEST_DECLINED", "This request was already declined.");

export const transportRequestRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status, type, from, to } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(
        ilike(transportRequests.guestName, pattern),
        ilike(transportRequests.guestEmail, pattern),
        ilike(transportRequests.reference, pattern),
      );
      if (match) filters.push(match);
    }
    if (status === "open") filters.push(sql`${displayStatusSql} IN ('new', 'quoted')`);
    else if (status) filters.push(sql`${displayStatusSql} = ${status}`);
    if (type) filters.push(eq(transportRequests.transferType, type));
    if (from) filters.push(sql`${serviceDate} >= ${from}`);
    if (to) filters.push(sql`${serviceDate} <= ${to}`);
    const where = and(...filters);

    const [rows, [totalRow]] = await Promise.all([
      db
        .select({ request: transportRequests, status: displayStatusSql })
        .from(transportRequests)
        .leftJoin(transportQuotes, eq(transportQuotes.requestId, transportRequests.id))
        .where(where)
        .orderBy(desc(transportRequests.createdAt), desc(transportRequests.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db
        .select({ total: count() })
        .from(transportRequests)
        .leftJoin(transportQuotes, eq(transportQuotes.requestId, transportRequests.id))
        .where(where),
    ]);
    return c.json({
      data: rows.map((row) => toRequestDto(row.request, row.status)),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  .get("/:id", async (c) => {
    return c.json({ data: await requestDetail(parseId(c.req.param("id"))) });
  })
  .patch("/:id", validate("json", declineBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const current = await findRequest(id, tx);
      if (current.status === "declined") throw alreadyDeclined();
      const now = new Date();
      const [updated] = await tx
        .update(transportRequests)
        .set({ status: "declined", declinedAt: now, declinedBy: actor.id, version: version + 1 })
        .where(and(eq(transportRequests.id, id), eq(transportRequests.version, version)))
        .returning({ id: transportRequests.id });
      if (!updated) throw versionConflict();
      // The guest's link stops working at once (spec, "Decline").
      await tx
        .update(transportQuotes)
        .set({
          status: "declined",
          declinedAt: now,
          tokenHash: null,
          version: sql`${transportQuotes.version} + 1`,
        })
        .where(eq(transportQuotes.requestId, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_request.declined",
        entityType: "transport_request",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: await requestDetail(id) });
  });
```

- [ ] **Step 5: Mount it**

In `api/src/app.ts`, add `import { transportRequestRoutes } from "./transport/request-routes";` and, after the public transport route, add:

```ts
  .route("/api/v1/transport/requests", transportRequestRoutes)
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `bun run --cwd api test test/transport-staff.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 7: Lint, typecheck, commit**

```bash
bun run lint && bun run typecheck
git add api/src/transport api/src/app.ts api/test/transport-staff.test.ts
git commit -m "feat(api): list, show and decline transport requests for staff"
```

---

### Task 5: Staff quotes: create, edit, send, and the quote email (API for A31)

**Files:**
- Create: `api/src/transport/quote-routes.ts`
- Modify: `api/src/email/messages.ts`
- Modify: `api/src/app.ts`
- Test: `api/test/transport-quotes.test.ts`

**Interfaces:**
- Consumes: everything in `queries.ts` (Task 4), `fields.ts` (Task 3), `newToken` from `api/src/auth/tokens.ts`, `emails.queue` from `api/src/email/queue.ts`, `isUniqueViolation` from `api/src/db/errors.ts`, `env.WEB_ORIGIN`.
- Produces routes:
  - `POST /api/v1/transport/quotes` body `{ requestId, chargeMinor, currency: "USD", validUntil, noteToGuest?, legs: LegInput[] }`, answers `201 { data: QuoteDto }`
  - `PATCH /api/v1/transport/quotes/:id` body `{ chargeMinor, currency, validUntil, noteToGuest?, legs, version }`, answers `200 { data: QuoteDto }`
  - `POST /api/v1/transport/quotes/:id/send` body `{ method: "email" | "link", version }`, answers `200 { data: QuoteDto, link: string | null }`
  - `LegInput`: `{ direction, serviceDate, pickupTime, pickup, dropoff }`. Leg field errors use keys like `legs.0.pickupTime`.
- Produces `transportQuoteEmail(input: QuoteEmailInput): Email` in `messages.ts`.
- Error codes: `QUOTE_EXISTS` (409), `REQUEST_DECLINED` (409), `QUOTE_DECLINED` (409), `VERSION_CONFLICT` (409), `VALIDATION_FAILED` (422).

- [ ] **Step 1: Write the failing tests**

Create `api/test/transport-quotes.test.ts`:

```ts
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { hashToken } from "../src/auth/tokens";
import { db } from "../src/db/client";
import { auditEvents, transportQuotes, transportRequests } from "../src/db/schema";
import { emails } from "../src/email/queue";
import { daysFromToday, json, makeUser, signIn, submitRequest } from "./helpers";

// No email leaves during these tests. Spies outlive their test file, so it is put back
// at the end (decision log, 8 Dec).
const queueSpy = spyOn(emails, "queue");
afterAll(() => queueSpy.mockRestore());

let staff = "";
beforeEach(async () => {
  queueSpy.mockClear();
  queueSpy.mockResolvedValue(undefined);
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
});

const roundTripLegs = () => [
  {
    direction: "arrival",
    serviceDate: daysFromToday(9),
    pickupTime: "14:10",
    pickup: "LPIA arrivals",
    dropoff: "Westwind Villas, Cable Beach",
  },
  {
    direction: "departure",
    serviceDate: daysFromToday(14),
    pickupTime: "13:40",
    pickup: "Westwind Villas, Cable Beach",
    dropoff: "LPIA departures",
  },
];

const quoteBody = (overrides: Record<string, unknown> = {}) => ({
  chargeMinor: 17000,
  currency: "USD",
  validUntil: daysFromToday(5),
  noteToGuest: "A child car seat is included.",
  legs: roundTripLegs(),
  ...overrides,
});

async function createQuote(requestId: string, overrides: Record<string, unknown> = {}) {
  const res = await json("POST", "/api/v1/transport/quotes", { requestId, ...quoteBody(overrides) }, staff);
  expect(res.status).toBe(201);
  return (await res.json()).data as { id: string; version: number; status: string };
}

const send = (id: string, method: "email" | "link", version: number) =>
  json("POST", `/api/v1/transport/quotes/${id}/send`, { method, version }, staff);

const requestRow = async (id: string) =>
  (await db.select().from(transportRequests).where(eq(transportRequests.id, id)))[0];
const quoteRow = async (id: string) =>
  (await db.select().from(transportQuotes).where(eq(transportQuotes.id, id)))[0];

test("quote routes are for staff only", async () => {
  const requestId = await submitRequest();
  expect((await json("POST", "/api/v1/transport/quotes", { requestId, ...quoteBody() })).status).toBe(401);
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  const res = await json("POST", "/api/v1/transport/quotes", { requestId, ...quoteBody() }, cookie);
  expect(res.status).toBe(403);
});

test("staff save a draft quote; the request stays new and the guest has no link", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  expect(quote).toMatchObject({
    status: "draft",
    chargeMinor: 17000,
    currency: "USD",
    noteToGuest: "A child car seat is included.",
    sentAt: null,
    legs: [{ direction: "arrival", pickupTime: "14:10" }, { direction: "departure" }],
    version: 1,
  });
  expect((await requestRow(requestId))?.status).toBe("new");
  expect((await quoteRow(quote.id))?.tokenHash).toBeNull();
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("transport_quote.created");
});

test("quote fields are checked and nothing is stored when they are wrong", async () => {
  const requestId = await submitRequest();
  const res = await json(
    "POST",
    "/api/v1/transport/quotes",
    {
      requestId,
      ...quoteBody({
        chargeMinor: 0,
        validUntil: daysFromToday(-1),
        legs: [{ ...roundTripLegs()[0], pickupTime: "" }, roundTripLegs()[1]],
      }),
    },
    staff,
  );
  expect(res.status).toBe(422);
  const { fieldErrors } = (await res.json()).error;
  expect(fieldErrors.chargeMinor).toEqual(["Enter a charge of at least $0.01."]);
  expect(fieldErrors.validUntil).toEqual(["Pick today or a later date."]);
  expect(fieldErrors["legs.0.pickupTime"]).toEqual(["Enter the pickup time."]);
  expect(await db.select().from(transportQuotes)).toEqual([]);
});

test("the legs must match the request's transfer type", async () => {
  const requestId = await submitRequest();
  const res = await json(
    "POST",
    "/api/v1/transport/quotes",
    { requestId, ...quoteBody({ legs: [roundTripLegs()[0]] }) },
    staff,
  );
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.legs).toEqual([
    "The legs don't match this request. Reload the page and try again.",
  ]);
});

test("a request gets one quote, and a declined request gets none", async () => {
  const requestId = await submitRequest();
  await createQuote(requestId);
  const second = await json("POST", "/api/v1/transport/quotes", { requestId, ...quoteBody() }, staff);
  expect(second.status).toBe(409);
  expect((await second.json()).error.code).toBe("QUOTE_EXISTS");

  const declinedId = await submitRequest();
  await json("PATCH", `/api/v1/transport/requests/${declinedId}`, { status: "declined", version: 1 }, staff);
  const refused = await json(
    "POST",
    "/api/v1/transport/quotes",
    { requestId: declinedId, ...quoteBody() },
    staff,
  );
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.code).toBe("REQUEST_DECLINED");
});

test("sending by link returns the link once and stores only its hash", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  const res = await send(quote.id, "link", 1);
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.data).toMatchObject({ status: "sent", sentMethod: "link", version: 2 });
  const match = /\/transfer\/quote#token=([A-Za-z0-9_-]{43})$/.exec(body.link);
  expect(match).not.toBeNull();
  const token = match?.[1] ?? "";
  expect((await quoteRow(quote.id))?.tokenHash).toBe(hashToken(token));
  expect((await requestRow(requestId))?.status).toBe("quoted");
  const sent = (await db.select().from(auditEvents)).find(
    (e) => e.action === "transport_quote.sent",
  );
  expect(sent?.metadata).toEqual({ method: "link" });
});

test("sending by email queues one quote email to the guest and returns no link", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  const res = await send(quote.id, "email", 1);
  expect(res.status).toBe(200);
  expect((await res.json()).link).toBeNull();
  expect(queueSpy).toHaveBeenCalledTimes(1);
  const email = queueSpy.mock.calls[0]?.[0];
  const reference = (await requestRow(requestId))?.reference ?? "";
  expect(email?.to).toBe("grace.albury@example.com");
  expect(email?.subject).toBe(`Your Ka'Mello Escapes transfer quote, ${reference}`);
  expect(email?.text).toContain("Total: $170.00 USD");
  expect(email?.text).toContain("To accept, reply to this email.");
  expect(email?.text).toMatch(/\/transfer\/quote#token=[A-Za-z0-9_-]{43}/);
});

test("sending again replaces the link", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  const first = (await (await send(quote.id, "link", 1)).json()).link;
  const second = (await (await send(quote.id, "link", 2)).json()).link;
  expect(second).not.toBe(first);
  const token = second.split("#token=")[1];
  expect((await quoteRow(quote.id))?.tokenHash).toBe(hashToken(token));
});

test("editing a sent quote returns it to draft, cancels the link and reopens the request", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  await send(quote.id, "link", 1);
  const res = await json(
    "PATCH",
    `/api/v1/transport/quotes/${quote.id}`,
    { ...quoteBody({ chargeMinor: 19000 }), version: 2 },
    staff,
  );
  expect(res.status).toBe(200);
  expect((await res.json()).data).toMatchObject({ status: "draft", chargeMinor: 19000, sentAt: null, version: 3 });
  expect((await quoteRow(quote.id))?.tokenHash).toBeNull();
  expect((await requestRow(requestId))?.status).toBe("new");
  const actions = (await db.select().from(auditEvents)).map((e) => e.action);
  expect(actions).toContain("transport_quote.reopened");
});

test("a past valid-until date can't be sent; stale versions are 409", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  expect((await send(quote.id, "link", 7)).status).toBe(409);
  const stalePatch = await json(
    "PATCH",
    `/api/v1/transport/quotes/${quote.id}`,
    { ...quoteBody(), version: 7 },
    staff,
  );
  expect(stalePatch.status).toBe(409);

  await db
    .update(transportQuotes)
    .set({ validUntil: daysFromToday(-1) })
    .where(eq(transportQuotes.id, quote.id));
  const res = await send(quote.id, "link", 1);
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.validUntil).toEqual([
    "This date has passed. Pick today or a later date, save, then send.",
  ]);
});

test("a declined quote can't be edited or sent", async () => {
  const requestId = await submitRequest();
  const quote = await createQuote(requestId);
  await json("PATCH", `/api/v1/transport/requests/${requestId}`, { status: "declined", version: 1 }, staff);
  const edit = await json(
    "PATCH",
    `/api/v1/transport/quotes/${quote.id}`,
    { ...quoteBody(), version: 2 },
    staff,
  );
  expect((await edit.json()).error.code).toBe("QUOTE_DECLINED");
  expect((await (await send(quote.id, "link", 2)).json()).error.code).toBe("QUOTE_DECLINED");
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd api test test/transport-quotes.test.ts`
Expected: FAIL, the quote routes answer 404.

- [ ] **Step 3: Add the quote email**

Append to `api/src/email/messages.ts`:

```ts
type QuoteEmailLeg = {
  direction: "arrival" | "departure";
  serviceDate: string;
  pickupTime: string;
  pickup: string;
  dropoff: string;
};

export type QuoteEmailInput = {
  to: string;
  guestName: string;
  reference: string;
  legs: QuoteEmailLeg[];
  chargeMinor: number;
  currency: string;
  validUntil: string;
  noteToGuest: string | null;
  url: string;
};

// "Fri, Dec 18, 2026". Calendar dates have no time zone, so format them in UTC.
const formatDay = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

// "14:10" becomes "2:10 PM".
const formatClock = (time: string) =>
  new Date(`1970-01-01T${time}:00Z`).toLocaleTimeString("en-US", {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  });

// 17000 becomes "$170.00". Integer steps only, never floating point.
function formatAmount(minor: number, currency: string) {
  const dollars = Math.floor(minor / 100).toLocaleString("en-US");
  const cents = String(minor % 100).padStart(2, "0");
  return currency === "USD" ? `$${dollars}.${cents}` : `${currency} ${dollars}.${cents}`;
}

// On a round trip the departure leg is the guest's return.
const legName = (leg: QuoteEmailLeg, legCount: number) =>
  leg.direction === "arrival" ? "Arrival" : legCount === 2 ? "Return" : "Departure";

export function transportQuoteEmail(input: QuoteEmailInput): Email {
  const total = `${formatAmount(input.chargeMinor, input.currency)} ${input.currency}`;
  const validUntil = formatDay(input.validUntil);
  const legLines = input.legs.map((leg) => ({
    title: `${legName(leg, input.legs.length)}: ${formatDay(leg.serviceDate)} at ${formatClock(leg.pickupTime)}`,
    route: `From ${leg.pickup} to ${leg.dropoff}`,
  }));
  const note = input.noteToGuest ? `${input.noteToGuest}\n\n` : "";
  return {
    to: input.to,
    subject: `Your Ka'Mello Escapes transfer quote, ${input.reference}`,
    text: `Hello ${input.guestName},\n\nHere is your quote for transfer ${input.reference}.\n\n${legLines.map((l) => `${l.title}\n${l.route}`).join("\n\n")}\n\nTotal: ${total}\nValid until ${validUntil} (Nassau time).\n\n${note}See your quote, or decline it, here:\n${input.url}\n\nTo accept, reply to this email.`,
    html: `<p>Hello ${escapeHtml(input.guestName)},</p><p>Here is your quote for transfer ${escapeHtml(input.reference)}.</p>${legLines.map((l) => `<p><strong>${escapeHtml(l.title)}</strong><br>${escapeHtml(l.route)}</p>`).join("")}<p><strong>Total: ${escapeHtml(total)}</strong><br>Valid until ${escapeHtml(validUntil)} (Nassau time).</p>${input.noteToGuest ? `<p>${escapeHtml(input.noteToGuest)}</p>` : ""}<p><a href="${escapeHtml(input.url)}">See your quote</a></p><p>To accept, reply to this email.</p>`,
  };
}
```

- [ ] **Step 4: Write the quote router**

Create `api/src/transport/quote-routes.ts`:

```ts
import { and, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { newToken } from "../auth/tokens";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import {
  legDirection,
  MAX_QUOTE_MINOR,
  quoteSendMethod,
  type TransferType,
  transportLegs,
  transportQuotes,
  transportRequests,
} from "../db/schema";
import { transportQuoteEmail } from "../email/messages";
import { emails } from "../email/queue";
import { env } from "../env";
import { AppError, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { localTime, optionalText, requiredText, upcomingDate } from "./fields";
import {
  findQuote,
  findQuoteWithLegs,
  findRequest,
  isPastValidity,
  legsFor,
  toQuoteDto,
} from "./queries";

const legBody = z.object({
  direction: z.enum(legDirection.enumValues),
  serviceDate: upcomingDate("Pick the date."),
  pickupTime: localTime("Enter the pickup time."),
  pickup: requiredText(300, "Enter the pickup place.", "Keep the pickup under 300 characters."),
  dropoff: requiredText(
    300,
    "Enter the drop-off place.",
    "Keep the drop-off under 300 characters.",
  ),
});

const quoteFields = z.object({
  chargeMinor: z
    .number({ error: "Enter the client charge." })
    .int("Enter the charge in dollars and cents.")
    .min(1, "Enter a charge of at least $0.01.")
    .max(MAX_QUOTE_MINOR, "Keep the charge at $100,000.00 or less."),
  currency: z.literal("USD", { error: "Quotes are in USD." }),
  validUntil: upcomingDate("Pick the date the quote is valid until."),
  noteToGuest: optionalText(2000, "Keep the note under 2,000 characters."),
  legs: z.array(legBody).min(1).max(2),
});

const createBody = quoteFields.extend({ requestId: z.uuid("Choose a request.") });
const patchBody = quoteFields.extend({ version: z.number().int().positive() });
const sendBody = z.object({
  method: z.enum(quoteSendMethod.enumValues, { error: "Choose email or copy link." }),
  version: z.number().int().positive(),
});

type LegInput = z.infer<typeof legBody>;

const legsMismatch = () =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
    legs: ["The legs don't match this request. Reload the page and try again."],
  });
const quoteExists = () =>
  new AppError(409, "QUOTE_EXISTS", "This request already has a quote. Reload to edit it.");
const requestDeclined = () =>
  new AppError(409, "REQUEST_DECLINED", "This request was declined, so it can't be quoted.");
const quoteDeclined = () =>
  new AppError(409, "QUOTE_DECLINED", "This quote was declined, so it can't be changed or sent.");
const validityPassed = () =>
  new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
    validUntil: ["This date has passed. Pick today or a later date, save, then send."],
  });

// The legs must be exactly the ones the request asked for, in display order.
function requireMatchingLegs(type: TransferType, legs: LegInput[]) {
  const given = legs.map((leg) => leg.direction).join(",");
  if (given !== legsFor(type).join(",")) throw legsMismatch();
}

// A request's directions never change, so each save updates the same one or two rows.
async function saveLegs(tx: Tx, quoteId: string, legs: LegInput[]) {
  await tx
    .insert(transportLegs)
    .values(legs.map((leg) => ({ ...leg, quoteId })))
    .onConflictDoUpdate({
      target: [transportLegs.quoteId, transportLegs.direction],
      set: {
        serviceDate: sql.raw("excluded.service_date"),
        pickupTime: sql.raw("excluded.pickup_time"),
        pickup: sql.raw("excluded.pickup"),
        dropoff: sql.raw("excluded.dropoff"),
        updatedAt: new Date(),
        version: sql`${transportLegs.version} + 1`,
      },
    });
}

async function quoteDto(requestId: string) {
  const quote = await findQuoteWithLegs(requestId);
  if (!quote) throw new Error(`Quote for request ${requestId} disappeared`);
  return toQuoteDto(quote);
}

export const transportQuoteRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/", validate("json", createBody), async (c) => {
    const { requestId, legs, ...fields } = c.req.valid("json");
    const actor = c.get("user");
    try {
      await db.transaction(async (tx) => {
        const request = await findRequest(requestId, tx);
        if (request.status === "declined") throw requestDeclined();
        if (await findQuoteWithLegs(requestId, tx)) throw quoteExists();
        requireMatchingLegs(request.transferType, legs);
        const [created] = await tx
          .insert(transportQuotes)
          .values({ ...fields, requestId, createdBy: actor.id })
          .returning({ id: transportQuotes.id });
        if (!created) throw new Error("Transport quote insert returned no row");
        await saveLegs(tx, created.id, legs);
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "transport_quote.created",
          entityType: "transport_quote",
          entityId: created.id,
          requestId: c.get("requestId"),
        });
      });
    } catch (err) {
      // Two staff saving the first quote at the same moment: the unique key lets one win.
      if (isUniqueViolation(err)) throw quoteExists();
      throw err;
    }
    return c.json({ data: await quoteDto(requestId) }, 201);
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, legs, ...fields } = c.req.valid("json");
    const actor = c.get("user");
    const requestId = await db.transaction(async (tx) => {
      const quote = await findQuote(id, tx);
      if (quote.status === "declined") throw quoteDeclined();
      const request = await findRequest(quote.requestId, tx);
      requireMatchingLegs(request.transferType, legs);
      const wasSent = quote.status === "sent";
      // Any edit returns the quote to draft and cancels the guest's link, so the guest never
      // sees a price that differs from the one staff now have (spec, "Quote").
      const [updated] = await tx
        .update(transportQuotes)
        .set({
          ...fields,
          status: "draft",
          tokenHash: null,
          sentAt: null,
          sentMethod: null,
          version: version + 1,
        })
        .where(and(eq(transportQuotes.id, id), eq(transportQuotes.version, version)))
        .returning({ id: transportQuotes.id });
      if (!updated) throw versionConflict();
      await saveLegs(tx, id, legs);
      if (wasSent) {
        // The guest has no working link now, so the request is waiting on a quote again.
        await tx
          .update(transportRequests)
          .set({ status: "new", version: sql`${transportRequests.version} + 1` })
          .where(eq(transportRequests.id, request.id));
      }
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: wasSent ? "transport_quote.reopened" : "transport_quote.updated",
        entityType: "transport_quote",
        entityId: id,
        requestId: c.get("requestId"),
      });
      return request.id;
    });
    return c.json({ data: await quoteDto(requestId) });
  })
  .post("/:id/send", validate("json", sendBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { method, version } = c.req.valid("json");
    const actor = c.get("user");
    const { request, token } = await db.transaction(async (tx) => {
      const quote = await findQuote(id, tx);
      if (quote.status === "declined") throw quoteDeclined();
      if (isPastValidity(quote.validUntil)) throw validityPassed();
      const found = await findRequest(quote.requestId, tx);
      // Every send makes a new link, which cancels any earlier one.
      const link = newToken();
      const [updated] = await tx
        .update(transportQuotes)
        .set({
          status: "sent",
          tokenHash: link.hash,
          sentAt: new Date(),
          sentMethod: method,
          version: version + 1,
        })
        .where(and(eq(transportQuotes.id, id), eq(transportQuotes.version, version)))
        .returning({ id: transportQuotes.id });
      if (!updated) throw versionConflict();
      await tx
        .update(transportRequests)
        .set({ status: "quoted", version: sql`${transportRequests.version} + 1` })
        .where(eq(transportRequests.id, found.id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "transport_quote.sent",
        entityType: "transport_quote",
        entityId: id,
        metadata: { method },
        requestId: c.get("requestId"),
      });
      return { request: found, token: link.token };
    });

    const url = `${env.WEB_ORIGIN}/transfer/quote#token=${token}`;
    const data = await quoteDto(request.id);
    if (method === "email") {
      await emails.queue(
        transportQuoteEmail({
          to: request.guestEmail,
          guestName: request.guestName,
          reference: request.reference,
          legs: data.legs,
          chargeMinor: data.chargeMinor,
          currency: data.currency,
          validUntil: data.validUntil,
          noteToGuest: data.noteToGuest,
          url,
        }),
      );
    }
    // The link is shown once so staff can paste it into WhatsApp. It is never stored.
    return c.json({ data, link: method === "link" ? url : null });
  });
```

- [ ] **Step 5: Mount it**

In `api/src/app.ts`, add `import { transportQuoteRoutes } from "./transport/quote-routes";` and, after the transport requests route, add:

```ts
  .route("/api/v1/transport/quotes", transportQuoteRoutes)
```

- [ ] **Step 6: Run the tests to see them pass**

Run: `bun run --cwd api test test/transport-quotes.test.ts`
Expected: PASS, 11 tests.

- [ ] **Step 7: Run all API tests, lint and typecheck, then commit**

```bash
bun run --cwd api test && bun run lint && bun run typecheck
git add api/src/transport api/src/email/messages.ts api/src/app.ts api/test/transport-quotes.test.ts
git commit -m "feat(api): create, edit and send transport quotes by email or link"
```

---

### Task 6: C23 guest quote endpoints

**Files:**
- Modify: `api/src/transport/guest-routes.ts`
- Test: `api/test/transport-guest-quote.test.ts`

**Interfaces:**
- Consumes: `legsOf`, `toLegDto`, `isPastValidity` (Task 4), `hashToken`, `rateLimit`.
- Produces:
  - `GET /api/v1/public/transport/quotes/:token` answering `200 { data: GuestQuote }`, where `GuestQuote` is `{ reference, guestName, transferType, passengers, bags, legs: LegDto[], chargeMinor, currency, validUntil, noteToGuest, status: "sent" | "expired" | "declined" }`
  - `POST /api/v1/public/transport/quotes/:token/decline` answering `204`
  - Errors: `404 LINK_INVALID` "This link isn't valid. It may have been replaced by a newer quote."; `409 QUOTE_CLOSED` "This quote can no longer be declined."; `429 RATE_LIMITED`.

- [ ] **Step 1: Write the failing tests**

Create `api/test/transport-guest-quote.test.ts`:

```ts
import { beforeEach, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, transportQuotes, transportRequests } from "../src/db/schema";
import { api, daysFromToday, json, makeUser, signIn, submitRequest } from "./helpers";

let staff = "";
beforeEach(async () => {
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
});

// A request with a sent quote. Returns the guest's token and the ids.
async function sentQuote() {
  const requestId = await submitRequest({ transferType: "arrival" });
  const created = await json(
    "POST",
    "/api/v1/transport/quotes",
    {
      requestId,
      chargeMinor: 9500,
      currency: "USD",
      validUntil: daysFromToday(3),
      noteToGuest: "Your driver meets you at arrivals.",
      legs: [
        {
          direction: "arrival",
          serviceDate: daysFromToday(9),
          pickupTime: "14:10",
          pickup: "LPIA arrivals",
          dropoff: "Westwind Villas",
        },
      ],
    },
    staff,
  );
  const quote = (await created.json()).data;
  const sent = await json(
    "POST",
    `/api/v1/transport/quotes/${quote.id}/send`,
    { method: "link", version: 1 },
    staff,
  );
  const token = ((await sent.json()).link as string).split("#token=")[1] ?? "";
  return { requestId, quoteId: quote.id as string, token };
}

const view = (token: string, headers: Record<string, string> = {}) =>
  api(`/api/v1/public/transport/quotes/${token}`, { headers });
const decline = (token: string) =>
  json("POST", `/api/v1/public/transport/quotes/${token}/decline`, {});

test("the guest sees only client-safe fields", async () => {
  const { token } = await sentQuote();
  const res = await view(token);
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(Object.keys(data).sort()).toEqual(
    [
      "bags",
      "chargeMinor",
      "currency",
      "guestName",
      "legs",
      "noteToGuest",
      "passengers",
      "reference",
      "status",
      "transferType",
      "validUntil",
    ].sort(),
  );
  expect(data).toMatchObject({
    status: "sent",
    chargeMinor: 9500,
    currency: "USD",
    transferType: "arrival",
    legs: [{ direction: "arrival", pickupTime: "14:10", pickup: "LPIA arrivals" }],
  });
});

test("a quote valid until today still works; one valid until yesterday is expired", async () => {
  const { token, quoteId } = await sentQuote();
  await db
    .update(transportQuotes)
    .set({ validUntil: daysFromToday(0) })
    .where(eq(transportQuotes.id, quoteId));
  expect((await (await view(token)).json()).data.status).toBe("sent");
  await db
    .update(transportQuotes)
    .set({ validUntil: daysFromToday(-1) })
    .where(eq(transportQuotes.id, quoteId));
  expect((await (await view(token)).json()).data.status).toBe("expired");
  const refused = await decline(token);
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.code).toBe("QUOTE_CLOSED");
});

test("malformed, unknown and replaced links all answer the same 404", async () => {
  const { token, quoteId } = await sentQuote();
  for (const bad of ["short", "x".repeat(43)]) {
    const res = await view(bad);
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatchObject({
      code: "LINK_INVALID",
      message: "This link isn't valid. It may have been replaced by a newer quote.",
    });
  }
  // Staff send again: the first link stops working.
  await json("POST", `/api/v1/transport/quotes/${quoteId}/send`, { method: "link", version: 2 }, staff);
  expect((await view(token)).status).toBe(404);
});

test("staff declining the request cancels the guest's link", async () => {
  const { token, requestId } = await sentQuote();
  await json("PATCH", `/api/v1/transport/requests/${requestId}`, { status: "declined", version: 2 }, staff);
  expect((await view(token)).status).toBe(404);
});

test("the guest declines: quote and request are declined and the link shows that", async () => {
  const { token, requestId } = await sentQuote();
  expect((await decline(token)).status).toBe(204);
  const [request] = await db
    .select()
    .from(transportRequests)
    .where(eq(transportRequests.id, requestId));
  expect(request).toMatchObject({ status: "declined", declinedBy: null });
  expect(request?.declinedAt).not.toBeNull();
  expect((await (await view(token)).json()).data.status).toBe("declined");
  const event = (await db.select().from(auditEvents)).find(
    (e) => e.action === "transport_quote.declined_by_guest",
  );
  expect(event).toMatchObject({ actorUserId: null, metadata: { by: "guest" } });
  expect((await decline(token)).status).toBe(409);
});

test("the 31st quote request from one address in 15 minutes is refused", async () => {
  const { token } = await sentQuote();
  const headers = { "x-forwarded-for": "198.51.100.77" };
  for (let i = 0; i < 30; i += 1) expect((await view(token, headers)).status).toBe(200);
  expect((await view(token, headers)).status).toBe(429);
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd api test test/transport-guest-quote.test.ts`
Expected: FAIL, the quote view answers 404 `NOT_FOUND` (route missing) where the tests expect data.

- [ ] **Step 3: Add the guest quote endpoints**

In `api/src/transport/guest-routes.ts`:

Add imports:

```ts
import { and, eq, sql } from "drizzle-orm";
import { writeAudit } from "../audit";
import { hashToken } from "../auth/tokens";
import { transportQuotes, transportRequests } from "../db/schema";
import { AppError } from "../http/errors";
import { isPastValidity, legsOf, toLegDto } from "./queries";
```

(`transportRequests` is already imported; merge it into one import line.)

Add after `submitLimit`:

```ts
const quoteLimit = rateLimit({ max: 30, windowMs: FIFTEEN_MINUTES, message: RATE_LIMIT_MESSAGE });

// newToken() makes 32 random bytes in base64url: always 43 characters.
const TOKEN_FORMAT = /^[A-Za-z0-9_-]{43}$/;

// Malformed, unknown and cancelled links get the same answer, so a link reveals nothing.
const linkInvalid = () =>
  new AppError(404, "LINK_INVALID", "This link isn't valid. It may have been replaced by a newer quote.");
const quoteClosed = () =>
  new AppError(409, "QUOTE_CLOSED", "This quote can no longer be declined.");

async function findByToken(token: string) {
  if (!TOKEN_FORMAT.test(token)) throw linkInvalid();
  const [row] = await db
    .select({ quote: transportQuotes, request: transportRequests })
    .from(transportQuotes)
    .innerJoin(transportRequests, eq(transportRequests.id, transportQuotes.requestId))
    .where(eq(transportQuotes.tokenHash, hashToken(token)));
  if (!row) throw linkInvalid();
  return row;
}

type QuoteRow = typeof transportQuotes.$inferSelect;

function guestStatus(quote: QuoteRow) {
  if (quote.status === "declined") return "declined" as const;
  return isPastValidity(quote.validUntil) ? ("expired" as const) : ("sent" as const);
}
```

Replace the router's `.post("/requests", ...)` chain ending with these two routes chained after it:

```ts
  // C23. Client-safe: no costs, staff names or notes (AGENTS.md "Clients must never see ...").
  .get("/quotes/:token", quoteLimit, async (c) => {
    const { quote, request } = await findByToken(c.req.param("token"));
    const legs = await legsOf(quote.id);
    return c.json({
      data: {
        reference: request.reference,
        guestName: request.guestName,
        transferType: request.transferType,
        passengers: request.passengers,
        bags: request.bags,
        legs: legs.map(toLegDto),
        chargeMinor: quote.chargeMinor,
        currency: quote.currency,
        validUntil: quote.validUntil,
        noteToGuest: quote.noteToGuest,
        status: guestStatus(quote),
      },
    });
  })
  .post("/quotes/:token/decline", quoteLimit, async (c) => {
    const { quote, request } = await findByToken(c.req.param("token"));
    if (guestStatus(quote) !== "sent") throw quoteClosed();
    await db.transaction(async (tx) => {
      const now = new Date();
      // Only a quote that is still sent can be declined; a second click finds nothing to update.
      const [updated] = await tx
        .update(transportQuotes)
        .set({ status: "declined", declinedAt: now, version: sql`${transportQuotes.version} + 1` })
        .where(and(eq(transportQuotes.id, quote.id), eq(transportQuotes.status, "sent")))
        .returning({ id: transportQuotes.id });
      if (!updated) throw quoteClosed();
      // The link keeps working so the guest sees "You declined this quote".
      await tx
        .update(transportRequests)
        .set({
          status: "declined",
          declinedAt: now,
          declinedBy: null,
          version: sql`${transportRequests.version} + 1`,
        })
        .where(eq(transportRequests.id, request.id));
      await writeAudit(tx, {
        actorUserId: null,
        action: "transport_quote.declined_by_guest",
        entityType: "transport_quote",
        entityId: quote.id,
        metadata: { by: "guest" },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

So the router reads: `export const guestTransportRoutes = new Hono<PublicEnv>().post("/requests", ...).get("/quotes/:token", ...).post("/quotes/:token/decline", ...);`

- [ ] **Step 4: Run the tests to see them pass**

Run: `bun run --cwd api test test/transport-guest-quote.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 5: Run all API tests, lint and typecheck, then commit**

```bash
bun run --cwd api test && bun run lint && bun run typecheck
git add api/src/transport/guest-routes.ts api/test/transport-guest-quote.test.ts
git commit -m "feat(api): let guests view and decline a quote from its private link"
```

---
### Task 7: C22 guest request page

**Files:**
- Modify: `web/src/lib/format.ts`
- Modify: `web/src/components/radio-choices.tsx`
- Create: `web/src/features/transport/queries.ts`
- Create: `web/src/features/transport/labels.tsx`
- Create: `web/src/features/transport/guest-layout.tsx`
- Create: `web/src/routes/transfer/index.tsx`
- Test: `web/test/transfer-request.test.tsx`

**Interfaces:**
- Consumes: `POST /api/v1/public/transport/requests` (Task 3) through `client.public.transport.requests.$post`.
- Produces:
  - `format.ts`: `todayInNassau(): string`, `formatTime(time: string): string` ("14:10" to "2:10 PM").
  - `RadioChoices` gains an optional `onChange?: (value: Value) => void`.
  - `queries.ts`: types `TransportRequestList`, `TransportRequestListItem`, `TransferType`.
  - `labels.tsx`: `transferTypes`, `transferTypeLabel`.
  - `GuestLayout({ label, children })`: the header and main area for every public transfer page.

- [ ] **Step 1: Write the failing tests**

Create `web/test/transfer-request.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { apiError, fakeApi, json, pickDate, renderApp } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const nextYear = new Date().getFullYear() + 1;
const SUBMIT = "POST /api/v1/public/transport/requests";

async function openForm() {
  renderApp("/transfer");
  await screen.findByRole("heading", { name: "Book an airport transfer" });
}

test("the form shows the fields for the chosen transfer type and asks for nothing", async () => {
  api = fakeApi({});
  await openForm();
  expect(screen.getByLabelText("Arrival flight")).toBeDefined();
  expect(screen.queryByLabelText("Return flight")).toBeNull();
  fireEvent.click(screen.getByLabelText("Round trip"));
  expect(screen.getByLabelText("Return flight")).toBeDefined();
  expect(screen.getByLabelText("Arrival flight")).toBeDefined();
  fireEvent.click(screen.getByLabelText("Departure"));
  expect(screen.queryByLabelText("Arrival flight")).toBeNull();
  expect(screen.getByLabelText("Departure flight")).toBeDefined();
  expect(screen.getByText("No payment now. We email you a quote. You pay only if you accept it.")).toBeDefined();
  expect(api.requests).toEqual([]);
});

test("sending a round trip posts its fields and shows the reference", async () => {
  api = fakeApi({ [SUBMIT]: () => json({ data: { reference: "TR-1001" } }, 201) });
  await openForm();
  fireEvent.click(screen.getByLabelText("Round trip"));
  fill("Full name", "Grace Albury");
  fill("Email", "grace@example.com");
  fill("Arrival flight", "CB 214 from Miami");
  await pickDate("Arrival date", `${nextYear}-03-14`);
  fill("Landing time", "14:10");
  fill("Return flight", "CB 219 to Miami");
  await pickDate("Return date", `${nextYear}-03-19`);
  fill("Departure time", "16:40");
  fill("Pickup", "LPIA");
  fill("Drop-off", "Westwind Villas");
  fill("Passengers", "4");
  fill("Bags", "6");
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));

  const heading = await screen.findByRole("heading", { name: "Request sent" });
  expect(document.activeElement).toBe(heading);
  expect(screen.getByText("TR-1001")).toBeDefined();
  expect(screen.getByText("grace@example.com")).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    transferType: "round_trip",
    guestName: "Grace Albury",
    guestEmail: "grace@example.com",
    guestPhone: "",
    pickup: "LPIA",
    dropoff: "Westwind Villas",
    passengers: 4,
    bags: 6,
    notes: "",
    arrivalFlight: "CB 214 from Miami",
    arrivalDate: `${nextYear}-03-14`,
    arrivalTime: "14:10",
    departureFlight: "CB 219 to Miami",
    departureDate: `${nextYear}-03-19`,
    departureTime: "16:40",
  });
});

test("field errors show under their fields and everything typed stays", async () => {
  api = fakeApi({
    [SUBMIT]: () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        arrivalFlight: ["Enter the arrival flight, like CB 214 from Miami."],
      }),
  });
  await openForm();
  fill("Full name", "Grace Albury");
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  expect(await screen.findByText("Enter the arrival flight, like CB 214 from Miami.")).toBeDefined();
  expect((screen.getByLabelText("Full name") as HTMLInputElement).value).toBe("Grace Albury");
  expect(document.activeElement).toBe(screen.getByLabelText("Arrival flight"));
});

test("too many requests says when to try again", async () => {
  api = fakeApi({
    [SUBMIT]: () =>
      apiError(429, "RATE_LIMITED", "Too many requests from this connection. Try again in 15 minutes."),
  });
  await openForm();
  fireEvent.click(screen.getByRole("button", { name: "Send request" }));
  expect(
    await screen.findByText("Too many requests from this connection. Try again in 15 minutes."),
  ).toBeDefined();
});

test("a double click sends one request", async () => {
  let finish: (response: Response) => void = () => {};
  api = fakeApi({ [SUBMIT]: () => new Promise<Response>((resolve) => { finish = resolve; }) });
  await openForm();
  const button = screen.getByRole("button", { name: "Send request" });
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(api?.requests.filter((r) => r.method === "POST").length).toBe(1));
  expect((await screen.findByRole("button", { name: /Sending…/ })).hasAttribute("disabled")).toBe(
    true,
  );
  finish(json({ data: { reference: "TR-1002" } }, 201));
  expect(await screen.findByText("TR-1002")).toBeDefined();
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd web test test/transfer-request.test.tsx`
Expected: FAIL, "Page not found" instead of the form heading.

- [ ] **Step 3: Add the date and time helpers**

Append to `web/src/lib/format.ts`:

```ts
// Today's date in Nassau, like "2026-12-09". en-CA formats dates as YYYY-MM-DD.
const nassauDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE });
export const todayInNassau = () => nassauDate.format(new Date());

// "14:10" becomes "2:10 PM". Local times have no zone, so format them in UTC.
const timeFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  hour: "numeric",
  minute: "2-digit",
});
export const formatTime = (time: string) => timeFormat.format(new Date(`1970-01-01T${time}:00Z`));
```

- [ ] **Step 4: Let RadioChoices report changes**

In `web/src/components/radio-choices.tsx`, add `onChange?: (value: Value) => void;` to `RadioChoicesProps` (after `defaultValue`), take `onChange` in the function's parameters, and add this prop to the `<input type="radio">`:

```tsx
              onChange={onChange ? () => onChange(option.value) : undefined}
```

- [ ] **Step 5: Add the transport types, labels and guest layout**

Create `web/src/features/transport/queries.ts`:

```ts
import type { InferResponseType } from "hono/client";
import type { client } from "@/lib/api";

export type TransportRequestList = InferResponseType<typeof client.transport.requests.$get>;
export type TransportRequestListItem = TransportRequestList["data"][number];
export type TransferType = TransportRequestListItem["transferType"];
```

Create `web/src/features/transport/labels.tsx`:

```tsx
import type { TransferType } from "./queries";

export const transferTypes = [
  "arrival",
  "departure",
  "round_trip",
] as const satisfies readonly TransferType[];

export const transferTypeLabel: Record<TransferType, string> = {
  arrival: "Arrival",
  departure: "Departure",
  round_trip: "Round trip",
};
```

Create `web/src/features/transport/guest-layout.tsx`:

```tsx
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand";

// C22 and C23: public pages for guests, who have no account. The brand and what the page is for.
export function GuestLayout({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-h-svh">
      <header className="border-b bg-card">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 md:px-8">
          <span className="flex items-center gap-3 font-semibold">
            <BrandMark />
            Ka'Mello Escapes
          </span>
          <span className="text-sm text-muted-foreground">{label}</span>
        </div>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 md:px-8">{children}</main>
    </div>
  );
}
```

- [ ] **Step 6: Write the C22 page**

Create `web/src/routes/transfer/index.tsx`:

```tsx
import { useMutation } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { InfoIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { GuestLayout } from "@/features/transport/guest-layout";
import { transferTypeLabel, transferTypes } from "@/features/transport/labels";
import type { TransferType } from "@/features/transport/queries";
import { client, fieldError, readJson } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { todayInNassau } from "@/lib/format";

// C22 Guest transport request. Public: no account and no payment.
export const Route = createFileRoute("/transfer/")({ component: TransferRequestPage });

const typeOptions = transferTypes.map((value) => ({ value, label: transferTypeLabel[value] }));

// A blank bags field means the guest didn't say. A blank passengers field reads as 0, which the
// API answers with its "from 1 to 99" message.
const toBags = (text: string) => (text.trim() === "" ? null : Number(text));

// Only the chosen direction's fields are sent; the others are not on the page.
function readRequest(form: FormData, transferType: TransferType) {
  const shared = {
    guestName: readText(form, "guestName"),
    guestEmail: readText(form, "guestEmail"),
    guestPhone: readText(form, "guestPhone"),
    pickup: readText(form, "pickup"),
    dropoff: readText(form, "dropoff"),
    passengers: Number(readText(form, "passengers")),
    bags: toBags(readText(form, "bags")),
    notes: readText(form, "notes"),
  };
  const arrival = {
    arrivalFlight: readText(form, "arrivalFlight"),
    arrivalDate: readText(form, "arrivalDate"),
    arrivalTime: readText(form, "arrivalTime"),
  };
  const departure = {
    departureFlight: readText(form, "departureFlight"),
    departureDate: readText(form, "departureDate"),
    departureTime: readText(form, "departureTime"),
  };
  if (transferType === "arrival") return { ...shared, transferType, ...arrival };
  if (transferType === "departure") return { ...shared, transferType, ...departure };
  return { ...shared, transferType, ...arrival, ...departure };
}

function TransferRequestPage() {
  const formRef = useRef<HTMLFormElement>(null);
  const [transferType, setTransferType] = useState<TransferType>("arrival");
  const mutation = useMutation({
    mutationFn: async (form: FormData) =>
      (
        await readJson(
          client.public.transport.requests.$post({ json: readRequest(form, transferType) }),
        )
      ).data,
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const error = (name: string) => fieldError(mutation.error, name);
  const today = todayInNassau();
  const needsArrival = transferType !== "departure";
  const needsDeparture = transferType !== "arrival";
  // On a round trip the departure is the guest's return.
  const departureName = transferType === "round_trip" ? "Return" : "Departure";

  if (mutation.isSuccess) {
    return (
      <GuestLayout label="Airport transfers">
        <RequestSent
          reference={mutation.data.reference}
          email={readText(mutation.variables, "guestEmail").trim()}
        />
      </GuestLayout>
    );
  }

  return (
    <GuestLayout label="Airport transfers">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">
          Book an airport transfer
        </h1>
        <p className="text-base text-muted-foreground">
          Private car between Nassau's airport and your hotel, villa or cruise port.
        </p>
      </div>
      <form
        ref={formRef}
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
        }}
      >
        <FormAlert error={mutation.error} />
        <Card>
          <CardHeader>
            <CardTitle>Your details</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(error("guestName"))}>
              <FieldLabel htmlFor="guest-name">Full name</FieldLabel>
              <Input
                id="guest-name"
                name="guestName"
                autoComplete="name"
                maxLength={200}
                aria-invalid={Boolean(error("guestName"))}
              />
              <FieldError>{error("guestName")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("guestEmail"))}>
              <FieldLabel htmlFor="guest-email">Email</FieldLabel>
              <Input
                id="guest-email"
                name="guestEmail"
                type="email"
                autoComplete="email"
                aria-invalid={Boolean(error("guestEmail"))}
              />
              <FieldError>{error("guestEmail")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("guestPhone"))}>
              <FieldLabel htmlFor="guest-phone">Phone or WhatsApp</FieldLabel>
              <Input
                id="guest-phone"
                name="guestPhone"
                type="tel"
                autoComplete="tel"
                maxLength={40}
                aria-invalid={Boolean(error("guestPhone"))}
              />
              {error("guestPhone") ? (
                <FieldError>{error("guestPhone")}</FieldError>
              ) : (
                <FieldDescription>Include the country code</FieldDescription>
              )}
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your trip</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <RadioChoices
              legend="Transfer"
              name="transferType"
              options={typeOptions}
              defaultValue="arrival"
              onChange={setTransferType}
              error={error("transferType")}
            />
            {needsArrival && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field data-invalid={Boolean(error("arrivalFlight"))} className="sm:col-span-2">
                  <FieldLabel htmlFor="arrival-flight">Arrival flight</FieldLabel>
                  <Input
                    id="arrival-flight"
                    name="arrivalFlight"
                    maxLength={100}
                    placeholder="e.g. CB 214 from Miami"
                    aria-invalid={Boolean(error("arrivalFlight"))}
                  />
                  <FieldError>{error("arrivalFlight")}</FieldError>
                </Field>
                <Field data-invalid={Boolean(error("arrivalDate"))}>
                  <FieldLabel htmlFor="arrival-date">Arrival date</FieldLabel>
                  <DatePicker
                    id="arrival-date"
                    name="arrivalDate"
                    min={today}
                    aria-invalid={Boolean(error("arrivalDate"))}
                  />
                  <FieldError>{error("arrivalDate")}</FieldError>
                </Field>
                <Field data-invalid={Boolean(error("arrivalTime"))}>
                  <FieldLabel htmlFor="arrival-time">Landing time</FieldLabel>
                  <Input
                    id="arrival-time"
                    name="arrivalTime"
                    type="time"
                    aria-invalid={Boolean(error("arrivalTime"))}
                  />
                  {error("arrivalTime") ? (
                    <FieldError>{error("arrivalTime")}</FieldError>
                  ) : (
                    <FieldDescription>Nassau time</FieldDescription>
                  )}
                </Field>
              </div>
            )}
            {needsDeparture && (
              <div className="grid gap-5 sm:grid-cols-2">
                <Field data-invalid={Boolean(error("departureFlight"))} className="sm:col-span-2">
                  <FieldLabel htmlFor="departure-flight">{departureName} flight</FieldLabel>
                  <Input
                    id="departure-flight"
                    name="departureFlight"
                    maxLength={100}
                    placeholder="e.g. CB 219 to Miami"
                    aria-invalid={Boolean(error("departureFlight"))}
                  />
                  <FieldError>{error("departureFlight")}</FieldError>
                </Field>
                <Field data-invalid={Boolean(error("departureDate"))}>
                  <FieldLabel htmlFor="departure-date">{departureName} date</FieldLabel>
                  <DatePicker
                    id="departure-date"
                    name="departureDate"
                    min={today}
                    aria-invalid={Boolean(error("departureDate"))}
                  />
                  <FieldError>{error("departureDate")}</FieldError>
                </Field>
                <Field data-invalid={Boolean(error("departureTime"))}>
                  <FieldLabel htmlFor="departure-time">Departure time</FieldLabel>
                  <Input
                    id="departure-time"
                    name="departureTime"
                    type="time"
                    aria-invalid={Boolean(error("departureTime"))}
                  />
                  {error("departureTime") ? (
                    <FieldError>{error("departureTime")}</FieldError>
                  ) : (
                    <FieldDescription>We pick you up about 3 hours before</FieldDescription>
                  )}
                </Field>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Where and who</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <Field data-invalid={Boolean(error("pickup"))}>
              <FieldLabel htmlFor="pickup">Pickup</FieldLabel>
              <Input
                id="pickup"
                name="pickup"
                maxLength={300}
                aria-invalid={Boolean(error("pickup"))}
              />
              <FieldError>{error("pickup")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("dropoff"))}>
              <FieldLabel htmlFor="dropoff">Drop-off</FieldLabel>
              <Input
                id="dropoff"
                name="dropoff"
                maxLength={300}
                aria-invalid={Boolean(error("dropoff"))}
              />
              <FieldError>{error("dropoff")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("passengers"))}>
              <FieldLabel htmlFor="passengers">Passengers</FieldLabel>
              <Input
                id="passengers"
                name="passengers"
                type="number"
                inputMode="numeric"
                min={1}
                max={99}
                aria-invalid={Boolean(error("passengers"))}
              />
              <FieldError>{error("passengers")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("bags"))}>
              <FieldLabel htmlFor="bags">Bags</FieldLabel>
              <Input
                id="bags"
                name="bags"
                type="number"
                inputMode="numeric"
                min={0}
                max={99}
                aria-invalid={Boolean(error("bags"))}
              />
              <FieldError>{error("bags")}</FieldError>
            </Field>
            <Field data-invalid={Boolean(error("notes"))} className="sm:col-span-2">
              <FieldLabel htmlFor="notes">Anything else?</FieldLabel>
              <Textarea
                id="notes"
                name="notes"
                maxLength={2000}
                placeholder="Child seats, wheelchair, extra stops"
                aria-invalid={Boolean(error("notes"))}
              />
              <FieldError>{error("notes")}</FieldError>
            </Field>
          </CardContent>
        </Card>

        <Alert>
          <InfoIcon />
          <AlertDescription>
            No payment now. We email you a quote. You pay only if you accept it.
          </AlertDescription>
        </Alert>
        <Button type="submit" className="w-fit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {mutation.isPending ? "Sending…" : "Send request"}
        </Button>
      </form>
    </GuestLayout>
  );
}

function RequestSent({ reference, email }: { reference: string; email: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Screen reader and keyboard users land on the confirmation, not the top of the page.
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl leading-tight font-semibold tracking-tight outline-none"
        >
          Request sent
        </h1>
        <p className="text-base">
          Your reference is <strong>{reference}</strong>. We'll email a quote to{" "}
          <strong className="break-all">{email}</strong>.
        </p>
        <p className="text-muted-foreground">No payment now. You pay only if you accept the quote.</p>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 7: Run the tests to see them pass**

Run: `bun run --cwd web dev` once (Ctrl+C after "ready") so the router plugin regenerates `web/src/routeTree.gen.ts`, then `bun run --cwd web test test/transfer-request.test.tsx`.
Expected: PASS, 5 tests.

- [ ] **Step 8: Lint, typecheck, commit**

```bash
bun run lint && bun run typecheck
git add web/src web/test/transfer-request.test.tsx
git commit -m "feat(web): add the public airport transfer request form (C22)"
```

---

### Task 8: A29 request list, A30 side panel and the sidebar link

**Files:**
- Modify: `web/src/features/transport/queries.ts`
- Modify: `web/src/features/transport/labels.tsx`
- Create: `web/src/features/transport/request-panel.tsx`
- Create: `web/src/routes/admin/_staff/transport/index.tsx`
- Modify: `web/src/components/admin-shell.tsx`
- Modify: `web/test/fixtures.ts`
- Test: `web/test/transport-requests.test.tsx`

**Interfaces:**
- Consumes: `GET /api/v1/transport/requests`, `GET /api/v1/transport/requests/:id`, `PATCH /api/v1/transport/requests/:id` (Task 4).
- Produces:
  - `queries.ts`: types `TransportRequestDetail`, `TransportQuote`, `QuoteLeg`, `LegDirection`, `RequestStatus`, `QuoteStatus`, `RequestStatusFilter`, `TransportListSearch`; `TRANSPORT_PAGE_SIZE = 25`; `transportRequestListQuery(search)`, `transportRequestQuery(id)`, `refreshTransport(queryClient)`, `legsFor(type)`.
  - `labels.tsx`: `RequestStatusBadge`, `QuoteStatusBadge`, `legLabel(direction, legCount)`, `routeText(request)`, `partyText(passengers, bags)`.
  - `RequestPanel({ requestId, onClose })`.
  - Route `/admin/transport` with search `{ page, q?, status, type?, from?, to?, request? }`; `status` defaults to `"open"`.
  - Fixtures `transportRequestRecord(overrides)`, `transportQuoteRecord(overrides)`.

- [ ] **Step 1: Add fixtures**

Append to `web/test/fixtures.ts`:

```ts
// A transport request as GET /api/v1/transport/requests/:id returns it. List items are the same
// minus declinedByName and quote.
export function transportRequestRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "r1",
    reference: "TR-1031",
    status: "new",
    transferType: "round_trip",
    guestName: "Grace Albury",
    guestEmail: "grace.albury@example.com",
    guestPhone: "+1 305 555 0147",
    arrival: { flight: "CB 214 from Miami", date: "2027-03-14", time: "14:10" },
    departure: { flight: "CB 215 to Miami", date: "2027-03-19", time: "13:40" },
    pickup: "Lynden Pindling International (LPIA)",
    dropoff: "Westwind Villas, Cable Beach",
    passengers: 4,
    bags: 6,
    notes: "Needs a car seat for a 3-year-old.",
    timeZone: "America/Nassau",
    declinedAt: null,
    createdAt: "2026-12-09T13:52:00.000Z",
    version: 1,
    declinedByName: null,
    quote: null,
    ...overrides,
  };
}

export function transportQuoteRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "q1",
    requestId: "r1",
    status: "draft",
    chargeMinor: 17000,
    currency: "USD",
    validUntil: "2027-03-01",
    noteToGuest: "A child car seat is included.",
    sentAt: null,
    sentMethod: null,
    legs: [
      {
        direction: "arrival",
        serviceDate: "2027-03-14",
        pickupTime: "14:10",
        pickup: "LPIA arrivals",
        dropoff: "Westwind Villas, Cable Beach",
      },
      {
        direction: "departure",
        serviceDate: "2027-03-19",
        pickupTime: "11:00",
        pickup: "Westwind Villas, Cable Beach",
        dropoff: "LPIA departures",
      },
    ],
    version: 1,
    ...overrides,
  };
}
```

- [ ] **Step 2: Write the failing tests**

Create `web/test/transport-requests.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, renderApp, signedInAs, staffUser } from "./app";
import { listOf, transportQuoteRecord, transportRequestRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const list = (rows: object[]) => () => json(listOf(rows));
const detail = (overrides: Record<string, unknown> = {}) => () =>
  json({ data: transportRequestRecord(overrides) });

test("the list shows open requests with route, service time and party", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
  });
  renderApp("/admin/transport");
  expect(await screen.findByRole("link", { name: "Grace Albury" })).toBeDefined();
  expect(screen.getByText("Lynden Pindling International (LPIA) ↔ Westwind Villas, Cable Beach")).toBeDefined();
  expect(screen.getByText("Mar 14, 2027, 2:10 PM")).toBeDefined();
  expect(screen.getByText("4 pax · 6 bags")).toBeDefined();
  const listRequest = api.requests.find((r) => r.path === "/api/v1/transport/requests");
  expect(listRequest?.query.get("status")).toBe("open");
  expect(screen.getByRole("link", { name: "Transportation" }).getAttribute("href")).toBe(
    "/admin/transport",
  );
});

test("all statuses sends no status filter", async () => {
  api = fakeApi({ ...session, "GET /api/v1/transport/requests": list([]) });
  renderApp("/admin/transport?status=all");
  await screen.findByText("No requests match");
  const listRequest = api.requests.find((r) => r.path === "/api/v1/transport/requests");
  expect(listRequest?.query.has("status")).toBe(false);
});

test("an empty open list offers the public form link", async () => {
  api = fakeApi({ ...session, "GET /api/v1/transport/requests": list([]) });
  renderApp("/admin/transport");
  expect(await screen.findByText("No open requests")).toBeDefined();
  expect(screen.getAllByRole("button", { name: "Copy public form link" }).length).toBeGreaterThan(0);
});

test("a search with no results offers to clear the filters", async () => {
  api = fakeApi({ ...session, "GET /api/v1/transport/requests": list([]) });
  const { router } = renderApp("/admin/transport?q=zzz");
  fireEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
  await waitFor(() => expect(router.state.location.search).toMatchObject({ status: "open" }));
  expect(router.state.location.searchStr).not.toContain("zzz");
});

test("clicking a guest opens the request panel and puts it in the address", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
    "GET /api/v1/transport/requests/r1": detail(),
  });
  const { router } = renderApp("/admin/transport");
  fireEvent.click(await screen.findByRole("link", { name: "Grace Albury" }));
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("grace.albury@example.com")).toBeDefined();
  expect(router.state.location.search).toMatchObject({ request: "r1" });
});

test("the panel opens from the address and shows the trip in both directions", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
    "GET /api/v1/transport/requests/r1": detail(),
  });
  renderApp("/admin/transport?request=r1");
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("Needs a car seat for a 3-year-old.")).toBeDefined();
  expect(within(panel).getByRole("heading", { name: "Return" })).toBeDefined();
  expect(within(panel).getByText("CB 215 to Miami")).toBeDefined();
  expect(within(panel).getByRole("link", { name: "Create quote" }).getAttribute("href")).toBe(
    "/admin/transport/r1/quote",
  );
});

test("a request with a quote shows it and offers to edit it", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
    "GET /api/v1/transport/requests/r1": detail({
      status: "quoted",
      quote: transportQuoteRecord({ status: "sent", sentAt: "2026-12-09T15:02:00.000Z" }),
    }),
  });
  renderApp("/admin/transport?request=r1");
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText("$170.00")).toBeDefined();
  expect(within(panel).getByRole("link", { name: "Edit quote" })).toBeDefined();
});

test("declining asks first, then sends the version", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([transportRequestRecord()]),
    "GET /api/v1/transport/requests/r1": detail(),
    "PATCH /api/v1/transport/requests/r1": detail({ status: "declined", version: 2 }),
  });
  renderApp("/admin/transport?request=r1");
  const panel = await screen.findByRole("dialog");
  fireEvent.click(await within(panel).findByRole("button", { name: "Decline" }));
  fireEvent.click(await screen.findByRole("button", { name: "Decline request" }));
  await waitFor(() => expect(api?.requests.some((r) => r.method === "PATCH")).toBe(true));
  expect(api.requests.find((r) => r.method === "PATCH")?.body).toEqual({
    status: "declined",
    version: 1,
  });
  expect(await screen.findByText("Request declined.")).toBeDefined();
});

test("a declined request is read only and says who declined it", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": detail({
      status: "declined",
      declinedAt: "2026-12-10T14:00:00.000Z",
      declinedByName: null,
    }),
  });
  renderApp("/admin/transport?request=r1");
  const panel = await screen.findByRole("dialog");
  expect(await within(panel).findByText(/by the guest\./)).toBeDefined();
  expect(within(panel).queryByRole("link", { name: "Create quote" })).toBeNull();
  expect(within(panel).queryByRole("button", { name: "Decline" })).toBeNull();
});

test("a panel that fails to load offers a retry; a missing request says so", async () => {
  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r1": () => apiError(400, "BAD_REQUEST", "That didn't work."),
    "GET /api/v1/transport/requests/r2": () => apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/transport?request=r1");
  expect(await screen.findByText("This request didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
  api.restore();

  api = fakeApi({
    ...session,
    "GET /api/v1/transport/requests": list([]),
    "GET /api/v1/transport/requests/r2": () => apiError(404, "NOT_FOUND", "We could not find that record."),
  });
  renderApp("/admin/transport?request=r2");
  expect(await screen.findByText("We couldn't find this request")).toBeDefined();
});
```

- [ ] **Step 3: Run the tests to see them fail**

Run: `bun run --cwd web test test/transport-requests.test.tsx`
Expected: FAIL, "Page not found".

- [ ] **Step 4: Add queries and labels**

Replace `web/src/features/transport/queries.ts` with:

```ts
import { keepPreviousData, type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type TransportRequestList = InferResponseType<typeof client.transport.requests.$get>;
export type TransportRequestListItem = TransportRequestList["data"][number];
export type TransferType = TransportRequestListItem["transferType"];
export type RequestStatus = TransportRequestListItem["status"];
export type TransportRequestDetail = InferResponseType<
  (typeof client.transport.requests)[":id"]["$get"]
>["data"];
export type TransportQuote = NonNullable<TransportRequestDetail["quote"]>;
export type QuoteStatus = TransportQuote["status"];
export type QuoteLeg = TransportQuote["legs"][number];
export type LegDirection = QuoteLeg["direction"];

export const TRANSPORT_PAGE_SIZE = 25;

// "all" is the screen's way of saying no status filter; "open" is the API's new-or-quoted.
export type RequestStatusFilter = "all" | "open" | RequestStatus;

export type TransportListSearch = {
  page: number;
  q?: string;
  status: RequestStatusFilter;
  type?: TransferType;
  from?: string;
  to?: string;
};

export const transportRequestListQuery = (search: TransportListSearch) =>
  queryOptions({
    queryKey: ["transport", "requests", "list", search],
    queryFn: () =>
      readJson(
        client.transport.requests.$get({
          query: {
            page: String(search.page),
            limit: String(TRANSPORT_PAGE_SIZE),
            q: search.q,
            status: search.status === "all" ? undefined : search.status,
            type: search.type,
            from: search.from,
            to: search.to,
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const transportRequestQuery = (id: string) =>
  queryOptions({
    queryKey: ["transport", "requests", "detail", id],
    queryFn: async () =>
      (await readJson(client.transport.requests[":id"].$get({ param: { id } }))).data,
  });

export const refreshTransport = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["transport"] });

// The legs a request needs, in display order. The API checks the same rule (legsFor in
// api/src/transport/queries.ts).
export const legsFor = (type: TransferType): LegDirection[] =>
  type === "round_trip" ? ["arrival", "departure"] : [type];
```

Replace `web/src/features/transport/labels.tsx` with:

```tsx
import { Badge } from "@/components/ui/badge";
import type { LegDirection, QuoteStatus, RequestStatus, TransferType } from "./queries";

type BadgeVariant = "success" | "info" | "warning" | "secondary" | "outline";

export const transferTypes = [
  "arrival",
  "departure",
  "round_trip",
] as const satisfies readonly TransferType[];

export const transferTypeLabel: Record<TransferType, string> = {
  arrival: "Arrival",
  departure: "Departure",
  round_trip: "Round trip",
};

const requestStatus: Record<RequestStatus, { label: string; variant: BadgeVariant }> = {
  new: { label: "New", variant: "info" },
  quoted: { label: "Quoted", variant: "warning" },
  expired: { label: "Expired", variant: "secondary" },
  declined: { label: "Declined", variant: "outline" },
};

export function RequestStatusBadge({ value }: { value: RequestStatus }) {
  return <Badge variant={requestStatus[value].variant}>{requestStatus[value].label}</Badge>;
}

const quoteStatus: Record<QuoteStatus, { label: string; variant: BadgeVariant }> = {
  draft: { label: "Draft", variant: "secondary" },
  sent: { label: "Sent", variant: "info" },
  expired: { label: "Expired", variant: "secondary" },
  declined: { label: "Declined", variant: "outline" },
};

export function QuoteStatusBadge({ value }: { value: QuoteStatus }) {
  return <Badge variant={quoteStatus[value].variant}>{quoteStatus[value].label}</Badge>;
}

// On a round trip the departure leg is the guest's return.
export const legLabel = (direction: LegDirection, legCount: number) => {
  if (direction === "arrival") return "Arrival";
  return legCount === 2 ? "Return" : "Departure";
};

export const routeText = (request: { transferType: TransferType; pickup: string; dropoff: string }) =>
  `${request.pickup} ${request.transferType === "round_trip" ? "↔" : "→"} ${request.dropoff}`;

export const partyText = (passengers: number, bags: number | null) =>
  bags === null ? `${passengers} pax` : `${passengers} pax · ${bags} bags`;
```

- [ ] **Step 5: Write the A30 panel**

Create `web/src/features/transport/request-panel.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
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
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, isGone, readJson } from "@/lib/api";
import { formatCalendarDate, formatDateTime, formatTime } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import { QuoteStatusBadge, RequestStatusBadge, transferTypeLabel } from "./labels";
import { refreshTransport, type TransportRequestDetail, transportRequestQuery } from "./queries";

type RequestPanelProps = { requestId: string | undefined; onClose: () => void };

// A30 Request details, in a side panel over A29 (design p.40).
export function RequestPanel({ requestId, onClose }: RequestPanelProps) {
  return (
    <Sheet
      open={requestId !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {requestId && <PanelBody requestId={requestId} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function PanelBody({ requestId, onClose }: { requestId: string; onClose: () => void }) {
  const query = useQuery(transportRequestQuery(requestId));
  if (query.isPending) {
    return (
      <>
        <SheetHeader>
          <SheetTitle>Request details</SheetTitle>
          <SheetDescription>Loading the request…</SheetDescription>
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
          <SheetTitle>Request details</SheetTitle>
        </SheetHeader>
        <ErrorState
          error={query.error}
          title="This request didn't load"
          onRetry={() => query.refetch()}
          notFound={
            <Empty>
              <EmptyHeader>
                <EmptyTitle>We couldn't find this request</EmptyTitle>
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
  return <RequestDetails request={query.data} />;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Details({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RequestDetails({ request }: { request: TransportRequestDetail }) {
  const roundTrip = request.transferType === "round_trip";
  const { arrival, departure, quote } = request;
  return (
    <>
      <SheetHeader>
        <SheetTitle>
          {request.guestName} · {transferTypeLabel[request.transferType]}
        </SheetTitle>
        <SheetDescription className="flex items-center gap-2">
          {request.reference}
          <RequestStatusBadge value={request.status} />
        </SheetDescription>
      </SheetHeader>
      <div className="flex flex-col gap-6 px-4 pb-4">
        <Section title="Guest">
          <Details
            rows={[
              ["Name", request.guestName],
              [
                "Email",
                <a
                  key="email"
                  href={`mailto:${request.guestEmail}`}
                  className="underline underline-offset-4"
                >
                  {request.guestEmail}
                </a>,
              ],
              ["Phone", request.guestPhone ?? "Not given"],
              ["Received", formatDateTime(request.createdAt)],
            ]}
          />
        </Section>
        {arrival && (
          <Section title="Arrival">
            <Details
              rows={[
                ["Flight", arrival.flight],
                ["Date", formatCalendarDate(arrival.date)],
                ["Landing time", formatTime(arrival.time)],
                ["Pickup", request.pickup],
                ["Drop-off", request.dropoff],
              ]}
            />
          </Section>
        )}
        {departure && (
          <Section title={roundTrip ? "Return" : "Departure"}>
            <Details
              rows={[
                ["Flight", departure.flight],
                ["Date", formatCalendarDate(departure.date)],
                ["Departure time", formatTime(departure.time)],
                // The return runs the other way.
                ["Pickup", roundTrip ? request.dropoff : request.pickup],
                ["Drop-off", roundTrip ? request.pickup : request.dropoff],
              ]}
            />
          </Section>
        )}
        <Section title="Party">
          <Details
            rows={[
              ["Passengers", String(request.passengers)],
              ["Bags", request.bags === null ? "Not given" : String(request.bags)],
              [
                "Notes",
                <span key="notes" className="whitespace-pre-line">
                  {request.notes ?? "None"}
                </span>,
              ],
            ]}
          />
        </Section>
        {quote && (
          <Section title="Quote">
            <Details
              rows={[
                ["Status", <QuoteStatusBadge key="status" value={quote.status} />],
                ["Client charge", formatMoney(quote.chargeMinor, quote.currency)],
                ["Valid until", formatCalendarDate(quote.validUntil)],
                ["Sent", quote.sentAt ? formatDateTime(quote.sentAt) : "Not sent"],
              ]}
            />
          </Section>
        )}
      </div>
      <SheetFooter className="flex-row flex-wrap justify-end gap-2 border-t">
        {request.status === "declined" ? (
          <p className="text-sm text-muted-foreground">
            Declined{request.declinedAt ? ` ${formatDateTime(request.declinedAt)}` : ""} by{" "}
            {request.declinedByName ?? "the guest"}.
          </p>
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
      </SheetFooter>
    </>
  );
}

function DeclineButton({ request }: { request: TransportRequestDetail }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const decline = useMutation({
    mutationFn: () =>
      readJson(
        client.transport.requests[":id"].$patch({
          param: { id: request.id },
          json: { status: "declined", version: request.version },
        }),
      ),
    onSuccess: async () => {
      await refreshTransport(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: "Request declined." });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The request wasn't declined",
        description: error.message,
      }),
  });
  const linkLive = request.quote?.status === "sent";
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Decline</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Decline {request.guestName}'s request?</AlertDialogTitle>
          <AlertDialogDescription>
            {linkLive ? "The guest's quote link stops working. " : ""}The guest isn't emailed, so
            contact them yourself if you want to. This can't be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={decline.isPending}
            onClick={() => decline.mutate()}
          >
            {decline.isPending && <Spinner data-icon="inline-start" />}
            Decline request
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 6: Write the A29 page**

Create `web/src/routes/admin/_staff/transport/index.tsx`:

```tsx
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { CarIcon } from "lucide-react";
import { z } from "zod";
import { CopyButton } from "@/components/copy-button";
import { DatePicker } from "@/components/date-picker";
import { PageHeader } from "@/components/page-header";
import { Pager } from "@/components/pager";
import { ErrorState } from "@/components/query-states";
import { SearchBox } from "@/components/search-box";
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
import { Label } from "@/components/ui/label";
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
import {
  partyText,
  RequestStatusBadge,
  routeText,
  transferTypeLabel,
  transferTypes,
} from "@/features/transport/labels";
import {
  TRANSPORT_PAGE_SIZE,
  type TransportListSearch,
  type TransportRequestList,
  type TransportRequestListItem,
  transportRequestListQuery,
} from "@/features/transport/queries";
import { RequestPanel } from "@/features/transport/request-panel";
import { isGone } from "@/lib/api";
import { formatCalendarDate, formatDateTime, formatTime } from "@/lib/format";

const statusFilters = ["all", "open", "new", "quoted", "expired", "declined"] as const;

// A29 Transportation requests, with A30 opened over it by ?request=<id>.
export const Route = createFileRoute("/admin/_staff/transport/")({
  validateSearch: z.object({
    page: z.number().int().min(1).catch(1).default(1),
    q: z.string().trim().min(1).max(200).optional().catch(undefined),
    status: z.enum(statusFilters).catch("open").default("open"),
    type: z.enum(transferTypes).optional().catch(undefined),
    from: z.iso.date().optional().catch(undefined),
    to: z.iso.date().optional().catch(undefined),
    request: z.string().optional().catch(undefined),
  }),
  component: TransportRequestsPage,
});

const statusItems = [
  { label: "All statuses", value: "all" },
  { label: "Open", value: "open" },
  { label: "New", value: "new" },
  { label: "Quoted", value: "quoted" },
  { label: "Expired", value: "expired" },
  { label: "Declined", value: "declined" },
];
const typeItems = [
  { label: "All types", value: null },
  ...transferTypes.map((value) => ({ label: transferTypeLabel[value], value })),
];

const publicFormUrl = () => `${window.location.origin}/transfer`;

function CopyFormLink({ label }: { label: string }) {
  return <CopyButton text={publicFormUrl()} label={label} copiedMessage="Form link copied." />;
}

function TransportRequestsPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const listSearch: TransportListSearch = {
    page: search.page,
    q: search.q,
    status: search.status,
    type: search.type,
    from: search.from,
    to: search.to,
  };
  const requests = useQuery(transportRequestListQuery(listSearch));
  const setSearch = (next: Partial<TransportListSearch>) =>
    navigate({ search: (previous) => ({ ...previous, page: 1, ...next }), replace: true });
  const filtered = Boolean(
    search.q || search.status !== "open" || search.type || search.from || search.to,
  );

  return (
    <>
      <PageHeader
        title="Transport requests"
        description="From the public request form. Each one is reviewed and quoted by staff."
        actions={<CopyFormLink label="Copy public form link" />}
      />
      <Card className="gap-0 py-0">
        <div className="flex flex-wrap items-center gap-2 p-4 md:px-6">
          <SearchBox
            value={search.q ?? ""}
            onSearch={(q) => setSearch({ q: q || undefined })}
            label="Search requests by name, email or reference"
            placeholder="Search name, email or reference"
          />
          <Select
            items={statusItems}
            value={search.status}
            onValueChange={(value) =>
              setSearch({ status: statusFilters.find((s) => s === value) ?? "open" })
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
          <Select
            items={typeItems}
            value={search.type ?? null}
            onValueChange={(value) => setSearch({ type: transferTypes.find((t) => t === value) })}
          >
            <SelectTrigger aria-label="Type" className="w-40">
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
          {/* Wraps on phones, where the two date fields don't fit beside each other. */}
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor="from" className="whitespace-nowrap text-muted-foreground">
              Service from
            </Label>
            <DatePicker
              id="from"
              className="w-40"
              placeholder="Any date"
              value={search.from ?? ""}
              onChange={(value) => setSearch({ from: value || undefined })}
            />
            <Label htmlFor="to" className="text-muted-foreground">
              to
            </Label>
            <DatePicker
              id="to"
              className="w-40"
              placeholder="Any date"
              value={search.to ?? ""}
              onChange={(value) => setSearch({ to: value || undefined })}
            />
          </div>
        </div>
        <RequestsTableArea
          query={requests}
          filtered={filtered}
          onClearFilters={() =>
            setSearch({
              q: undefined,
              status: "open",
              type: undefined,
              from: undefined,
              to: undefined,
            })
          }
        />
        {requests.data && requests.data.meta.total > 0 && (
          <Pager
            page={search.page}
            pageSize={TRANSPORT_PAGE_SIZE}
            total={requests.data.meta.total}
            onPageChange={(page) => navigate({ search: (previous) => ({ ...previous, page }) })}
          />
        )}
      </Card>
      <RequestPanel
        requestId={search.request}
        onClose={() =>
          navigate({ search: (previous) => ({ ...previous, request: undefined }), replace: true })
        }
      />
    </>
  );
}

type TableAreaProps = {
  query: UseQueryResult<TransportRequestList>;
  filtered: boolean;
  onClearFilters: () => void;
};

function RequestsTableArea({ query, filtered, onClearFilters }: TableAreaProps) {
  if (query.isPending) return <RequestsTable rows={null} />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Requests didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.data.length > 0) return <RequestsTable rows={query.data.data} />;
  if (filtered) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No requests match</EmptyTitle>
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
          <CarIcon />
        </EmptyMedia>
        <EmptyTitle>No open requests</EmptyTitle>
        <EmptyDescription>
          New requests from the public form show up here. Share the form link so guests can ask
          for a transfer.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <CopyFormLink label="Copy public form link" />
      </EmptyContent>
    </Empty>
  );
}

// rows = null draws skeleton rows while the first page loads.
function RequestsTable({ rows }: { rows: TransportRequestListItem[] | null }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Request</TableHead>
          <TableHead>Type</TableHead>
          <TableHead>Route</TableHead>
          <TableHead>Service</TableHead>
          <TableHead>Party</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-6">Received</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows === null
          ? Array.from({ length: 6 }, (_, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: placeholder rows have no identity.
              <TableRow key={index}>
                <TableCell className="pl-6" colSpan={7}>
                  <Skeleton className="h-8 w-full" />
                </TableCell>
              </TableRow>
            ))
          : rows.map((row) => <RequestRow key={row.id} row={row} />)}
      </TableBody>
    </Table>
  );
}

function RequestRow({ row }: { row: TransportRequestListItem }) {
  // The service date is the arrival, or the departure for a departure-only request.
  const trip = row.arrival ?? row.departure;
  return (
    <TableRow>
      <TableCell className="max-w-[240px] pl-6">
        <Link
          from={Route.fullPath}
          to="."
          search={(previous) => ({ ...previous, request: row.id })}
          className="block truncate font-medium underline-offset-4 hover:underline"
        >
          {row.guestName}
        </Link>
        <span className="block text-xs text-muted-foreground tabular-nums">{row.reference}</span>
      </TableCell>
      <TableCell className="whitespace-nowrap">{transferTypeLabel[row.transferType]}</TableCell>
      <TableCell className="max-w-[280px] min-w-48 whitespace-normal">
        <span className="line-clamp-2">{routeText(row)}</span>
      </TableCell>
      <TableCell>
        {trip && (
          <>
            <span className="block whitespace-nowrap">
              {formatCalendarDate(trip.date)}, {formatTime(trip.time)}
            </span>
            <span className="block max-w-[200px] truncate text-xs text-muted-foreground">
              {trip.flight}
            </span>
          </>
        )}
      </TableCell>
      <TableCell className="whitespace-nowrap">{partyText(row.passengers, row.bags)}</TableCell>
      <TableCell>
        <RequestStatusBadge value={row.status} />
      </TableCell>
      <TableCell className="whitespace-nowrap pr-6">{formatDateTime(row.createdAt)}</TableCell>
    </TableRow>
  );
}
```

- [ ] **Step 7: Add the sidebar link**

In `web/src/components/admin-shell.tsx`, add `CarIcon` to the `lucide-react` import (alphabetical, after `Building2Icon`) and insert after the Bookings `SidebarMenuItem`:

```tsx
                <SidebarMenuItem>
                  <SidebarMenuButton
                    isActive={Boolean(matchRoute({ to: "/admin/transport", fuzzy: true }))}
                    render={<Link to="/admin/transport" />}
                  >
                    <CarIcon />
                    Transportation
                  </SidebarMenuButton>
                </SidebarMenuItem>
```

- [ ] **Step 8: Run the tests to see them pass**

Run `bun run --cwd web dev` once (Ctrl+C after "ready") to regenerate the route tree, then `bun run --cwd web test test/transport-requests.test.tsx`.
Expected: PASS, 10 tests.

- [ ] **Step 9: Run all web tests, lint and typecheck, then commit**

```bash
bun run --cwd web test && bun run lint && bun run typecheck
git add web/src web/test/fixtures.ts web/test/transport-requests.test.tsx
git commit -m "feat(web): add the transport requests list and request panel (A29, A30)"
```

---
### Task 9: A31 create and edit quote

**Files:**
- Create: `web/src/features/transport/quote-form.tsx`
- Create: `web/src/routes/admin/_staff/transport/$requestId/quote.tsx`
- Test: `web/test/transport-quote.test.tsx`

**Interfaces:**
- Consumes: `POST /api/v1/transport/quotes`, `PATCH /api/v1/transport/quotes/:id`, `POST /api/v1/transport/quotes/:id/send` (Task 5); `transportRequestQuery`, `refreshTransport`, `legsFor`, `legLabel` (Task 8); fixtures (Task 8).
- Produces: route `/admin/transport/$requestId/quote`; `QuoteForm({ request })`.

- [ ] **Step 1: Write the failing tests**

Create `web/test/transport-quote.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, pickDate, renderApp, signedInAs, staffUser } from "./app";
import { listOf, transportQuoteRecord, transportRequestRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const DETAIL = "GET /api/v1/transport/requests/r1";
const detail = (overrides: Record<string, unknown> = {}) => () =>
  json({ data: transportRequestRecord(overrides) });
const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const group = (name: string) => screen.getByRole("group", { name });
const nextYear = new Date().getFullYear() + 1;
const sentLink = "http://localhost:5173/transfer/quote#token=abc";

test("a new quote starts from the request, and the preview follows what is typed", async () => {
  api = fakeApi({ ...session, [DETAIL]: detail() });
  renderApp("/admin/transport/r1/quote");
  expect(await screen.findByRole("heading", { name: "New quote" })).toBeDefined();
  const arrivalPickup = within(group("Arrival leg")).getByLabelText("Pickup") as HTMLInputElement;
  expect(arrivalPickup.value).toBe("Lynden Pindling International (LPIA)");
  // The return runs the other way.
  const returnPickup = within(group("Return leg")).getByLabelText("Pickup") as HTMLInputElement;
  expect(returnPickup.value).toBe("Westwind Villas, Cable Beach");
  fill("Client charge", "170");
  expect(screen.getByText("$170.00 USD")).toBeDefined();
  expect(screen.getByText("Driver pay and expenses are never shown on quotes.")).toBeDefined();
});

test("saving a draft posts the charge in cents with both legs", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail(),
    "POST /api/v1/transport/quotes": () => json({ data: transportQuoteRecord() }, 201),
  });
  renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "New quote" });
  fireEvent.change(within(group("Arrival leg")).getByLabelText("Pickup time"), {
    target: { value: "14:10" },
  });
  fireEvent.change(within(group("Return leg")).getByLabelText("Pickup time"), {
    target: { value: "11:00" },
  });
  fill("Client charge", "170.00");
  await pickDate("Quote valid until", `${nextYear}-03-01`);
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(
    await screen.findByText("Quote saved as a draft. The guest sees nothing until you send it."),
  ).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    requestId: "r1",
    chargeMinor: 17000,
    currency: "USD",
    validUntil: `${nextYear}-03-01`,
    noteToGuest: "",
    legs: [
      {
        direction: "arrival",
        serviceDate: "2027-03-14",
        pickupTime: "14:10",
        pickup: "Lynden Pindling International (LPIA)",
        dropoff: "Westwind Villas, Cable Beach",
      },
      {
        direction: "departure",
        serviceDate: "2027-03-19",
        pickupTime: "11:00",
        pickup: "Westwind Villas, Cable Beach",
        dropoff: "Lynden Pindling International (LPIA)",
      },
    ],
  });
});

test("a charge that isn't an amount is caught without a request", async () => {
  api = fakeApi({ ...session, [DETAIL]: detail() });
  renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "New quote" });
  fill("Client charge", "abc");
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  expect(await screen.findByText("Enter the charge in dollars, like 170.00.")).toBeDefined();
  expect(api.requests.some((r) => r.method !== "GET")).toBe(false);
});

test("sending by link saves, sends with the new version, and shows the link once", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({ quote: transportQuoteRecord() }),
    "PATCH /api/v1/transport/quotes/q1": () => json({ data: transportQuoteRecord({ version: 2 }) }),
    "POST /api/v1/transport/quotes/q1/send": () =>
      json({ data: transportQuoteRecord({ status: "sent", version: 3 }), link: sentLink }),
  });
  renderApp("/admin/transport/r1/quote");
  expect(await screen.findByRole("heading", { name: "Edit quote" })).toBeDefined();
  fireEvent.click(screen.getByLabelText("Copy link"));
  fireEvent.click(screen.getByRole("button", { name: "Send quote" }));
  const field = (await screen.findByLabelText("Quote link")) as HTMLInputElement;
  expect(field.value).toBe(sentLink);
  expect(api.requests.find((r) => r.path.endsWith("/send"))?.body).toEqual({
    method: "link",
    version: 2,
  });
});

test("sending by email says so and goes back to the request", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({ quote: transportQuoteRecord() }),
    "GET /api/v1/transport/requests": () => json(listOf([])),
    "PATCH /api/v1/transport/quotes/q1": () => json({ data: transportQuoteRecord({ version: 2 }) }),
    "POST /api/v1/transport/quotes/q1/send": () =>
      json({ data: transportQuoteRecord({ status: "sent", version: 3 }), link: null }),
  });
  const { router } = renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "Edit quote" });
  fireEvent.click(screen.getByRole("button", { name: "Send quote" }));
  expect(await screen.findByText("Quote emailed to Grace Albury.")).toBeDefined();
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/transport"));
  expect(router.state.location.search).toMatchObject({ request: "r1" });
  expect(api.requests.find((r) => r.path.endsWith("/send"))?.body).toEqual({
    method: "email",
    version: 2,
  });
});

test("when the send step fails, staff are told the quote is only a draft", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({ quote: transportQuoteRecord() }),
    "PATCH /api/v1/transport/quotes/q1": () => json({ data: transportQuoteRecord({ version: 2 }) }),
    "POST /api/v1/transport/quotes/q1/send": () =>
      apiError(409, "QUOTE_DECLINED", "This quote was declined, so it can't be changed or sent."),
  });
  renderApp("/admin/transport/r1/quote");
  await screen.findByRole("heading", { name: "Edit quote" });
  fireEvent.click(screen.getByRole("button", { name: "Send quote" }));
  expect(
    await screen.findByText(
      "Saved as a draft, but not sent. This quote was declined, so it can't be changed or sent.",
    ),
  ).toBeDefined();
});

test("a sent quote warns that saving cancels the guest's link", async () => {
  api = fakeApi({
    ...session,
    [DETAIL]: detail({
      status: "quoted",
      quote: transportQuoteRecord({ status: "sent", sentMethod: "link" }),
    }),
  });
  renderApp("/admin/transport/r1/quote");
  expect(
    await screen.findByText(
      "The guest's current link will stop working. Send the quote again after saving.",
    ),
  ).toBeDefined();
});

test("a declined request shows why the quote can't change", async () => {
  api = fakeApi({ ...session, [DETAIL]: detail({ status: "declined" }) });
  renderApp("/admin/transport/r1/quote");
  expect(
    await screen.findByText("This request was declined, so its quote can't be changed."),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd web test test/transport-quote.test.tsx`
Expected: FAIL, "Page not found".

- [ ] **Step 3: Write the quote form**

Create `web/src/features/transport/quote-form.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { InfoIcon } from "lucide-react";
import { Fragment, useRef, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { DatePicker } from "@/components/date-picker";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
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
import { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { ApiError, client, fieldError, readJson, validationError } from "@/lib/api";
import { useFocusFirstInvalid } from "@/lib/form";
import { formatCalendarDate, formatTime, todayInNassau } from "@/lib/format";
import { formatMoney, parseMoney, toMoneyInput } from "@/lib/money";
import { legLabel } from "./labels";
import {
  type LegDirection,
  legsFor,
  refreshTransport,
  type TransportQuote,
  type TransportRequestDetail,
  transportRequestQuery,
} from "./queries";

type SendMethod = "email" | "link";
type LegInput = {
  direction: LegDirection;
  serviceDate: string;
  pickupTime: string;
  pickup: string;
  dropoff: string;
};
type LegField = Exclude<keyof LegInput, "direction">;
type QuoteInput = {
  legs: LegInput[];
  charge: string;
  validUntil: string;
  noteToGuest: string;
  sendBy: SendMethod;
};
type Intent = "draft" | "send";
type SaveResult = { intent: Intent; quote: TransportQuote; link: string | null };

const sendOptions = [
  { value: "email", label: "Email" },
  { value: "link", label: "Copy link" },
] as const satisfies readonly { value: SendMethod; label: string }[];

// A new leg starts from what the guest asked for. Staff choose the pickup time, because the
// guest gave a flight time.
function startingLeg(request: TransportRequestDetail, direction: LegDirection): LegInput {
  if (direction === "arrival") {
    return {
      direction,
      serviceDate: request.arrival?.date ?? "",
      pickupTime: "",
      pickup: request.pickup,
      dropoff: request.dropoff,
    };
  }
  // On a round trip the return runs the other way.
  const roundTrip = request.transferType === "round_trip";
  return {
    direction,
    serviceDate: request.departure?.date ?? "",
    pickupTime: "",
    pickup: roundTrip ? request.dropoff : request.pickup,
    dropoff: roundTrip ? request.pickup : request.dropoff,
  };
}

function startingInput(request: TransportRequestDetail): QuoteInput {
  const { quote } = request;
  if (quote) {
    return {
      legs: quote.legs.map((leg) => ({ ...leg })),
      charge: toMoneyInput(quote.chargeMinor),
      validUntil: quote.validUntil,
      noteToGuest: quote.noteToGuest ?? "",
      sendBy: quote.sentMethod ?? "email",
    };
  }
  return {
    legs: legsFor(request.transferType).map((direction) => startingLeg(request, direction)),
    charge: "",
    validUntil: "",
    noteToGuest: "",
    sendBy: "email",
  };
}

function toQuoteBody(input: QuoteInput) {
  const chargeMinor = parseMoney(input.charge);
  if (chargeMinor === null) {
    throw validationError({ chargeMinor: ["Enter the charge in dollars, like 170.00."] });
  }
  return {
    chargeMinor,
    currency: "USD" as const,
    validUntil: input.validUntil,
    noteToGuest: input.noteToGuest,
    legs: input.legs,
  };
}

// The quote saved but the send step failed. Staff must know the guest has nothing yet.
function notSent(error: unknown) {
  if (!(error instanceof ApiError)) return error;
  return new ApiError(
    error.status,
    error.code,
    `Saved as a draft, but not sent. ${error.message}`,
    error.fieldErrors,
  );
}

// A31 Create/edit quote (design p.41, without the vehicle or a charge per leg).
export function QuoteForm({ request }: { request: TransportRequestDetail }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const [input, setInput] = useState(() => startingInput(request));
  const [link, setLink] = useState<string | null>(null);
  const { quote } = request;
  const today = todayInNassau();
  const backToRequest = () =>
    navigate({ to: "/admin/transport", search: { request: request.id } });

  const mutation = useMutation({
    mutationFn: async (intent: Intent): Promise<SaveResult> => {
      const body = toQuoteBody(input);
      const saved = quote
        ? await readJson(
            client.transport.quotes[":id"].$patch({
              param: { id: quote.id },
              json: { ...body, version: quote.version },
            }),
          )
        : await readJson(client.transport.quotes.$post({ json: { ...body, requestId: request.id } }));
      if (intent === "draft") return { intent, quote: saved.data, link: null };
      const sent = await readJson(
        client.transport.quotes[":id"].send.$post({
          param: { id: saved.data.id },
          json: { method: input.sendBy, version: saved.data.version },
        }),
      ).catch((error: unknown) => {
        throw notSent(error);
      });
      return { intent, quote: sent.data, link: sent.link };
    },
    onSuccess: async (result) => {
      await refreshTransport(queryClient);
      if (result.intent === "draft") {
        toast.add({
          type: "success",
          title: "Quote saved as a draft. The guest sees nothing until you send it.",
        });
        return;
      }
      if (result.link) {
        setLink(result.link);
        return;
      }
      toast.add({ type: "success", title: `Quote emailed to ${request.guestName}.` });
      backToRequest();
    },
    // A send that failed after saving still changed the quote, so load its new version.
    onError: () => refreshTransport(queryClient),
  });
  useFocusFirstInvalid(formRef, mutation.error);

  // After a lost race: load the other person's version into the form.
  const loadLatest = async () => {
    const latest = await queryClient.fetchQuery({
      ...transportRequestQuery(request.id),
      staleTime: 0,
    });
    setInput(startingInput(latest));
    mutation.reset();
  };
  const error = (name: string) => fieldError(mutation.error, name);
  const updateLeg = (index: number, patch: Partial<LegInput>) =>
    setInput((previous) => ({
      ...previous,
      legs: previous.legs.map((leg, i) => (i === index ? { ...leg, ...patch } : leg)),
    }));
  const busy = (intent: Intent) => mutation.isPending && mutation.variables === intent;
  const linkLive = quote?.status === "sent" || quote?.status === "expired";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <Card>
        <form
          ref={formRef}
          noValidate
          className="flex flex-col gap-6"
          onSubmit={(event) => {
            event.preventDefault();
            if (!mutation.isPending) mutation.mutate("send");
          }}
        >
          <CardHeader>
            <CardTitle>Quote</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <FormAlert error={mutation.error} conflict={{ subject: "quote", onReload: loadLatest }} />
            {input.legs.map((leg, index) => (
              <LegFields
                key={leg.direction}
                leg={leg}
                legCount={input.legs.length}
                today={today}
                error={(field) => error(`legs.${index}.${field}`)}
                onChange={(patch) => updateLeg(index, patch)}
              />
            ))}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field data-invalid={Boolean(error("chargeMinor"))}>
                <FieldLabel htmlFor="charge">Client charge</FieldLabel>
                <InputGroup>
                  <InputGroupAddon>
                    <InputGroupText>USD</InputGroupText>
                  </InputGroupAddon>
                  <InputGroupInput
                    id="charge"
                    inputMode="decimal"
                    autoComplete="off"
                    value={input.charge}
                    onChange={(event) =>
                      setInput((previous) => ({ ...previous, charge: event.target.value }))
                    }
                    aria-invalid={Boolean(error("chargeMinor"))}
                  />
                </InputGroup>
                {error("chargeMinor") ? (
                  <FieldError>{error("chargeMinor")}</FieldError>
                ) : (
                  <FieldDescription>For the whole transfer.</FieldDescription>
                )}
              </Field>
              <Field data-invalid={Boolean(error("validUntil"))}>
                <FieldLabel htmlFor="valid-until">Quote valid until</FieldLabel>
                <DatePicker
                  id="valid-until"
                  value={input.validUntil}
                  onChange={(validUntil) => setInput((previous) => ({ ...previous, validUntil }))}
                  min={today}
                  aria-invalid={Boolean(error("validUntil"))}
                />
                {error("validUntil") ? (
                  <FieldError>{error("validUntil")}</FieldError>
                ) : (
                  <FieldDescription>The link stops working after this day.</FieldDescription>
                )}
              </Field>
            </div>
            <RadioChoices
              legend="Send by"
              name="sendBy"
              options={sendOptions}
              defaultValue={input.sendBy}
              onChange={(sendBy) => setInput((previous) => ({ ...previous, sendBy }))}
            />
            <Field data-invalid={Boolean(error("noteToGuest"))}>
              <FieldLabel htmlFor="note-to-guest">Note to guest</FieldLabel>
              <Textarea
                id="note-to-guest"
                maxLength={2000}
                value={input.noteToGuest}
                onChange={(event) =>
                  setInput((previous) => ({ ...previous, noteToGuest: event.target.value }))
                }
                aria-invalid={Boolean(error("noteToGuest"))}
              />
              {error("noteToGuest") ? (
                <FieldError>{error("noteToGuest")}</FieldError>
              ) : (
                <FieldDescription>The guest sees this on the quote.</FieldDescription>
              )}
            </Field>
            {linkLive && (
              <Alert>
                <InfoIcon />
                <AlertDescription>
                  The guest's current link will stop working. Send the quote again after saving.
                </AlertDescription>
              </Alert>
            )}
          </CardContent>
          <CardFooter className="justify-end gap-2 border-t">
            <Button
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate("draft")}
            >
              {busy("draft") && <Spinner data-icon="inline-start" />}
              {busy("draft") ? "Saving…" : "Save draft"}
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {busy("send") && <Spinner data-icon="inline-start" />}
              {busy("send") ? "Sending…" : "Send quote"}
            </Button>
          </CardFooter>
        </form>
      </Card>
      <div className="flex flex-col gap-4">
        <GuestPreview input={input} />
        <Alert>
          <InfoIcon />
          <AlertDescription>Driver pay and expenses are never shown on quotes.</AlertDescription>
        </Alert>
      </div>
      <LinkDialog link={link} guestName={request.guestName} onDone={backToRequest} />
    </div>
  );
}

type LegFieldsProps = {
  leg: LegInput;
  legCount: number;
  today: string;
  error: (field: LegField) => string | undefined;
  onChange: (patch: Partial<LegInput>) => void;
};

function LegFields({ leg, legCount, today, error, onChange }: LegFieldsProps) {
  const id = (field: LegField) => `leg-${leg.direction}-${field}`;
  return (
    <fieldset>
      {/* A legend sits outside the fieldset's flex flow: its margin spaces it, not the gap. */}
      <legend className="mb-3 text-sm font-semibold">
        {legLabel(leg.direction, legCount)} leg
      </legend>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={Boolean(error("serviceDate"))}>
          <FieldLabel htmlFor={id("serviceDate")}>Date</FieldLabel>
          <DatePicker
            id={id("serviceDate")}
            value={leg.serviceDate}
            onChange={(serviceDate) => onChange({ serviceDate })}
            min={today}
            aria-invalid={Boolean(error("serviceDate"))}
          />
          <FieldError>{error("serviceDate")}</FieldError>
        </Field>
        <Field data-invalid={Boolean(error("pickupTime"))}>
          <FieldLabel htmlFor={id("pickupTime")}>Pickup time</FieldLabel>
          <Input
            id={id("pickupTime")}
            type="time"
            value={leg.pickupTime}
            onChange={(event) => onChange({ pickupTime: event.target.value })}
            aria-invalid={Boolean(error("pickupTime"))}
          />
          <FieldError>{error("pickupTime")}</FieldError>
        </Field>
        <Field data-invalid={Boolean(error("pickup"))}>
          <FieldLabel htmlFor={id("pickup")}>Pickup</FieldLabel>
          <Input
            id={id("pickup")}
            maxLength={300}
            value={leg.pickup}
            onChange={(event) => onChange({ pickup: event.target.value })}
            aria-invalid={Boolean(error("pickup"))}
          />
          <FieldError>{error("pickup")}</FieldError>
        </Field>
        <Field data-invalid={Boolean(error("dropoff"))}>
          <FieldLabel htmlFor={id("dropoff")}>Drop-off</FieldLabel>
          <Input
            id={id("dropoff")}
            maxLength={300}
            value={leg.dropoff}
            onChange={(event) => onChange({ dropoff: event.target.value })}
            aria-invalid={Boolean(error("dropoff"))}
          />
          <FieldError>{error("dropoff")}</FieldError>
        </Field>
      </div>
    </fieldset>
  );
}

// What the guest will see on C23, updated as staff type (design p.41).
function GuestPreview({ input }: { input: QuoteInput }) {
  const charge = parseMoney(input.charge);
  return (
    <Card>
      <CardHeader>
        <CardTitle>What the guest sees</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2">
          {input.legs.map((leg) => (
            <Fragment key={leg.direction}>
              <dt className="text-muted-foreground">{legLabel(leg.direction, input.legs.length)}</dt>
              <dd className="text-right">
                {leg.serviceDate ? formatCalendarDate(leg.serviceDate) : "Date not set"}
                {leg.pickupTime ? `, ${formatTime(leg.pickupTime)}` : ""}
              </dd>
            </Fragment>
          ))}
          <dt className="border-t pt-2 font-semibold">Total</dt>
          <dd className="border-t pt-2 text-right font-semibold tabular-nums">
            {charge === null ? "Not set" : `${formatMoney(charge, "USD")} USD`}
          </dd>
        </dl>
        <p className="text-muted-foreground">
          {input.validUntil
            ? `Valid until ${formatCalendarDate(input.validUntil)}.`
            : "Set the date the quote is valid until."}{" "}
          The guest can decline from the link. To accept, they reply to the quote email.
        </p>
        {input.noteToGuest.trim() && (
          <p className="whitespace-pre-line break-words">{input.noteToGuest}</p>
        )}
      </CardContent>
    </Card>
  );
}

type LinkDialogProps = { link: string | null; guestName: string; onDone: () => void };

// Only the link's hash is stored, so this is the one chance to copy it.
function LinkDialog({ link, guestName, onDone }: LinkDialogProps) {
  return (
    <Dialog
      open={link !== null}
      onOpenChange={(open) => {
        if (!open) onDone();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Quote link for {guestName}</DialogTitle>
          <DialogDescription>
            Copy it now and send it to the guest, for example on WhatsApp. It can't be shown
            again, and it replaces any earlier link.
          </DialogDescription>
        </DialogHeader>
        <Input
          readOnly
          aria-label="Quote link"
          value={link ?? ""}
          onFocus={(event) => event.currentTarget.select()}
        />
        <DialogFooter>
          <CopyButton text={link ?? ""} label="Copy link" copiedMessage="Link copied." />
          <DialogClose render={<Button />}>Done</DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
```

- [ ] **Step 4: Write the A31 page**

Create `web/src/routes/admin/_staff/transport/$requestId/quote.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { InfoIcon } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { transferTypeLabel } from "@/features/transport/labels";
import { transportRequestQuery } from "@/features/transport/queries";
import { QuoteForm } from "@/features/transport/quote-form";
import { isGone } from "@/lib/api";

// A31 Create/edit quote for one request.
export const Route = createFileRoute("/admin/_staff/transport/$requestId/quote")({
  component: QuotePage,
});

function QuotePage() {
  const { requestId } = Route.useParams();
  const query = useQuery(transportRequestQuery(requestId));
  const back = (
    <BackLink to="/admin/transport" search={{ request: requestId }}>
      Back to the request
    </BackLink>
  );

  if (query.isPending) {
    return (
      <>
        <PageHeader back={back} title="Quote" />
        <Card className="p-6">
          <Skeleton className="h-96 w-full" />
        </Card>
      </>
    );
  }
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <>
        <PageHeader back={back} title="Quote" />
        <Card>
          <ErrorState
            error={query.error}
            title="This request didn't load"
            onRetry={() => query.refetch()}
            notFound={
              <Empty>
                <EmptyHeader>
                  <EmptyTitle>We couldn't find this request</EmptyTitle>
                  <EmptyDescription>Go back to the list and pick another one.</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Link to="/admin/transport" className={buttonVariants({ variant: "outline" })}>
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

  const request = query.data;
  const description = `${request.reference} · ${request.guestName} · ${transferTypeLabel[request.transferType].toLowerCase()}`;
  if (request.status === "declined") {
    return (
      <>
        <PageHeader back={back} title="Quote" description={description} />
        <Alert>
          <InfoIcon />
          <AlertDescription>This request was declined, so its quote can't be changed.</AlertDescription>
        </Alert>
      </>
    );
  }
  return (
    <>
      <PageHeader
        back={back}
        title={request.quote ? "Edit quote" : "New quote"}
        description={description}
      />
      <QuoteForm request={request} />
    </>
  );
}
```

- [ ] **Step 5: Run the tests to see them pass**

Run `bun run --cwd web dev` once (Ctrl+C after "ready") to regenerate the route tree, then `bun run --cwd web test test/transport-quote.test.tsx`.
Expected: PASS, 8 tests.

- [ ] **Step 6: Run all web tests, lint and typecheck, then commit**

```bash
bun run --cwd web test && bun run lint && bun run typecheck
git add web/src web/test/transport-quote.test.tsx
git commit -m "feat(web): create, edit and send transport quotes (A31)"
```

---

### Task 10: C23 guest quote page

**Files:**
- Create: `web/src/lib/link-token.ts`
- Modify: `web/src/routes/activate.tsx`
- Modify: `web/src/features/transport/queries.ts`
- Create: `web/src/routes/transfer/quote.tsx`
- Test: `web/test/transfer-quote.test.tsx`

**Interfaces:**
- Consumes: `GET /api/v1/public/transport/quotes/:token`, `POST /api/v1/public/transport/quotes/:token/decline` (Task 6); `GuestLayout`, `legLabel`, `transferTypeLabel`.
- Produces: `tokenFromHash(hash: string): string | null` in `link-token.ts`; type `GuestQuote` in `queries.ts`; route `/transfer/quote`.

- [ ] **Step 1: Write the failing tests**

Create `web/test/transfer-quote.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp } from "./app";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const TOKEN = "a".repeat(43);
const QUOTE = `GET /api/v1/public/transport/quotes/${TOKEN}`;
const DECLINE = `POST /api/v1/public/transport/quotes/${TOKEN}/decline`;

const guestQuote = (overrides: Record<string, unknown> = {}) => ({
  reference: "TR-1030",
  guestName: "Mark Ellis",
  transferType: "arrival",
  passengers: 2,
  bags: 3,
  legs: [
    {
      direction: "arrival",
      serviceDate: "2027-03-12",
      pickupTime: "11:45",
      pickup: "LPIA arrivals",
      dropoff: "Paradise Island",
    },
  ],
  chargeMinor: 9500,
  currency: "USD",
  validUntil: "2027-03-01",
  noteToGuest: "Your driver meets you at arrivals.",
  status: "sent",
  ...overrides,
});

test("the guest sees the transfer, the price and how to accept", async () => {
  api = fakeApi({ [QUOTE]: () => json({ data: guestQuote() }) });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "Your transfer quote, TR-1030" })).toBeDefined();
  expect(screen.getByText("$95.00 USD")).toBeDefined();
  expect(screen.getByText("Valid until Mar 1, 2027")).toBeDefined();
  expect(screen.getByText("Mar 12, 2027, pickup 11:45 AM")).toBeDefined();
  expect(screen.getByText("2 passengers · 3 bags")).toBeDefined();
  expect(screen.getByText("To accept, reply to the quote email.")).toBeDefined();
});

test("declining asks first, then shows the quote as declined", async () => {
  let declined = false;
  api = fakeApi({
    [QUOTE]: () => json({ data: guestQuote({ status: declined ? "declined" : "sent" }) }),
    [DECLINE]: () => {
      declined = true;
      return noContent();
    },
  });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
  fireEvent.click(await screen.findByRole("button", { name: "Decline quote" }));
  expect(await screen.findByText("You declined this quote")).toBeDefined();
});

test("an expired quote says so and offers a new request", async () => {
  api = fakeApi({ [QUOTE]: () => json({ data: guestQuote({ status: "expired" }) }) });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByText("This quote has expired")).toBeDefined();
  expect(screen.getByText(/It was valid until Mar 1, 2027\./)).toBeDefined();
  expect(screen.getByRole("link", { name: "Request a new quote" }).getAttribute("href")).toBe(
    "/transfer",
  );
});

test("a replaced or unknown link explains itself", async () => {
  api = fakeApi({
    [QUOTE]: () =>
      apiError(404, "LINK_INVALID", "This link isn't valid. It may have been replaced by a newer quote."),
  });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByText("This link isn't valid")).toBeDefined();
});

test("a link without a token asks the server nothing", async () => {
  api = fakeApi({});
  renderApp("/transfer/quote");
  expect(await screen.findByText("This link isn't valid")).toBeDefined();
  expect(api.requests).toEqual([]);
});

test("a failed load offers a retry", async () => {
  api = fakeApi({ [QUOTE]: () => apiError(400, "BAD_REQUEST", "That didn't work.") });
  renderApp(`/transfer/quote#token=${TOKEN}`);
  expect(await screen.findByText("Your quote didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});
```

- [ ] **Step 2: Run the tests to see them fail**

Run: `bun run --cwd web test test/transfer-quote.test.tsx`
Expected: FAIL, "Page not found".

- [ ] **Step 3: Share the token reader**

Create `web/src/lib/link-token.ts`:

```ts
// Emailed links carry their token after the # (/activate#token=..., /transfer/quote#token=...),
// so it never reaches a server log or a Referer header.
export const tokenFromHash = (hash: string) =>
  new URLSearchParams(hash.replace(/^#/, "")).get("token");
```

In `web/src/routes/activate.tsx`, delete the local `const tokenFromHash = ...` line and add `import { tokenFromHash } from "@/lib/link-token";` to the imports. Its comment above `Route` already explains the `#`.

- [ ] **Step 4: Add the guest quote type**

Append to `web/src/features/transport/queries.ts`:

```ts
// C23: the client-safe quote a guest's link opens.
export type GuestQuote = InferResponseType<
  (typeof client.public.transport.quotes)[":token"]["$get"]
>["data"];
```

- [ ] **Step 5: Write the C23 page**

Create `web/src/routes/transfer/quote.tsx`:

```tsx
import { type UseQueryResult, useMutation, useQuery } from "@tanstack/react-query";
import { createFileRoute, Link, useLocation } from "@tanstack/react-router";
import { useState } from "react";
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
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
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
import { GuestLayout } from "@/features/transport/guest-layout";
import { legLabel, transferTypeLabel } from "@/features/transport/labels";
import type { GuestQuote } from "@/features/transport/queries";
import { ApiError, client, expectOk, readJson } from "@/lib/api";
import { formatCalendarDate, formatTime } from "@/lib/format";
import { tokenFromHash } from "@/lib/link-token";
import { formatMoney } from "@/lib/money";

// C23 Transport quote, read only until Stage 4 adds accept and pay. The emailed or copied link
// is /transfer/quote#token=...
export const Route = createFileRoute("/transfer/quote")({ component: GuestQuotePage });

function GuestQuotePage() {
  const hash = useLocation({ select: (location) => location.hash });
  // Read once, like the activation page: the token is the only key to this quote.
  const [token] = useState(() => tokenFromHash(hash) ?? "");
  const quote = useQuery({
    queryKey: ["guest-quote", token],
    queryFn: async () =>
      (await readJson(client.public.transport.quotes[":token"].$get({ param: { token } }))).data,
    enabled: token.length > 0,
  });
  return (
    <GuestLayout label="Transfer quote">
      <QuoteContent token={token} query={quote} />
    </GuestLayout>
  );
}

function QuoteContent({ token, query }: { token: string; query: UseQueryResult<GuestQuote> }) {
  const refused = query.error instanceof ApiError && query.error.code === "LINK_INVALID";
  if (!token || refused) return <InvalidLink />;
  if (query.isPending) return <QuoteSkeleton />;
  if (query.isLoadingError) {
    return (
      <ErrorState
        error={query.error}
        title="Your quote didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  const quote = query.data;
  if (quote.status === "expired") return <Expired validUntil={quote.validUntil} />;
  if (quote.status === "declined") return <Declined />;
  return <QuoteDetails quote={quote} token={token} onChange={() => query.refetch()} />;
}

function QuoteSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <Skeleton className="h-10 w-2/3" />
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px]">
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    </div>
  );
}

function GuestMessage({ title, body, action }: { title: string; body: string; action: string }) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{body}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Link to="/transfer" className={buttonVariants()}>
          {action}
        </Link>
      </EmptyContent>
    </Empty>
  );
}

function InvalidLink() {
  return (
    <GuestMessage
      title="This link isn't valid"
      body="It may have been replaced by a newer quote. Check your email for the latest link, or send a new request."
      action="Request a transfer"
    />
  );
}

function Expired({ validUntil }: { validUntil: string }) {
  return (
    <GuestMessage
      title="This quote has expired"
      body={`It was valid until ${formatCalendarDate(validUntil)}. Send a new request and we'll quote again.`}
      action="Request a new quote"
    />
  );
}

function Declined() {
  return (
    <GuestMessage
      title="You declined this quote"
      body="We've let Ka'Mello Escapes know. To travel with us later, send a new request."
      action="Request a transfer"
    />
  );
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

type QuoteDetailsProps = { quote: GuestQuote; token: string; onChange: () => void };

function QuoteDetails({ quote, token, onChange }: QuoteDetailsProps) {
  const party =
    quote.bags === null
      ? count(quote.passengers, "passenger", "passengers")
      : `${count(quote.passengers, "passenger", "passengers")} · ${count(quote.bags, "bag", "bags")}`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">
          Your transfer quote, {quote.reference}
        </h1>
        <p className="text-base text-muted-foreground">
          For {quote.guestName} · sent by Ka'Mello Escapes
        </p>
      </div>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_280px] md:items-start">
        <Card>
          <CardHeader>
            <CardTitle>Your transfer</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[minmax(6rem,max-content)_minmax(0,1fr)] gap-x-6 gap-y-3 text-sm">
              <dt className="text-muted-foreground">Type</dt>
              <dd>{transferTypeLabel[quote.transferType]}</dd>
              {quote.legs.map((leg) => (
                <div key={leg.direction} className="contents">
                  <dt className="text-muted-foreground">{legLabel(leg.direction, quote.legs.length)}</dt>
                  <dd className="break-words">
                    <span className="block">
                      {formatCalendarDate(leg.serviceDate)}, pickup {formatTime(leg.pickupTime)}
                    </span>
                    <span className="block text-muted-foreground">
                      {leg.pickup} → {leg.dropoff}
                    </span>
                  </dd>
                </div>
              ))}
              <dt className="text-muted-foreground">Party</dt>
              <dd>{party}</dd>
            </dl>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Price</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="text-2xl font-semibold tabular-nums">
              {formatMoney(quote.chargeMinor, quote.currency)} {quote.currency}
            </p>
            <p className="text-sm text-muted-foreground">
              Valid until {formatCalendarDate(quote.validUntil)}
            </p>
            {quote.noteToGuest && (
              <p className="text-sm whitespace-pre-line break-words">{quote.noteToGuest}</p>
            )}
            <p className="text-sm">To accept, reply to the quote email.</p>
          </CardContent>
          <CardFooter>
            <DeclineQuote token={token} onChange={onChange} />
          </CardFooter>
        </Card>
      </div>
    </>
  );
}

function DeclineQuote({ token, onChange }: { token: string; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const decline = useMutation({
    mutationFn: () =>
      expectOk(client.public.transport.quotes[":token"].decline.$post({ param: { token } })),
    onSuccess: () => {
      setOpen(false);
      onChange();
    },
    onError: (error) => {
      toast.add({ type: "error", title: "The quote wasn't declined", description: error.message });
      // The quote may have expired meanwhile; show its current state.
      onChange();
    },
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant="outline" />}>Decline</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Decline this quote?</AlertDialogTitle>
          <AlertDialogDescription>
            We'll let Ka'Mello Escapes know. This can't be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            variant="destructive"
            disabled={decline.isPending}
            onClick={() => decline.mutate()}
          >
            {decline.isPending && <Spinner data-icon="inline-start" />}
            Decline quote
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 6: Run the tests to see them pass**

Run `bun run --cwd web dev` once (Ctrl+C after "ready") to regenerate the route tree, then `bun run --cwd web test test/transfer-quote.test.tsx test/activation.test.tsx`.
Expected: PASS, all tests in both files (activation proves the shared token reader still works).

- [ ] **Step 7: Run all web tests, lint and typecheck, then commit**

```bash
bun run --cwd web test && bun run lint && bun run typecheck
git add web/src web/test/transfer-quote.test.tsx
git commit -m "feat(web): let guests open and decline a transfer quote (C23)"
```

---

### Task 11: Real browser walkthrough, design check and docs

**Files:**
- Modify: `docs/ROADMAP.md`
- Modify: `DECISIONS.local.md`
- Fix files: only what the walkthrough or design scan finds

This task proves in a real browser what the tests fake: the API, the database, the email worker and the screens together.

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

- [ ] **Step 2: Start the app**

Start `bun run dev:api` and `bun run dev:web` in the background. The API's email worker prints or delivers emails as it does today for invitations.

- [ ] **Step 3: Walk the guest and staff flow with agent-browser**

Use the `agent-browser` skill (project rule: never the browse MCP). Take screenshots into `/home/abdul-rehman/kamello-stage2-screenshots/` at 1280px and 390px wide.

1. As a guest, open `/transfer`. Submit a round trip with a child-seat note. Confirm the reference shows and focus lands on "Request sent". Submit an arrival-only request too.
2. Submit six requests quickly from one browser and confirm the sixth shows "Too many requests from this connection. Try again in 15 minutes."
3. Sign in as staff. Open Transportation. Confirm both requests are listed newest first with status New. Try the Status, Type and service-date filters, then Clear filters.
4. Open the round trip in the panel (A30). Reload the page: the panel reopens. Check the Return section reverses pickup and drop-off.
5. Create quote (A31): set pickup times, $170.00, valid until next week, a note. Confirm the preview follows the typing. Save draft, then send by Copy link. Copy the link from the dialog.
6. In a second agent-browser session (no staff cookies), open the link. Confirm C23 shows the legs, "$170.00 USD", the note and "To accept, reply to the quote email." Confirm no staff names or costs appear anywhere on the page.
7. Back as staff, edit the quote's charge and save. Confirm the warning showed first, the request is New again, and the guest's old link now shows "This link isn't valid".
8. Send the quote by email. Confirm the worker handles one quote email whose link opens C23.
9. As the guest, decline. Confirm "You declined this quote", and that A29 now lists the request as Declined with "by the guest" in the panel.
10. Decline the arrival-only request from A30 as staff. Confirm the panel turns read only.
11. Keyboard pass on C22, A29, A30, A31 and C23: every control reachable with Tab, focus visible, dialogs keep focus and return it on Escape.

If a step fails, fix the code with a test that fails without the fix, rerun Step 1, and repeat the step.

- [ ] **Step 4: Design scan**

Run `impeccable detect` on the live pages C22, C23 (sent, expired, declined), A29 (list, empty), A30 and A31, at 1280px and 390px, as in Stage 1d. Fix every finding the new screens cause, with a test where it is behavior, and rescan until clean. Note any finding that comes from existing app-wide tokens instead of fixing it, and report it.

- [ ] **Step 5: Update the roadmap**

In `docs/ROADMAP.md`, Stage 2:

- Tick `C22 Guest transport request (public form, rate limited)`, `A29 Transportation requests, A30 Request details` and `A31 Create/edit quote`.
- Add under them: `- C23 Transport quote, read only (details, decline, expired and declined states). Accept and pay arrive in Stage 4.`
- Leave `Booking operations from Stage 1, running end to end on staging` unticked, and set the Overview status for Stage 2 to "In progress": staging waits on the hosting and domain decision.

- [ ] **Step 6: Log decisions made during the build**

Add an entry to `DECISIONS.local.md` under today's date for every choice made while building that the plan did not fix (with who decided and why), and for every walkthrough or design-scan fix.

- [ ] **Step 7: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs: mark Stage 2 transport requests and quotes as built"
```

`DECISIONS.local.md` is git-ignored and is not committed. Do not push or open a pull request unless the user asks.
