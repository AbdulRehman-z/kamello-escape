import { type SQL, sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  char,
  check,
  customType,
  date,
  index,
  integer,
  pgEnum,
  pgSequence,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Column names are camelCase here and snake_case in Postgres (casing: "snake_case").

const id = () => uuid().primaryKey().defaultRandom();
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp({ withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
// Drizzle's built-in jsonb calls JSON.stringify, and Bun's Postgres driver encodes again,
// so Postgres stores a JSON string instead of an object. Pass the value through untouched:
// Bun encodes it on write and decodes it on read.
const jsonb = <T>() => customType<{ data: T; driverData: T }>({ dataType: () => "jsonb" })();

// Optimistic locking: edits send the version they read; a mismatch is a 409.
const version = () => integer().notNull().default(1);

export const userRole = pgEnum("user_role", ["owner", "admin", "client"]);
export type Role = (typeof userRole.enumValues)[number];

// users, sessions, accounts, verifications follow Better Auth's required fields.
export const users = pgTable(
  "users",
  {
    id: id(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    role: userRole().notNull().default("client"),
    // Set by a privileged admin in A50. A deactivated account can't sign in.
    deactivatedAt: timestamp({ withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [check("users_email_lowercase", sql`${t.email} = lower(${t.email})`)],
);

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    password: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: id(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index().on(t.identifier)],
);

export const clientStatus = pgEnum("client_status", ["active", "inactive", "archived"]);

export const clients = pgTable(
  "clients",
  {
    id: id(),
    // Set when the client activates their portal invitation.
    userId: uuid()
      .unique()
      .references(() => users.id),
    name: text().notNull(),
    email: text().notNull().unique(),
    phone: text(),
    address: text(),
    status: clientStatus().notNull().default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    check("clients_email_lowercase", sql`${t.email} = lower(${t.email})`),
    index().on(t.status),
    index().on(t.createdAt),
  ],
);

export const invitations = pgTable(
  "invitations",
  {
    id: id(),
    // A row invites a client to the portal or a staff member to the admin, never both.
    clientId: uuid().references(() => clients.id),
    userId: uuid().references(() => users.id),
    // SHA-256 of the token. The token itself is only ever in the emailed link.
    tokenHash: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    consumedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    createdBy: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    index().on(t.clientId),
    index().on(t.userId),
    check("invitations_one_target", sql`(${t.clientId} IS NULL) <> (${t.userId} IS NULL)`),
  ],
);

// Append-only. A trigger (migration 0001) rejects UPDATE and DELETE.
export const auditEvents = pgTable(
  "audit_events",
  {
    id: id(),
    actorUserId: uuid().references(() => users.id),
    action: text().notNull(),
    entityType: text().notNull(),
    entityId: uuid(),
    metadata: jsonb<Record<string, unknown>>().notNull().default({}),
    ipAddress: text(),
    requestId: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.entityType, t.entityId),
    index().on(t.createdAt),
    // Serves the per-account sign-in lockout count (auth/sign-in-hooks.ts).
    index("audit_events_failed_sign_in_idx")
      .on(sql`(${t.metadata}->>'email')`, t.createdAt)
      .where(sql`${t.action} = 'user.sign_in_failed'`),
  ],
);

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
export const bookingStatus = pgEnum("booking_status", [
  "draft",
  "pending",
  "confirmed",
  "completed",
]);

export const bookings = pgTable(
  "bookings",
  {
    id: id(),
    reference: text().notNull().unique().default(sql`'BK-' || nextval('booking_reference_seq')`),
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
    check(
      "booking_components_cost_range",
      sql`${t.costMinor} IS NULL OR ${minorInRange(t.costMinor)}`,
    ),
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
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [index().on(t.bookingId)],
);

// Booking documents (A20). Files live in R2; this row says what each one is and who may see it.
export const documentCategory = pgEnum("document_category", [
  "confirmation",
  "itinerary",
  "ticket",
  "voucher",
  "signed_agreement",
  "supplier_record",
  "other",
]);

// Set from the file's first bytes, never from the browser's claim (bookings/documents.ts).
export const documentMimeType = pgEnum("document_mime_type", [
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

export const documents = pgTable(
  "documents",
  {
    id: id(),
    bookingId: uuid()
      .notNull()
      .references(() => bookings.id),
    fileName: text().notNull(),
    category: documentCategory().notNull(),
    mimeType: documentMimeType().notNull(),
    sizeBytes: integer().notNull(),
    checksumSha256: text().notNull(),
    objectKey: text().notNull().unique(),
    // Staff-only until someone chooses to share it with the client.
    visibleToClient: boolean().notNull().default(false),
    uploadedBy: uuid()
      .notNull()
      .references(() => users.id),
    // Archived, never deleted: a signed agreement is part of the payment record.
    archivedAt: timestamp({ withTimezone: true }),
    archivedBy: uuid().references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    version: version(),
  },
  (t) => [
    index().on(t.bookingId),
    check(
      "documents_size_range",
      sql`${t.sizeBytes} BETWEEN 1 AND ${sql.raw(String(DOCUMENT_MAX_BYTES))}`,
    ),
  ],
);

// Readable transport references: TR-1001, TR-1002, ... A rolled-back insert leaves a gap.
export const transportReferenceSeq = pgSequence("transport_reference_seq", { startWith: 1001 });

export const transferType = pgEnum("transfer_type", ["arrival", "departure", "round_trip"]);
export type TransferType = (typeof transferType.enumValues)[number];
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
export const quoteSendMethod = pgEnum("quote_send_method", ["email", "link"]);
export const legDirection = pgEnum("leg_direction", ["arrival", "departure"]);
export type LegDirection = (typeof legDirection.enumValues)[number];

// $100,000.00. A single transfer never costs more; anything larger is a typing mistake.
export const MAX_QUOTE_MINOR = 10_000_000;

// "14:10": a local wall-clock time in the request's time zone.
const localTimeFormat = (column: AnyPgColumn) => sql`${column} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`;

// All three values present when the transfer type needs them, all absent otherwise.
const tripFields = (needed: SQL, flight: AnyPgColumn, day: AnyPgColumn, time: AnyPgColumn) =>
  sql`CASE WHEN ${needed} THEN num_nonnulls(${flight}, ${day}, ${time}) = 3 ELSE num_nonnulls(${flight}, ${day}, ${time}) = 0 END`;

// C22 guest requests. Guests have no account, so contact details live on the request.
export const transportRequests = pgTable(
  "transport_requests",
  {
    id: id(),
    reference: text().notNull().unique().default(sql`'TR-' || nextval('transport_reference_seq')`),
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
    // What the guest pays for the whole transfer. A trigger (migration 0012) keeps it fixed once
    // the quote is accepted.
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
const valueForType = (type: AnyPgColumn, bps: AnyPgColumn, minor: AnyPgColumn, minMinor: number) =>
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
