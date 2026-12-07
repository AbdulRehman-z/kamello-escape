import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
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
    clientId: uuid()
      .notNull()
      .references(() => clients.id),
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
  (t) => [index().on(t.clientId)],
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
