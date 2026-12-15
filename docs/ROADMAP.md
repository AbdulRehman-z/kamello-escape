# Phase 1 Roadmap

Source of truth: `KaMello_Phase1_Developer_Handover_PRD.docx` (Version 1.0, 30 November 2026), called "Handover PRD" below. Section numbers (§) and screen IDs (A01–A52, C01–C24) refer to that document. The older `KaMello_Escape_Phase1_Developer_PRD.docx` (10 November 2026) is the "Escape PRD". Its Modules A, B and C are noted where they apply.

The executed development agreement overrides both PRDs. Dates are targets from Handover PRD §7. Commencement is 5 December 2026, subject to agreed prerequisites.

## Overview

| # | Stage | Dates | Status |
|---|---|---|---|
| 1 | Foundation | 7–18 Dec 2026 | In progress |
| 2 | Booking and transport demo | 22 Dec 2026 | In progress |
| 3 | Core business logic | 23 Dec 2026 – 10 Jan 2027 | In progress |
| 4 | Portal, providers and payments | 11–24 Jan 2027 | Not started |
| 5 | Hardening | 25 Jan – 4 Feb 2027 | Not started |
| 6 | Release candidate | 5 Feb 2027 | Not started |
| 7 | User acceptance testing (UAT) | 8–19 Feb 2027 | Not started |
| 8 | Launch | 15 Feb, 22 Feb or 1 Mar 2027 | Not started |
| 9 | Handover | After acceptance | Not started |
| 10 | Warranty | 90 calendar days from live launch | Not started |

Weekly written progress update every Friday (§7). Report blockers and a recovery plan promptly.

---

## Stage 1: Foundation (7–18 Dec 2026)

Handover PRD §7: "Foundation, auth, database, client and booking screens, component/passenger/document management. Start provider onboarding in parallel." Escape PRD: "Repository, schema, auth, roles, audit events, client admin onboarding" plus the start of Module A.

Setup (§1):

- [x] Repository, modular monolith, TypeScript frontend and backend
- [ ] Development, staging and production environments
- [x] CI running lint, unit tests, integration tests and migration checks
- [x] Environment variable config, with no secrets in source control

Database (§6):

- [x] Drizzle schema and migrations. All mutable tables have `id`, `created_at`, `updated_at`, `version` (Better Auth's sessions, accounts and verifications have no `version`, approved 7 Dec 2026)
- [x] Tables (all done; roles are a column, see open decisions): users, roles, sessions, invitations, clients, bookings, booking_adjustments, suppliers, booking_components, passengers, documents, audit_events
- [x] Money as integer minor units plus ISO currency. Timestamps in UTC (§4)
- [x] Seed script for the first privileged admin

API conventions (§5):

- [x] Base path `/api/v1`, JSON, UUIDs, ISO 8601 UTC timestamps
- [x] List responses `{data, meta:{page,limit,total}}`, pagination (`limit` max 100), `q`, `status`, `from`, `to`, stable sorting (done for clients, suppliers and bookings, including `from`/`to` on bookings)
- [x] Error shape `{error:{code,message,fieldErrors,requestId}}` and the status codes listed in §5
- [x] Optimistic version checks on edits
- [x] Audit events for sensitive actions (append-only table; clients and invitations write them)

Auth and access (§1, §5, §6 "Security and operations"):

- [x] Better Auth with public sign-up disabled, password hashing with Argon2id
- [x] HttpOnly SameSite cookies, CSRF protection, rate limits
- [x] Role check on every staff endpoint, with owner-only admin access. Client ownership checks moved to Stage 3, where the `/me` routes are built.
- Session read through `GET /api/v1/auth/session`; Better Auth endpoints allowlisted (Plan 1b).

Admin screens:

- [x] A01 Admin login, A02 Forgot password, A03 Reset password, A04 Access/session error
- [x] A08 All clients, A09 Create client, A10 Client profile, A11 Edit client, A12 Client invitation
- [x] A13 All bookings, A14 Create booking, A15 Booking details, A16 Edit booking
- [x] A17 Booking components, A18 Add/edit component, A19 Passenger management
- [x] A20 Booking documents
- [x] A22 All suppliers, A23 Supplier details (basic, needed because components reference a supplier)
- [x] A50 Admin access settings (admin users and roles)
- A13 shows Total without a Balance column until payments exist (Stage 4).

Client screens:

- [x] C01 Client login, C02 Invitation activation, C03 Forgot password, C04 Reset password

Infrastructure:

- [x] R2 private storage with signed, short-lived downloads, plus file type and size validation (§6 "Email, storage and jobs"). Real round trip checked against the dev bucket on 9 Dec 2026. No virus scanning; see Known limitations.
- [x] Brevo email adapter with invitation and password reset templates. Sent through pg-boss jobs with retry and backoff.
- [x] pg-boss on Bun: send, work, retry and dead letter, proven by the email queue. Scheduling arrives with the Stage 4 reminder job.

Parallel, non-code:

- [x] Start Didit account and workflow onboarding (sandbox, 9 Dec 2026)
- [ ] Start gateway merchant onboarding (Scotiabank eCom+ preferred, Powertranz alternative)

Acceptance tests covered: AUTH, and BOOK in part (§7 acceptance test matrix).

---

## Stage 2: Booking and transport demo (22 Dec 2026)

Handover PRD §7: "Booking and transportation progress demonstration: request, quote and core booking operations." Escape PRD Module B (intake part).

Must be working before the demo:

- [x] C22 Guest transport request (public form, rate limited)
- [x] A29 Transportation requests, A30 Request details
- [x] A31 Create/edit quote
- C23 Transport quote, read only (details, decline, expired and declined states). Accept and pay arrive in Stage 4.
- [ ] Booking operations from Stage 1, running end to end on staging

---

## Stage 3: Core business logic (23 Dec 2026 – 10 Jan 2027)

Handover PRD §7: "Complete commissions, transport legs/driver/expenses, portal shell and payment plan logic. Integrated progress demo 10 Jan." Escape PRD Modules A (commission), B (operations) and the start of C.

Commission (§4 "Commission"):

- [x] A25 Commission dashboard, A26 Commission configuration, A27 Commission transactions
- [x] Gross, host share and net math. Rule, base and currency snapshotted when a record is created. Changes go through adjustments
- [x] Excel-compatible export
- Commission panel on A15 and commission rules card on A23. One record per booking and supplier; bulk mark received on A27.

Transport (§4 "Transport"):

- [x] A28 Transportation dashboard, A32 Transportation booking
- [x] A33 Driver management, A34 Driver assignment, A35 Expenses and completion
- [x] Separate arrival and return leg statuses
- [x] Estimated profit = client charge − driver payable − recorded expenses (internal only)
- Staff record a guest's acceptance on A30 until C23 takes it in Stage 4. Drivers can be assigned before payment, which is looked at again in Stage 4. Driver pay is per leg. A29 moved to /admin/transport/requests.

Payment plans (§4 "Money and installments"):

- [ ] A37 Create payment plan, A38 Installment details
- [ ] Deposit 20/30/50%/custom, weekly/biweekly/monthly schedules
- [ ] Rounding remainder goes to the final installment (e.g. 100000 total, 30% deposit gives 30000 deposit, then 23333, 23333, 23334)

Client portal shell:

- [ ] C05 Client dashboard, C06 My bookings, C07 Booking details
- [ ] C08 Travel documents, C09 Document preview
- [ ] C10 My payment plans, C11 Plan details
- [ ] C24 Profile

Client access checks (moved from Stage 1, because they need the `/me` routes):

- [ ] Object-level ownership check on every client endpoint
- [ ] `/me` routes take the client identity from the session only

Conditional (only if A24 is expressly confirmed under Schedule F):

- [ ] A24 Manual supplier payment records

Integrated progress demo on 10 Jan 2027.

Acceptance tests covered: COMM, TRANS (up to payment), and PAY plan math.

---

## Stage 4: Portal, providers and payments (11–24 Jan 2027)

Handover PRD §7: "Portal, Didit and approved gateway sandbox, consent, payment links, refunds, receipts, reminders, reports. Provider approval dependency." Escape PRD Module C, plus the identity and gateway sections.

This stage depends on Didit and gateway sandbox credentials. If they are late, follow the contingency in §7 "Handover and open decisions".

Identity verification (§6 "Didit identity integration"):

- [ ] C14 Verification introduction, C15 Didit hosted verification, C16 Verification result
- [ ] A44 Verification dashboard, A45 Verification details
- [ ] `POST /webhooks/didit`: signature check, dedupe, out-of-order handling
- [ ] Store reference, status and timestamps only. No raw ID or selfie images

Checkout and payments (§4 "Verification and consent", "Transaction lifecycle", §6 "Payment gateway"):

- [ ] C12 Make payment, C13 Payment authorization (consent), C17 Payer selection, C18 Third-party payer verification
- [ ] C19 Hosted checkout, C20 Payment result, C21 Transaction history and receipt
- [ ] C23 Transport quote and payment (guest scoped link). "Accept and pay" calls `acceptQuote` (`api/src/transport/acceptance.ts`); `accepted_by` then needs to allow null. Add the Paid step and payment filter to A28.
- [ ] Gateway adapter: `createCheckout`, `verifyEvent`, `getTransaction`, `refund` (if supported), `normalizeStatus`
- [ ] `POST /webhooks/gateway`: signature check, dedupe, async processing through pg-boss
- [ ] Payment marked successful only after verified webhook or server status check
- [ ] Row locks plus Idempotency-Key so payments can never be counted twice or overpaid

Admin money screens:

- [ ] A36 Payment dashboard, A39 All transactions, A40 Transaction details
- [ ] A41 Generate payment link, A42 Refund management, A21 Cancellation
- [ ] A43 Overdue and reminders, A46 Risk review, A47 Payment authorization records

Dashboards, reports and settings:

- [ ] A05 Dashboard, A06 Notifications, A07 Upcoming activity
- [ ] A48 Financial reports with Excel-compatible export
- [ ] A49 Business settings, A51 Integration settings (secrets never returned), A52 Security and operations

Background jobs (pg-boss):

- [ ] Webhook processing, emails, daily reminder and overdue job, receipts, exports, reconciliation of pending payments, cleanup of expired links

Emails (Brevo): receipt, due/overdue reminder, quote and confirmation templates.

Acceptance tests covered: PAY, ID, REFUND, TRANS (payment part).

---

## Stage 5: Hardening (25 Jan – 4 Feb 2027)

Handover PRD §7: "Integration, reconciliation, security tests, defect correction, backup restore and release preparation."

- [ ] End-to-end tests for every row of the §7 acceptance test matrix
- [ ] Duplicate and out-of-order webhooks cannot double-credit
- [ ] Simultaneous checkouts or refunds cannot exceed the allowed balance
- [ ] Security tests: IDOR, injection, XSS, CSRF, upload abuse, secrets in logs, rate limits (SEC)
- [ ] Backup restore test on staging
- [ ] Fix all found defects
- [ ] OpenAPI 3.1 spec finalized (§5)

---

## Stage 6: Release candidate (5 Feb 2027)

- [ ] Feature-complete build on staging
- [ ] UAT instructions delivered to the client

---

## Stage 7: User acceptance testing (8–19 Feb 2027)

Handover PRD §7: ten business days of formal UAT, triage and retest.

- [ ] Test evidence recorded by screen ID: expected, actual, severity, owner, fix and retest
- [ ] Critical defects block launch
- [ ] Written acceptance from the client

---

## Stage 8: Launch

Handover PRD §7: 15 Feb only if early acceptance is expressly agreed. Otherwise 22 Feb or 1 Mar, depending on readiness.

- [ ] Production rollout and monitoring
- [ ] Live gateway activation only with written client approval
- [ ] Sandbox results are never presented as live acceptance

---

## Stage 9: Handover

Handover PRD §7 "Handover and open decisions":

- [ ] Repository and source code
- [ ] Schema and migrations
- [ ] OpenAPI spec
- [ ] Environment variable list without secret values
- [ ] Deployment instructions and provider configuration notes
- [ ] Test evidence
- [ ] Backup and restore runbook
- [ ] Admin walkthrough and training
- [ ] Known limitations
  - Uploaded files are not scanned for viruses. Only PDF, JPEG and PNG are accepted, recognised by their content.
  - Email delivery failures appear in the server error log only.

---

## Stage 10: Warranty (90 calendar days from live launch)

- Fix reproducible in-scope defects, including verified developer-caused security defects
- Support Monday–Friday, 9am–5pm Bahamas time
- Initial response targets: critical 4 business hours, major 2 business days, minor 3 business days

---

## Open decisions to confirm before live (§7)

- [ ] Executed scope and whether A24 is included
- [ ] Gateway choice, merchant credentials and supported capabilities (3DS, tokenization, refunds, payer data)
- [ ] Didit workflow and data retention
- [ ] Currencies and tax rules
- [ ] Cancellation and refund policy. Includes what happens to driver pay and expenses on a cancelled transfer: Stage 3b leaves cancelled transfers out of all profit figures (decided 15 Dec 2026)
- [ ] Consent wording and terms version
- [ ] Reminder timing
- [ ] Hosting and domain
- [ ] Original logo asset
- [ ] Admin roles and permissions. Until decided, roles are a `users.role` column: owner, admin, client
- [ ] Data retention periods, backup frequency, RPO and RTO

## Out of scope (Phase 2, needs written approval)

Public registration, live supplier reservation APIs, advanced trip tracker, supplier allocation engine, automated payouts, wallet or virtual cards, GPS, driver app, automatic dispatch, electronic proof of service, e-signatures, automated document packs, WhatsApp API, second live gateway, automated dispute evidence assembly (§1).
