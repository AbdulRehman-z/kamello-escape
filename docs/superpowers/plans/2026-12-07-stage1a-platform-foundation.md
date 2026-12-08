# Stage 1a: Platform Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A running Bun/Hono API on PostgreSQL with migrations, the Handover PRD's API conventions, Better Auth sign-in for staff and clients, the first-owner seed, and the client and invitation endpoints behind A08–A12 and C02.

**Architecture:** One repo with Bun workspaces `api/` and `web/`. The API is a modular monolith: Hono routes call Drizzle directly, Better Auth owns sign-in, sessions and password reset under `/api/v1/auth/*`, and our own code owns invitations and activation. PostgreSQL 18 runs locally through `podman-compose`. The web app gets its own plan (Stage 1b); this plan leaves `web/` as an empty workspace.

**Tech Stack:** Bun 1.4, Hono 4.13, Drizzle ORM 0.45 with `drizzle-orm/bun-sql` (Bun's built-in Postgres client, no extra driver), drizzle-kit 0.31, Better Auth 1.7, Zod 4, Biome, TypeScript 7, Podman.

**Spec:** `KaMello_Phase1_Developer_Handover_PRD.docx` (§1, §2 A01–A04 and A08–A12, §3 C01–C04, §5, §6), `AGENTS.md`, `docs/ROADMAP.md` Stage 1.

## Global Constraints

- Use `type`, never `interface`. No `any`. No non-null assertions (`!`) to silence the compiler.
- Validate all external input (requests, env vars) with Zod at the boundary and derive types from the schema.
- Money is integer minor units plus ISO currency code. (No money tables in this plan.)
- Every endpoint checks role; `/me` routes take identity from the session only.
- Never put secrets in source, logs or responses. `.env` files are git-ignored except `.env.example` and `api/.env.test` (local test values only).
- Audit events are never updated or deleted. A database trigger enforces this.
- All mutable tables have `id` (UUID), `created_at`, `updated_at`, `version`. Timestamps are `timestamptz`, stored in UTC.
- API base `/api/v1`. Lists return `{data, meta:{page,limit,total}}` with `limit` max 100. Errors return `{error:{code,message,fieldErrors,requestId}}`.
- Status codes: 400 malformed, 401 unauthenticated, 403 forbidden, 404 absent or inaccessible, 409 conflict, 410 gone (expired or used token), 422 validation, 429 throttled.
- Use `podman` / `podman-compose`, never Docker.
- No dependency when Bun, Hono or an installed package already does the job. Password hashing uses `Bun.password` (Argon2id). Token hashing uses `Bun.CryptoHasher`.

## Decisions taken in this plan (flag to the client if they disagree)

1. **Roles are a column, not a table.** `users.role` is a Postgres enum: `owner` (privileged admin), `admin` (authorized admin), `client`. The PRD lists a `roles` table, but "admin roles and permissions" is still an open decision (§7). A column is enough for three fixed roles. A table can replace it if the client asks for custom roles.
2. **Better Auth route names.** Better Auth serves `/api/v1/auth/sign-in/email`, `/sign-out`, `/get-session`, `/request-password-reset`, `/reset-password`, `/change-password`. The PRD's `/auth/login` etc. are marked "proposed". We keep Better Auth's names and document them in the OpenAPI spec (Stage 5). `/api/v1/auth/activate` is ours.
3. **Invitation links carry the token in the URL fragment** (`/activate#token=...`) so it never reaches server or proxy logs.
4. **Email without Brevo keys.** `mailer.send` posts to Brevo when `BREVO_API_KEY` is set. Without it, development and test print the message to stdout, and production refuses to start (env validation). Templates, dedupe keys and retries through pg-boss come in Stage 1d.
5. **Tables arrive with their feature.** This plan creates `users`, `sessions`, `accounts`, `verifications`, `clients`, `invitations`, `audit_events`. Bookings, suppliers, components, passengers and documents come in Stage 1c.
6. **Better Auth tables have no `version` column.** `sessions`, `accounts` and `verifications` are written only by Better Auth, which would never increment a version, so the column would mean nothing. Approved by the user on 7 December 2026 as an exception to the "all mutable tables have `version`" rule.

## Follow-up plans (written after this one ships)

- **1b Web shell and auth screens:** Vite + TanStack Router + TanStack Query + Tailwind + shadcn/ui with the prototype tokens; A01–A04, C01–C04, C02; typed Hono RPC client. Uses the `impeccable` skill and screenshots before delivery.
- **1c Bookings domain:** suppliers (A22, A23), bookings (A13–A16), components (A17, A18), passengers (A19), with admin screens, plus admin client screens A08–A12.
- **1d Infrastructure adapters:** R2 signed storage and documents (A20), Brevo templates with dedupe and retry, pg-boss smoke test on Bun, A50 admin access settings.

## File map

```
package.json                      root workspace + scripts (exists, rewritten in Task 1)
compose.yaml                      podman-compose Postgres 18 (exists, rewritten in Task 1)
db/init.sql                       creates the kamello_test database on first start
biome.json                        lint + format config
.gitignore                        (exists, rewritten in Task 1)
.env.example                      documented env vars, no secret values
.github/workflows/ci.yml          lint, typecheck, migration check, tests
api/package.json                  (exists with deps installed, scripts added in Task 1)
api/tsconfig.json
api/bunfig.toml                   test preload
api/.env.test                     local test env (no real secrets)
api/drizzle.config.ts
api/drizzle/                      generated SQL migrations
api/src/env.ts                    Zod-validated env
api/src/db/schema.ts              Drizzle tables
api/src/db/client.ts              db instance + Tx type
api/src/db/migrate.ts             runs migrations
api/src/db/errors.ts              isUniqueViolation()
api/src/http/errors.ts            AppError + common errors
api/src/http/validate.ts          Zod → Hono validator, 422 shape
api/src/http/list.ts              list query schema, meta, LIKE escaping
api/src/http/types.ts             PublicEnv, StaffEnv, SessionUser
api/src/audit.ts                  writeAudit()
api/src/email/mailer.ts           Brevo send / dev stdout
api/src/email/messages.ts         invitation + reset email text
api/src/auth/password.ts          Argon2id hash/verify
api/src/auth/auth.ts              Better Auth config
api/src/auth/require-role.ts      session + role middleware
api/src/auth/users.ts             createUserWithPassword()
api/src/auth/tokens.ts            newToken(), hashToken()
api/src/clients/queries.ts        findClient(), parseId()
api/src/clients/routes.ts         /api/v1/clients
api/src/invitations/service.ts    createInvitation()
api/src/invitations/routes.ts     /api/v1/invitations/:id/revoke
api/src/invitations/activation.ts /api/v1/auth/activate
api/src/app.ts                    Hono app, error handling, route mounting
api/src/index.ts                  Bun server entry
api/src/scripts/seed-owner.ts     first privileged admin
api/test/setup.ts                 migrate + truncate
api/test/helpers.ts               request helpers, signIn, makeUser
api/test/*.test.ts
```

---

### Task 1: Workspace, tooling and local database

**Files:**
- Modify: `package.json`, `compose.yaml`, `.gitignore`, `api/package.json`
- Create: `db/init.sql`, `biome.json`, `.env.example`, `api/tsconfig.json`, `api/.env.test`, `api/bunfig.toml`, `api/src/index.ts`, `.github/workflows/ci.yml`

**Interfaces:**
- Produces: root scripts `db:up`, `db:down`, `lint`, `typecheck`, `test`; api scripts `dev`, `typecheck`, `db:generate`, `db:check`, `db:migrate`, `seed:owner`. Postgres on `localhost:5460`, databases `kamello` and `kamello_test`, user/password `kamello`/`kamello`.

Current state: `package.json`, `compose.yaml`, `.gitignore`, `api/package.json` and `web/package.json` already exist and `api/` dependencies are installed (`hono`, `drizzle-orm`, `better-auth`, `pg-boss`, `zod`; dev `drizzle-kit`, `typescript`, `@types/bun`). Overwrite the files with the content below.

- [ ] **Step 1: Write root files**

`package.json`:
```json
{
  "name": "kamello-escape",
  "private": true,
  "workspaces": ["api", "web"],
  "scripts": {
    "db:up": "podman-compose up -d",
    "db:down": "podman-compose down",
    "dev:api": "bun run --cwd api dev",
    "lint": "biome check .",
    "typecheck": "bun run --cwd api typecheck",
    "test": "bun run --cwd api test"
  }
}
```

`compose.yaml`:
```yaml
# Local development database. Start with `bun run db:up` (runs podman-compose).
services:
  postgres:
    image: docker.io/library/postgres:18
    environment:
      POSTGRES_USER: kamello
      POSTGRES_PASSWORD: kamello
      POSTGRES_DB: kamello
    ports:
      - "5460:5432"
    volumes:
      - pgdata:/var/lib/postgresql
      - ./db/init.sql:/docker-entrypoint-initdb.d/init.sql:ro,Z
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U kamello"]
      interval: 5s
      retries: 10
volumes:
  pgdata:
```

`db/init.sql`:
```sql
-- Runs once, when the volume is first created.
CREATE DATABASE kamello_test OWNER kamello;
```

`.gitignore`:
```
node_modules
dist
.env
.env.*
!.env.example
!api/.env.test
*.tsbuildinfo
```

`.env.example` (copy to `api/.env` for local development):
```
# Local development values. Production values live in the host's secret manager.
NODE_ENV=development
PORT=3000
DATABASE_URL=postgres://kamello:kamello@localhost:5460/kamello
# At least 32 random characters: `openssl rand -base64 32`
BETTER_AUTH_SECRET=
API_ORIGIN=http://localhost:3000
WEB_ORIGIN=http://localhost:5173
EMAIL_FROM=no-reply@example.com
EMAIL_FROM_NAME=Ka'Mello Escapes
# Required in production. Without it, development prints emails to the console.
BREVO_API_KEY=
```

- [ ] **Step 2: Install Biome and write its config**

Run: `bun add -d @biomejs/biome` (from repo root)

`biome.json`:
```json
{
  "files": {
    "includes": ["**", "!design", "!.impeccable", "!**/drizzle/meta", "!docs"]
  },
  "formatter": { "indentStyle": "space", "lineWidth": 100 },
  "linter": {
    "rules": {
      "recommended": true,
      "suspicious": { "noExplicitAny": "error" },
      "style": { "noNonNullAssertion": "error", "useConsistentTypeDefinitions": { "level": "error", "options": { "style": "type" } } }
    }
  },
  "javascript": { "formatter": { "quoteStyle": "double", "semicolons": "always" } }
}
```

- [ ] **Step 3: Write api config files**

`api/package.json` (keep the installed dependency versions; add `scripts`):
```json
{
  "name": "api",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "bun --watch src/index.ts",
    "start": "bun src/index.ts",
    "test": "bun test",
    "typecheck": "tsc",
    "db:generate": "drizzle-kit generate",
    "db:check": "drizzle-kit check",
    "db:migrate": "bun src/db/migrate.ts",
    "seed:owner": "bun src/scripts/seed-owner.ts"
  },
  "dependencies": {
    "better-auth": "^1.7.30",
    "drizzle-orm": "^0.45.4",
    "hono": "^4.13.23",
    "pg-boss": "^12.41.0",
    "zod": "^4.6.7"
  },
  "devDependencies": {
    "@types/bun": "^1.4.5",
    "drizzle-kit": "^0.31.11",
    "typescript": "^7.0.2"
  }
}
```

`api/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ESNext",
    "module": "Preserve",
    "moduleResolution": "bundler",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["bun"]
  },
  "include": ["src", "test", "drizzle.config.ts"]
}
```

`api/bunfig.toml`:
```toml
[test]
preload = ["./test/setup.ts"]
```

`api/.env.test` (Bun loads it automatically under `bun test`; real env vars override it, which CI uses):
```
DATABASE_URL=postgres://kamello:kamello@localhost:5460/kamello_test
BETTER_AUTH_SECRET=test-secret-test-secret-test-secret-123
API_ORIGIN=http://localhost:3000
WEB_ORIGIN=http://localhost:5173
EMAIL_FROM=no-reply@example.com
```

`api/src/index.ts` (temporary, replaced in Task 5):
```ts
export default { port: 3000, fetch: () => new Response("ok") };
```

- [ ] **Step 4: Write CI**

`.github/workflows/ci.yml`:
```yaml
name: CI
on: [push, pull_request]
jobs:
  check:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:18
        env:
          POSTGRES_USER: kamello
          POSTGRES_PASSWORD: kamello
          POSTGRES_DB: kamello_test
        ports: ["5460:5432"]
        options: >-
          --health-cmd "pg_isready -U kamello" --health-interval 5s --health-retries 10
    steps:
      - uses: actions/checkout@v4
      - uses: oven-sh/setup-bun@v2
      - run: bun install --frozen-lockfile
      - run: bun run lint
      - run: bun run typecheck
      - run: bun run --cwd api db:check
      - run: bun run test
```

- [ ] **Step 5: Start the database and verify**

Run: `bun run db:up && podman-compose ps`
Expected: `postgres` container `healthy`.

Run: `podman-compose exec postgres psql -U kamello -c '\l'`
Expected: list includes `kamello` and `kamello_test`.

Run: `bun run lint && bun run typecheck`
Expected: both pass.

- [ ] **Step 6: Commit**

```bash
git add package.json bun.lock compose.yaml db/init.sql biome.json .gitignore .env.example .github api/package.json api/tsconfig.json api/bunfig.toml api/.env.test api/src/index.ts web/package.json
git commit -m "chore: set up Bun workspace, Biome, CI and podman Postgres"
```

---

### Task 2: Env validation, schema, migrations and append-only audit table

**Files:**
- Create: `api/src/env.ts`, `api/src/db/schema.ts`, `api/src/db/client.ts`, `api/src/db/migrate.ts`, `api/drizzle.config.ts`, `api/drizzle/*`, `api/test/setup.ts`
- Test: `api/test/schema.test.ts`

**Interfaces:**
- Produces: `env` (typed config); `db` (Drizzle instance); `type Tx` (transaction handle); tables `users`, `sessions`, `accounts`, `verifications`, `clients`, `invitations`, `auditEvents`; enums `userRole`, `clientStatus`; `type Role = "owner" | "admin" | "client"`.

- [ ] **Step 1: Write env.ts**

`api/src/env.ts`:
```ts
import { z } from "zod";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.url(),
    BETTER_AUTH_SECRET: z.string().min(32),
    API_ORIGIN: z.url(),
    WEB_ORIGIN: z.url(),
    EMAIL_FROM: z.email(),
    EMAIL_FROM_NAME: z.string().min(1).default("Ka'Mello Escapes"),
    BREVO_API_KEY: z.string().min(1).optional(),
  })
  .refine((e) => e.NODE_ENV !== "production" || e.BREVO_API_KEY, {
    message: "BREVO_API_KEY is required in production",
    path: ["BREVO_API_KEY"],
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  // Print which variables are wrong, never their values.
  console.error(z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
```

Note: an empty `BREVO_API_KEY=` in a `.env` file reads as `""` and fails `.min(1)`. Leave the line out, or delete it, when you have no key.

- [ ] **Step 2: Write the schema**

`api/src/db/schema.ts`:
```ts
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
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
    metadata: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: text(),
    requestId: text(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.entityType, t.entityId), index().on(t.createdAt)],
);
```

- [ ] **Step 3: Write db client, migrator and drizzle config**

`api/src/db/client.ts`:
```ts
import { drizzle } from "drizzle-orm/bun-sql";
import { env } from "../env";
import * as schema from "./schema";

export const db = drizzle(env.DATABASE_URL, { schema, casing: "snake_case" });

// The handle passed to db.transaction() callbacks.
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
```

`api/src/db/migrate.ts`:
```ts
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { db } from "./client";

await migrate(db, { migrationsFolder: `${import.meta.dir}/../../drizzle` });
console.info("Migrations applied");
process.exit(0);
```

`api/drizzle.config.ts`:
```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  casing: "snake_case",
});
```

- [ ] **Step 4: Generate migrations**

Run: `cd api && bun run db:generate --name init`
Expected: `drizzle/0000_init.sql` created with all seven tables.

Run: `bun run db:generate --custom --name append_only_audit`
Expected: empty `drizzle/0001_append_only_audit.sql`. Fill it:
```sql
CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: this table is append-only', TG_OP, TG_TABLE_NAME;
END $$;
--> statement-breakpoint
CREATE TRIGGER audit_events_append_only
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_change();
```

- [ ] **Step 5: Write test setup**

`api/test/setup.ts`:
```ts
import { beforeAll, beforeEach } from "bun:test";
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { db } from "../src/db/client";

beforeAll(async () => {
  await migrate(db, { migrationsFolder: `${import.meta.dir}/../drizzle` });
});

// TRUNCATE skips row-level triggers, so the append-only audit table can be cleared in tests.
beforeEach(async () => {
  await db.execute(
    sql`TRUNCATE audit_events, invitations, clients, verifications, accounts, sessions, users CASCADE`,
  );
});
```

- [ ] **Step 6: Write the failing schema test**

`api/test/schema.test.ts`:
```ts
import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, clients } from "../src/db/schema";

// Drizzle query builders are thenables, not Promises, so `.execute()` gives `rejects` a real
// Promise. Drizzle wraps the Postgres error; the database's own message is on `cause`.
const rejectedBy = (pattern: RegExp) => ({ cause: { message: expect.stringMatching(pattern) } });

test("audit events cannot be updated or deleted", async () => {
  const [event] = await db
    .insert(auditEvents)
    .values({ action: "test.created", entityType: "test" })
    .returning();
  if (!event) throw new Error("insert returned nothing");

  await expect(
    db.update(auditEvents).set({ action: "changed" }).where(eq(auditEvents.id, event.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
  await expect(
    db.delete(auditEvents).where(eq(auditEvents.id, event.id)).execute(),
  ).rejects.toMatchObject(rejectedBy(/append-only/));
});

test("client email must be stored lowercase", async () => {
  await expect(
    db.insert(clients).values({ name: "A", email: "Mixed@Example.com" }).execute(),
  ).rejects.toMatchObject(rejectedBy(/clients_email_lowercase/));
});
```

- [ ] **Step 7: Run tests**

Run: `bun run test` (repo root)
Expected: 2 pass. If the migration is missing, the first test fails with "relation audit_events does not exist" or the trigger test resolves instead of rejecting.

Run: `bun run --cwd api db:check && bun run typecheck && bun run lint`
Expected: all pass.

- [ ] **Step 8: Commit**

```bash
git add api/src/env.ts api/src/db api/drizzle.config.ts api/drizzle api/test
git commit -m "feat(api): add env validation, core schema and append-only audit events"
```

---

### Task 3: HTTP conventions (errors, validation, lists, audit helper)

**Files:**
- Create: `api/src/http/errors.ts`, `api/src/http/validate.ts`, `api/src/http/list.ts`, `api/src/http/types.ts`, `api/src/audit.ts`
- Test: `api/test/http.test.ts`

**Interfaces:**
- Consumes: `db`, `Tx`, `auditEvents`, `Role` (Task 2).
- Produces:
  - `class AppError(status, code: string, message: string, fieldErrors?: FieldErrors)`; `type FieldErrors = Record<string, string[]>`; `notFound(): AppError`; `versionConflict(): AppError`.
  - `validate(target, schema)`: Hono validator middleware, throws `AppError(422, "VALIDATION_FAILED", ...)`.
  - `listQuery` (Zod object: `page`, `limit`, `q`); `pageMeta(page, limit, total)`; `likePattern(q: string): string`; `offset(page, limit): number`.
  - `type SessionUser = { id: string; email: string; name: string; role: Role }`; `type PublicEnv = { Variables: { requestId: string } }` for routes anyone can call; `type StaffEnv = { Variables: { requestId: string; user: SessionUser } }` for routes behind `requireRole`, so `c.get("user")` only compiles where a session is guaranteed.
  - `errorResponse(err, c)`: the `app.onError` handler; `routeNotFound(c)`.
  - `writeAudit(tx: Tx | typeof db, event: AuditInput): Promise<void>` where `AuditInput = { actorUserId: string | null; action: string; entityType: string; entityId?: string; metadata?: Record<string, unknown>; requestId?: string }`.

- [ ] **Step 1: Write the failing test**

`api/test/http.test.ts`:
```ts
import { expect, spyOn, test } from "bun:test";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { requestId } from "hono/request-id";
import { z } from "zod";
import { AppError, errorResponse, routeNotFound } from "../src/http/errors";
import { likePattern, listQuery, pageMeta } from "../src/http/list";
import type { PublicEnv } from "../src/http/types";
import { validate } from "../src/http/validate";

const app = new Hono<PublicEnv>()
  .use(requestId())
  .post("/things", validate("json", z.object({ name: z.string().min(2) })), (c) =>
    c.json({ name: c.req.valid("json").name }, 201),
  )
  .get("/boom", () => {
    throw new AppError(409, "EMAIL_TAKEN", "That email is already in use.");
  })
  .get("/csrf", () => {
    throw new HTTPException(403, { message: "Forbidden" });
  })
  .get("/query-failed", () => {
    throw new DrizzleQueryError(
      "insert into sessions (token) values ($1)",
      ["secret-session-token"],
      new Error("duplicate key value violates unique constraint"),
    );
  })
  .get("/crash", () => {
    throw new Error("database password=hunter2");
  });
app.onError(errorResponse);
app.notFound(routeNotFound);

const post = (body: string) =>
  app.request("/things", { method: "POST", headers: { "content-type": "application/json" }, body });

test("invalid body returns 422 with field errors and a request id", async () => {
  const res = await post(JSON.stringify({ name: "x" }));
  expect(res.status).toBe(422);
  const body = await res.json();
  expect(body.error.code).toBe("VALIDATION_FAILED");
  expect(body.error.fieldErrors.name).toHaveLength(1);
  expect(typeof body.error.requestId).toBe("string");
});

test("malformed JSON returns 400", async () => {
  const res = await post("{not json");
  expect(res.status).toBe(400);
  expect((await res.json()).error.code).toBe("BAD_REQUEST");
});

test("AppError keeps its status and code", async () => {
  const res = await app.request("/boom");
  expect(res.status).toBe(409);
  expect((await res.json()).error).toMatchObject({ code: "EMAIL_TAKEN", fieldErrors: {} });
});

test("Hono 403 (failed CSRF check) keeps its status in the error shape", async () => {
  const res = await app.request("/csrf");
  expect(res.status).toBe(403);
  expect((await res.json()).error.code).toBe("FORBIDDEN");
});

test("unexpected errors return 500 without leaking the message", async () => {
  const res = await app.request("/crash");
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain("hunter2");
});

test("a failed query is logged without its bound values", async () => {
  const log = spyOn(console, "error").mockImplementation(() => {});
  const res = await app.request("/query-failed");
  const logged = JSON.stringify(log.mock.calls);
  log.mockRestore();

  expect(res.status).toBe(500);
  expect(logged).not.toContain("secret-session-token");
  expect(logged).toContain("duplicate key value");
});

test("unknown route returns the error shape", async () => {
  const res = await app.request("/nope");
  expect(res.status).toBe(404);
  expect((await res.json()).error.code).toBe("NOT_FOUND");
});

test("list query applies defaults and caps limit at 100", () => {
  expect(listQuery.parse({})).toEqual({ page: 1, limit: 25 });
  expect(listQuery.safeParse({ limit: "101" }).success).toBe(false);
  expect(pageMeta(2, 25, 60)).toEqual({ page: 2, limit: 25, total: 60 });
});

test("likePattern escapes wildcards", () => {
  expect(likePattern("50%_off\\")).toBe("%50\\%\\_off\\\\%");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `bun run test test/http.test.ts`
Expected: FAIL, cannot resolve `../src/http/errors`.

- [ ] **Step 3: Write the implementation**

`api/src/http/types.ts`:
```ts
import type { Role } from "../db/schema";

export type SessionUser = { id: string; email: string; name: string; role: Role };

// Routes anyone can call (auth, activation). There is no signed-in user here.
export type PublicEnv = { Variables: { requestId: string } };

// Routes behind requireRole(). The middleware sets `user`, so handlers can rely on it.
export type StaffEnv = { Variables: { requestId: string; user: SessionUser } };
```

`api/src/http/errors.ts`:
```ts
import { DrizzleQueryError } from "drizzle-orm/errors";
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { PublicEnv } from "./types";

export type FieldErrors = Record<string, string[]>;

export class AppError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly fieldErrors: FieldErrors = {},
  ) {
    super(message);
  }
}

export const notFound = () => new AppError(404, "NOT_FOUND", "We could not find that record.");

export const versionConflict = () =>
  new AppError(
    409,
    "VERSION_CONFLICT",
    "Someone else changed this record. Reload to see the latest version, then try again.",
  );

function body(c: Context<PublicEnv>, code: string, message: string, fieldErrors: FieldErrors = {}) {
  return { error: { code, message, fieldErrors, requestId: c.get("requestId") } };
}

export function errorResponse(err: Error, c: Context<PublicEnv>) {
  if (err instanceof AppError) {
    return c.json(body(c, err.code, err.message, err.fieldErrors), err.status);
  }
  // Hono raises these for malformed JSON (400) and failed CSRF checks (403).
  if (err instanceof HTTPException) {
    const code = err.status === 403 ? "FORBIDDEN" : "BAD_REQUEST";
    const status = err.status === 403 ? 403 : 400;
    return c.json(body(c, code, err.message || "The request could not be read."), status);
  }
  // Log with the request id; never send internal details to the caller.
  console.error({ requestId: c.get("requestId"), error: loggable(err) });
  return c.json(body(c, "INTERNAL", "Something went wrong on our side. Try again."), 500);
}

// A failed query's message lists its bound values, which can include session tokens.
// Log the SQL and the database's reason instead.
function loggable(err: Error) {
  if (err instanceof DrizzleQueryError) {
    const reason = err.cause instanceof Error ? err.cause.stack : String(err.cause);
    return { query: err.query, reason };
  }
  return err.stack ?? String(err);
}

export function routeNotFound(c: Context<PublicEnv>) {
  return c.json(body(c, "NOT_FOUND", "That address does not exist."), 404);
}
```

`api/src/http/validate.ts`:
```ts
import type { ValidationTargets } from "hono";
import { validator } from "hono/validator";
import type { z } from "zod";
import { AppError, type FieldErrors } from "./errors";

// Hono validator backed by a Zod schema. Route handlers read the result with c.req.valid(target).
export function validate<Target extends keyof ValidationTargets, Schema extends z.ZodType>(
  target: Target,
  schema: Schema,
) {
  return validator(target, (value): z.output<Schema> => {
    const result = schema.safeParse(value);
    if (result.success) return result.data;

    const fieldErrors: FieldErrors = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join(".") || "_form";
      fieldErrors[key] ??= [];
      fieldErrors[key].push(issue.message);
    }
    throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", fieldErrors);
  });
}
```

`api/src/http/list.ts`:
```ts
import { z } from "zod";

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  q: z.string().trim().min(1).max(200).optional(),
});

export const offset = (page: number, limit: number) => (page - 1) * limit;

export const pageMeta = (page: number, limit: number, total: number) => ({ page, limit, total });

// Turns user text into a safe ILIKE "contains" pattern.
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
```

`api/src/audit.ts`:
```ts
import type { db, Tx } from "./db/client";
import { auditEvents } from "./db/schema";

export type AuditInput = {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
};

// Call inside the same transaction as the change it records.
export async function writeAudit(tx: Tx | typeof db, event: AuditInput) {
  await tx.insert(auditEvents).values(event);
}
```

- [ ] **Step 4: Run tests**

Run: `bun run test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add api/src/http api/src/audit.ts api/test/http.test.ts
git commit -m "feat(api): add error shape, validation, list helpers and audit writer"
```

---

### Task 4: Email sender, password hashing and token helpers

**Files:**
- Create: `api/src/email/mailer.ts`, `api/src/email/messages.ts`, `api/src/auth/password.ts`, `api/src/auth/tokens.ts`
- Test: `api/test/auth-helpers.test.ts`

**Interfaces:**
- Consumes: `env`.
- Produces:
  - `type Email = { to: string; subject: string; text: string; html: string }`; `mailer.send(email: Email): Promise<void>` (an object so tests can `spyOn(mailer, "send")`).
  - `invitationEmail(to: string, name: string, url: string, expiresAt: Date): Email`; `passwordResetEmail(to: string, url: string): Email`.
  - `hashPassword(password: string): Promise<string>`; `verifyPassword({ hash, password }): Promise<boolean>`.
  - `newToken(): { token: string; hash: string }`; `hashToken(token: string): string`.

- [ ] **Step 1: Write the failing test**

`api/test/auth-helpers.test.ts`:
```ts
import { expect, test } from "bun:test";
import { hashPassword, verifyPassword } from "../src/auth/password";
import { hashToken, newToken } from "../src/auth/tokens";
import { invitationEmail } from "../src/email/messages";

test("passwords hash with Argon2id and verify", async () => {
  const hash = await hashPassword("correct horse battery");
  expect(hash.startsWith("$argon2id$")).toBe(true);
  expect(await verifyPassword({ hash, password: "correct horse battery" })).toBe(true);
  expect(await verifyPassword({ hash, password: "wrong password!!" })).toBe(false);
});

test("tokens are random and stored only as a hash", () => {
  const a = newToken();
  const b = newToken();
  expect(a.token).not.toBe(b.token);
  expect(a.token.length).toBeGreaterThanOrEqual(43);
  expect(a.hash).toBe(hashToken(a.token));
  expect(a.hash).not.toContain(a.token);
});

test("invitation email escapes the client name in HTML", () => {
  const email = invitationEmail("a@example.com", "<b>Ann</b>", "https://x/activate#token=t", new Date());
  expect(email.html).not.toContain("<b>Ann</b>");
  expect(email.html).toContain("&lt;b&gt;Ann&lt;/b&gt;");
  expect(email.text).toContain("https://x/activate#token=t");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `bun run test test/auth-helpers.test.ts`
Expected: FAIL, cannot resolve `../src/auth/password`.

- [ ] **Step 3: Write the implementation**

`api/src/auth/password.ts`:
```ts
// Bun.password uses Argon2id by default; set it explicitly so a default change cannot weaken it.
export const hashPassword = (password: string) =>
  Bun.password.hash(password, { algorithm: "argon2id" });

export const verifyPassword = ({ hash, password }: { hash: string; password: string }) =>
  Bun.password.verify(password, hash);
```

`api/src/auth/tokens.ts`:
```ts
export const hashToken = (token: string) =>
  new Bun.CryptoHasher("sha256").update(token).digest("hex");

// 32 random bytes, URL-safe. Store only the hash; the token goes in the link.
export function newToken() {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
  return { token, hash: hashToken(token) };
}
```

`api/src/email/mailer.ts`:
```ts
import { env } from "../env";

export type Email = { to: string; subject: string; text: string; html: string };

async function sendWithBrevo(apiKey: string, email: Email) {
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME },
      to: [{ email: email.to }],
      subject: email.subject,
      textContent: email.text,
      htmlContent: email.html,
    }),
  });
  if (!res.ok) {
    // Status only: the response body can echo the recipient.
    throw new Error(`Brevo rejected the email with status ${res.status}`);
  }
}

export const mailer = {
  async send(email: Email) {
    if (env.BREVO_API_KEY) return sendWithBrevo(env.BREVO_API_KEY, email);
    // env.ts guarantees a key in production, so this branch is development and test only.
    console.info(`[email to ${email.to}] ${email.subject}\n${email.text}`);
  },
};
```

`api/src/email/messages.ts`:
```ts
import type { Email } from "./mailer";

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch] ?? ch);

const formatDate = (d: Date) =>
  d.toLocaleString("en-US", { timeZone: "America/Nassau", dateStyle: "long", timeStyle: "short" });

export function invitationEmail(to: string, name: string, url: string, expiresAt: Date): Email {
  const expires = formatDate(expiresAt);
  return {
    to,
    subject: "Your Ka'Mello Escapes client portal invitation",
    text: `Hello ${name},\n\nSet your password to open your Ka'Mello Escapes client portal:\n${url}\n\nThis link works once and expires ${expires} (Nassau time).\n\nIf you did not expect this email, you can ignore it.`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>Set your password to open your Ka'Mello Escapes client portal:</p><p><a href="${escapeHtml(url)}">Activate my account</a></p><p>This link works once and expires ${escapeHtml(expires)} (Nassau time).</p><p>If you did not expect this email, you can ignore it.</p>`,
  };
}

export function passwordResetEmail(to: string, url: string): Email {
  return {
    to,
    subject: "Reset your Ka'Mello Escapes password",
    text: `Use this link to choose a new password:\n${url}\n\nIt expires in 1 hour. If you did not ask for this, ignore this email and your password stays the same.`,
    html: `<p>Use this link to choose a new password:</p><p><a href="${escapeHtml(url)}">Reset my password</a></p><p>It expires in 1 hour. If you did not ask for this, ignore this email and your password stays the same.</p>`,
  };
}
```

- [ ] **Step 4: Run tests**

Run: `bun run test`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add api/src/email api/src/auth/password.ts api/src/auth/tokens.ts api/test/auth-helpers.test.ts
git commit -m "feat(api): add Brevo mailer, Argon2id hashing and token helpers"
```

---

### Task 5: Better Auth, role middleware, app assembly and owner seed

**Files:**
- Create: `api/src/auth/auth.ts`, `api/src/auth/require-role.ts`, `api/src/auth/users.ts`, `api/src/app.ts`, `api/src/scripts/seed-owner.ts`, `api/test/helpers.ts`
- Modify: `api/src/index.ts`
- Test: `api/test/auth.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  - `auth` (Better Auth instance).
  - `requireRole(...roles: Role[])`: middleware; sets `c.var.user`; throws 401 `UNAUTHENTICATED` or 403 `FORBIDDEN`.
  - `createUserWithPassword(tx: Tx | typeof db, input: { email: string; name: string; role: Role; password: string }): Promise<{ id: string }>`.
  - `app` and `type AppType`.
  - Test helpers: `api(path, init?)`, `json(method, path, body, cookie?)`, `makeUser(role, overrides?)` returning `{ id, email, password }`, `signIn(email, password): Promise<string>` returning a `Cookie` header value.

- [ ] **Step 1: Write the failing test**

`api/test/helpers.ts`:
```ts
import { expect } from "bun:test";
import { app } from "../src/app";
import { createUserWithPassword } from "../src/auth/users";
import { db } from "../src/db/client";
import type { Role } from "../src/db/schema";
import { env } from "../src/env";

// Better Auth checks Origin on state-changing requests, like a browser would send.
// Rate limits are keyed by IP, so each request gets its own address unless a test pins one.
export const api = (path: string, init: RequestInit = {}) =>
  app.request(path, {
    ...init,
    headers: { origin: env.WEB_ORIGIN, "x-forwarded-for": crypto.randomUUID(), ...init.headers },
  });

export const json = (method: string, path: string, body: unknown, cookie?: string) =>
  api(path, {
    method,
    headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });

let counter = 0;
export async function makeUser(role: Role, overrides: { email?: string } = {}) {
  counter += 1;
  const email = overrides.email ?? `${role}${counter}@example.com`;
  const password = "a-long-test-password";
  const { id } = await createUserWithPassword(db, { email, name: `Test ${role}`, role, password });
  return { id, email, password };
}

export async function signIn(email: string, password: string) {
  const res = await json("POST", "/api/v1/auth/sign-in/email", { email, password });
  expect(res.status).toBe(200);
  // Turn Set-Cookie headers into one Cookie header.
  return res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
}
```

`api/test/auth.test.ts`:
```ts
import { expect, test } from "bun:test";
import { db } from "../src/db/client";
import { users } from "../src/db/schema";
import { api, json, makeUser, signIn } from "./helpers";

test("owner signs in and the session carries the role", async () => {
  const owner = await makeUser("owner");
  const cookie = await signIn(owner.email, owner.password);
  const res = await api("/api/v1/auth/get-session", { headers: { cookie } });
  expect(res.status).toBe(200);
  const session = await res.json();
  expect(session.user.role).toBe("owner");
});

test("wrong password is rejected", async () => {
  const owner = await makeUser("owner");
  const res = await json("POST", "/api/v1/auth/sign-in/email", {
    email: owner.email,
    password: "not-the-password",
  });
  expect(res.status).toBe(401);
});

test("public sign-up is disabled", async () => {
  const res = await json("POST", "/api/v1/auth/sign-up/email", {
    email: "new@example.com",
    password: "a-long-test-password",
    name: "New",
  });
  expect(res.ok).toBe(false);
  expect(await db.$count(users)).toBe(0);
});

test("sign-in is rate limited per IP after 5 attempts a minute", async () => {
  const owner = await makeUser("owner");
  const attempt = () =>
    api("/api/v1/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
      body: JSON.stringify({ email: owner.email, password: "not-the-password" }),
    });
  for (let i = 0; i < 5; i++) expect((await attempt()).status).toBe(401);
  expect((await attempt()).status).toBe(429);
});

test("password reset request answers the same for unknown emails", async () => {
  const res = await json("POST", "/api/v1/auth/request-password-reset", {
    email: "nobody@example.com",
    redirectTo: "http://localhost:5173/reset-password",
  });
  expect(res.status).toBe(200);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `bun run test test/auth.test.ts`
Expected: FAIL, cannot resolve `../src/app`.

- [ ] **Step 3: Write Better Auth config**

`api/src/auth/auth.ts`:
```ts
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "../db/client";
import { accounts, sessions, users, verifications } from "../db/schema";
import { passwordResetEmail } from "../email/messages";
import { mailer } from "../email/mailer";
import { env } from "../env";
import { hashPassword, verifyPassword } from "./password";

export const auth = betterAuth({
  appName: "Ka'Mello Escapes",
  baseURL: env.API_ORIGIN,
  basePath: "/api/v1/auth",
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN],
  database: drizzleAdapter(db, {
    provider: "pg",
    usePlural: true,
    schema: { users, sessions, accounts, verifications },
  }),
  advanced: { database: { generateId: "uuid" } },
  user: {
    additionalFields: {
      // input: false stops anyone setting their own role through Better Auth endpoints.
      role: { type: "string", required: true, defaultValue: "client", input: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    disableSignUp: true, // staff create clients; clients join by invitation only
    minPasswordLength: 12,
    maxPasswordLength: 128,
    password: { hash: hashPassword, verify: verifyPassword },
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await mailer.send(passwordResetEmail(user.email, url));
    },
  },
  rateLimit: {
    enabled: true, // Better Auth turns it off outside production unless set
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 15 * 60, max: 3 },
    },
  },
});
```

`api/src/auth/require-role.ts`:
```ts
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { userRole, type Role } from "../db/schema";
import { AppError } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { auth } from "./auth";

const roleSchema = z.enum(userRole.enumValues);

export const requireRole = (...allowed: Role[]) =>
  createMiddleware<StaffEnv>(async (c, next) => {
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) throw new AppError(401, "UNAUTHENTICATED", "Your session has ended. Sign in again.");

    const role = roleSchema.parse(session.user.role);
    if (!allowed.includes(role)) {
      throw new AppError(403, "FORBIDDEN", "You do not have access to this.");
    }

    c.set("user", { id: session.user.id, email: session.user.email, name: session.user.name, role });
    await next();
  });

export const requireStaff = () => requireRole("owner", "admin");
```

`api/src/auth/users.ts`:
```ts
import type { db, Tx } from "../db/client";
import { accounts, users, type Role } from "../db/schema";
import { hashPassword } from "./password";

type NewUser = { email: string; name: string; role: Role; password: string };

// Creates a user with an email/password login in the shape Better Auth reads.
// Used by the owner seed and by invitation activation, since public sign-up is off.
export async function createUserWithPassword(tx: Tx | typeof db, input: NewUser) {
  const [user] = await tx
    .insert(users)
    .values({ email: input.email.trim().toLowerCase(), name: input.name, role: input.role })
    .returning({ id: users.id });
  if (!user) throw new Error("User insert returned no row");

  await tx.insert(accounts).values({
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password: await hashPassword(input.password),
  });
  return user;
}
```

- [ ] **Step 4: Write the app and entry point**

`api/src/app.ts`:
```ts
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { auth } from "./auth/auth";
import { env } from "./env";
import { errorResponse, routeNotFound } from "./http/errors";
import type { PublicEnv } from "./http/types";

export const app = new Hono<PublicEnv>()
  .use(requestId())
  .use(secureHeaders())
  // Rejects form posts from other sites. JSON from other origins is already blocked: there is no CORS.
  .use(csrf({ origin: env.WEB_ORIGIN }))
  .on(["GET", "POST"], "/api/v1/auth/*", (c) => auth.handler(c.req.raw));

app.onError(errorResponse);
app.notFound(routeNotFound);

export type AppType = typeof app;
```

`api/src/index.ts`:
```ts
import { app } from "./app";
import { env } from "./env";

export default { port: env.PORT, fetch: app.fetch };
```

- [ ] **Step 5: Write the owner seed**

`api/src/scripts/seed-owner.ts`:
```ts
// Creates the first privileged admin. Usage:
//   OWNER_EMAIL=owner@example.com OWNER_NAME="Jane Doe" OWNER_PASSWORD='...' bun run seed:owner
import { eq } from "drizzle-orm";
import { z } from "zod";
import { createUserWithPassword } from "../auth/users";
import { db } from "../db/client";
import { users } from "../db/schema";

const input = z
  .object({
    OWNER_EMAIL: z.email(),
    OWNER_NAME: z.string().trim().min(1),
    OWNER_PASSWORD: z.string().min(12).max(128),
  })
  .safeParse(process.env);

if (!input.success) {
  console.error(z.prettifyError(input.error));
  process.exit(1);
}

const email = input.data.OWNER_EMAIL.toLowerCase();
const existing = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
if (existing.length > 0) {
  console.error(`A user with ${email} already exists. Nothing changed.`);
  process.exit(1);
}

const owner = await createUserWithPassword(db, {
  email,
  name: input.data.OWNER_NAME,
  role: "owner",
  password: input.data.OWNER_PASSWORD,
});
console.info(`Owner created: ${owner.id}`);
process.exit(0);
```

- [ ] **Step 6: Run tests**

Run: `bun run test`
Expected: all pass. If sign-in returns 403 "invalid origin", check that `helpers.ts` sends `origin: env.WEB_ORIGIN`. If the rate-limit test never sees 429, Better Auth is not reading `x-forwarded-for`: set `advanced.ipAddress.ipAddressHeaders: ["x-forwarded-for"]` in `auth.ts`. In production the reverse proxy must overwrite that header, never pass a client-supplied one through. If Better Auth reports a missing field, compare its error with the `users`/`sessions`/`accounts`/`verifications` columns in Task 2.

- [ ] **Step 7: Manual check against the dev database**

```bash
cp .env.example api/.env   # then set BETTER_AUTH_SECRET and delete the empty BREVO_API_KEY line
bun run --cwd api db:migrate
OWNER_EMAIL=owner@example.com OWNER_NAME="Test Owner" OWNER_PASSWORD='a-long-dev-password' bun run --cwd api seed:owner
bun run dev:api &
curl -s -i -X POST localhost:3000/api/v1/auth/sign-in/email -H 'content-type: application/json' -H 'origin: http://localhost:5173' -d '{"email":"owner@example.com","password":"a-long-dev-password"}' | head -20
```
Expected: `HTTP/1.1 200`, a `set-cookie` with `HttpOnly` and `SameSite=Lax`. Stop the server afterwards.

- [ ] **Step 8: Commit**

```bash
git add api/src/auth api/src/app.ts api/src/index.ts api/src/scripts api/test/helpers.ts api/test/auth.test.ts
git commit -m "feat(api): add Better Auth sign-in, role middleware and owner seed"
```

---

### Task 6: Clients API (A08–A11)

**Files:**
- Create: `api/src/db/errors.ts`, `api/src/clients/queries.ts`, `api/src/clients/routes.ts`
- Modify: `api/src/app.ts` (mount routes)
- Test: `api/test/clients.test.ts`

**Interfaces:**
- Consumes: `requireStaff`, `validate`, `listQuery`, `likePattern`, `offset`, `pageMeta`, `AppError`, `notFound`, `versionConflict`, `writeAudit`, `clients`.
- Produces: `clientRoutes` mounted at `/api/v1/clients`:
  - `GET /` query `page, limit, q, status` → `{ data: ClientDto[], meta }`, sorted `created_at desc, id desc`.
  - `POST /` body `{ name, email, phone?, address? }` → 201 `{ data: ClientDto }`; 409 `EMAIL_TAKEN`.
  - `GET /:id` → `{ data: ClientDto }`.
  - `PATCH /:id` body `{ version, name?, email?, phone?, address?, status? ("active" | "inactive") }` → `{ data: ClientDto }`; 409 `VERSION_CONFLICT` or `EMAIL_TAKEN`.
  - `POST /:id/archive` → 204.
  - `type ClientDto = { id, name, email, phone, address, status, portalActive: boolean, createdAt, updatedAt, version }`.
  - `toClientDto(row)` exported from `routes.ts`; `findClient(id): Promise<ClientRow>` (throws 404) and `parseId(raw): string` (throws 404 on a malformed UUID) exported from `queries.ts`.

- [ ] **Step 1: Write the failing test**

`api/test/clients.test.ts`:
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
  json("POST", "/api/v1/clients", body, cookie);

test("staff creates a client with a normalized email and an audit event", async () => {
  const res = await create({ name: "Tamika Rolle", email: "  Tamika.Rolle@Example.com " });
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({ email: "tamika.rolle@example.com", status: "active", version: 1, portalActive: false });
  const events = await db.select().from(auditEvents);
  expect(events.map((e) => e.action)).toContain("client.created");
});

test("duplicate email is a 409 regardless of case", async () => {
  await create({ name: "A", email: "a@example.com" });
  const res = await create({ name: "B", email: "A@EXAMPLE.COM" });
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("EMAIL_TAKEN");
});

test("invalid input is rejected without creating anything", async () => {
  const res = await create({ name: "", email: "not-an-email" });
  expect(res.status).toBe(422);
  const { error } = await res.json();
  expect(Object.keys(error.fieldErrors).sort()).toEqual(["email", "name"]);
  const list = await (await api("/api/v1/clients", { headers: { cookie: staff } })).json();
  expect(list.meta.total).toBe(0);
});

test("list searches, filters and paginates", async () => {
  for (const name of ["Ann Major", "Bob Moss", "Ann Pinder"]) {
    await create({ name, email: `${name.replace(" ", ".")}@example.com` });
  }
  const res = await api("/api/v1/clients?q=ann&limit=1&page=2", { headers: { cookie: staff } });
  const body = await res.json();
  expect(body.meta).toEqual({ page: 2, limit: 1, total: 2 });
  expect(body.data).toHaveLength(1);
});

test("edit with a stale version is a 409", async () => {
  const { data } = await (await create({ name: "C", email: "c@example.com" })).json();
  const first = await json("PATCH", `/api/v1/clients/${data.id}`, { version: 1, name: "C2" }, staff);
  expect(first.status).toBe(200);
  expect((await first.json()).data.version).toBe(2);
  const stale = await json("PATCH", `/api/v1/clients/${data.id}`, { version: 1, name: "C3" }, staff);
  expect(stale.status).toBe(409);
  expect((await stale.json()).error.code).toBe("VERSION_CONFLICT");
});

test("archive hides nothing from history and returns 204", async () => {
  const { data } = await (await create({ name: "D", email: "d@example.com" })).json();
  const res = await api(`/api/v1/clients/${data.id}/archive`, { method: "POST", headers: { cookie: staff } });
  expect(res.status).toBe(204);
  const after = await (await api(`/api/v1/clients/${data.id}`, { headers: { cookie: staff } })).json();
  expect(after.data.status).toBe("archived");
});

test("unknown or malformed id is a 404", async () => {
  const res = await api("/api/v1/clients/not-a-uuid", { headers: { cookie: staff } });
  expect(res.status).toBe(404);
});

test("clients and anonymous callers cannot use admin client routes", async () => {
  const client = await makeUser("client");
  const clientCookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/clients", { headers: { cookie: clientCookie } })).status).toBe(403);
  expect((await api("/api/v1/clients")).status).toBe(401);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `bun run test test/clients.test.ts`
Expected: FAIL, routes return 404.

- [ ] **Step 3: Write the routes**

`api/src/db/errors.ts` (bookings and suppliers reuse it in Stage 1c):
```ts
const pgCode = (e: unknown) =>
  typeof e === "object" && e !== null && "code" in e ? String(e.code) : undefined;

// True when Postgres rejected a write because of a unique constraint (SQLSTATE 23505).
// Drizzle wraps driver errors, so the code can sit on the error or on its cause.
export function isUniqueViolation(err: unknown) {
  const cause = typeof err === "object" && err !== null && "cause" in err ? err.cause : undefined;
  return pgCode(err) === "23505" || pgCode(cause) === "23505";
}
```

`api/src/clients/queries.ts`:
```ts
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/client";
import { clients } from "../db/schema";
import { notFound } from "../http/errors";

const uuid = z.uuid();

// A malformed id is "absent" to the caller, so it maps to 404 rather than 422.
export function parseId(raw: string) {
  const parsed = uuid.safeParse(raw);
  if (!parsed.success) throw notFound();
  return parsed.data;
}

export async function findClient(id: string) {
  const [row] = await db.select().from(clients).where(eq(clients.id, id));
  if (!row) throw notFound();
  return row;
}
```

`api/src/clients/routes.ts`:
```ts
import { and, count, desc, eq, ilike, or, type SQL, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { db } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { clients } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { findClient, parseId } from "./queries";

type ClientRow = typeof clients.$inferSelect;

export const toClientDto = (row: ClientRow) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone,
  address: row.address,
  status: row.status,
  portalActive: row.userId !== null,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  version: row.version,
});

const email = z.email().transform((e) => e.toLowerCase());
const optionalText = z.string().trim().max(500).optional();

const createBody = z.object({
  name: z.string().trim().min(1).max(200),
  email: z.string().trim().pipe(email),
  phone: z.string().trim().max(50).optional(),
  address: optionalText,
});

const patchBody = createBody.partial().extend({
  version: z.number().int().positive(),
  // "archived" goes through POST /:id/archive so it is always audited as an archive.
  status: z.enum(["active", "inactive"]).optional(),
});

const listParams = listQuery.extend({ status: z.enum(clients.status.enumValues).optional() });

const emailTaken = () =>
  new AppError(409, "EMAIL_TAKEN", "Another client already uses this email.", {
    email: ["Another client already uses this email."],
  });

export const clientRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .get("/", validate("query", listParams), async (c) => {
    const { page, limit, q, status } = c.req.valid("query");
    const filters: SQL[] = [];
    if (q) {
      const pattern = likePattern(q);
      const match = or(ilike(clients.name, pattern), ilike(clients.email, pattern));
      if (match) filters.push(match);
    }
    if (status) filters.push(eq(clients.status, status));
    const where = and(...filters);

    const [rows, [totalRow]] = await Promise.all([
      db
        .select()
        .from(clients)
        .where(where)
        .orderBy(desc(clients.createdAt), desc(clients.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(clients).where(where),
    ]);
    return c.json({ data: rows.map(toClientDto), meta: pageMeta(page, limit, totalRow?.total ?? 0) });
  })
  .post("/", validate("json", createBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    try {
      const row = await db.transaction(async (tx) => {
        const [created] = await tx.insert(clients).values(body).returning();
        if (!created) throw new Error("Client insert returned no row");
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "client.created",
          entityType: "client",
          entityId: created.id,
          requestId: c.get("requestId"),
        });
        return created;
      });
      return c.json({ data: toClientDto(row) }, 201);
    } catch (err) {
      if (isUniqueViolation(err)) throw emailTaken();
      throw err;
    }
  })
  .get("/:id", async (c) => {
    const row = await findClient(parseId(c.req.param("id")));
    return c.json({ data: toClientDto(row) });
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    try {
      const row = await db.transaction(async (tx) => {
        const [updated] = await tx
          .update(clients)
          .set({ ...changes, version: version + 1 })
          .where(and(eq(clients.id, id), eq(clients.version, version)))
          .returning();
        if (!updated) {
          await findClient(id); // throws 404 when the client does not exist
          throw versionConflict();
        }
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "client.updated",
          entityType: "client",
          entityId: id,
          metadata: { fields: Object.keys(changes) },
          requestId: c.get("requestId"),
        });
        return updated;
      });
      return c.json({ data: toClientDto(row) });
    } catch (err) {
      if (isUniqueViolation(err)) throw emailTaken();
      throw err;
    }
  })
  .post("/:id/archive", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(clients)
        // Bump version so an edit opened before the archive cannot silently undo it.
        .set({ status: "archived", version: sql`${clients.version} + 1` })
        .where(eq(clients.id, id))
        .returning({ id: clients.id });
      if (!row) throw notFound();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "client.archived",
        entityType: "client",
        entityId: id,
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [ ] **Step 4: Mount the routes**

In `api/src/app.ts`, add the import and chain the route after the auth handler:
```ts
import { clientRoutes } from "./clients/routes";
```
```ts
  .on(["GET", "POST"], "/api/v1/auth/*", (c) => auth.handler(c.req.raw))
  .route("/api/v1/clients", clientRoutes);
```

- [ ] **Step 5: Run tests**

Run: `bun run test && bun run typecheck && bun run lint`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add api/src/db/errors.ts api/src/clients api/src/app.ts api/test/clients.test.ts
git commit -m "feat(api): add staff client endpoints with search, versioned edits and archive"
```

---

### Task 7: Invitations and activation (A12, C02)

**Files:**
- Create: `api/src/invitations/service.ts`, `api/src/invitations/routes.ts`, `api/src/invitations/activation.ts`
- Modify: `api/src/app.ts`, `api/src/clients/routes.ts` (add `POST /:id/invitations`, which calls the service)
- Test: `api/test/invitations.test.ts`

**Interfaces:**
- Consumes: `newToken`, `hashToken`, `mailer`, `invitationEmail`, `createUserWithPassword`, `writeAudit`, `requireStaff`, `findClient` and `parseId` from `api/src/clients/queries.ts`.
- Produces:
  - `POST /api/v1/clients/:id/invitations` (staff) → 201 `{ data: { id, url, expiresAt } }`. Revokes earlier open invitations for that client. 409 `ALREADY_ACTIVE` if the client already has a portal login; 409 `CLIENT_ARCHIVED` if archived.
  - `POST /api/v1/invitations/:id/revoke` (staff) → 204; 404 if unknown; 409 `INVITATION_CLOSED` if already used or revoked.
  - `POST /api/v1/auth/activate/preview` body `{ token }` → `{ data: { name, email } }`; 410 `INVITATION_INVALID` for unknown, used, revoked or expired.
  - `POST /api/v1/auth/activate` body `{ token, password }` (password 12–128 chars) → 204; same 410.
  - `INVITATION_TTL_HOURS = 72`.

- [ ] **Step 1: Write the failing test**

`api/test/invitations.test.ts`:
```ts
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { invitations } from "../src/db/schema";
import { mailer } from "../src/email/mailer";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let clientId = "";
const sendSpy = spyOn(mailer, "send");

beforeEach(async () => {
  sendSpy.mockReset();
  sendSpy.mockResolvedValue(undefined);
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  const res = await json("POST", "/api/v1/clients", { name: "Marcus Pinder", email: "m.pinder@example.com" }, staff);
  clientId = (await res.json()).data.id;
});
afterEach(() => sendSpy.mockReset());

const invite = () => json("POST", `/api/v1/clients/${clientId}/invitations`, {}, staff);
const tokenFrom = (url: string) => new URL(url).hash.replace("#token=", "");
const activate = (token: string, password = "a-brand-new-password") =>
  json("POST", "/api/v1/auth/activate", { token, password });

test("invitation emails a single-use link and activation lets the client sign in", async () => {
  const res = await invite();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data.url).toContain("/activate#token=");
  expect(sendSpy).toHaveBeenCalledTimes(1);

  const token = tokenFrom(data.url);
  const preview = await json("POST", "/api/v1/auth/activate/preview", { token });
  expect((await preview.json()).data).toEqual({ name: "Marcus Pinder", email: "m.pinder@example.com" });

  expect((await activate(token)).status).toBe(204);
  const cookie = await signIn("m.pinder@example.com", "a-brand-new-password");
  const session = await (await api("/api/v1/auth/get-session", { headers: { cookie } })).json();
  expect(session.user.role).toBe("client");

  const reuse = await activate(token);
  expect(reuse.status).toBe(410);
  expect((await reuse.json()).error.code).toBe("INVITATION_INVALID");

  const again = await invite();
  expect(again.status).toBe(409);
  expect((await again.json()).error.code).toBe("ALREADY_ACTIVE");
});

test("expired invitation is refused", async () => {
  const { data } = await (await invite()).json();
  await db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invitations.id, data.id));
  expect((await activate(tokenFrom(data.url))).status).toBe(410);
});

test("a new invitation revokes the previous one", async () => {
  const first = (await (await invite()).json()).data;
  await invite();
  expect((await activate(tokenFrom(first.url))).status).toBe(410);
});

test("revoked invitation is refused and cannot be revoked twice", async () => {
  const { data } = await (await invite()).json();
  const revoke = () => api(`/api/v1/invitations/${data.id}/revoke`, { method: "POST", headers: { cookie: staff } });
  expect((await revoke()).status).toBe(204);
  expect((await revoke()).status).toBe(409);
  expect((await activate(tokenFrom(data.url))).status).toBe(410);
});

test("short password is a 422 and does not use up the invitation", async () => {
  const { data } = await (await invite()).json();
  const token = tokenFrom(data.url);
  expect((await activate(token, "short")).status).toBe(422);
  expect((await activate(token)).status).toBe(204);
});

test("garbage token is a 410, not a crash", async () => {
  expect((await activate("x".repeat(43))).status).toBe(410);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `bun run test test/invitations.test.ts`
Expected: FAIL, 404 on the invitation route.

- [ ] **Step 3: Write invitation creation and revoke**

`api/src/invitations/service.ts`:
```ts
import { and, eq, isNull, sql } from "drizzle-orm";
import { writeAudit } from "../audit";
import { newToken } from "../auth/tokens";
import { findClient, parseId } from "../clients/queries";
import { db } from "../db/client";
import { invitations } from "../db/schema";
import { invitationEmail } from "../email/messages";
import { mailer } from "../email/mailer";
import { env } from "../env";
import { AppError } from "../http/errors";

export const INVITATION_TTL_HOURS = 72;

// Called by POST /api/v1/clients/:id/invitations (clients/routes.ts).
export async function createInvitation(clientIdRaw: string, actorId: string, requestId: string) {
  const client = await findClient(parseId(clientIdRaw));
  if (client.userId) {
    throw new AppError(409, "ALREADY_ACTIVE", "This client already has portal access.");
  }
  if (client.status === "archived") {
    throw new AppError(409, "CLIENT_ARCHIVED", "Restore this client before inviting them.");
  }

  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

  const invitation = await db.transaction(async (tx) => {
    // Only the newest link should work.
    await tx
      .update(invitations)
      .set({ revokedAt: new Date(), version: sql`${invitations.version} + 1` })
      .where(and(eq(invitations.clientId, client.id), isNull(invitations.consumedAt), isNull(invitations.revokedAt)));
    const [created] = await tx
      .insert(invitations)
      .values({ clientId: client.id, tokenHash: hash, expiresAt, createdBy: actorId })
      .returning({ id: invitations.id });
    if (!created) throw new Error("Invitation insert returned no row");
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "invitation.created",
      entityType: "client",
      entityId: client.id,
      metadata: { invitationId: created.id },
      requestId,
    });
    return created;
  });

  // Fragment, not query string: browsers never send it to a server, so it stays out of logs.
  const url = `${env.WEB_ORIGIN}/activate#token=${token}`;
  await mailer.send(invitationEmail(client.email, client.name, url, expiresAt));
  // The URL is returned once so staff can copy it into WhatsApp (A12). It is never stored.
  return { id: invitation.id, url, expiresAt };
}
```

`api/src/invitations/routes.ts`:
```ts
import { and, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db } from "../db/client";
import { invitations } from "../db/schema";
import { AppError, notFound } from "../http/errors";
import type { StaffEnv } from "../http/types";

export const invitationRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .post("/:id/revoke", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const [row] = await tx
        .update(invitations)
        .set({ revokedAt: new Date(), version: sql`${invitations.version} + 1` })
        .where(and(eq(invitations.id, id), isNull(invitations.consumedAt), isNull(invitations.revokedAt)))
        .returning({ clientId: invitations.clientId });
      if (!row) {
        const [exists] = await tx.select({ id: invitations.id }).from(invitations).where(eq(invitations.id, id));
        if (!exists) throw notFound();
        throw new AppError(409, "INVITATION_CLOSED", "This invitation was already used or revoked.");
      }
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "invitation.revoked",
        entityType: "client",
        entityId: row.clientId,
        metadata: { invitationId: id },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

In `api/src/clients/routes.ts`, add `import { createInvitation } from "../invitations/service";` and add this route before the final `;` of the chain:
```ts
  .post("/:id/invitations", async (c) => {
    const data = await createInvitation(c.req.param("id"), c.get("user").id, c.get("requestId"));
    return c.json({ data }, 201);
  })
```

- [ ] **Step 4: Write activation**

`api/src/invitations/activation.ts`:
```ts
import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { hashToken } from "../auth/tokens";
import { createUserWithPassword } from "../auth/users";
import { db, type Tx } from "../db/client";
import { clients, invitations } from "../db/schema";
import { AppError } from "../http/errors";
import type { PublicEnv } from "../http/types";
import { validate } from "../http/validate";

const tokenBody = z.object({ token: z.string().min(20).max(200) });
const activateBody = tokenBody.extend({ password: z.string().min(12).max(128) });

// One message for unknown, used, revoked and expired, so the endpoint does not reveal which.
const invalid = () =>
  new AppError(410, "INVITATION_INVALID", "This invitation link is no longer valid. Ask Ka'Mello Escapes for a new one.");

// Finds an open invitation and locks it so two activations cannot race.
async function openInvitation(tx: Tx, token: string) {
  const [row] = await tx
    .select({ invitation: invitations, client: clients })
    .from(invitations)
    .innerJoin(clients, eq(clients.id, invitations.clientId))
    .where(eq(invitations.tokenHash, hashToken(token)))
    .for("update");
  if (!row) throw invalid();
  const { invitation, client } = row;
  const closed = invitation.consumedAt || invitation.revokedAt || invitation.expiresAt <= new Date();
  if (closed || client.userId || client.status === "archived") throw invalid();
  return row;
}

export const activationRoutes = new Hono<PublicEnv>()
  .post("/preview", validate("json", tokenBody), async (c) => {
    const { client } = await db.transaction((tx) => openInvitation(tx, c.req.valid("json").token));
    return c.json({ data: { name: client.name, email: client.email } });
  })
  .post("/", validate("json", activateBody), async (c) => {
    const { token, password } = c.req.valid("json");
    await db.transaction(async (tx) => {
      const { invitation, client } = await openInvitation(tx, token);
      const user = await createUserWithPassword(tx, {
        email: client.email,
        name: client.name,
        role: "client",
        password,
      });
      await tx
        .update(invitations)
        .set({ consumedAt: new Date(), version: invitation.version + 1 })
        .where(eq(invitations.id, invitation.id));
      await tx
        .update(clients)
        .set({ userId: user.id, version: client.version + 1 })
        .where(eq(clients.id, client.id));
      await writeAudit(tx, {
        actorUserId: user.id,
        action: "invitation.activated",
        entityType: "client",
        entityId: client.id,
        metadata: { invitationId: invitation.id },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  });
```

- [ ] **Step 5: Mount activation before the Better Auth catch-all, and invitations**

`api/src/app.ts` chain becomes:
```ts
import { activationRoutes } from "./invitations/activation";
import { invitationRoutes } from "./invitations/routes";
```
```ts
  .use(csrf({ origin: env.WEB_ORIGIN }))
  // Ours, under the auth path. Registered first so Better Auth's catch-all does not take it.
  .route("/api/v1/auth/activate", activationRoutes)
  .on(["GET", "POST"], "/api/v1/auth/*", (c) => auth.handler(c.req.raw))
  .route("/api/v1/clients", clientRoutes)
  .route("/api/v1/invitations", invitationRoutes);
```

- [ ] **Step 6: Run tests**

Run: `bun run test && bun run typecheck && bun run lint`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add api/src/invitations api/src/clients/routes.ts api/src/app.ts api/test/invitations.test.ts
git commit -m "feat(api): add single-use client invitations and portal activation"
```

---

### Task 8: Roadmap update

**Files:**
- Modify: `docs/ROADMAP.md`

- [ ] **Step 1: Tick finished items**

In Stage 1, tick: repository/modular monolith (API half), CI, env config, Drizzle schema and migrations (note: "users, sessions, invitations, clients, audit_events done; bookings tables in 1c"), timestamps in UTC, seed script, API base path, list shape, error shape, optimistic version checks, audit events, Better Auth with sign-up disabled and Argon2id, HttpOnly cookies + CSRF + rate limits, role checks. Set Stage 1 status to "In progress". Under "Open decisions", add: "Roles stored as a column (owner, admin, client) until admin roles are decided."

- [ ] **Step 2: Commit**

```bash
git add docs/ROADMAP.md
git commit -m "docs: update roadmap for Stage 1a"
```

---

## Self-review notes

- Spec coverage for this plan's scope: A01–A03 and C01, C03, C04 are served by Better Auth endpoints (Task 5); A04 is the 401/403 shape (Tasks 3, 5); A08–A11 (Task 6); A12 and C02 (Task 7). Rate limits on login and reset (Task 5). `/me` routes have no endpoints yet; their rule is enforced when they arrive in Stage 3.
- Not in this plan, by design: all UI (1b), bookings domain tables (1c), R2, pg-boss and A50 (1d), staging and production environments (blocked on the hosting decision).
- Known risk: Better Auth's Drizzle adapter with `drizzle-orm/bun-sql` is less common than with `pg`. Task 5's tests catch an incompatibility. If it fails, switch `api/src/db/client.ts` to `drizzle-orm/node-postgres` with the `pg` package already pulled in by pg-boss, added as a direct dependency.
