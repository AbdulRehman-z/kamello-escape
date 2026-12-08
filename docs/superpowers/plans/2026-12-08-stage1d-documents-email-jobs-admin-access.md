# Stage 1d: Booking Documents, Email Jobs and Admin Access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Staff upload booking documents to private R2 storage and choose which ones the client can see (A20, plus a Documents card on A15). Invitation and password reset emails go through pg-boss jobs that retry. A privileged admin invites admins, changes their role, deactivates them and signs them out everywhere (A50). This finishes the Stage 1 screen list.

**Architecture:** Documents follow the components module: handlers in `api/src/bookings/documents.ts`, nested list and upload routes in the bookings router, and a `/api/v1/documents` router for edit, archive and signed download links. File bytes go through the API, which checks the file's signature bytes and size, then writes to R2 with Bun's built-in S3 client. Downloads are 5-minute presigned R2 links. Emails become pg-boss jobs in the same PostgreSQL database; a worker in the API process sends them through the existing Brevo mailer. Staff invitations reuse the invitations table (a row now points at a client or at a staff user) and the existing `/activate` page.

**Tech Stack:** Bun 1.4 (`Bun.S3Client`), Hono 4.13 (`hono/body-limit`), Drizzle ORM 0.45, drizzle-kit 0.31, Zod 4, pg-boss 12.41 (already in `api/package.json`, unused until now), PostgreSQL 18 (podman), Vite 8, React 19, TanStack Router and Query, shadcn 4.24 (installed components only). Tests: `bun test`.

**Read first:** `AGENTS.md`, `docs/ROADMAP.md` Stage 1, and the 8 Dec "Plan 1d questions" entries in `DECISIONS.local.md`. There is no separate spec for 1d: the decisions and their PRD references are in this plan.

## Global Constraints

- Use `type`, never `interface`. No `any`. No non-null assertions (`!`). Validate external input with Zod and derive types from it.
- Every route checks the role: documents are staff-only (`requireStaff()`), admin users are owner-only (`requireRole("owner")`). No client-facing shape is added in this plan; `/me/documents` is Stage 3 (C08, C09).
- Documents and audit events are never hard deleted through the app. Removing a document archives it and keeps the R2 object.
- Never store raw identity documents (AGENTS.md). The upload screen says that passports and ID cards don't belong here.
- Secrets never reach source code, logs or responses: R2 keys and the Brevo key come from the environment; responses carry presigned links only, never keys; logs carry job ids and subjects, never links or recipients.
- Every screen handles loading (skeletons), empty, error with retry, permission denied, not found, version conflict, double submits, long file names and an expired session.
- Validation messages are written for people and shown exactly as the API sends them.
- Use shadcn components and the tokens in `web/src/styles.css`. No new dependency and no new shadcn component.
- Use `podman`/`podman-compose`, never Docker.
- Code, comments and docs in plain prose. Comments explain why, not what.

## Decisions

Made by the user on 8 Dec 2026 (recorded in `DECISIONS.local.md`):

1. **R2 dev bucket.** Development uses a real Cloudflare R2 bucket. API tests replace the two storage calls with spies, so the real R2 round trip is checked by hand in Task 6.
2. **Upload rules.** PDF, JPEG and PNG only, up to 10 MB (the design PDF, page 30, says 15 MB; the user kept 10 MB), recognised by the file's first bytes, not its name or the browser's claimed type. No virus scanning in Phase 1. Handover §6 "Email, storage and jobs" asks to "validate file signature/type/size, malware scan or quarantine"; the scan is listed as a known limitation for the client to approve. The design PDF (page 30) says "files are scanned"; the user confirmed no scanning on 8 Dec, so that line of the design is not built.
3. **A50 stays in this plan.** Deactivating needs a reason (design PDF `design/KaMello-Admin-Screens.pdf` page 65).
4. **Emails go through pg-boss.** Handover §6: "adapter send(template,recipient,variables,dedupeKey), capture delivery status, retry with backoff" and "Queue jobs for ... ; dead-letter failures and alert operators." The email queue is the roadmap's "pg-boss smoke test on Bun", proven by real use.

Made by Claude while writing this plan (flag any you disagree with; each is in `DECISIONS.local.md`):

5. **Document fields:** file name, category, MIME type, size, SHA-256 checksum, object key, client visibility, uploader, archive fields (Handover §6: "documents → booking/passenger: object_key, MIME, size, visibility, checksum"). No passenger link: no Phase 1 screen picks a passenger for a document (A20: "Upload, category, preview/download, remove/archive, client visibility").
6. **Categories:** Confirmation, Itinerary, Ticket, Voucher, Signed agreement, Supplier record, Other. Escape PRD Module A "Documents and acceptance": "confirmations, itineraries, tickets, vouchers and supporting documents"; Escape PRD Module C: "manually signed Travel Booking & Payment Authorization Agreements"; the prototype adds Supplier record (`design/admin-prototype/data.js` line 59).
7. **New documents are staff-only until someone ticks "Client can see this".** Escape PRD Module A: "Admin controls which documents clients may download." Defaulting to hidden means a supplier invoice can't reach a client by accident.
8. **Remove means archive, with no restore.** `DELETE /documents/{id}` (Handover §5) sets `archived_at`. The row and the R2 object stay, because a signed agreement is part of the payment record (Handover §6: "Financial records and audit events must not be hard deleted through UI"). Upload again to undo a mistake. This matches how components are removed in Plan 1c.
9. **Downloads are presigned R2 links that last 5 minutes,** returned as JSON by `GET /documents/{id}/download?disposition=inline|attachment`. The prototype says "The link is valid for 5 minutes" (`screens.js` line 388). Each link is audited as `document.link_created` (Handover §6 "access logging"). Preview shows the file in a dialog (an `<iframe>` for PDFs, an `<img>` for images), so no popup is needed.
10. **Uploads go through the API, not straight from the browser to R2.** The API can then check the signature bytes and size before anything is stored, and R2 needs no CORS rules. `bodyLimit` stops a request over 10 MB plus 64 KB of form fields before it is read into memory. The object key is `bookings/{bookingId}/{documentId}`: no file name, so client names never appear in storage paths.
11. **Email jobs hold the whole email, including invitation and reset links, and are deleted an hour after they finish.** The alternative, building the email in the worker, can't work for invitations: the API must return the link to staff at once (A12 WhatsApp sharing), so the raw token exists only in that request. Better Auth already stores reset tokens unhashed in `verifications`, so reset links add no new exposure. Invitation links in a pending or failed job are the one new place a raw token sits; the hour limit keeps that window short.
12. **Retry: 5 retries with exponential backoff from 30 seconds (about 15 minutes in all), then the job moves to an `email-failed` queue whose worker logs an error with the job id and subject.** That error log is the operator alert until monitoring is set up in Stage 5 (Handover §7 "Hardening"). Brevo delivery status (bounces, opens) is not captured: it needs Brevo webhooks, which nothing in Phase 1 reads yet.
13. **pg-boss "schedule" is not tested here.** Nothing in Stage 1 runs on a schedule; Stage 4's daily reminder and overdue job is its first real use. The roadmap line is reworded to say so.
14. **Roles keep their names in the database** (`owner`, `admin`, decided 7 Dec) and show as "Privileged admin" and "Admin", as the sidebar already does. Handover §1 "Roles": "privileged admin manages access and integrations". Only owners open A50.
15. **Nobody changes their own role, access or invitation through A50.** Because only an active owner can act, and they can't demote or deactivate themselves, there is always at least one active owner. The prototype says the same: "This is you. Another privileged admin can change your access." (`screens.js` line 1050).
16. **Staff invitations reuse the `invitations` table and the `/activate` page.** A row points at either a client or a staff user (database check). Inviting an admin creates the user with no password, and activation adds the password login. Links last 72 hours like client invitations. The staff invitation link is emailed only, not shown on screen: WhatsApp sharing (A12) is a client feature.
17. **Deactivating an admin** sets `users.deactivated_at`, deletes their sessions and revokes their open invitations in one transaction. Sign-in is refused with "This account is deactivated. Ask a privileged admin to reactivate it." Reactivating clears the date. The words follow the prototype (`screens.js` line 1050: "Deactivate", "Reactivate"). A reason is required and kept in the `admin_user.deactivated` audit event (user decision, 8 Dec, following design PDF page 65: "deactivate (reason required)").
18. **"Two-step sign-in" is not shown.** The prototype has an MFA column (`screens.js` line 1047), but Handover §6 says "MFA where approved", and it has not been approved.
19. **A50 shows name, email, role and status only.** The prototype's "Last active" column and the two role description cards (design PDF page 65) are left out: Handover A50 doesn't mention them, and the user removed them on 8 Dec. Uploaded-by on A20 and "Send a new invitation" on A50 stay (user decision, 8 Dec).

## What this plan does not cover

- Client document screens C08 and C09 and `/me/documents` (Stage 3). The visibility flag is stored now and read then.
- Virus scanning (decision 2), Brevo delivery status (decision 12), scheduled jobs (decision 13).
- Development, staging and production environments: a hosting decision still open (roadmap "Open decisions": hosting and domain).
- MFA (decision 18), A52 audit view and the rest of Stage 4's settings screens.

## Known limitations to report to the client

Add these to the roadmap's Stage 9 "Known limitations" list in Task 6:

- Uploaded files are not scanned for viruses. Only PDF, JPEG and PNG are accepted, recognised by their content.
- Email delivery failures appear in the server error log only.

## File map

```
api/src/jobs/boss.ts                    pg-boss instance                                    (Task 1)
api/src/email/queue.ts                  emails.queue, worker, dead letter queue            (Task 1)
api/src/index.ts                        start pg-boss and the email worker                  (Task 1)
api/src/auth/auth.ts                    reset email through the queue                       (Task 1)
api/src/invitations/service.ts          invitation email through the queue (Task 1),
                                          replaceInvitation shared with staff (Task 4)
api/test/setup.ts                       start pg-boss (Task 1), truncate documents (Task 2)
api/test/jobs.test.ts                                                                        (Task 1)
api/test/invitations.test.ts            spy on emails.queue instead of mailer.send          (Tasks 1, 4)

api/src/env.ts                          R2 settings                                          (Task 2)
api/src/storage.ts                      R2 put and signed links                             (Task 2)
api/src/db/schema.ts                    documents (Task 2); users.deactivated_at,
                                          invitations.user_id (Task 4)
api/drizzle/0006_*.sql, 0007_*.sql      generated                                           (Tasks 2, 4)
api/src/bookings/documents.ts           document handlers + /api/v1/documents               (Task 2)
api/src/bookings/routes.ts              nested list and upload routes                       (Task 2)
api/src/app.ts                          mount documents (Task 2) and admin users (Task 4)
api/test/documents.test.ts                                                                   (Task 2)

api/src/auth/users.ts                   addPasswordLogin                                    (Task 4)
api/src/auth/sign-in-hooks.ts           refuse deactivated accounts                         (Task 4)
api/src/auth/auth.ts                    use blockClosedAccounts                             (Task 4)
api/src/invitations/activation.ts       activate client or staff invitations                (Task 4)
api/src/invitations/routes.ts           revoke handles staff invitations                    (Task 4)
api/src/email/messages.ts               staffInvitationEmail                                (Task 4)
api/src/admin-users/routes.ts           /api/v1/admin-users                                 (Task 4)
api/test/admin-users.test.ts                                                                 (Task 4)

web/test/app.tsx                        fake requests record multipart forms                (Task 3)
web/src/lib/format.ts                   formatBytes                                          (Task 3)
web/src/features/bookings/queries.ts    documentsQuery                                      (Task 3)
web/src/features/bookings/labels.tsx    document category labels                            (Task 3)
web/src/features/bookings/document-upload.tsx, document-actions.tsx, documents-card.tsx    (Task 3)
web/src/routes/admin/_staff/bookings/$bookingId/documents.tsx   A20                         (Task 3)
web/src/routes/admin/_staff/bookings/$bookingId/index.tsx       + Documents card            (Task 3)
web/test/documents.test.tsx                                                                  (Task 3)

web/src/features/admin-users/*          queries, labels, invite dialog, row actions         (Task 5)
web/src/routes/admin/_staff/settings/access.tsx                 A50                         (Task 5)
web/src/components/admin-shell.tsx      Admin access link for owners                        (Task 5)
web/src/routes/activate.tsx             staff invitations                                   (Task 5)
web/test/admin-access.test.tsx, web/test/activation.test.tsx                                (Task 5)

.env.example                            R2 settings                                          (Task 2)
docs/ROADMAP.md                                                                              (Task 6)
```

## Commands used throughout

From the repo root:

- Start the database: `bun run db:up`
- API tests: `bun run --cwd api test` (one file: `bun run --cwd api test test/documents.test.ts`)
- Web tests: `bun run --cwd web test` (one file: `bun run --cwd web test test/documents.test.tsx`)
- Regenerate the route tree after adding route files: `bun run build:web`
- Format what you wrote: `bunx biome check --write api/src api/test web/src web/test`
- Before each commit: `bun run lint && bun run typecheck`

---
### Task 1: Email jobs on pg-boss

**Files:**
- Create: `api/src/jobs/boss.ts`, `api/src/email/queue.ts`, `api/test/jobs.test.ts`
- Modify: `api/src/index.ts`, `api/src/auth/auth.ts`, `api/src/invitations/service.ts`, `api/test/setup.ts`, `api/test/invitations.test.ts`

**Interfaces:**
- Produces: `boss` (`api/src/jobs/boss.ts`); `emails.queue(email: Email): Promise<void>`, `deliverEmails(jobs: Job<Email>[])`, `startEmailWorker()`, `EMAIL_QUEUE = "email-send"`, `EMAIL_FAILED_QUEUE = "email-failed"` (`api/src/email/queue.ts`).
- Consumes: `mailer.send` and `Email` from `api/src/email/mailer.ts` (unchanged).
- Later tasks call `emails.queue(...)` to send email and spy on it in tests.

- [ ] **Step 1: Write the failing job tests**

Create `api/test/jobs.test.ts`:

```ts
import { afterEach, expect, spyOn, test } from "bun:test";
import {
  deliverEmails,
  EMAIL_FAILED_QUEUE,
  EMAIL_QUEUE,
  emails,
  startEmailWorker,
} from "../src/email/queue";
import { type Email, mailer } from "../src/email/mailer";
import { boss } from "../src/jobs/boss";

// test/setup.ts starts pg-boss for every test file. These tests add workers and remove them after.
const sendSpy = spyOn(mailer, "send");
afterEach(() => sendSpy.mockReset());

const testEmail = (): Email => ({
  to: "marcus@example.com",
  // A unique subject picks this test's email out of any other queued during the run.
  subject: `Test ${crypto.randomUUID()}`,
  text: "Hello",
  html: "<p>Hello</p>",
});

// Jobs run in the background, so wait until the check passes or the time runs out.
async function eventually(check: () => boolean, timeoutMs = 15_000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("Timed out waiting for the job");
    await Bun.sleep(100);
  }
}

test("a queued email is sent by the worker", async () => {
  sendSpy.mockResolvedValue(undefined);
  await startEmailWorker();
  const email = testEmail();
  await emails.queue(email);
  await eventually(() => sendSpy.mock.calls.some(([sent]) => sent.subject === email.subject));
  expect(sendSpy).toHaveBeenCalledWith(email);
  await boss.offWork(EMAIL_QUEUE);
  await boss.offWork(EMAIL_FAILED_QUEUE);
});

test("the email queue retries with backoff, hands failures on and deletes finished jobs", async () => {
  await startEmailWorker();
  expect(await boss.getQueue(EMAIL_QUEUE)).toMatchObject({
    retryLimit: 5,
    retryDelay: 30,
    retryBackoff: true,
    deadLetter: EMAIL_FAILED_QUEUE,
    deleteAfterSeconds: 3600,
  });
  expect(await boss.getQueue(EMAIL_FAILED_QUEUE)).toMatchObject({ deleteAfterSeconds: 3600 });
  await boss.offWork(EMAIL_QUEUE);
  await boss.offWork(EMAIL_FAILED_QUEUE);
});

// The email queue waits 30 seconds before its first retry, too slow for a test. A throwaway
// queue with no delay proves the same pg-boss behaviour on Bun with the real send handler.
test("pg-boss on Bun retries a failed send, then moves the job to the dead letter queue", async () => {
  const queue = `test-retry-${crypto.randomUUID()}`;
  const failedQueue = `${queue}-failed`;
  await boss.createQueue(failedQueue);
  await boss.createQueue(queue, { retryLimit: 1, retryDelay: 0, deadLetter: failedQueue });
  sendSpy.mockRejectedValue(new Error("Brevo rejected the email with status 503"));
  const deadSubjects: string[] = [];
  await boss.work<Email>(queue, { pollingIntervalSeconds: 0.5 }, deliverEmails);
  await boss.work<Email>(failedQueue, { pollingIntervalSeconds: 0.5 }, async (jobs) => {
    for (const job of jobs) deadSubjects.push(job.data.subject);
  });

  const email = testEmail();
  await boss.send(queue, email);
  await eventually(() => deadSubjects.length === 1);
  expect(deadSubjects).toEqual([email.subject]);
  expect(sendSpy).toHaveBeenCalledTimes(2); // the first try and one retry

  await boss.offWork(queue);
  await boss.offWork(failedQueue);
  await boss.deleteQueue(queue);
  await boss.deleteQueue(failedQueue);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `bun run --cwd api test test/jobs.test.ts`
Expected: FAIL, `Cannot find module '../src/email/queue'`.

- [ ] **Step 3: Add the pg-boss instance**

Create `api/src/jobs/boss.ts`:

```ts
import { PgBoss } from "pg-boss";
import { env } from "../env";

// pg-boss keeps its tables in the "pgboss" schema of our own database, so jobs need no extra
// service. src/index.ts starts it with the API; test/setup.ts starts it for the tests.
export const boss = new PgBoss({ connectionString: env.DATABASE_URL, schema: "pgboss" });

// pg-boss reports background failures, like a lost connection, as events instead of throwing.
boss.on("error", (error) => {
  console.error({ source: "pg-boss", error: error.stack ?? String(error) });
});
```

- [ ] **Step 4: Add the email queue**

Create `api/src/email/queue.ts`:

```ts
import type { Job, Queue } from "pg-boss";
import { boss } from "../jobs/boss";
import { type Email, mailer } from "./mailer";

export const EMAIL_QUEUE = "email-send";
export const EMAIL_FAILED_QUEUE = "email-failed";

// A job holds the whole email, including invitation and reset links. Deleting finished jobs
// after an hour keeps those links from sitting in the database.
const DELETE_FINISHED_AFTER_SECONDS = 60 * 60;

// Brevo can be down for a while. Five retries, doubling from 30 seconds, cover about 15 minutes.
const emailQueueOptions = {
  retryLimit: 5,
  retryDelay: 30,
  retryBackoff: true,
  deadLetter: EMAIL_FAILED_QUEUE,
  deleteAfterSeconds: DELETE_FINISHED_AFTER_SECONDS,
} satisfies Omit<Queue, "name">;

// An object rather than a bare function so tests can spyOn(emails, "queue").
export const emails = {
  async queue(email: Email) {
    await boss.send(EMAIL_QUEUE, email);
  },
};

// Throws when Brevo refuses, so pg-boss marks the job failed and retries it.
export async function deliverEmails(jobs: Job<Email>[]) {
  for (const job of jobs) await mailer.send(job.data);
}

// createQueue fails for a queue that already exists, and the API restarts often.
async function ensureQueue(name: string, options: Omit<Queue, "name">) {
  if (!(await boss.getQueue(name))) await boss.createQueue(name, options);
}

export async function startEmailWorker() {
  await ensureQueue(EMAIL_FAILED_QUEUE, { deleteAfterSeconds: DELETE_FINISHED_AFTER_SECONDS });
  await ensureQueue(EMAIL_QUEUE, emailQueueOptions);
  await boss.work<Email>(EMAIL_QUEUE, deliverEmails);
  // The operator alert until monitoring arrives in Stage 5. The recipient and the link stay out
  // of the log; the job id finds the email in pgboss.job for the next hour.
  await boss.work<Email>(EMAIL_FAILED_QUEUE, async (jobs) => {
    for (const job of jobs) {
      console.error({
        source: "email",
        message: "Email not delivered after every retry",
        jobId: job.id,
        subject: job.data.subject,
      });
    }
  });
}
```

- [ ] **Step 5: Start pg-boss in the tests and run the job tests**

In `api/test/setup.ts`, add `afterAll` to the `bun:test` import and `import { boss } from "../src/jobs/boss";`, then change `beforeAll` and add `afterAll`:

```ts
beforeAll(async () => {
  await migrate(db, { migrationsFolder: `${import.meta.dir}/../drizzle` });
  // Started like the API starts it, so routes that queue email work in every test. No worker
  // runs unless a test adds one; tests that check emails spy on emails.queue.
  await boss.start();
});

afterAll(async () => {
  await boss.stop({ graceful: false });
});
```

Run: `bun run --cwd api test test/jobs.test.ts` twice (the second run proves the queues survive a restart).
Expected: PASS both times.

- [ ] **Step 6: Send invitation and reset emails through the queue**

In `api/src/invitations/service.ts`, replace the two email imports with `import { invitationEmail } from "../email/messages";` and `import { emails } from "../email/queue";`, and replace the send line:

```ts
  await emails.queue(invitationEmail(client.email, client.name, url, expiresAt));
```

In `api/src/auth/auth.ts`, replace `import { mailer } from "../email/mailer";` with `import { emails } from "../email/queue";`, and the callback body:

```ts
    sendResetPassword: async ({ user, url }) => {
      await emails.queue(passwordResetEmail(user.email, url));
    },
```

In `api/test/invitations.test.ts`, replace `import { mailer } from "../src/email/mailer";` with `import { emails } from "../src/email/queue";` and `const sendSpy = spyOn(mailer, "send");` with `const sendSpy = spyOn(emails, "queue");`. The rest of the file stays: the spy receives the same `Email` object.

- [ ] **Step 7: Start the worker with the API**

Replace `api/src/index.ts`:

```ts
import { app } from "./app";
import { startEmailWorker } from "./email/queue";
import { env } from "./env";
import { boss } from "./jobs/boss";

await boss.start();
await startEmailWorker();

// Lets a running job finish before the process exits on a deploy or Ctrl-C.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    await boss.stop();
    process.exit(0);
  });
}

export default { port: env.PORT, fetch: app.fetch };
```

- [ ] **Step 8: Run everything and check it by hand**

Run: `bun run --cwd api test && bun run lint && bun run typecheck`
Expected: PASS.

By hand: `bun run dev:api`, then request a password reset for the seeded owner from `/admin/forgot-password` in the web app. Expected: the API console prints `[email to ...] Reset your Ka'Mello Escapes password` within a few seconds (no Brevo key in development), and `select name, state from pgboss.job order by created_on desc limit 1;` shows `email-send | completed`.

- [ ] **Step 9: Commit**

```bash
git add api/src/jobs api/src/email/queue.ts api/src/index.ts api/src/auth/auth.ts api/src/invitations/service.ts api/test/setup.ts api/test/jobs.test.ts api/test/invitations.test.ts
git commit -m "feat(api): send emails through pg-boss jobs that retry with backoff"
```

---

### Task 2: Documents schema, R2 storage and documents API

**Files:**
- Modify: `api/src/env.ts`, `.env.example`, `api/src/db/schema.ts`, `api/src/bookings/routes.ts`, `api/src/app.ts`, `api/test/setup.ts`, `api/test/schema.test.ts`
- Create: `api/src/storage.ts`, `api/src/bookings/documents.ts`, `api/drizzle/0006_documents.sql` (generated), `api/test/documents.test.ts`

**Interfaces:**
- Produces: table `documents`, enums `documentCategory`, `documentMimeType`, constant `DOCUMENT_MAX_BYTES` (schema); `storage.put(key, bytes, type)`, `storage.signedUrl(key, { type, disposition })`, `DOWNLOAD_LINK_SECONDS` (`api/src/storage.ts`); `listDocuments`, `uploadDocument`, `uploadDocumentBody`, `uploadLimit`, `documentRoutes`, `detectFileType`, `cleanFileName` (`api/src/bookings/documents.ts`).
- Routes: `GET /api/v1/bookings/:id/documents` → `{ data: DocumentDto[] }`; `POST /api/v1/bookings/:id/documents` (multipart: `file`, `category`, `visibleToClient` = `"true"|"false"`) → 201 `{ data: DocumentDto }`; `PATCH /api/v1/documents/:id` `{ version, category?, visibleToClient? }` → `{ data: DocumentDto }`; `DELETE /api/v1/documents/:id` → 204; `GET /api/v1/documents/:id/download?disposition=inline|attachment` → `{ data: { url, expiresAt } }`.
- `DocumentDto`: `{ id, bookingId, fileName, category, mimeType, sizeBytes, visibleToClient, uploadedBy: { id, name }, createdAt, updatedAt, version }`. The object key and checksum stay on the server.

- [ ] **Step 1: Add the R2 settings**

In `api/src/env.ts`, add to the object (after `BREVO_API_KEY`):

```ts
    // A private Cloudflare R2 bucket and an API token limited to it (Object Read & Write).
    R2_ENDPOINT: z.url().optional(),
    R2_BUCKET: z.string().min(1).optional(),
    R2_ACCESS_KEY_ID: z.string().min(1).optional(),
    R2_SECRET_ACCESS_KEY: z.string().min(1).optional(),
```

and a second refine after the Brevo one:

```ts
  // Tests replace the storage calls (test/documents.test.ts), so only they may run without R2.
  .refine(
    (e) =>
      e.NODE_ENV === "test" ||
      Boolean(e.R2_ENDPOINT && e.R2_BUCKET && e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY),
    {
      message: "R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY are required",
      path: ["R2_BUCKET"],
    },
  );
```

Append to `.env.example`:

```bash
# Private Cloudflare R2 bucket for booking documents. Required outside tests.
# Create a bucket (no public access), then an R2 API token with Object Read & Write on that
# bucket only. The endpoint is https://<account-id>.r2.cloudflarestorage.com
R2_ENDPOINT=
R2_BUCKET=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
```

Put real dev values in your local `api/.env` (git-ignored). R2 encrypts every object at rest by default, which covers Handover §6 "encrypt at rest".

- [ ] **Step 2: Write the failing schema test**

Append to `api/test/schema.test.ts` (reuse its `seedBooking` and `rejectedBy` helpers; add `documents` to the schema import):

```ts
test("a document's size must be between 1 byte and 10 MB", async () => {
  const { booking, staff } = await seedBooking();
  const row = (sizeBytes: number) => ({
    bookingId: booking.id,
    fileName: "voucher.pdf",
    category: "voucher" as const,
    mimeType: "application/pdf" as const,
    sizeBytes,
    checksumSha256: "0".repeat(64),
    objectKey: `bookings/${booking.id}/${crypto.randomUUID()}`,
    uploadedBy: staff.id,
  });
  await expect(db.insert(documents).values(row(0)).execute()).rejects.toMatchObject(
    rejectedBy(/documents_size_range/),
  );
  await expect(
    db.insert(documents).values(row(10 * 1024 * 1024 + 1)).execute(),
  ).rejects.toMatchObject(rejectedBy(/documents_size_range/));
  await db.insert(documents).values(row(10 * 1024 * 1024));
});
```

Run: `bun run --cwd api test test/schema.test.ts`
Expected: FAIL, `documents` is not exported.

- [ ] **Step 3: Add the documents table**

Append to `api/src/db/schema.ts`:

```ts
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
```

Generate the migration: `bun run --cwd api db:generate --name documents`
Expected: `api/drizzle/0006_documents.sql` with two `CREATE TYPE` statements, `CREATE TABLE "documents"`, three foreign keys, the unique key, the index and the check.

In `api/test/setup.ts`, add `documents` at the front of the `TRUNCATE` list.

Run: `bun run --cwd api test test/schema.test.ts`
Expected: PASS.

- [ ] **Step 4: Add the storage module**

Create `api/src/storage.ts`:

```ts
import { env } from "./env";

// Signed download links work for 5 minutes (Handover §6: "restricted signed downloads").
export const DOWNLOAD_LINK_SECONDS = 5 * 60;

// env.ts requires the R2 settings everywhere except tests, which replace these calls with spies.
const bucket =
  env.R2_ENDPOINT && env.R2_BUCKET && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY
    ? new Bun.S3Client({
        endpoint: env.R2_ENDPOINT,
        bucket: env.R2_BUCKET,
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      })
    : null;

function requireBucket() {
  if (!bucket) throw new Error("R2 storage is not configured");
  return bucket;
}

// An object rather than bare functions so tests can spyOn(storage, "put").
export const storage = {
  async put(key: string, bytes: Uint8Array, type: string) {
    await requireBucket().write(key, bytes, { type });
  },
  // R2 serves the file with this type and Content-Disposition, so the browser shows a PDF
  // inline or saves it under its real name. Signing happens locally; no request is made.
  signedUrl(key: string, options: { type: string; disposition: string }) {
    return requireBucket().presign(key, {
      method: "GET",
      expiresIn: DOWNLOAD_LINK_SECONDS,
      type: options.type,
      contentDisposition: options.disposition,
    });
  },
};
```

- [ ] **Step 5: Write the failing documents API tests**

Create `api/test/documents.test.ts`:

```ts
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { cleanFileName, detectFileType } from "../src/bookings/documents";
import { db } from "../src/db/client";
import { auditEvents, documents } from "../src/db/schema";
import { storage } from "../src/storage";
import { api, json, makeUser, signIn } from "./helpers";

let staff = "";
let bookingId = "";

const putSpy = spyOn(storage, "put");
const signSpy = spyOn(storage, "signedUrl");

// Real file signatures followed by filler, so the API recognises each type.
const pdfBytes = () => new TextEncoder().encode("%PDF-1.7\n% test file\n");
const pngBytes = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const pdfFile = (name = "Hotel voucher.pdf") =>
  new File([pdfBytes()], name, { type: "application/pdf" });

const get = (path: string, cookie = staff) => api(path, { headers: { cookie } });

function upload(file: File, fields: Record<string, string> = { category: "voucher" }, cookie = staff) {
  const form = new FormData();
  form.set("file", file);
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return api(`/api/v1/bookings/${bookingId}/documents`, {
    method: "POST",
    headers: { cookie },
    body: form,
  });
}

async function makeBooking() {
  const client = await json(
    "POST",
    "/api/v1/clients",
    { name: "Marcus Pinder", email: "m.pinder@example.com", phone: "+1 242 555 0190" },
    staff,
  );
  const res = await json(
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
  return (await res.json()).data.id as string;
}

beforeEach(async () => {
  putSpy.mockResolvedValue(undefined);
  signSpy.mockReturnValue("https://r2.example/signed");
  const admin = await makeUser("admin");
  staff = await signIn(admin.email, admin.password);
  bookingId = await makeBooking();
});
afterEach(() => {
  putSpy.mockReset();
  signSpy.mockReset();
});

test("a PDF upload is stored under a key without its name, checksummed, hidden and audited", async () => {
  const res = await upload(pdfFile());
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    bookingId,
    fileName: "Hotel voucher.pdf",
    category: "voucher",
    mimeType: "application/pdf",
    sizeBytes: pdfBytes().length,
    visibleToClient: false,
    version: 1,
  });
  expect(data.objectKey).toBeUndefined();
  expect(putSpy).toHaveBeenCalledWith(
    `bookings/${bookingId}/${data.id}`,
    pdfBytes(),
    "application/pdf",
  );

  const [row] = await db.select().from(documents).where(eq(documents.id, data.id));
  expect(row?.checksumSha256).toBe(new Bun.CryptoHasher("sha256").update(pdfBytes()).digest("hex"));
  const [event] = await db.select().from(auditEvents).where(eq(auditEvents.entityId, data.id));
  expect(event).toMatchObject({ action: "document.uploaded", entityType: "document" });
});

test("the file's own bytes decide its type, not its name or claimed type", async () => {
  const png = await upload(new File([pngBytes()], "scan.pdf", { type: "application/pdf" }));
  expect((await png.json()).data.mimeType).toBe("image/png");

  const text = new File(["just text"], "itinerary.pdf", { type: "application/pdf" });
  const res = await upload(text);
  expect(res.status).toBe(422);
  expect((await res.json()).error.fieldErrors.file).toEqual(["Upload a PDF, JPG or PNG file."]);
  expect(putSpy).toHaveBeenCalledTimes(1); // only the PNG
});

test("an empty file, a missing file and a missing category are refused without storing", async () => {
  const empty = await upload(new File([], "empty.pdf"));
  expect((await empty.json()).error.fieldErrors.file).toEqual([
    "This file is empty. Choose another one.",
  ]);
  const noCategory = await upload(pdfFile(), {});
  expect((await noCategory.json()).error.fieldErrors.category).toEqual(["Choose a category."]);
  const form = new FormData();
  form.set("category", "voucher");
  const noFile = await api(`/api/v1/bookings/${bookingId}/documents`, {
    method: "POST",
    headers: { cookie: staff },
    body: form,
  });
  expect((await noFile.json()).error.fieldErrors.file).toEqual(["Choose a file to upload."]);
  expect(putSpy).not.toHaveBeenCalled();
  expect(await db.$count(documents)).toBe(0);
});

test("a file over 10 MB is refused before it is read", async () => {
  const big = new Uint8Array(10 * 1024 * 1024 + 1);
  big.set(pdfBytes());
  const res = await upload(new File([big], "huge.pdf"));
  expect(res.status).toBe(413);
  expect((await res.json()).error.fieldErrors.file).toEqual(["Choose a file of 10 MB or less."]);
  expect(putSpy).not.toHaveBeenCalled();
});

test("an archived booking takes no new documents", async () => {
  await api(`/api/v1/bookings/${bookingId}/archive`, { method: "POST", headers: { cookie: staff } });
  const res = await upload(pdfFile());
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("BOOKING_ARCHIVED");
  expect(putSpy).not.toHaveBeenCalled();
});

test("staff list, share and archive documents, with version checks", async () => {
  const first = (await (await upload(pdfFile("Itinerary.pdf"))).json()).data;
  const second = (await (await upload(pdfFile("Voucher.pdf"))).json()).data;
  const list = await (await get(`/api/v1/bookings/${bookingId}/documents`)).json();
  expect(list.data.map((d: { id: string }) => d.id)).toEqual([second.id, first.id]); // newest first

  const share = await json(
    "PATCH",
    `/api/v1/documents/${first.id}`,
    { version: 1, visibleToClient: true, category: "itinerary" },
    staff,
  );
  expect((await share.json()).data).toMatchObject({
    visibleToClient: true,
    category: "itinerary",
    version: 2,
  });
  const stale = await json("PATCH", `/api/v1/documents/${first.id}`, { version: 1 }, staff);
  expect(stale.status).toBe(409);

  const remove = await api(`/api/v1/documents/${first.id}`, {
    method: "DELETE",
    headers: { cookie: staff },
  });
  expect(remove.status).toBe(204);
  const after = await (await get(`/api/v1/bookings/${bookingId}/documents`)).json();
  expect(after.data.map((d: { id: string }) => d.id)).toEqual([second.id]);
  const [kept] = await db.select().from(documents).where(eq(documents.id, first.id));
  expect(kept?.archivedAt).not.toBeNull(); // still in the database
  expect((await get(`/api/v1/documents/${first.id}/download`)).status).toBe(404);
});

test("a download link is signed for 5 minutes with the file's name, and audited", async () => {
  const doc = (await (await upload(pdfFile("Cruise confirmation, Coral.pdf"))).json()).data;
  const res = await get(`/api/v1/documents/${doc.id}/download?disposition=inline`);
  expect(res.status).toBe(200);
  const { data } = await res.json();
  expect(data.url).toBe("https://r2.example/signed");
  const secondsLeft = (new Date(data.expiresAt).getTime() - Date.now()) / 1000;
  expect(secondsLeft).toBeGreaterThan(290);
  expect(secondsLeft).toBeLessThanOrEqual(300);
  expect(signSpy).toHaveBeenCalledWith(`bookings/${bookingId}/${doc.id}`, {
    type: "application/pdf",
    disposition:
      "inline; filename=\"Cruise confirmation, Coral.pdf\"; filename*=UTF-8''Cruise%20confirmation%2C%20Coral.pdf",
  });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "document.link_created"));
  expect(event?.metadata).toMatchObject({ bookingId, disposition: "inline" });
});

test("clients can't reach booking documents", async () => {
  const doc = (await (await upload(pdfFile())).json()).data;
  const client = await makeUser("client");
  const cookie = await signIn(client.email, client.password);
  expect((await get(`/api/v1/bookings/${bookingId}/documents`, cookie)).status).toBe(403);
  expect((await upload(pdfFile(), { category: "voucher" }, cookie)).status).toBe(403);
  expect((await get(`/api/v1/documents/${doc.id}/download`, cookie)).status).toBe(403);
});

test("an unknown booking answers 404", async () => {
  bookingId = crypto.randomUUID();
  expect((await get(`/api/v1/bookings/${bookingId}/documents`)).status).toBe(404);
  expect((await upload(pdfFile())).status).toBe(404);
});

test("file names lose path parts and control characters", () => {
  expect(cleanFileName("../../etc/pass\u0000wd.pdf")).toBe("....etcpasswd.pdf");
  expect(cleanFileName("   ")).toBe("document");
  expect(cleanFileName(`${"a".repeat(300)}.pdf`)).toHaveLength(200);
});

test("only PDF, JPEG and PNG signatures are recognised", () => {
  expect(detectFileType(pdfBytes())).toBe("application/pdf");
  expect(detectFileType(pngBytes())).toBe("image/png");
  expect(detectFileType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  expect(detectFileType(new TextEncoder().encode("GIF89a"))).toBeNull();
});
```

Run: `bun run --cwd api test test/documents.test.ts`
Expected: FAIL, `Cannot find module '../src/bookings/documents'`.

- [ ] **Step 6: Add the document handlers and routes**

Create `api/src/bookings/documents.ts`:

```ts
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireStaff } from "../auth/require-role";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { DOCUMENT_MAX_BYTES, documentCategory, documents, users } from "../db/schema";
import { AppError, notFound, versionConflict } from "../http/errors";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { DOWNLOAD_LINK_SECONDS, storage } from "../storage";
import { bookingArchived, findBooking, requireEditableBooking } from "./queries";

type DocumentRow = typeof documents.$inferSelect;
type MimeType = DocumentRow["mimeType"];
type DocumentWithUploader = { document: DocumentRow; uploadedByName: string };

const withUploader = { document: documents, uploadedByName: users.name };

// The object key and checksum stay on the server.
const toDocumentDto = ({ document, uploadedByName }: DocumentWithUploader) => ({
  id: document.id,
  bookingId: document.bookingId,
  fileName: document.fileName,
  category: document.category,
  mimeType: document.mimeType,
  sizeBytes: document.sizeBytes,
  visibleToClient: document.visibleToClient,
  uploadedBy: { id: document.uploadedBy, name: uploadedByName },
  createdAt: document.createdAt,
  updatedAt: document.updatedAt,
  version: document.version,
});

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
  return name.replace(/[\\/\p{Cc}]/gu, "").trim().slice(0, 200) || "document";
}

// RFC 6266: a plain ASCII name for old browsers, then the exact name in UTF-8.
function contentDisposition(kind: "inline" | "attachment", fileName: string) {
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

export const uploadDocumentBody = z.object({
  file: z.instanceof(File, { error: "Choose a file to upload." }),
  category: z.enum(documentCategory.enumValues, { error: "Choose a category." }),
  // Multipart forms carry text, so the checkbox arrives as "true" or "false".
  visibleToClient: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
});
type UploadDocumentBody = z.infer<typeof uploadDocumentBody>;

const patchDocumentBody = z.object({
  version: z.number().int().positive(),
  category: z.enum(documentCategory.enumValues, { error: "Choose a category." }).optional(),
  visibleToClient: z.boolean().optional(),
});

const downloadQuery = z.object({
  disposition: z.enum(["inline", "attachment"]).default("attachment"),
});

// Archived documents answer 404: to staff they no longer exist.
async function findDocument(tx: Tx | typeof db, id: string) {
  const [row] = await tx
    .select(withUploader)
    .from(documents)
    .innerJoin(users, eq(users.id, documents.uploadedBy))
    .where(and(eq(documents.id, id), isNull(documents.archivedAt)));
  if (!row) throw notFound();
  return row;
}

export async function listDocuments(bookingId: string) {
  await findBooking(bookingId);
  const rows = await db
    .select(withUploader)
    .from(documents)
    .innerJoin(users, eq(users.id, documents.uploadedBy))
    .where(and(eq(documents.bookingId, bookingId), isNull(documents.archivedAt)))
    .orderBy(desc(documents.createdAt), desc(documents.id));
  return rows.map(toDocumentDto);
}

export async function uploadDocument(
  bookingId: string,
  body: UploadDocumentBody,
  actorId: string,
  requestId: string,
) {
  const { file } = body;
  if (file.size > DOCUMENT_MAX_BYTES) throw fileTooLarge();
  if (file.size === 0) throw fileProblem(422, "This file is empty. Choose another one.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mimeType = detectFileType(bytes);
  if (!mimeType) throw fileProblem(422, "Upload a PDF, JPG or PNG file.");

  // Checked before storing too, so an archived or unknown booking never gets a file in R2.
  const { booking } = await findBooking(bookingId);
  if (booking.archivedAt) throw bookingArchived();

  const id = crypto.randomUUID();
  const objectKey = `bookings/${bookingId}/${id}`;
  await storage.put(objectKey, bytes, mimeType);
  // ponytail: if the insert below fails, the file stays in R2 with no row pointing at it. Nobody
  // can reach it; it only costs storage. Add a cleanup job if failed inserts ever show up.
  await db.transaction(async (tx) => {
    await requireEditableBooking(tx, bookingId);
    await tx.insert(documents).values({
      id,
      bookingId,
      fileName: cleanFileName(file.name),
      category: body.category,
      mimeType,
      sizeBytes: bytes.length,
      checksumSha256: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
      objectKey,
      visibleToClient: body.visibleToClient,
      uploadedBy: actorId,
    });
    await writeAudit(tx, {
      actorUserId: actorId,
      action: "document.uploaded",
      entityType: "document",
      entityId: id,
      metadata: { bookingId, category: body.category, visibleToClient: body.visibleToClient },
      requestId,
    });
  });
  return toDocumentDto(await findDocument(db, id));
}

export const documentRoutes = new Hono<StaffEnv>()
  .use(requireStaff())
  .patch("/:id", validate("json", patchDocumentBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, ...changes } = c.req.valid("json");
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { document } = await findDocument(tx, id);
      await requireEditableBooking(tx, document.bookingId);
      if (document.version !== version) throw versionConflict();
      const [updated] = await tx
        .update(documents)
        .set({ ...changes, version: version + 1 })
        .where(and(eq(documents.id, id), eq(documents.version, version)))
        .returning({ id: documents.id });
      if (!updated) throw versionConflict();
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "document.updated",
        entityType: "document",
        entityId: id,
        metadata: { bookingId: document.bookingId, ...changes },
        requestId: c.get("requestId"),
      });
    });
    return c.json({ data: toDocumentDto(await findDocument(db, id)) });
  })
  .delete("/:id", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      const { document } = await findDocument(tx, id);
      await requireEditableBooking(tx, document.bookingId);
      // Archived, not deleted: the row and the stored file stay as part of the booking's history.
      await tx
        .update(documents)
        .set({
          archivedAt: new Date(),
          archivedBy: actor.id,
          version: sql`${documents.version} + 1`,
        })
        .where(eq(documents.id, id));
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "document.archived",
        entityType: "document",
        entityId: id,
        metadata: { bookingId: document.bookingId },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  })
  // Still works on an archived booking: archived records stay readable.
  .get("/:id/download", validate("query", downloadQuery), async (c) => {
    const id = parseId(c.req.param("id"));
    const { disposition } = c.req.valid("query");
    const { document } = await findDocument(db, id);
    const url = storage.signedUrl(document.objectKey, {
      type: document.mimeType,
      disposition: contentDisposition(disposition, document.fileName),
    });
    await writeAudit(db, {
      actorUserId: c.get("user").id,
      action: "document.link_created",
      entityType: "document",
      entityId: id,
      metadata: { bookingId: document.bookingId, disposition },
      requestId: c.get("requestId"),
    });
    const expiresAt = new Date(Date.now() + DOWNLOAD_LINK_SECONDS * 1000).toISOString();
    return c.json({ data: { url, expiresAt } });
  });
```

Check `api/src/bookings/queries.ts` before relying on it: `findBooking(id, tx?)` throws 404, `bookingArchived()` builds the 409, and `requireEditableBooking(tx, id)` throws either. All three are exported today (Plan 1c Task 3).

In `api/src/bookings/routes.ts`, import `{ listDocuments, uploadDocument, uploadDocumentBody, uploadLimit } from "./documents"` and add after the passenger routes (before `/:id/archive`):

```ts
  .get("/:id/documents", async (c) => {
    return c.json({ data: await listDocuments(parseId(c.req.param("id"))) });
  })
  .post("/:id/documents", uploadLimit, validate("form", uploadDocumentBody), async (c) => {
    const document = await uploadDocument(
      parseId(c.req.param("id")),
      c.req.valid("form"),
      c.get("user").id,
      c.get("requestId"),
    );
    return c.json({ data: document }, 201);
  })
```

In `api/src/app.ts`, import `{ documentRoutes } from "./bookings/documents"` and add `.route("/api/v1/documents", documentRoutes)` after the passengers line.

- [ ] **Step 7: Run the tests**

Run: `bun run --cwd api test test/documents.test.ts`
Expected: PASS. If the 413 test gets a 422 instead, Hono parsed the body before `bodyLimit` ran: check that `uploadLimit` comes before `validate("form", ...)` in the route.

Run: `bun run --cwd api test && bun run lint && bun run typecheck && bun run --cwd api db:check`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add .env.example api/src/env.ts api/src/storage.ts api/src/db/schema.ts api/drizzle api/src/bookings api/src/app.ts api/test/setup.ts api/test/schema.test.ts api/test/documents.test.ts
git commit -m "feat(api): add booking documents stored in private R2 with signed download links"
```

---
### Task 3: Booking documents screens (A20, and a Documents card on A15)

**Files:**
- Modify: `web/test/app.tsx`, `web/test/fixtures.ts`, `web/src/lib/format.ts`, `web/src/features/bookings/queries.ts`, `web/src/features/bookings/labels.tsx`, `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx`, every web test that renders the booking details page
- Create: `web/src/features/bookings/document-upload.tsx`, `web/src/features/bookings/document-actions.tsx`, `web/src/features/bookings/documents-card.tsx`, `web/src/routes/admin/_staff/bookings/$bookingId/documents.tsx`, `web/test/documents.test.tsx`

**Interfaces:**
- Consumes: Task 2's routes through the typed client: `client.bookings[":id"].documents.$get/$post`, `client.documents[":id"].$patch/$delete`, `client.documents[":id"].download.$get`.
- Produces: `DocumentDto`, `DocumentCategory`, `documentsQuery(bookingId)`, `documentLink(id, disposition)` (queries.ts); `documentCategories`, `documentCategoryLabel` (labels.tsx); `formatBytes` (format.ts); route `/admin/bookings/$bookingId/documents`.
- Screen copy follows Handover A20 ("Upload, category, preview/download, remove/archive, client visibility; signed agreement upload") and the prototype (`screens.js` lines 387–392).

- [ ] **Step 1: Let fake requests carry multipart forms**

In `web/test/app.tsx`, change `FakeRequest` and the request it records:

```ts
export type FakeRequest = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  // Set for multipart uploads, which the typed client sends as FormData.
  form?: FormData;
};
```

```ts
    const request = {
      method,
      path: url.pathname,
      query: url.searchParams,
      body: text ? JSON.parse(text) : undefined,
      form: init?.body instanceof FormData ? init.body : undefined,
    };
```

Append to `web/test/fixtures.ts`:

```ts
// A document as GET /api/v1/bookings/:id/documents returns it.
export function documentRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "d1",
    bookingId: "b1",
    fileName: "Hotel voucher, Harbourline Suites.pdf",
    category: "voucher",
    mimeType: "application/pdf",
    sizeBytes: 131072,
    visibleToClient: true,
    uploadedBy: { id: "u1", name: "Simone Knowles" },
    createdAt: "2026-12-08T15:00:00.000Z",
    updatedAt: "2026-12-08T15:00:00.000Z",
    version: 1,
    ...overrides,
  };
}
```

- [ ] **Step 2: Write the failing screen tests**

Create `web/test/documents.test.tsx`:

```tsx
import { afterEach, expect, spyOn, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { bookingRecord, documentRecord } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

const session = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const booking = (overrides: Record<string, unknown> = {}) => ({
  "GET /api/v1/bookings/b1": () => json({ data: bookingRecord(overrides) }),
});
const internalInvoice = documentRecord({
  id: "d2",
  fileName: "Supplier invoice CL-77812.pdf",
  category: "supplier_record",
  visibleToClient: false,
});

test("the documents page lists each file with its category and who can see it", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () =>
      json({ data: [documentRecord(), internalInvoice] }),
  });
  renderApp("/admin/bookings/b1/documents");
  expect(await screen.findByText("Hotel voucher, Harbourline Suites.pdf")).toBeDefined();
  expect(screen.getByText("128 KB · uploaded Dec 8, 2026 by Simone Knowles")).toBeDefined();
  expect(screen.getByText("Supplier record")).toBeDefined();
  expect(screen.getByText("Client can see")).toBeDefined();
  expect(screen.getByText("Staff only")).toBeDefined();
});

test("a booking without documents says what to upload", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1/documents");
  expect(await screen.findByText("No documents yet")).toBeDefined();
});

test("a failed list says so and offers a retry", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () =>
      apiError(500, "INTERNAL", "Something went wrong on our side. Try again."),
  });
  renderApp("/admin/bookings/b1/documents");
  expect(await screen.findByText("Documents didn't load")).toBeDefined();
  expect(screen.getByRole("button", { name: "Try again" })).toBeDefined();
});

test("uploading sends the file, category and visibility, then refreshes the list", async () => {
  let uploaded = false;
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () =>
      json({ data: uploaded ? [documentRecord({ fileName: "voucher.pdf" })] : [] }),
    "POST /api/v1/bookings/b1/documents": () => {
      uploaded = true;
      return json({ data: documentRecord({ fileName: "voucher.pdf" }) }, 201);
    },
  });
  renderApp("/admin/bookings/b1/documents");
  const file = new File(["%PDF-1.7"], "voucher.pdf", { type: "application/pdf" });
  fireEvent.change(await screen.findByLabelText("File"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("radio", { name: "Voucher" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Client can see this" }));
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));

  expect(await screen.findByText("voucher.pdf uploaded.")).toBeDefined();
  const post = api.requests.find((r) => r.method === "POST");
  expect(post?.form?.get("category")).toBe("voucher");
  expect(post?.form?.get("visibleToClient")).toBe("true");
  const sent = post?.form?.get("file");
  expect(sent instanceof File ? sent.name : null).toBe("voucher.pdf");
  expect(await screen.findByRole("cell", { name: /voucher\.pdf/ })).toBeDefined();
});

test("the browser refuses a missing file, a missing category and a file over 10 MB", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(await screen.findByRole("button", { name: "Upload" }));
  expect(await screen.findByText("Choose a file to upload.")).toBeDefined();
  expect(screen.getByText("Choose a category.")).toBeDefined();

  const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], "big.pdf");
  fireEvent.change(screen.getByLabelText("File"), { target: { files: [big] } });
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));
  expect(await screen.findByText("Choose a file of 10 MB or less.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "POST")).toBe(false);
});

test("the API's reason for refusing a file shows under the file field", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [] }),
    "POST /api/v1/bookings/b1/documents": () =>
      apiError(422, "VALIDATION_FAILED", "Some fields need attention.", {
        file: ["Upload a PDF, JPG or PNG file."],
      }),
  });
  renderApp("/admin/bookings/b1/documents");
  const file = new File(["hello"], "notes.pdf");
  fireEvent.change(await screen.findByLabelText("File"), { target: { files: [file] } });
  fireEvent.click(screen.getByRole("radio", { name: "Other" }));
  fireEvent.click(screen.getByRole("button", { name: "Upload" }));
  expect(await screen.findByText("Upload a PDF, JPG or PNG file.")).toBeDefined();
});

test("ticking a document shares it with the client, sending its version", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [internalInvoice] }),
    "PATCH /api/v1/documents/d2": () =>
      json({ data: { ...internalInvoice, visibleToClient: true, version: 2 } }),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(
    await screen.findByRole("checkbox", {
      name: "Client can see Supplier invoice CL-77812.pdf",
    }),
  );
  await waitFor(() =>
    expect(api?.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      version: 1,
      visibleToClient: true,
    }),
  );
});

test("download asks for a fresh attachment link and opens it", async () => {
  const assign = spyOn(window.location, "assign").mockImplementation(() => {});
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord()] }),
    "GET /api/v1/documents/d1/download": () =>
      json({ data: { url: "https://r2.example/signed", expiresAt: "2026-12-08T15:05:00.000Z" } }),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(
    await screen.findByRole("button", {
      name: "Download Hotel voucher, Harbourline Suites.pdf",
    }),
  );
  await waitFor(() => expect(assign).toHaveBeenCalledWith("https://r2.example/signed"));
  const link = api.requests.find((r) => r.path === "/api/v1/documents/d1/download");
  expect(link?.query.get("disposition")).toBe("attachment");
  assign.mockRestore();
});

test("preview shows the PDF in a dialog from an inline link", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord()] }),
    "GET /api/v1/documents/d1/download": () =>
      json({ data: { url: "https://r2.example/inline", expiresAt: "2026-12-08T15:05:00.000Z" } }),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(
    await screen.findByRole("button", { name: "Preview Hotel voucher, Harbourline Suites.pdf" }),
  );
  const dialog = await screen.findByRole("dialog");
  const frame = await within(dialog).findByTitle(
    "Preview of Hotel voucher, Harbourline Suites.pdf",
  );
  expect(frame.getAttribute("src")).toBe("https://r2.example/inline");
  const link = api.requests.find((r) => r.path === "/api/v1/documents/d1/download");
  expect(link?.query.get("disposition")).toBe("inline");
});

test("archiving asks first, then removes the document", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord()] }),
    "DELETE /api/v1/documents/d1": () => noContent(),
  });
  renderApp("/admin/bookings/b1/documents");
  fireEvent.click(
    await screen.findByRole("button", { name: "Archive Hotel voucher, Harbourline Suites.pdf" }),
  );
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "Archive document" }));
  await waitFor(() =>
    expect(api?.requests.some((r) => r.method === "DELETE")).toBe(true),
  );
});

test("an archived booking's documents can be read but not changed", async () => {
  api = fakeApi({
    ...session,
    ...booking({ archivedAt: "2026-12-08T16:00:00.000Z" }),
    "GET /api/v1/bookings/b1/documents": () => json({ data: [documentRecord()] }),
  });
  renderApp("/admin/bookings/b1/documents");
  expect(await screen.findByText("This booking is archived.")).toBeDefined();
  expect(screen.queryByText("Upload a document")).toBeNull();
  expect(screen.queryByRole("button", { name: /^Archive / })).toBeNull();
  expect(
    screen.getByRole("button", { name: "Preview Hotel voucher, Harbourline Suites.pdf" }),
  ).toBeDefined();
  // Visibility is locked too: a click sends nothing.
  fireEvent.click(screen.getByRole("checkbox", { name: /^Client can see / }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(api.requests.some((r) => r.method === "PATCH")).toBe(false);
});

test("the booking page shows its documents and how many the client can see", async () => {
  api = fakeApi({
    ...session,
    ...booking(),
    "GET /api/v1/bookings/b1/components": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/passengers": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/adjustments": () => json({ data: [] }),
    "GET /api/v1/bookings/b1/documents": () =>
      json({ data: [documentRecord(), internalInvoice] }),
  });
  renderApp("/admin/bookings/b1");
  const card = await screen.findByRole("region", { name: "Documents" });
  expect(await within(card).findByText("1 of 2 visible to the client")).toBeDefined();
  expect(within(card).getByText("Internal")).toBeDefined();
  expect(within(card).getByRole("link", { name: "Manage" }).getAttribute("href")).toBe(
    "/admin/bookings/b1/documents",
  );
});
```

Run: `bun run --cwd web test test/documents.test.tsx`
Expected: FAIL, no route matches `/admin/bookings/b1/documents`.

- [ ] **Step 3: Add the data helpers and labels**

Append to `web/src/lib/format.ts`:

```ts
// "128 KB", "2.4 MB". Uploads are at most 10 MB, so larger units never appear.
export function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
```

Append to `web/src/features/bookings/queries.ts`:

```ts
export type DocumentDto = InferResponseType<
  (typeof client.bookings)[":id"]["documents"]["$get"]
>["data"][number];
export type DocumentCategory = DocumentDto["category"];

export const documentsQuery = (bookingId: string) =>
  queryOptions({
    queryKey: ["bookings", "detail", bookingId, "documents"],
    queryFn: async () =>
      (await readJson(client.bookings[":id"].documents.$get({ param: { id: bookingId } }))).data,
  });

// Asked for on each click: signed links expire after 5 minutes.
export async function documentLink(id: string, disposition: "inline" | "attachment") {
  const res = await readJson(
    client.documents[":id"].download.$get({ param: { id }, query: { disposition } }),
  );
  return res.data.url;
}
```

Add to `web/src/features/bookings/labels.tsx` (and add `DocumentCategory` to its type import from `./queries`):

```ts
export const documentCategories = [
  "confirmation",
  "itinerary",
  "ticket",
  "voucher",
  "signed_agreement",
  "supplier_record",
  "other",
] as const satisfies readonly DocumentCategory[];

export const documentCategoryLabel: Record<DocumentCategory, string> = {
  confirmation: "Confirmation",
  itinerary: "Itinerary",
  ticket: "Ticket",
  voucher: "Voucher",
  signed_agreement: "Signed agreement",
  supplier_record: "Supplier record",
  other: "Other",
};
```

- [ ] **Step 4: Add the upload card**

Create `web/src/features/bookings/document-upload.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { documentCategories, documentCategoryLabel } from "./labels";
import { refreshBookings } from "./queries";

// The API refuses larger files too; checking here saves uploading 10 MB just to hear no.
const MAX_BYTES = 10 * 1024 * 1024;

const categoryOptions = documentCategories.map((value) => ({
  value,
  label: documentCategoryLabel[value],
}));

export function UploadDocumentCard({ bookingId }: { bookingId: string }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [visible, setVisible] = useState(false);
  // A new key empties the form, including the file input, after an upload.
  const [formKey, setFormKey] = useState(0);

  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const category = documentCategories.find((value) => value === readText(form, "category"));
      const problems: FieldErrors = {};
      if (!file) problems.file = ["Choose a file to upload."];
      else if (file.size > MAX_BYTES) problems.file = ["Choose a file of 10 MB or less."];
      if (!category) problems.category = ["Choose a category."];
      if (!file || !category || Object.keys(problems).length > 0) throw validationError(problems);
      const res = await readJson(
        client.bookings[":id"].documents.$post({
          param: { id: bookingId },
          form: { file, category, visibleToClient: visible ? "true" : "false" },
        }),
      );
      return res.data;
    },
    onSuccess: async (saved) => {
      await refreshBookings(queryClient);
      toast.add({ type: "success", title: `${saved.fileName} uploaded.` });
      setFile(null);
      setVisible(false);
      setFormKey((key) => key + 1);
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const errors = {
    file: fieldError(mutation.error, "file"),
    category: fieldError(mutation.error, "category"),
  };

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle>Upload a document</CardTitle>
        <CardDescription>
          PDF, JPG or PNG, up to 10 MB. Passports and ID cards don't belong here.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          key={formKey}
          ref={formRef}
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
          }}
        >
          <FormAlert error={mutation.error} />
          <FieldGroup className="flex flex-col gap-5">
            <Field data-invalid={Boolean(errors.file)}>
              <FieldLabel htmlFor="document-file">File</FieldLabel>
              <Input
                id="document-file"
                type="file"
                accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                aria-invalid={Boolean(errors.file)}
                onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
              />
              <FieldError>{errors.file}</FieldError>
            </Field>
            <RadioChoices
              legend="Category"
              name="category"
              options={categoryOptions}
              error={errors.category}
            />
            <Field orientation="horizontal">
              <Checkbox
                id="document-visible"
                checked={visible}
                onCheckedChange={(checked) => setVisible(checked)}
              />
              <FieldContent>
                <FieldLabel htmlFor="document-visible">Client can see this</FieldLabel>
                <FieldDescription>
                  Leave it off for supplier invoices and other internal files.
                </FieldDescription>
              </FieldContent>
            </Field>
          </FieldGroup>
          <div>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending && <Spinner data-icon="inline-start" />}
              {mutation.isPending ? "Uploading…" : "Upload"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
```

- [ ] **Step 5: Add the row actions**

Create `web/src/features/bookings/document-actions.tsx`:

```tsx
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { ApiError, client, expectOk, readJson } from "@/lib/api";
import { formatBytes } from "@/lib/format";
import { documentCategoryLabel } from "./labels";
import { type DocumentDto, documentLink, refreshBookings } from "./queries";

type DocumentProps = { document: DocumentDto };

export function VisibilityToggle({ document, disabled }: DocumentProps & { disabled: boolean }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (visibleToClient: boolean) =>
      readJson(
        client.documents[":id"].$patch({
          param: { id: document.id },
          json: { version: document.version, visibleToClient },
        }),
      ),
    onSuccess: () => refreshBookings(queryClient),
    onError: (error) => {
      toast.add({ type: "error", title: "Visibility wasn't changed", description: error.message });
      // Someone else changed the document: load their version so the next click sends it.
      if (error instanceof ApiError && error.code === "VERSION_CONFLICT") {
        refreshBookings(queryClient);
      }
    },
  });
  // Shows the new state while saving, so the tick doesn't jump back and forth.
  const checked = mutation.isPending
    ? (mutation.variables ?? document.visibleToClient)
    : document.visibleToClient;
  return (
    <span className="flex items-center gap-3">
      <Checkbox
        checked={checked}
        disabled={disabled || mutation.isPending}
        onCheckedChange={(next) => mutation.mutate(next)}
        aria-label={`Client can see ${document.fileName}`}
      />
      <span className="text-muted-foreground">{checked ? "Client can see" : "Staff only"}</span>
    </span>
  );
}

export function DownloadButton({
  document,
  variant = "ghost",
}: DocumentProps & { variant?: "ghost" | "default" }) {
  const mutation = useMutation({
    mutationFn: () => documentLink(document.id, "attachment"),
    // The link answers with Content-Disposition: attachment, so the page stays where it is.
    onSuccess: (url) => window.location.assign(url),
    onError: (error) =>
      toast.add({ type: "error", title: "The download didn't start", description: error.message }),
  });
  return (
    <Button
      variant={variant}
      size={variant === "ghost" ? "sm" : "default"}
      disabled={mutation.isPending}
      onClick={() => mutation.mutate()}
      aria-label={`Download ${document.fileName}`}
    >
      {mutation.isPending && <Spinner data-icon="inline-start" />}
      Download
    </Button>
  );
}

export function PreviewDialog({ document }: DocumentProps) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button variant="ghost" size="sm" aria-label={`Preview ${document.fileName}`} />
        }
      >
        Preview
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader className="pr-8">
          <DialogTitle className="break-words">{document.fileName}</DialogTitle>
          <DialogDescription>
            {documentCategoryLabel[document.category]} · {formatBytes(document.sizeBytes)}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so every opening gets a fresh 5-minute link. */}
        {open && <PreviewBody document={document} />}
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Close</DialogClose>
          <DownloadButton document={document} variant="default" />
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewBody({ document }: DocumentProps) {
  const query = useQuery({
    queryKey: ["documents", document.id, "preview"],
    queryFn: () => documentLink(document.id, "inline"),
    gcTime: 0,
  });
  if (query.isPending) return <Skeleton className="h-[60dvh] w-full" />;
  if (query.isError) {
    return (
      <ErrorState
        error={query.error}
        title="The preview didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (document.mimeType === "application/pdf") {
    return (
      <iframe
        title={`Preview of ${document.fileName}`}
        src={query.data}
        className="h-[60dvh] w-full rounded-md border"
      />
    );
  }
  return (
    <img
      src={query.data}
      alt={document.fileName}
      className="mx-auto max-h-[60dvh] w-auto rounded-md border object-contain"
    />
  );
}

export function ArchiveDocumentButton({ document }: DocumentProps) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const archive = useMutation({
    mutationFn: () => expectOk(client.documents[":id"].$delete({ param: { id: document.id } })),
    onSuccess: async () => {
      await refreshBookings(queryClient);
      setOpen(false);
      toast.add({ type: "success", title: `${document.fileName} archived.` });
    },
    onError: (error) =>
      toast.add({
        type: "error",
        title: "The document wasn't archived",
        description: error.message,
      }),
  });
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <Button variant="ghost" size="sm" aria-label={`Archive ${document.fileName}`} />
        }
      >
        Archive
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="break-words">Archive {document.fileName}?</AlertDialogTitle>
          <AlertDialogDescription>
            It disappears from this booking and the client can't download it. The file is kept
            with the booking's history. To bring it back, upload it again.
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
            Archive document
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
```

- [ ] **Step 6: Add the A20 page**

Create `web/src/routes/admin/_staff/bookings/$bookingId/documents.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { ArchiveIcon } from "lucide-react";
import { BackLink } from "@/components/back-link";
import { LoadingPage } from "@/components/loading-page";
import { PageHeader } from "@/components/page-header";
import { ErrorState } from "@/components/query-states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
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
import { BookingNotFound } from "@/features/bookings/booking-not-found";
import {
  ArchiveDocumentButton,
  DownloadButton,
  PreviewDialog,
  VisibilityToggle,
} from "@/features/bookings/document-actions";
import { UploadDocumentCard } from "@/features/bookings/document-upload";
import { documentCategoryLabel } from "@/features/bookings/labels";
import {
  type BookingDto,
  bookingQuery,
  type DocumentDto,
  documentsQuery,
} from "@/features/bookings/queries";
import { isGone } from "@/lib/api";
import { formatBytes, formatDate } from "@/lib/format";

// A20 Booking documents
export const Route = createFileRoute("/admin/_staff/bookings/$bookingId/documents")({
  component: DocumentsPage,
});

function DocumentsPage() {
  const { bookingId } = Route.useParams();
  const booking = useQuery(bookingQuery(bookingId));
  const back = (
    <BackLink to="/admin/bookings/$bookingId" params={{ bookingId }}>
      Back to booking
    </BackLink>
  );

  if (booking.isPending) {
    return (
      <LoadingPage label="Loading documents" back={back}>
        <Skeleton className="h-64" />
      </LoadingPage>
    );
  }
  if (booking.isLoadingError || (booking.isRefetchError && isGone(booking.error))) {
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
        title="Documents"
        description={`${booking.data.reference} · ${booking.data.title} · clients download only files marked visible.`}
      />
      {archived ? (
        <Alert className="mb-6">
          <ArchiveIcon />
          <AlertTitle>This booking is archived.</AlertTitle>
          <AlertDescription>
            Restore it from the booking page to upload or change documents.
          </AlertDescription>
        </Alert>
      ) : (
        <UploadDocumentCard bookingId={bookingId} />
      )}
      <Card className="gap-0 py-0">
        <DocumentsArea booking={booking.data} />
      </Card>
    </>
  );
}

function DocumentsArea({ booking }: { booking: BookingDto }) {
  const query = useQuery(documentsQuery(booking.id));
  if (query.isPending) return <Skeleton className="m-6 h-40" />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState
        error={query.error}
        title="Documents didn't load"
        onRetry={() => query.refetch()}
      />
    );
  }
  if (query.data.length === 0) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No documents yet</EmptyTitle>
          <EmptyDescription>
            Upload confirmations, tickets and the signed authorization. Then choose what the
            client can see.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <DocumentsTable rows={query.data} editable={!booking.archivedAt} />;
}

function DocumentsTable({ rows, editable }: { rows: DocumentDto[]; editable: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Document</TableHead>
          <TableHead>Category</TableHead>
          <TableHead>Visibility</TableHead>
          <TableHead className="pr-6">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="max-w-[360px] min-w-56 pl-6 whitespace-normal">
              <span className="flex flex-col gap-0.5">
                <span className="font-medium break-words">{row.fileName}</span>
                <span className="text-xs text-muted-foreground">
                  {`${formatBytes(row.sizeBytes)} · uploaded ${formatDate(row.createdAt)} by ${row.uploadedBy.name}`}
                </span>
              </span>
            </TableCell>
            <TableCell className="whitespace-nowrap">
              {documentCategoryLabel[row.category]}
            </TableCell>
            <TableCell className="whitespace-nowrap">
              <VisibilityToggle document={row} disabled={!editable} />
            </TableCell>
            <TableCell className="pr-6">
              <span className="flex justify-end gap-1">
                <PreviewDialog document={row} />
                <DownloadButton document={row} />
                {editable && <ArchiveDocumentButton document={row} />}
              </span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
```

- [ ] **Step 7: Add the Documents card to A15**

Create `web/src/features/bookings/documents-card.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ErrorState } from "@/components/query-states";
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
import { Skeleton } from "@/components/ui/skeleton";
import { isGone } from "@/lib/api";
import { documentCategoryLabel } from "./labels";
import { type BookingDto, documentsQuery } from "./queries";

const SHOWN = 5;

// A15: the newest documents and what the client can see. Actions live on A20.
export function DocumentsCard({ booking }: { booking: BookingDto }) {
  const query = useQuery(documentsQuery(booking.id));
  const visibleCount = query.data?.filter((row) => row.visibleToClient).length ?? 0;
  return (
    <Card className="h-fit" role="region" aria-labelledby="documents-title">
      <CardHeader>
        <CardTitle id="documents-title">Documents</CardTitle>
        {query.data && query.data.length > 0 && (
          <CardDescription>
            {visibleCount} of {query.data.length} visible to the client
          </CardDescription>
        )}
        <CardAction>
          <Link
            to="/admin/bookings/$bookingId/documents"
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
        ) : query.isLoadingError || (query.isRefetchError && isGone(query.error)) ? (
          <ErrorState
            error={query.error}
            title="Documents didn't load"
            onRetry={() => query.refetch()}
          />
        ) : query.data.length === 0 ? (
          <p className="text-muted-foreground">
            No documents yet. Upload confirmations, tickets and the signed authorization.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {query.data.slice(0, SHOWN).map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-4">
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span className="font-medium break-words">{row.fileName}</span>
                  <span className="text-xs text-muted-foreground">
                    {documentCategoryLabel[row.category]}
                  </span>
                </span>
                {!row.visibleToClient && <Badge variant="outline">Internal</Badge>}
              </li>
            ))}
            {query.data.length > SHOWN && (
              <li className="text-muted-foreground">
                {query.data.length - SHOWN} more on the documents page
              </li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
```

In `web/src/routes/admin/_staff/bookings/$bookingId/index.tsx`, import `DocumentsCard` from `@/features/bookings/documents-card`, add `<DocumentsCard booking={booking} />` after `<ComponentsCard booking={booking} />`, and change the top comment to: `// A15 Booking details. The payment plan, commission and cancellation join this page in the stages that build them.`

The booking details page now asks for documents. In every web test that renders `/admin/bookings/b1` and fakes `"GET /api/v1/bookings/b1/adjustments"`, add `"GET /api/v1/bookings/b1/documents": () => json({ data: [] }),` next to it. Find them with `grep -rn "b1/adjustments" web/test`.

- [ ] **Step 8: Run the tests and checks**

Run: `bun run build:web && bun run --cwd web test && bun run lint && bun run typecheck`
Expected: PASS. `web/src/routeTree.gen.ts` now lists `/admin/_staff/bookings/$bookingId/documents`.

- [ ] **Step 9: Commit**

```bash
git add web/src web/test
git commit -m "feat(web): add booking documents with upload, client visibility, preview and download"
```

---
### Task 4: Staff invitations, deactivation and the admin users API (A50 API)

**Files:**
- Modify: `api/src/db/schema.ts`, `api/src/auth/users.ts`, `api/src/auth/sign-in-hooks.ts`, `api/src/auth/auth.ts`, `api/src/invitations/service.ts`, `api/src/invitations/activation.ts`, `api/src/invitations/routes.ts`, `api/src/email/messages.ts`, `api/src/app.ts`, `api/test/invitations.test.ts`
- Create: `api/drizzle/0007_staff_access.sql` (generated), `api/src/admin-users/routes.ts`, `api/test/admin-users.test.ts`

**Interfaces:**
- Schema: `users.deactivatedAt` (nullable timestamp); `invitations.clientId` becomes nullable, new nullable `invitations.userId`, check `invitations_one_target`.
- Produces: `addPasswordLogin(tx, userId, password)`, `hasPasswordLogin(tx, userId)` (users.ts); `replaceInvitation(tx, target, actorId)` → `{ id, url, expiresAt }`, `revokeOpenInvitations(tx, target)` with `target = { clientId } | { userId }` (service.ts); `blockClosedAccounts` (sign-in-hooks.ts); `staffInvitationEmail(to, name, url, expiresAt)` (messages.ts).
- Routes, all owner-only: `GET /api/v1/admin-users` → `{ data: AdminUserDto[], meta }`; `POST /api/v1/admin-users` `{ name, email, role }` → 201 `{ data: AdminUserDto }`; `PATCH /api/v1/admin-users/:id` `{ version, role?, active?, reason? }` (`reason` required when deactivating) → `{ data: AdminUserDto }`; `POST /api/v1/admin-users/:id/sign-out-everywhere` → 204; `POST /api/v1/admin-users/:id/invitations` → 201 `{ data: { expiresAt } }`.
- `AdminUserDto`: `{ id, name, email, role, status, invitationExpiresAt, version }`, where `status` is `active | invited | invite_expired | not_invited | deactivated`.
- `POST /api/v1/auth/activate/preview` now answers `{ data: { name, email, audience: "client" | "staff" } }`.

- [ ] **Step 1: Change the schema**

In `api/src/db/schema.ts`, add to `users` after `role`:

```ts
    // Set by a privileged admin in A50. A deactivated account can't sign in.
    deactivatedAt: timestamp({ withTimezone: true }),
```

Replace the `clientId` column and the extra-config of `invitations`:

```ts
    // A row invites a client to the portal or a staff member to the admin, never both.
    clientId: uuid().references(() => clients.id),
    userId: uuid().references(() => users.id),
```

```ts
  (t) => [
    index().on(t.clientId),
    index().on(t.userId),
    check("invitations_one_target", sql`(${t.clientId} IS NULL) <> (${t.userId} IS NULL)`),
  ],
```

Run: `bun run --cwd api db:generate --name staff_access`
Expected: `api/drizzle/0007_staff_access.sql` adds `users.deactivated_at`, drops NOT NULL on `invitations.client_id`, adds `invitations.user_id` with its foreign key and index, and adds the check.

Typecheck after Step 4, not now: Steps 3 and 4 update the code that assumed every invitation has a client.

- [ ] **Step 2: Write the failing API tests**

Create `api/test/admin-users.test.ts`:

```ts
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { db } from "../src/db/client";
import { auditEvents, invitations, sessions } from "../src/db/schema";
import { emails } from "../src/email/queue";
import { api, json, makeUser, signIn } from "./helpers";

let ownerId = "";
let owner = "";
const queueSpy = spyOn(emails, "queue");

beforeEach(async () => {
  queueSpy.mockReset();
  queueSpy.mockResolvedValue(undefined);
  const user = await makeUser("owner");
  ownerId = user.id;
  owner = await signIn(user.email, user.password);
});
afterEach(() => queueSpy.mockReset());

const list = async () => (await api("/api/v1/admin-users", { headers: { cookie: owner } })).json();
const invite = (overrides: Record<string, unknown> = {}) =>
  json(
    "POST",
    "/api/v1/admin-users",
    { name: "Jade Wilson", email: "Jade@Example.com", role: "admin", ...overrides },
    owner,
  );
const patch = (id: string, body: unknown, cookie = owner) =>
  json("PATCH", `/api/v1/admin-users/${id}`, body, cookie);
const post = (path: string, cookie = owner) =>
  api(path, { method: "POST", headers: { cookie } });
const preview = (token: string) => json("POST", "/api/v1/auth/activate/preview", { token });
const signInStatus = async (email: string, password: string) =>
  (await json("POST", "/api/v1/auth/sign-in/email", { email, password })).status;

// The token sits after #token= in the queued email's link.
function lastEmailedToken() {
  const email = queueSpy.mock.calls.at(-1)?.[0];
  const token = email?.text.match(/#token=(\S+)/)?.[1];
  if (!token) throw new Error("No invitation link was queued");
  return token;
}

test("only privileged admins reach admin users", async () => {
  const admin = await makeUser("admin");
  const adminCookie = await signIn(admin.email, admin.password);
  expect((await api("/api/v1/admin-users", { headers: { cookie: adminCookie } })).status).toBe(
    403,
  );
  const client = await makeUser("client");
  const clientCookie = await signIn(client.email, client.password);
  expect((await api("/api/v1/admin-users", { headers: { cookie: clientCookie } })).status).toBe(
    403,
  );
  expect((await api("/api/v1/admin-users")).status).toBe(401);
});

test("an invited admin gets an emailed link, sets a password and signs in as staff", async () => {
  const res = await invite();
  expect(res.status).toBe(201);
  const { data } = await res.json();
  expect(data).toMatchObject({
    name: "Jade Wilson",
    email: "jade@example.com",
    role: "admin",
    status: "invited",
  });
  expect(data.invitationExpiresAt).not.toBeNull();
  expect(queueSpy.mock.calls[0]?.[0]).toMatchObject({
    to: "jade@example.com",
    subject: "You're invited to the Ka'Mello Escapes admin",
  });

  const token = lastEmailedToken();
  expect((await (await preview(token)).json()).data).toEqual({
    name: "Jade Wilson",
    email: "jade@example.com",
    audience: "staff",
  });
  const activate = await json("POST", "/api/v1/auth/activate", {
    token,
    password: "a-brand-new-password",
  });
  expect(activate.status).toBe(204);
  const cookie = await signIn("jade@example.com", "a-brand-new-password");
  const session = await (await api("/api/v1/auth/session", { headers: { cookie } })).json();
  expect(session.data.user.role).toBe("admin");

  const rows = (await list()).data;
  expect(rows.find((r: { email: string }) => r.email === "jade@example.com")).toMatchObject({
    status: "active",
    invitationExpiresAt: null,
  });
});

test("an email that already has an account can't be invited", async () => {
  await makeUser("client", { email: "taken@example.com" });
  const res = await invite({ email: "taken@example.com" });
  expect(res.status).toBe(409);
  expect((await res.json()).error.fieldErrors.email).toEqual([
    "This email already has an account.",
  ]);
  expect(queueSpy).not.toHaveBeenCalled();
});

test("a role change checks the version and is audited", async () => {
  const admin = await makeUser("admin");
  const res = await patch(admin.id, { version: 1, role: "owner" });
  expect((await res.json()).data).toMatchObject({ role: "owner", version: 2 });
  expect((await patch(admin.id, { version: 1, role: "admin" })).status).toBe(409);
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "admin_user.role_changed"));
  expect(event?.metadata).toEqual({ from: "admin", to: "owner" });
});

test("nobody changes their own access", async () => {
  const res = await patch(ownerId, { version: 1, active: false });
  expect(res.status).toBe(409);
  expect((await res.json()).error.code).toBe("OWN_ACCESS");
});

test("deactivating ends sessions and blocks sign-in until reactivated", async () => {
  const admin = await makeUser("admin");
  await signIn(admin.email, admin.password);
  const off = await patch(admin.id, { version: 1, active: false, reason: "Left the agency" });
  expect((await off.json()).data.status).toBe("deactivated");
  expect(await db.$count(sessions, eq(sessions.userId, admin.id))).toBe(0);

  const refused = await json("POST", "/api/v1/auth/sign-in/email", {
    email: admin.email,
    password: admin.password,
  });
  expect(refused.status).toBe(403);
  expect((await refused.json()).code).toBe("ACCOUNT_CLOSED");

  await patch(admin.id, { version: 2, active: true });
  expect(await signInStatus(admin.email, admin.password)).toBe(200);
});

test("deactivating needs a reason, which the audit event keeps", async () => {
  const admin = await makeUser("admin");
  const missing = await patch(admin.id, { version: 1, active: false, reason: "  " });
  expect(missing.status).toBe(422);
  expect((await missing.json()).error.fieldErrors.reason).toEqual([
    "Say why you're deactivating them.",
  ]);
  expect((await list()).data.find((r: { id: string }) => r.id === admin.id).status).toBe(
    "active",
  );

  await patch(admin.id, { version: 1, active: false, reason: "Left the agency" });
  const [event] = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.action, "admin_user.deactivated"));
  expect(event?.metadata).toEqual({ reason: "Left the agency" });
});

test("deactivating an invited admin stops their link", async () => {
  const { data } = await (await invite()).json();
  const token = lastEmailedToken();
  await patch(data.id, { version: 1, active: false, reason: "Invited by mistake" });
  expect((await preview(token)).status).toBe(410);
});

test("sign out everywhere ends every session of that admin", async () => {
  const admin = await makeUser("admin");
  const first = await signIn(admin.email, admin.password);
  await signIn(admin.email, admin.password);
  expect((await post(`/api/v1/admin-users/${admin.id}/sign-out-everywhere`)).status).toBe(204);
  expect(await db.$count(sessions, eq(sessions.userId, admin.id))).toBe(0);
  const session = await api("/api/v1/auth/session", { headers: { cookie: first } });
  expect(await session.json()).toEqual({ data: null });
});

test("a new invitation replaces the old link; an admin with a password gets none", async () => {
  const { data } = await (await invite()).json();
  const oldToken = lastEmailedToken();
  const resend = await post(`/api/v1/admin-users/${data.id}/invitations`);
  expect(resend.status).toBe(201);
  expect((await preview(oldToken)).status).toBe(410);
  expect((await preview(lastEmailedToken())).status).toBe(200);

  const active = await makeUser("admin");
  const refused = await post(`/api/v1/admin-users/${active.id}/invitations`);
  expect(refused.status).toBe(409);
  expect((await refused.json()).error.code).toBe("ALREADY_ACTIVE");
});

test("the client invitation revoke route can't touch staff invitations", async () => {
  await invite();
  const [row] = await db.select().from(invitations);
  const admin = await makeUser("admin");
  const adminCookie = await signIn(admin.email, admin.password);
  expect((await post(`/api/v1/invitations/${row?.id}/revoke`, adminCookie)).status).toBe(404);
});
```

In `api/test/invitations.test.ts`, the preview expectation at line 41 gains `audience: "client"`.

Run: `bun run --cwd api test test/admin-users.test.ts`
Expected: FAIL, every request to `/api/v1/admin-users` answers 404.

- [ ] **Step 3: Share the invitation and password-login helpers**

In `api/src/auth/users.ts`, add `and, eq` from `drizzle-orm`, then split the account insert out of `createUserWithPassword`:

```ts
// The password login Better Auth reads. Activation adds it to a staff user invited in A50.
export async function addPasswordLogin(tx: Tx | typeof db, userId: string, password: string) {
  await tx.insert(accounts).values({
    userId,
    accountId: userId,
    providerId: "credential",
    password: await hashPassword(password),
  });
}

export async function hasPasswordLogin(tx: Tx | typeof db, userId: string) {
  const [row] = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "credential")));
  return row !== undefined;
}
```

and replace the `accounts` insert inside `createUserWithPassword` with `await addPasswordLogin(tx, user.id, input.password);`.

In `api/src/invitations/service.ts`, add `type Tx` to the `../db/client` import (the `newToken`, `and`, `isNull` and `sql` imports stay: `replaceInvitation` uses them), and add above `createInvitation`:

```ts
type InvitationTarget = { clientId: string } | { userId: string };

const forTarget = (target: InvitationTarget) =>
  "clientId" in target
    ? eq(invitations.clientId, target.clientId)
    : eq(invitations.userId, target.userId);

export async function revokeOpenInvitations(tx: Tx, target: InvitationTarget) {
  await tx
    .update(invitations)
    .set({ revokedAt: new Date(), version: sql`${invitations.version} + 1` })
    .where(
      and(forTarget(target), isNull(invitations.consumedAt), isNull(invitations.revokedAt)),
    );
}

// Only the newest link should work, so open ones are revoked first. Call inside the transaction
// that audits it. The raw token is in the returned URL only; the database keeps its hash.
export async function replaceInvitation(tx: Tx, target: InvitationTarget, actorId: string) {
  await revokeOpenInvitations(tx, target);
  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);
  const [created] = await tx
    .insert(invitations)
    .values({ ...target, tokenHash: hash, expiresAt, createdBy: actorId })
    .returning({ id: invitations.id });
  if (!created) throw new Error("Invitation insert returned no row");
  // Fragment, not query string: browsers never send it to a server, so it stays out of logs.
  return { id: created.id, url: `${env.WEB_ORIGIN}/activate#token=${token}`, expiresAt };
}
```

Then replace the body of `createInvitation` after the two client checks:

```ts
  const invitation = await db.transaction(async (tx) => {
    const created = await replaceInvitation(tx, { clientId: client.id }, actorId);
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

  await emails.queue(
    invitationEmail(client.email, client.name, invitation.url, invitation.expiresAt),
  );
  // The URL is returned once so staff can copy it into WhatsApp (A12). It is never stored.
  return invitation;
```

- [ ] **Step 4: Activate staff invitations and refuse deactivated accounts**

Replace `openInvitation` and the `POST /` handler in `api/src/invitations/activation.ts` (keep `tokenBody`, `activateBody` and `invalid`; imports become `addPasswordLogin, createUserWithPassword, hasPasswordLogin` from `../auth/users` and `clients, invitations, users` from `../db/schema`):

```ts
type ClientRow = typeof clients.$inferSelect;

// Finds an open invitation and locks it so two activations cannot race. Answers who it is for.
async function openInvitation(tx: Tx, token: string) {
  const [invitation] = await tx
    .select()
    .from(invitations)
    .where(eq(invitations.tokenHash, hashToken(token)))
    .for("update");
  if (!invitation) throw invalid();
  if (invitation.consumedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) {
    throw invalid();
  }

  if (invitation.clientId) {
    const [client] = await tx.select().from(clients).where(eq(clients.id, invitation.clientId));
    if (!client || client.userId || client.status === "archived") throw invalid();
    return { audience: "client" as const, invitation, client, name: client.name, email: client.email };
  }

  const [staff] = invitation.userId
    ? await tx.select().from(users).where(eq(users.id, invitation.userId))
    : [];
  const unusable =
    !staff || staff.deactivatedAt || staff.role === "client" || (await hasPasswordLogin(tx, staff.id));
  if (!staff || unusable) throw invalid();
  return { audience: "staff" as const, invitation, staff, name: staff.name, email: staff.email };
}

// A client gets a new user linked to their client record.
async function activateClient(tx: Tx, client: ClientRow, password: string) {
  const user = await createUserWithPassword(tx, {
    email: client.email,
    name: client.name,
    role: "client",
    password,
  });
  await tx
    .update(clients)
    .set({ userId: user.id, version: client.version + 1 })
    .where(eq(clients.id, client.id));
  return user.id;
}
```

```ts
  .post("/preview", validate("json", tokenBody), async (c) => {
    const open = await db.transaction((tx) => openInvitation(tx, c.req.valid("json").token));
    return c.json({ data: { name: open.name, email: open.email, audience: open.audience } });
  })
  .post("/", validate("json", activateBody), async (c) => {
    const { token, password } = c.req.valid("json");
    try {
      await db.transaction(async (tx) => {
        const open = await openInvitation(tx, token);
        let userId: string;
        if (open.audience === "client") {
          userId = await activateClient(tx, open.client, password);
        } else {
          // Staff users exist from the moment they're invited; they only lack a password.
          await addPasswordLogin(tx, open.staff.id, password);
          userId = open.staff.id;
        }
        await tx
          .update(invitations)
          .set({ consumedAt: new Date(), version: open.invitation.version + 1 })
          .where(eq(invitations.id, open.invitation.id));
        await writeAudit(tx, {
          actorUserId: userId,
          action: "invitation.activated",
          entityType: open.audience === "client" ? "client" : "user",
          entityId: open.audience === "client" ? open.client.id : open.staff.id,
          metadata: { invitationId: open.invitation.id },
          requestId: c.get("requestId"),
        });
      });
    } catch (err) {
      // A staff account already uses this email. Staff must change one of them first.
      if (isUniqueViolation(err)) {
        throw new AppError(
          409,
          "EMAIL_IN_USE",
          "This email already has an account. Contact Ka'Mello Escapes for help.",
        );
      }
      throw err;
    }
    return c.body(null, 204);
  });
```

In `api/src/invitations/routes.ts`, the revoke route is for client invitations; staff invitations end through A50. Add `isNotNull(invitations.clientId)` to both the update's `where` and the existence check's `where`, and pass `entityId: row.clientId ?? undefined` to `writeAudit`. Import `isNotNull`.

In `api/src/auth/sign-in-hooks.ts`, rename `blockArchivedClients` to `blockClosedAccounts`, import `users` from the schema, and check the user first:

```ts
// Runs before Better Auth stores a new session, so it stops every sign-in path.
export async function blockClosedAccounts(session: { userId: string }) {
  const [user] = await db
    .select({ deactivatedAt: users.deactivatedAt })
    .from(users)
    .where(eq(users.id, session.userId));
  if (user?.deactivatedAt) {
    throw new APIError("FORBIDDEN", {
      code: "ACCOUNT_CLOSED",
      message: "This account is deactivated. Ask a privileged admin to reactivate it.",
    });
  }
  const [client] = await db
    .select({ status: clients.status })
    .from(clients)
    .where(eq(clients.userId, session.userId));
  if (client?.status === "archived") {
    throw new APIError("FORBIDDEN", {
      code: "ACCOUNT_CLOSED",
      message: "This account is closed. Contact Ka'Mello Escapes for help.",
    });
  }
}
```

In `api/src/auth/auth.ts`, import and use `blockClosedAccounts` in place of `blockArchivedClients`.

Append to `api/src/email/messages.ts`:

```ts
export function staffInvitationEmail(to: string, name: string, url: string, expiresAt: Date): Email {
  const expires = formatDate(expiresAt);
  return {
    to,
    subject: "You're invited to the Ka'Mello Escapes admin",
    text: `Hello ${name},\n\nYou now have access to the Ka'Mello Escapes admin. Set your password to start:\n${url}\n\nThis link works once and expires ${expires} (Nassau time).\n\nIf you did not expect this email, you can ignore it.`,
    html: `<p>Hello ${escapeHtml(name)},</p><p>You now have access to the Ka'Mello Escapes admin. Set your password to start:</p><p><a href="${escapeHtml(url)}">Set my password</a></p><p>This link works once and expires ${escapeHtml(expires)} (Nassau time).</p><p>If you did not expect this email, you can ignore it.</p>`,
  };
}
```

- [ ] **Step 5: Add the admin users routes**

Create `api/src/admin-users/routes.ts`:

```ts
import { and, asc, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { writeAudit } from "../audit";
import { requireRole } from "../auth/require-role";
import { hasPasswordLogin } from "../auth/users";
import { parseId } from "../clients/queries";
import { db, type Tx } from "../db/client";
import { isUniqueViolation } from "../db/errors";
import { accounts, invitations, sessions, users } from "../db/schema";
import { staffInvitationEmail } from "../email/messages";
import { emails } from "../email/queue";
import { AppError, notFound, versionConflict } from "../http/errors";
import { likePattern, listQuery, offset, pageMeta } from "../http/list";
import type { StaffEnv } from "../http/types";
import { validate } from "../http/validate";
import { replaceInvitation, revokeOpenInvitations } from "../invitations/service";
import { portalStatus } from "../invitations/status";

type UserRow = typeof users.$inferSelect;
type InvitationRow = typeof invitations.$inferSelect;
type StaffListRow = { user: UserRow; hasLogin: boolean };

// "owner" shows as Privileged admin, "admin" as Admin (decided 7 Dec: roles are a column).
const STAFF_ROLES = ["owner", "admin"] as const;
const isStaff = inArray(users.role, [...STAFF_ROLES]);

// Better Auth keeps the password on a "credential" account. Without one, the invitation is unused.
const hasLogin = sql<boolean>`exists (select 1 from ${accounts} where ${accounts.userId} = ${users.id} and ${accounts.providerId} = 'credential')`.mapWith(
  Boolean,
);

const staffColumns = { user: users, hasLogin };

function toAdminUserDto(row: StaffListRow, latest: InvitationRow | undefined, now: Date) {
  const status = row.user.deactivatedAt
    ? ("deactivated" as const)
    : portalStatus(row.hasLogin, latest, now);
  return {
    id: row.user.id,
    name: row.user.name,
    email: row.user.email,
    role: row.user.role,
    status,
    // Set only while an invitation waits to be used, so A50 can say when it runs out.
    invitationExpiresAt: status === "invited" ? (latest?.expiresAt ?? null) : null,
    version: row.user.version,
  };
}

async function latestStaffInvitations(userIds: string[]) {
  if (userIds.length === 0) return new Map<string, InvitationRow>();
  const rows = await db
    .selectDistinctOn([invitations.userId])
    .from(invitations)
    .where(inArray(invitations.userId, userIds))
    .orderBy(invitations.userId, desc(invitations.createdAt));
  return new Map(rows.flatMap((row) => (row.userId ? [[row.userId, row] as const] : [])));
}

async function loadAdminUser(id: string) {
  const [row] = await db.select(staffColumns).from(users).where(and(eq(users.id, id), isStaff));
  if (!row) throw notFound();
  const latest = await latestStaffInvitations([id]);
  return toAdminUserDto(row, latest.get(id), new Date());
}

// Locks the staff user for the rest of the transaction. Clients answer 404 here.
async function lockStaffUser(tx: Tx, id: string) {
  const [user] = await tx.select().from(users).where(and(eq(users.id, id), isStaff)).for("update");
  if (!user) throw notFound();
  return user;
}

// Only another privileged admin can change someone's access, so one always stays active.
const ownAccess = () =>
  new AppError(409, "OWN_ACCESS", "You can't change your own access. Ask another privileged admin.");

const emailInUse = () =>
  new AppError(409, "EMAIL_IN_USE", "This email already has an account.", {
    email: ["This email already has an account."],
  });

const roleField = z.enum(STAFF_ROLES, { error: "Choose a role." });

const inviteBody = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Enter their full name.")
    .max(200, "Keep the name under 200 characters."),
  email: z
    .string()
    .trim()
    .pipe(z.email("Enter an email address like name@example.com."))
    .transform((e) => e.toLowerCase()),
  role: roleField,
});

const patchBody = z.object({
  version: z.number().int().positive(),
  role: roleField.optional(),
  active: z.boolean().optional(),
  // Required when deactivating (design PDF page 65). Checked in the handler, which knows
  // whether this request deactivates anyone.
  reason: z.string().trim().max(500, "Keep the reason under 500 characters.").optional(),
});

export const adminUserRoutes = new Hono<StaffEnv>()
  .use(requireRole("owner"))
  .get("/", validate("query", listQuery), async (c) => {
    const { page, limit, q } = c.req.valid("query");
    const search = q
      ? or(ilike(users.name, likePattern(q)), ilike(users.email, likePattern(q)))
      : undefined;
    const where = and(isStaff, search);
    const [rows, [totalRow]] = await Promise.all([
      db
        .select(staffColumns)
        .from(users)
        .where(where)
        .orderBy(asc(users.name), asc(users.id))
        .limit(limit)
        .offset(offset(page, limit)),
      db.select({ total: count() }).from(users).where(where),
    ]);
    const latest = await latestStaffInvitations(rows.map((row) => row.user.id));
    const now = new Date();
    return c.json({
      data: rows.map((row) => toAdminUserDto(row, latest.get(row.user.id), now)),
      meta: pageMeta(page, limit, totalRow?.total ?? 0),
    });
  })
  .post("/", validate("json", inviteBody), async (c) => {
    const body = c.req.valid("json");
    const actor = c.get("user");
    const invited = await db
      .transaction(async (tx) => {
        // No password yet: activation adds it (invitations/activation.ts).
        const [user] = await tx
          .insert(users)
          .values({ name: body.name, email: body.email, role: body.role })
          .returning({ id: users.id });
        if (!user) throw new Error("User insert returned no row");
        const invitation = await replaceInvitation(tx, { userId: user.id }, actor.id);
        await writeAudit(tx, {
          actorUserId: actor.id,
          action: "admin_user.invited",
          entityType: "user",
          entityId: user.id,
          metadata: { role: body.role, invitationId: invitation.id },
          requestId: c.get("requestId"),
        });
        return { userId: user.id, ...invitation };
      })
      .catch((err: unknown) => {
        if (isUniqueViolation(err)) throw emailInUse();
        throw err;
      });
    await emails.queue(staffInvitationEmail(body.email, body.name, invited.url, invited.expiresAt));
    return c.json({ data: await loadAdminUser(invited.userId) }, 201);
  })
  .patch("/:id", validate("json", patchBody), async (c) => {
    const id = parseId(c.req.param("id"));
    const { version, role, active, reason } = c.req.valid("json");
    const actor = c.get("user");
    if (id === actor.id) throw ownAccess();
    await db.transaction(async (tx) => {
      const user = await lockStaffUser(tx, id);
      if (user.version !== version) throw versionConflict();
      const deactivating = active === false && user.deactivatedAt === null;
      const reactivating = active === true && user.deactivatedAt !== null;
      if (deactivating && !reason) {
        throw new AppError(422, "VALIDATION_FAILED", "Some fields need attention.", {
          reason: ["Say why you're deactivating them."],
        });
      }
      let deactivatedAt = user.deactivatedAt;
      if (deactivating) deactivatedAt = new Date();
      if (reactivating) deactivatedAt = null;
      await tx
        .update(users)
        .set({ role: role ?? user.role, deactivatedAt, version: version + 1 })
        .where(eq(users.id, id));

      const audit = (action: string, metadata: Record<string, unknown> = {}) =>
        writeAudit(tx, {
          actorUserId: actor.id,
          action,
          entityType: "user",
          entityId: id,
          metadata,
          requestId: c.get("requestId"),
        });
      if (role !== undefined && role !== user.role) {
        await audit("admin_user.role_changed", { from: user.role, to: role });
      }
      if (deactivating) {
        // Takes effect at once: open sessions end and an unused invitation link stops working.
        await tx.delete(sessions).where(eq(sessions.userId, id));
        await revokeOpenInvitations(tx, { userId: id });
        await audit("admin_user.deactivated", { reason });
      }
      if (reactivating) await audit("admin_user.reactivated");
    });
    return c.json({ data: await loadAdminUser(id) });
  })
  .post("/:id/sign-out-everywhere", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    await db.transaction(async (tx) => {
      await lockStaffUser(tx, id);
      const ended = await tx
        .delete(sessions)
        .where(eq(sessions.userId, id))
        .returning({ id: sessions.id });
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "admin_user.signed_out_everywhere",
        entityType: "user",
        entityId: id,
        metadata: { sessions: ended.length },
        requestId: c.get("requestId"),
      });
    });
    return c.body(null, 204);
  })
  .post("/:id/invitations", async (c) => {
    const id = parseId(c.req.param("id"));
    const actor = c.get("user");
    if (id === actor.id) throw ownAccess();
    const invitation = await db.transaction(async (tx) => {
      const user = await lockStaffUser(tx, id);
      if (user.deactivatedAt) {
        throw new AppError(
          409,
          "ACCOUNT_DEACTIVATED",
          "Reactivate this account before sending a new invitation.",
        );
      }
      if (await hasPasswordLogin(tx, id)) {
        throw new AppError(409, "ALREADY_ACTIVE", "This admin has already set a password.");
      }
      const created = await replaceInvitation(tx, { userId: id }, actor.id);
      await writeAudit(tx, {
        actorUserId: actor.id,
        action: "invitation.created",
        entityType: "user",
        entityId: id,
        metadata: { invitationId: created.id },
        requestId: c.get("requestId"),
      });
      return { ...created, name: user.name, email: user.email };
    });
    await emails.queue(
      staffInvitationEmail(invitation.email, invitation.name, invitation.url, invitation.expiresAt),
    );
    return c.json({ data: { expiresAt: invitation.expiresAt } }, 201);
  });
```

In `api/src/app.ts`, import `{ adminUserRoutes } from "./admin-users/routes"` and add `.route("/api/v1/admin-users", adminUserRoutes)` after the documents line.

- [ ] **Step 6: Run the tests and checks**

Run: `bun run --cwd api test && bun run lint && bun run typecheck && bun run --cwd api db:check`
Expected: PASS. The existing client invitation, activation and archived-client sign-in tests still pass unchanged apart from the preview `audience` field.

- [ ] **Step 7: Commit**

```bash
git add api/src api/drizzle api/test
git commit -m "feat(api): let privileged admins invite, deactivate and sign out admins"
```

---
### Task 5: Admin access screen (A50) and staff activation

**Files:**
- Create: `web/src/features/admin-users/queries.ts`, `web/src/features/admin-users/labels.tsx`, `web/src/features/admin-users/invite-admin-dialog.tsx`, `web/src/features/admin-users/admin-user-actions.tsx`, `web/src/routes/admin/_staff/settings/access.tsx`, `web/test/admin-access.test.tsx`
- Modify: `web/src/components/admin-shell.tsx`, `web/src/routes/activate.tsx`, `web/test/activation.test.tsx`, `web/test/fixtures.ts`

**Interfaces:**
- Consumes: Task 4's routes through `client["admin-users"]`, and the preview's new `audience`.
- Produces: route `/admin/settings/access`; `AdminUserDto`, `adminUsersQuery`, `refreshAdminUsers` (queries.ts); `staffRoleLabel`, `StaffStatusBadge` (labels.tsx).
- Screen copy follows Handover A50 ("Authorized admin account management, role assignment, deactivate and revoke sessions") and the prototype (`screens.js` lines 1040–1056, invite dialog line 1098).

- [ ] **Step 1: Write the failing screen tests**

Append to `web/test/fixtures.ts`:

```ts
// An admin user as GET /api/v1/admin-users returns it.
export function adminUserRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "u3",
    name: "Jade Wilson",
    email: "jade@example.com",
    role: "admin",
    status: "active",
    invitationExpiresAt: null,
    version: 1,
    ...overrides,
  };
}
```

Create `web/test/admin-access.test.tsx`:

```tsx
import { afterEach, expect, test } from "bun:test";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { apiError, fakeApi, json, noContent, renderApp, signedInAs, staffUser } from "./app";
import { adminUserRecord, listOf } from "./fixtures";

let api: ReturnType<typeof fakeApi> | undefined;
afterEach(() => api?.restore());

// staffUser (u1, Simone Knowles) is an owner.
const owner = { "GET /api/v1/auth/session": signedInAs(staffUser) };
const me = adminUserRecord({
  id: "u1",
  name: "Simone Knowles",
  email: "simone@example.com",
  role: "owner",
});
const invited = adminUserRecord({
  id: "u4",
  name: "Terrence Moss",
  email: "terrence@example.com",
  status: "invited",
  invitationExpiresAt: "2026-12-11T15:00:00.000Z",
});
const listed = (rows: object[]) => ({ "GET /api/v1/admin-users": () => json(listOf(rows)) });

async function openActions(name: string) {
  fireEvent.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  return screen.findByRole("menu");
}

test("a privileged admin sees every admin with role and status", async () => {
  api = fakeApi({ ...owner, ...listed([me, adminUserRecord(), invited]) });
  renderApp("/admin/settings/access");
  expect(await screen.findByText("Jade Wilson")).toBeDefined();
  expect(screen.getAllByText("Privileged admin").length).toBeGreaterThan(0);
  expect(screen.getByText("Invited")).toBeDefined();
  expect(screen.getByText("This is you")).toBeDefined();
  expect(screen.queryByRole("button", { name: "Actions for Simone Knowles" })).toBeNull();
});

test("an admin without privileged access sees a clear refusal and no link", async () => {
  api = fakeApi({ "GET /api/v1/auth/session": signedInAs({ ...staffUser, role: "admin" }) });
  renderApp("/admin/settings/access");
  expect(await screen.findByText("You don't have access to this")).toBeDefined();
  expect(screen.queryByRole("link", { name: "Admin access" })).toBeNull();
  expect(api.requests.some((r) => r.path === "/api/v1/admin-users")).toBe(false);
});

test("a failed list says so and offers a retry", async () => {
  api = fakeApi({
    ...owner,
    "GET /api/v1/admin-users": () => apiError(500, "INTERNAL", "Something went wrong."),
  });
  renderApp("/admin/settings/access");
  expect(await screen.findByText("Admins didn't load")).toBeDefined();
});

test("inviting an admin sends name, email and role", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me]),
    "POST /api/v1/admin-users": () => json({ data: invited }, 201),
  });
  renderApp("/admin/settings/access");
  fireEvent.click(await screen.findByRole("button", { name: "Invite admin" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Full name"), {
    target: { value: "Terrence Moss" },
  });
  fireEvent.change(within(dialog).getByLabelText("Work email"), {
    target: { value: "terrence@example.com" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));
  expect(await screen.findByText("Invitation sent to terrence@example.com.")).toBeDefined();
  expect(api.requests.find((r) => r.method === "POST")?.body).toEqual({
    name: "Terrence Moss",
    email: "terrence@example.com",
    role: "admin",
  });
});

test("an email that's already used shows under the email field", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me]),
    "POST /api/v1/admin-users": () =>
      apiError(409, "EMAIL_IN_USE", "This email already has an account.", {
        email: ["This email already has an account."],
      }),
  });
  renderApp("/admin/settings/access");
  fireEvent.click(await screen.findByRole("button", { name: "Invite admin" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Full name"), { target: { value: "Jade" } });
  fireEvent.change(within(dialog).getByLabelText("Work email"), {
    target: { value: "jade@example.com" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Send invitation" }));
  expect(await within(dialog).findByText("This email already has an account.")).toBeDefined();
});

test("changing a role sends the new role with the version", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, adminUserRecord()]),
    "PATCH /api/v1/admin-users/u3": () =>
      json({ data: adminUserRecord({ role: "owner", version: 2 }) }),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Jade Wilson");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Change role" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("radio", { name: "Privileged admin" }));
  fireEvent.click(within(dialog).getByRole("button", { name: "Save role" }));
  await waitFor(() =>
    expect(api?.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      version: 1,
      role: "owner",
    }),
  );
});

test("deactivating asks for a reason first, then sends it", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, adminUserRecord()]),
    "PATCH /api/v1/admin-users/u3": () =>
      json({ data: adminUserRecord({ status: "deactivated", version: 2 }) }),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Jade Wilson");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Deactivate" }));
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "Deactivate Jade Wilson" }));
  expect(await within(confirm).findByText("Say why you're deactivating them.")).toBeDefined();
  expect(api.requests.some((r) => r.method === "PATCH")).toBe(false);

  fireEvent.change(within(confirm).getByLabelText("Reason"), {
    target: { value: "Left the agency" },
  });
  fireEvent.click(within(confirm).getByRole("button", { name: "Deactivate Jade Wilson" }));
  await waitFor(() =>
    expect(api?.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      version: 1,
      active: false,
      reason: "Left the agency",
    }),
  );
});

test("a deactivated admin can be reactivated", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, adminUserRecord({ status: "deactivated" })]),
    "PATCH /api/v1/admin-users/u3": () => json({ data: adminUserRecord({ version: 2 }) }),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Jade Wilson");
  expect(within(menu).queryByRole("menuitem", { name: "Sign out everywhere" })).toBeNull();
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Reactivate" }));
  await waitFor(() =>
    expect(api?.requests.find((r) => r.method === "PATCH")?.body).toEqual({
      version: 1,
      active: true,
    }),
  );
});

test("sign out everywhere asks first, then ends their sessions", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, adminUserRecord()]),
    "POST /api/v1/admin-users/u3/sign-out-everywhere": () => noContent(),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Jade Wilson");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Sign out everywhere" }));
  const confirm = await screen.findByRole("alertdialog");
  fireEvent.click(within(confirm).getByRole("button", { name: "Sign out everywhere" }));
  expect(await screen.findByText("Jade Wilson is signed out everywhere.")).toBeDefined();
});

test("an invited admin's invitation can be sent again", async () => {
  api = fakeApi({
    ...owner,
    ...listed([me, invited]),
    "POST /api/v1/admin-users/u4/invitations": () =>
      json({ data: { expiresAt: "2026-12-11T16:00:00.000Z" } }, 201),
  });
  renderApp("/admin/settings/access");
  const menu = await openActions("Terrence Moss");
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Send a new invitation" }));
  expect(await screen.findByText("New invitation sent to terrence@example.com.")).toBeDefined();
});
```

In `web/test/activation.test.tsx`, add `audience: "client"` to the existing preview fake's `data`, add `staffUser` to the `./app` import and `listOf` from `./fixtures`, then append:

```tsx
test("a staff invitation sets a password and opens the admin", async () => {
  let signedIn = false;
  api = fakeApi({
    "POST /api/v1/auth/activate/preview": () =>
      json({ data: { name: "Jade Wilson", email: "jade@example.com", audience: "staff" } }),
    "POST /api/v1/auth/activate": () => noContent(),
    "POST /api/v1/auth/sign-in/email": () => {
      signedIn = true;
      return json({ redirect: false, user: staffUser });
    },
    "GET /api/v1/auth/session": () => json({ data: signedIn ? { user: staffUser } : null }),
    "GET /api/v1/clients": () => json(listOf([])),
  });
  const { router } = renderApp(`/activate#token=${TOKEN}`);
  expect(await screen.findByRole("heading", { name: "Welcome, Jade Wilson" })).toBeDefined();
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.change(screen.getByLabelText("Confirm password"), {
    target: { value: "a-brand-new-password" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Create account" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/admin/clients"));
});
```

Run: `bun run --cwd web test test/admin-access.test.tsx test/activation.test.tsx`
Expected: FAIL, no route matches `/admin/settings/access`, and the staff activation lands on `/`.

- [ ] **Step 2: Add the data helpers and labels**

Create `web/src/features/admin-users/queries.ts`:

```ts
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import type { InferResponseType } from "hono/client";
import { client, readJson } from "@/lib/api";

export type AdminUserDto = InferResponseType<
  (typeof client)["admin-users"]["$get"]
>["data"][number];
export type StaffStatus = AdminUserDto["status"];

// ponytail: one page of 100. An agency's staff fits easily; add paging if that ever changes.
export const adminUsersQuery = queryOptions({
  queryKey: ["admin-users"],
  queryFn: async () =>
    (await readJson(client["admin-users"].$get({ query: { limit: "100" } }))).data,
});

export const refreshAdminUsers = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ queryKey: ["admin-users"] });
```

Create `web/src/features/admin-users/labels.tsx`:

```tsx
import { Badge } from "@/components/ui/badge";
import type { SessionUser } from "@/lib/auth";
import type { StaffStatus } from "./queries";

// The database calls them owner and admin; people see these names (Handover §1 "Roles").
export const staffRoleLabel: Record<SessionUser["role"], string> = {
  owner: "Privileged admin",
  admin: "Admin",
  client: "Client",
};

export const staffRoleOptions = [
  { value: "admin", label: "Admin" },
  { value: "owner", label: "Privileged admin" },
] as const;

type BadgeVariant = "success" | "info" | "warning" | "secondary" | "outline";

const status: Record<StaffStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: "Active", variant: "success" },
  invited: { label: "Invited", variant: "info" },
  invite_expired: { label: "Invitation expired", variant: "warning" },
  not_invited: { label: "No invitation", variant: "secondary" },
  deactivated: { label: "Deactivated", variant: "outline" },
};

export function StaffStatusBadge({ value }: { value: StaffStatus }) {
  return <Badge variant={status[value].variant}>{status[value].label}</Badge>;
}

// The ones who never set a password can be sent a new link.
export const canResendInvitation = (value: StaffStatus) =>
  value === "invited" || value === "invite_expired" || value === "not_invited";
```

The `BadgeVariant` values are the ones `web/src/features/bookings/labels.tsx` already uses with the installed `Badge`.

- [ ] **Step 3: Add the invite dialog**

Create `web/src/features/admin-users/invite-admin-dialog.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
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
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { toast } from "@/components/ui/toast";
import { client, type FieldErrors, fieldError, readJson, validationError } from "@/lib/api";
import { readText, useFocusFirstInvalid } from "@/lib/form";
import { staffRoleOptions } from "./labels";
import { refreshAdminUsers } from "./queries";

export function InviteAdminDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button />}>
        <PlusIcon data-icon="inline-start" />
        Invite admin
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        {/* Each opening starts with an empty form. */}
        {open && <InviteAdminForm onDone={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function InviteAdminForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const name = readText(form, "name").trim();
      const email = readText(form, "email").trim();
      const role = staffRoleOptions.find((o) => o.value === readText(form, "role"))?.value;
      const problems: FieldErrors = {};
      if (!name) problems.name = ["Enter their full name."];
      if (!email) problems.email = ["Enter their work email."];
      if (!role) problems.role = ["Choose a role."];
      if (!role || Object.keys(problems).length > 0) throw validationError(problems);
      return (await readJson(client["admin-users"].$post({ json: { name, email, role } }))).data;
    },
    onSuccess: async (invited) => {
      await refreshAdminUsers(queryClient);
      toast.add({ type: "success", title: `Invitation sent to ${invited.email}.` });
      onDone();
    },
  });
  useFocusFirstInvalid(formRef, mutation.error);
  const errors = {
    name: fieldError(mutation.error, "name"),
    email: fieldError(mutation.error, "email"),
    role: fieldError(mutation.error, "role"),
  };
  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <DialogHeader className="pr-8">
        <DialogTitle>Invite admin</DialogTitle>
        <DialogDescription>
          They get an email with a link to set their password. It works once and expires in 72
          hours.
        </DialogDescription>
      </DialogHeader>
      <FormAlert error={mutation.error} />
      <FieldGroup className="flex flex-col gap-5">
        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel htmlFor="admin-name">Full name</FieldLabel>
          <Input
            id="admin-name"
            name="name"
            autoComplete="off"
            maxLength={200}
            aria-invalid={Boolean(errors.name)}
          />
          <FieldError>{errors.name}</FieldError>
        </Field>
        <Field data-invalid={Boolean(errors.email)}>
          <FieldLabel htmlFor="admin-email">Work email</FieldLabel>
          <Input
            id="admin-email"
            name="email"
            type="email"
            autoComplete="off"
            aria-invalid={Boolean(errors.email)}
          />
          <FieldError>{errors.email}</FieldError>
        </Field>
        <div className="flex flex-col gap-2">
          <RadioChoices
            legend="Role"
            name="role"
            options={staffRoleOptions}
            defaultValue="admin"
            error={errors.role}
          />
          <FieldDescription>
            Privileged admins manage admin accounts. Admins run daily operations.
          </FieldDescription>
        </div>
      </FieldGroup>
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          {mutation.isPending ? "Sending…" : "Send invitation"}
        </Button>
      </DialogFooter>
    </form>
  );
}
```

- [ ] **Step 4: Add the row actions**

Create `web/src/features/admin-users/admin-user-actions.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FormAlert } from "@/components/form-alert";
import { RadioChoices } from "@/components/radio-choices";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { client, expectOk, fieldError, readJson, validationError } from "@/lib/api";
import { readText } from "@/lib/form";
import { canResendInvitation, staffRoleLabel, staffRoleOptions } from "./labels";
import { type AdminUserDto, refreshAdminUsers } from "./queries";

type Props = { adminUser: AdminUserDto };
type OpenDialog = "role" | "signOut" | "deactivate" | null;

// The menu keeps each row to one button. Destructive choices ask before they act.
export function AdminUserActions({ adminUser }: Props) {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const close = () => setDialog(null);
  const failed = (title: string) => (error: Error) =>
    toast.add({ type: "error", title, description: error.message });

  const reactivate = useMutation({
    mutationFn: () =>
      readJson(
        client["admin-users"][":id"].$patch({
          param: { id: adminUser.id },
          json: { version: adminUser.version, active: true },
        }),
      ),
    onSuccess: async () => {
      await refreshAdminUsers(queryClient);
      toast.add({ type: "success", title: `${adminUser.name} is reactivated.` });
    },
    onError: failed("Their access wasn't changed"),
  });
  const signOut = useMutation({
    mutationFn: () =>
      expectOk(
        client["admin-users"][":id"]["sign-out-everywhere"].$post({
          param: { id: adminUser.id },
        }),
      ),
    onSuccess: () => {
      close();
      toast.add({ type: "success", title: `${adminUser.name} is signed out everywhere.` });
    },
    onError: failed("They weren't signed out"),
  });
  const resend = useMutation({
    mutationFn: () =>
      readJson(client["admin-users"][":id"].invitations.$post({ param: { id: adminUser.id } })),
    onSuccess: async () => {
      await refreshAdminUsers(queryClient);
      toast.add({ type: "success", title: `New invitation sent to ${adminUser.email}.` });
    },
    onError: failed("The invitation wasn't sent"),
  });

  const deactivated = adminUser.status === "deactivated";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button variant="ghost" size="sm" aria-label={`Actions for ${adminUser.name}`} />
          }
        >
          Actions
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => setDialog("role")}>Change role</DropdownMenuItem>
            {canResendInvitation(adminUser.status) && !deactivated && (
              <DropdownMenuItem disabled={resend.isPending} onClick={() => resend.mutate()}>
                Send a new invitation
              </DropdownMenuItem>
            )}
            {adminUser.status === "active" && (
              <DropdownMenuItem onClick={() => setDialog("signOut")}>
                Sign out everywhere
              </DropdownMenuItem>
            )}
            {deactivated ? (
              <DropdownMenuItem disabled={reactivate.isPending} onClick={() => reactivate.mutate()}>
                Reactivate
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem variant="destructive" onClick={() => setDialog("deactivate")}>
                Deactivate
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={dialog === "deactivate"} onOpenChange={(open) => !open && close()}>
        <AlertDialogContent>
          {/* Mounted only while open, so each opening starts with an empty reason. */}
          {dialog === "deactivate" && <DeactivateForm adminUser={adminUser} onDone={close} />}
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={dialog === "signOut"} onOpenChange={(open) => !open && close()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign {adminUser.name} out everywhere?</AlertDialogTitle>
            <AlertDialogDescription>
              Every browser they're signed in on is signed out. They can sign in again with their
              password. Use this if a device is lost or a password may be known to someone else.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button disabled={signOut.isPending} onClick={() => signOut.mutate()}>
              {signOut.isPending && <Spinner data-icon="inline-start" />}
              Sign out everywhere
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={dialog === "role"} onOpenChange={(open) => !open && close()}>
        <DialogContent className="sm:max-w-md">
          {dialog === "role" && <RoleForm adminUser={adminUser} onDone={close} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

// The design asks for a reason (design PDF page 65). It is kept in the audit event.
function DeactivateForm({ adminUser, onDone }: Props & { onDone: () => void }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const reason = readText(form, "reason").trim();
      if (!reason) throw validationError({ reason: ["Say why you're deactivating them."] });
      return readJson(
        client["admin-users"][":id"].$patch({
          param: { id: adminUser.id },
          json: { version: adminUser.version, active: false, reason },
        }),
      );
    },
    onSuccess: async () => {
      await refreshAdminUsers(queryClient);
      toast.add({ type: "success", title: `${adminUser.name} is deactivated.` });
      onDone();
    },
  });
  const reasonError = fieldError(mutation.error, "reason");
  return (
    <form
      noValidate
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <AlertDialogHeader>
        <AlertDialogTitle>Deactivate {adminUser.name}?</AlertDialogTitle>
        <AlertDialogDescription>
          They're signed out at once and can't sign in again until a privileged admin
          reactivates them. Their past work stays as it is.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <FormAlert
        error={mutation.error}
        conflict={{ subject: "admin", onReload: () => refreshAdminUsers(queryClient) }}
      />
      <Field data-invalid={Boolean(reasonError)}>
        <FieldLabel htmlFor="deactivate-reason">Reason</FieldLabel>
        <Textarea
          id="deactivate-reason"
          name="reason"
          maxLength={500}
          aria-invalid={Boolean(reasonError)}
        />
        {reasonError ? (
          <FieldError>{reasonError}</FieldError>
        ) : (
          <FieldDescription>Kept in the audit log. For example, "Left the agency".</FieldDescription>
        )}
      </Field>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <Button type="submit" variant="destructive" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Deactivate {adminUser.name}
        </Button>
      </AlertDialogFooter>
    </form>
  );
}

function RoleForm({ adminUser, onDone }: Props & { onDone: () => void }) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (form: FormData) => {
      const role = staffRoleOptions.find((o) => o.value === form.get("role"))?.value;
      if (!role) throw new Error("Choose a role.");
      return readJson(
        client["admin-users"][":id"].$patch({
          param: { id: adminUser.id },
          json: { version: adminUser.version, role },
        }),
      );
    },
    onSuccess: async ({ data }) => {
      await refreshAdminUsers(queryClient);
      toast.add({
        type: "success",
        title: `${data.name} is now ${staffRoleLabel[data.role].toLowerCase()}.`,
      });
      onDone();
    },
  });
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!mutation.isPending) mutation.mutate(new FormData(event.currentTarget));
      }}
    >
      <DialogHeader className="pr-8">
        <DialogTitle>Change {adminUser.name}'s role</DialogTitle>
        <DialogDescription>
          Privileged admins manage admin accounts. Admins run daily operations.
        </DialogDescription>
      </DialogHeader>
      <FormAlert
        error={mutation.error}
        conflict={{ subject: "admin", onReload: () => refreshAdminUsers(queryClient) }}
      />
      <RadioChoices
        legend="Role"
        name="role"
        options={staffRoleOptions}
        defaultValue={adminUser.role === "owner" ? "owner" : "admin"}
      />
      <DialogFooter>
        <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && <Spinner data-icon="inline-start" />}
          Save role
        </Button>
      </DialogFooter>
    </form>
  );
}
```

A version conflict in `RoleForm` shows "Load their changes"; after the reload the row's new version reaches the dialog because `adminUser` comes from the refreshed list. `FormAlert` shows other errors as a message, including the plain `Error("Choose a role.")`, which can only happen if the page's radio list is broken.

- [ ] **Step 5: Add the A50 page and its sidebar link**

Create `web/src/routes/admin/_staff/settings/access.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/page-header";
import { AccessDenied, ErrorState } from "@/components/query-states";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AdminUserActions } from "@/features/admin-users/admin-user-actions";
import { InviteAdminDialog } from "@/features/admin-users/invite-admin-dialog";
import { StaffStatusBadge, staffRoleLabel } from "@/features/admin-users/labels";
import { type AdminUserDto, adminUsersQuery } from "@/features/admin-users/queries";
import { isGone } from "@/lib/api";
import { formatDate } from "@/lib/format";

// A50 Admin access settings
export const Route = createFileRoute("/admin/_staff/settings/access")({
  component: AdminAccessPage,
});

const DESCRIPTION = "Privileged admins manage access. Admins run daily operations.";

function AdminAccessPage() {
  const { user } = Route.useRouteContext();
  // The API refuses too (owner-only routes); this skips a request that can only fail.
  if (user.role !== "owner") {
    return (
      <>
        <PageHeader title="Admin access" description={DESCRIPTION} />
        <Card>
          <AccessDenied />
        </Card>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Admin access" description={DESCRIPTION} actions={<InviteAdminDialog />} />
      <Card className="gap-0 py-0">
        <AdminsArea currentUserId={user.id} />
      </Card>
    </>
  );
}

function AdminsArea({ currentUserId }: { currentUserId: string }) {
  const query = useQuery(adminUsersQuery);
  if (query.isPending) return <Skeleton className="m-6 h-40" />;
  if (query.isLoadingError || (query.isRefetchError && isGone(query.error))) {
    return (
      <ErrorState error={query.error} title="Admins didn't load" onRetry={() => query.refetch()} />
    );
  }
  // Never empty: the signed-in privileged admin is always on the list.
  return <AdminsTable rows={query.data} currentUserId={currentUserId} />;
}

function AdminsTable({ rows, currentUserId }: { rows: AdminUserDto[]; currentUserId: string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-6">Admin</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="pr-6">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="max-w-[320px] min-w-48 pl-6 whitespace-normal">
              <span className="flex flex-col gap-0.5">
                <span className="font-medium break-words">{row.name}</span>
                <span className="text-xs break-all text-muted-foreground">{row.email}</span>
              </span>
            </TableCell>
            <TableCell className="whitespace-nowrap">{staffRoleLabel[row.role]}</TableCell>
            <TableCell className="whitespace-nowrap">
              <span className="flex flex-col items-start gap-1">
                <StaffStatusBadge value={row.status} />
                {row.invitationExpiresAt && (
                  <span className="text-xs text-muted-foreground">
                    Link expires {formatDate(row.invitationExpiresAt)}
                  </span>
                )}
              </span>
            </TableCell>
            <TableCell className="pr-6 text-right">
              {row.id === currentUserId ? (
                <span className="text-muted-foreground">This is you</span>
              ) : (
                <AdminUserActions adminUser={row} />
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
```

In `web/src/components/admin-shell.tsx`, add `ShieldCheckIcon` to the lucide import and `SidebarGroupLabel` to the sidebar import, then add a second group after the closing `</SidebarGroup>` inside `SidebarContent`:

```tsx
          {/* Only privileged admins manage access (Handover §1 "Roles"). */}
          {user.role === "owner" && (
            <SidebarGroup>
              <SidebarGroupLabel>Settings</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  <SidebarMenuItem>
                    <SidebarMenuButton
                      isActive={Boolean(matchRoute({ to: "/admin/settings/access" }))}
                      render={<Link to="/admin/settings/access" />}
                    >
                      <ShieldCheckIcon />
                      Admin access
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          )}
```

The sidebar's other links carry an icon each, so this one does too; it is the existing navigation pattern, not decoration.

- [ ] **Step 6: Let `/activate` handle staff invitations**

In `web/src/routes/activate.tsx`:

1. Import `type Audience, authPaths` from `@/features/auth/audience` and `homeFor` from `@/lib/auth`.
2. Change `InvitationUnusable` to take the audience. Before the preview loads, the audience is unknown and the client wording stays (most invitations are for clients):

```tsx
function InvitationUnusable({ audience }: { audience: Audience }) {
  const askFor =
    audience === "staff"
      ? "Ask a privileged admin for a new invitation."
      : "Ask your agent for a new invitation.";
  return (
    <AuthLayout audience={audience}>
      <AuthHeading
        title="This invitation can't be used"
        lead="Invitation links expire after 72 hours and work only once. This one has expired, was replaced by a newer link, or was already used."
      />
      <Alert>
        <InfoIcon />
        <AlertDescription>
          {askFor} If you already set a password,{" "}
          <Link
            to={authPaths[audience].signIn}
            className="font-medium text-foreground underline underline-offset-4"
          >
            sign in
          </Link>{" "}
          instead.
        </AlertDescription>
      </Alert>
    </AuthLayout>
  );
}
```

3. In `ActivatePage`, render `<InvitationUnusable audience="client" />` where it renders `<InvitationUnusable />`, and pass the audience on:

```tsx
  const { name, email, audience } = preview.data.data;
  return <CreateAccount token={token} name={name} email={email} audience={audience} />;
```

4. In `CreateAccount`, add `audience: Audience` to `CreateAccountProps` and the destructuring; use `<AuthLayout audience={audience}>` and `<InvitationUnusable audience={audience} />`; and replace `onSuccess`:

```tsx
    onSuccess: (user) => {
      // Staff land in the admin, clients in the portal. If signing in failed, the sign-in page.
      navigate({ to: user ? homeFor(user) : authPaths[audience].signIn, replace: true });
    },
```

- [ ] **Step 7: Run the tests and checks**

Run: `bun run build:web && bun run --cwd web test && bun run lint && bun run typecheck`
Expected: PASS. `web/src/routeTree.gen.ts` now lists `/admin/_staff/settings/access`.

- [ ] **Step 8: Commit**

```bash
git add web/src web/test
git commit -m "feat(web): add admin access with invitations, roles, deactivation and sign-out everywhere"
```

---

### Task 6: Hand checks, visual check and roadmap

**Files:**
- Modify: `docs/ROADMAP.md`, `DECISIONS.local.md` (git-ignored)

- [ ] **Step 1: Check the real R2 round trip by hand**

The API tests replace R2 (decision 1), so this is the only proof that uploads and signed links work against Cloudflare.

1. Put the dev bucket's four `R2_*` values in `api/.env`. Start the database, `bun run dev:api` and `bun run dev:web`.
2. Sign in as the seeded owner, open a booking, then Documents.
3. Upload a PDF and a PNG. Expected: both appear in the list; the Cloudflare dashboard shows two objects under `bookings/<booking id>/`, named by document id only.
4. Preview each. Expected: the PDF renders in the dialog, the PNG shows as an image.
5. Download the PDF. Expected: the browser saves it under its original name.
6. Copy a download link from the network panel, wait 6 minutes, open it. Expected: R2 answers 403 (`Request has expired`).
7. Rename a `.txt` file to `.pdf` and upload it. Expected: "Upload a PDF, JPG or PNG file." under the file field, and nothing new in the bucket.

If step 4 shows a download instead of a preview, the presigned link's `response-content-disposition` was not applied: check the link contains `response-content-disposition=inline`.

- [ ] **Step 2: Check the admin access flow by hand**

1. As the owner, invite an admin with an email you can read in the API console (no Brevo key in development).
2. Open the printed link in a private window, set a password. Expected: lands on Clients, sidebar shows no Admin access link.
3. As the owner, deactivate them. Expected: the private window's next action goes to the session-ended page, and signing in there shows "This account is deactivated. Ask a privileged admin to reactivate it."
4. Reactivate, sign in again in the private window, then use Sign out everywhere from the owner's window. Expected: the private window's next action goes to the session-ended page.

- [ ] **Step 3: Visual check**

Run the design detector on the web files this plan changed (they are committed, so compare with `main` rather than the working tree):

```bash
git diff --name-only main -- web/src | grep '\.tsx$' | xargs npx impeccable detect
```

Fix what it reports. Then take agent-browser screenshots (system Chrome, `--executable-path /opt/google/chrome/chrome`, as in Plan 1c) at 1280px and 390px of: A20 with documents, A20 empty, A20 with an upload error, the preview dialog, A20 on an archived booking, the A15 Documents card, A50 with an active, an invited and a deactivated admin, the invite dialog with an error, the role dialog, the deactivate confirmation with a missing reason, A50 as a plain admin, and `/activate` for a staff invitation. Look for overlap, clipped text, long file names and emails breaking the layout, focus rings, and contrast. Fix what you find in one commit:

```bash
git commit -am "fix(web): <what the visual check found>"
```

Keep the screenshots outside the repo, in `/home/abdul-rehman/kamello-stage1d-screenshots/`.

- [ ] **Step 4: Update the roadmap**

In `docs/ROADMAP.md`, Stage 1:

- Tables line: replace the parenthetical with `(all done; roles are a column, see open decisions)`, and tick it if every listed table now exists.
- Tick `A20 Booking documents` (remove "(Plan 1d)") and `A50 Admin access settings (admin users and roles)`.
- Tick `R2 private storage with signed, short-lived downloads, plus file type and size validation`, and add `No virus scanning; see Known limitations.` after it.
- Tick `Brevo email adapter with invitation and password reset templates`, adding `Sent through pg-boss jobs with retry and backoff.`
- Replace `pg-boss smoke test on Bun (send, work, retry, schedule)` with a ticked `pg-boss on Bun: send, work, retry and dead letter, proven by the email queue. Scheduling arrives with the Stage 4 reminder job.`
- Role and ownership checks line: change the parenthetical to `(role checks on all staff endpoints, owner-only admin access; ownership checks arrive with /me routes)`.
- Leave `Development, staging and production environments` open: hosting is an open decision.

In Stage 9's list, after `Known limitations`, add the two lines from this plan's "Known limitations to report to the client" section as sub-bullets.

Set Stage 1's status in the overview table to `In progress` until environments exist, then `Done`.

- [ ] **Step 5: Record and commit**

Add the results of Steps 1–3 to `DECISIONS.local.md` under a new "8 Dec 2026 (Plan 1d, Task 6)" heading (or the real date), with anything left unfixed and why.

```bash
git add docs/ROADMAP.md
git commit -m "docs: update roadmap for Stage 1d"
```

---

## Self-review notes

Checked after writing, as AGENTS.md asks:

- **Structure.** Document handlers sit beside components and passengers in `api/src/bookings/` because their nested routes must live in the bookings router (decided in Plan 1c). `storage.ts` and `jobs/boss.ts` have one job each and are imported, never importing feature code. `admin-users/` depends on `invitations/service.ts` and `auth/users.ts`, never the other way.
- **Order.** Task 1 lands the queue before Task 4 sends staff invitation emails through it. Task 2's API exists before Task 3's screens type against it, and Task 4's before Task 5's. Task 3 adds the `form` field to fake requests before its tests use it.
- **Correctness.** `invitations.clientId` becomes nullable in Task 4; every reader is updated in the same task (`activation.ts`, `routes.ts`, `latestInvitations` keeps working because its map key accepts null). `blockArchivedClients` is renamed in both files that use it. The preview's new `audience` field is added to both the API test and the web fake.
- **Proof.** Each claimed rule has a failing test first: signature detection, size limit before reading, archived booking, default staff-only visibility, archive keeps the row, 5-minute signed link, audit of links, clients refused (Task 2); retry, dead letter and queue settings (Task 1); owner-only access, own-access refusal, deactivation needing a reason and ending sessions and links, sign-out everywhere, resend replacing links, staff activation (Task 4); every screen state in Tasks 3 and 5. The R2 round trip and email delivery to Brevo can't run in CI and are checked by hand in Task 6, Step 1 and Task 1, Step 8.
- **Not verified on paper.** That `Bun.S3Client.presign` sends `response-content-disposition` was checked with an offline probe (the signed URL contains it); whether R2 honours it is Task 6, Step 1. The `getQueue` result field names asserted in `jobs.test.ts` come from pg-boss 12's `QueueResult` type; the first run of Task 1, Step 5 proves them.
