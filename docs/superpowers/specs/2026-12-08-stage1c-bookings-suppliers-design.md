# Stage 1c: Bookings, Suppliers, Components and Passengers (Design)

Date: 8 December 2026. Status: approved in conversation, waiting for review of this written version.

This spec is the input for the Plan 1c implementation plan. Every decision below was made or approved by the user on 8 December 2026. The decision log (`DECISIONS.local.md`) records who decided each one and why.

## References

- **Handover PRD**: `KaMello_Phase1_Developer_Handover_PRD.docx`. Primary source. It wins over the Escape PRD when they disagree (AGENTS.md, "Project").
- **Escape PRD**: `KaMello_Escape_Phase1_Developer_PRD.docx`.
- **Prototype**: `design/admin-prototype/screens.js` (screens) and `design/admin-prototype/data.js` (sample data).
- **Roadmap**: `docs/ROADMAP.md`, Stage 1.

PRD references below give the section and screen ID with the exact words, so each one can be checked in the document.

## Goal

Staff can manage suppliers and bookings: create a booking for a client, add the components that make up the trip (flight, hotel, cruise, transport), list the passengers, change totals with a recorded reason, and archive what is no longer needed. This covers the remaining Stage 1 booking screens except documents.

## Scope

In scope:

- A13 All bookings, A14 Create booking, A15 Booking details, A16 Edit booking
- A17 Booking components, A18 Add/edit component, A19 Passenger management
- A22 All suppliers, A23 Supplier details
- A Bookings card on the existing A10 Client profile
- Bookings and Suppliers in the admin sidebar

Out of scope, with where each part goes:

- A20 Booking documents: Plan 1d, together with R2 storage.
- A21 Cancellation and the `cancelled` status: Stage 4, because cancellation needs refund and payment records.
- The Balance column on A13: Stage 4. Balance is total minus money collected (Handover §4 "Balance and refunds": "Outstanding = max(0, revised amount owed minus net collected)"), and nothing can be collected before Stage 4. Showing balance = total now would be a made-up calculation, which AGENTS.md forbids ("no fake return values").
- A23's commission rules card: Stage 3 (commission). A23's payment summary: only if A24 is confirmed (Handover A23: "conditional payment summary").
- Payment plan, documents, commission and transactions cards on A15: the stages that build them.
- Client portal views of bookings (`/me/bookings`): Stage 3 (C06, C07).

## Terms

- **Supplier**: the outside company that delivers part of a trip, such as an airline, hotel or cruise line. Ka'Mello sells the trip to the client and books each part with a supplier.
- **Component**: one part of a booking, booked with one supplier. Example from `data.js` lines 42–47: a flight with Caribe Air, a hotel night at Harbourline Suites, a 7-night cruise with Coral Line Cruises, a car with Ka'Mello Transport.
- **Host agency**: a bigger agency that a small agency books through, which keeps a share of the commission (Handover §4 "Commission": "host share = gross × agreed share rate"). It is a supplier category.
- **Booking adjustment**: a permanent record of a change to a booking's total: old total, new total, difference, reason, who and when.

## Decisions

### Booking fields

Handover A14: "Client, trip title, type, destination, dates, passenger count, total, currency, notes; validate dates." Plan 1c uses exactly these fields plus a readable reference.

- **Reference**: `BK-1001`, `BK-1002` and so on, assigned by a database sequence. It is unique and never reused. A rolled-back insert can leave a gap in the numbers, which is fine. The Escape PRD lists it (Module A, "Client and booking records": "booking/reference number"). It is needed because booking IDs are UUIDs (Handover §5: "UUID identifiers"), which nobody can read out or search for. The user chose the `BK` prefix. Starting at 1001 keeps codes the same length from the first booking.
- **Main supplier and internal owner are left out.** Both appear in the Escape PRD (same line: "supplier, host agency, ... internal owner") and the prototype (`screens.js` lines 311 and 313), but not in Handover A14. The supplier already lives on each component (Handover A17, A18). Staff management (A50) is in Plan 1d, so there is nothing to pick an owner from.
- **Type**: Hotel, Resort, Cruise or Package. Handover A14 names the field without values. The Escape PRD (Module A, "Client and booking records": "hotel, resort, cruise and vacation-package bookings") and the prototype (`screens.js` line 307) give these four.
- **Currency**: USD only for now. Neither PRD gives a list. Handover §7 "Handover and open decisions" leaves "currency/tax rules" to be confirmed before live, and the only example currency is USD (Handover §5, "Example checkout request and response"). The column stores the ISO code, so adding a currency later changes one validation list. Currency cannot change after the booking is created, so component costs are always in the booking's currency.
- **Notes** are for staff only. The prototype labels them "Internal notes" (`screens.js` line 314).
- **Total** is entered in dollars on screen and stored as integer cents (`total_minor`, 64-bit). The web app converts by splitting the text at the decimal point, never through floating point (AGENTS.md: "Never use floating point for money"). Allowed range: 0 to 100,000,000,000 minor units ($1,000,000,000.00). Zero is allowed so a draft can be saved before the price is known.
- **Passenger count**: 1 to 999. It is not tied to the passenger list. A15 shows "2 of 2 added". If the list grows past the count, A19 says so and points to Edit booking, but nothing is blocked.

### Booking status

Handover §4 "Booking lifecycle": "Draft → Pending → Confirmed → Completed; Cancelled is terminal except audited correction."

- A new booking starts as Draft ("Save as draft") or Pending ("Create booking"), as the prototype's two buttons show (`screens.js` line 317).
- On edit, staff can pick any of Draft, Pending, Confirmed or Completed, as the prototype allows (`screens.js` line 346). Every change is audited with the old and new status, so mistakes can be fixed without a separate correction flow.
- Cancelled is not available until A21 in Stage 4. The status column gets the `cancelled` value then, following the 7 Dec decision that tables and values arrive with their feature.

### Total changes

- Handover A16: "Pre-filled booking fields; prevent inconsistent totals after payments; audit changes."
- Handover §4 "Booking lifecycle": "Changes to booking totals after payment require explicit balance adjustment and audit."
- Handover §6: "booking_adjustments: reason, delta, actor."

Rules:

- While a booking is in Draft, staff can change the total without a reason. The change is still audited.
- Once the booking is out of Draft, a total change needs a reason. Saving writes one `booking_adjustments` row and an audit event in the same transaction. The status checked is the one stored before the edit, so a request that moves Draft to Pending and changes the total in one go needs no reason.
- Adjustment rows are append-only. A database trigger rejects UPDATE and DELETE, the same approach as `audit_events` (migration 0001).
- The rule "a total can't drop below what's been paid" needs payments and arrives in Stage 4.
- In Plan 1c, adjustments are created only through `PATCH /bookings/{id}`. Handover §5's `POST /bookings/{id}/adjustments` (an adjustment without editing the booking) belongs with cancellation in Stage 4.

### Archive

Handover §4: "Archive hides records without deleting financial history."

- Archiving a booking sets `archived_at` and `archived_by`. Archived bookings are hidden from lists by default and shown with a "Show archived" switch on A13.
- An archived booking can't be edited, and its components and passengers can't be added, edited or removed (409 `BOOKING_ARCHIVED`). Restoring it allows changes again.
- Archiving a supplier hides it from the component supplier picker. Components that already use it keep it. Restoring is `PATCH` with `status: "active"`, the same way clients work.

### Components

- **Types**: Flight, Hotel, Cruise, Transport, Other. Handover A17: "List flight/hotel/cruise/transport". The prototype adds Other (`screens.js` line 365) for items like tours or insurance.
- **Statuses**: Pending, Partially paid, Paid, Booked, Confirmed, all set by hand. Escape PRD Module A, "Client and booking records": "Component statuses include Pending, Partially Paid, Paid, Booked and Confirmed. These are manual labels; do not imply automatic supplier settlement." Handover A17: "manual operational/payment status".
- **Fields**: supplier (required, active on add or when changed), type (required), service details (required, up to 500 characters), supplier reference (optional), start date (required), end date (optional, not before start), status (required, default Pending), cost (optional, 0 or more, same upper limit as totals).
- **Cost is staff-only.** Handover A18: "optional cost". Handover §1 "Roles": "Never expose supplier costs, commission or driver profit to clients."
- **Removing hides the row.** `DELETE /components/{id}` sets `removed_at` and `removed_by`. The component disappears from every list and the cost total, but stays in the database. Handover §5 names the `DELETE` route, and Handover §6 says "Financial records and audit events must not be hard deleted through UI". A component can carry a supplier cost, and Stage 3 commission may point at it. A removed component answers 404 to further edits.

### Passengers

Handover A19: "Add/edit/remove passenger name, type and necessary travel details; minimize sensitive data."

- **Fields**: full name as on passport (required, up to 200 characters), type (Adult, Child 2–11, Infant under 2), lead traveller flag, date of birth (optional, not in the future). Date of birth is optional because suppliers usually ask for it only for children and infants.
- **No passport or ID numbers.** AGENTS.md: "Never store ... raw identity documents." The prototype says the same (`screens.js` line 383: "Passport numbers stay with the supplier and are not kept here").
- **At most one lead traveller per booking**, enforced by a partial unique index. Marking a passenger lead clears the previous lead in the same transaction.
- **Removing erases the row.** A passenger isn't a money record, and A19 asks to minimize sensitive data. The audit event records only the passenger ID and booking ID, never the name or date of birth.

### Suppliers

Handover A22: "Directory, category, contact, search/filter, add/edit/archive; host agency category." Handover A23: "Contacts, references, related bookings, commission rules; conditional payment summary." Handover §5 "Suppliers" row: "name,category,contact,reference,status."

- **Fields**: name (required, up to 200 characters), category (required), contact name, email (validated when given), phone, reference (Ka'Mello's account ID with the supplier, such as "Agency ID CL-BS-20417", `screens.js` line 443), notes (up to 2000 characters), status (active or archived).
- **One contact per supplier.** Handover §5 says "contact" and the prototype shows one. Notes hold any other people, which covers A23's plural "Contacts".
- **Categories**: Airline, Cruise line, Hotel, Resort, Tour operator, Transport, Host agency, Other. This is the prototype's list (`data.js` lines 100–110), with its Package category folded into Tour operator and Transport and Other added.
- **Related bookings** on A23 are the non-archived bookings with at least one non-removed component from this supplier.
- Supplier names are not forced to be unique. Two different companies can share a name.

## Data model

Every editable table has `id` (UUID), `created_at`, `updated_at` and `version` (Handover §6: "all mutable entities include id, created_at, updated_at, version"). Column names are camelCase in Drizzle and snake_case in Postgres, as in `api/src/db/schema.ts`.

**suppliers**: `name`, `category` (enum), `contact_name`, `email` (lowercase check when present), `phone`, `reference`, `notes`, `status` (enum: active, archived). Indexes on `status` and `name`.

**bookings**:
- `reference` text, unique, default `'BK-' || nextval('booking_reference_seq')`, sequence starting at 1001
- `client_id` → clients
- `title`, `type` (enum), `destination`, `start_date` and `end_date` (date), with check `end_date >= start_date`
- `passenger_count` integer, check 1–999
- `total_minor` bigint, check 0–100000000000
- `currency` char(3)
- `notes`
- `status` (enum: draft, pending, confirmed, completed)
- `archived_at`, `archived_by` → users, `created_by` → users

Indexes: `client_id`, `status`, `start_date`, `created_at` (Handover §6 "Indexes: booking client/status/date").

**booking_adjustments** (append-only): `booking_id` → bookings, `previous_total_minor`, `new_total_minor`, `delta_minor` (bigint each), `currency`, `reason` (required, up to 1000 characters), `actor_user_id` → users, `created_at`. No `updated_at` or `version`, because rows never change. Index on `booking_id`.

**booking_components**: `booking_id` → bookings, `supplier_id` → suppliers, `type` (enum), `details`, `reference`, `start_date`, `end_date` (with check `end_date >= start_date` when set), `status` (enum), `cost_minor` (bigint, nullable, check 0–100000000000), `removed_at`, `removed_by` → users. Indexes on `booking_id` and `supplier_id`.

**passengers**: `booking_id` → bookings, `full_name`, `type` (enum: adult, child, infant), `date_of_birth` (date, nullable), `is_lead` (boolean, default false). Index on `booking_id`. Partial unique index on `booking_id` where `is_lead`.

Bigint columns use Drizzle's `mode: "number"`. The upper limit of 100,000,000,000 stays far below JavaScript's safe integer limit, so values round-trip exactly.

## API

All routes are under `/api/v1`, staff-only (owner and admin, through the existing `requireStaff`), and use the existing list shape `{data, meta:{page,limit,total}}`, error shape, `validate()` helper and version checks. Paths follow Handover §5, rows "Bookings", "Components/passengers" and "Suppliers". No client-facing shapes are added in this plan.

### Suppliers

| Route | Behaviour |
|---|---|
| `GET /suppliers` | List. `q` matches name, contact name, email and reference. Filters: `status`, `category`. Sorted by name, then id |
| `POST /suppliers` | Create. 201 |
| `GET /suppliers/{id}` | Details |
| `PATCH /suppliers/{id}` | Edit with `version`. `status: "active"` restores an archived supplier |
| `POST /suppliers/{id}/archive` | Archive. 204 |
| `GET /suppliers/{id}/bookings` | Related bookings for A23, paginated, same item shape as `GET /bookings`. Not listed in Handover §5, which doesn't say how A23 gets related bookings |

### Bookings

| Route | Behaviour |
|---|---|
| `GET /bookings` | List. `q` matches reference, title, destination and client name. Filters: `status`, `type`, `clientId`, `from` and `to` (start date within the range), `archived=true` for archived bookings only. Newest first, then id |
| `POST /bookings` | Create with status `draft` or `pending`. The client must be active, otherwise 422 with the message under `clientId`. 201 |
| `GET /bookings/{id}` | Booking with client id and name |
| `PATCH /bookings/{id}` | Edit with `version`. `clientId` and `currency` can't change. A total change outside Draft without `reason` gets 422 `VALIDATION_FAILED` with the message under `reason` |
| `GET /bookings/{id}/adjustments` | Total-change history, newest first, with the actor's name |
| `POST /bookings/{id}/archive` | Archive. 204 |
| `POST /bookings/{id}/restore` | Restore. 204 |

Booking list items return: `id`, `reference`, `client` (`id`, `name`), `title`, `type`, `destination`, `startDate`, `endDate`, `passengerCount`, `totalMinor`, `currency`, `status`, `archivedAt`, `version`. The details response adds `notes`, `createdAt` and `updatedAt`.

### Components and passengers

| Route | Behaviour |
|---|---|
| `GET /bookings/{id}/components` | Non-removed components, with supplier id and name and cost, ordered by start date then created time |
| `POST /bookings/{id}/components` | Add. The supplier must be active, otherwise 422 under `supplierId`. 201 |
| `PATCH /components/{id}` | Edit with `version`. A changed supplier must be active |
| `DELETE /components/{id}` | Remove (hide). 204 |
| `GET /bookings/{id}/passengers` | Passengers, lead first, then by created time |
| `POST /bookings/{id}/passengers` | Add. 201 |
| `PATCH /passengers/{id}` | Edit with `version` |
| `DELETE /passengers/{id}` | Remove (erase). 204 |

### Errors

- 401 when signed out, 403 for client accounts, 404 for records that don't exist (including removed components).
- 409 `VERSION_CONFLICT` for a stale version, 409 `BOOKING_ARCHIVED` for changes to an archived booking or its components and passengers.
- 422 `VALIDATION_FAILED` with field messages written for people, as in the clients API ("Enter the trip title.", "End date can't be before the start date.", "This client is archived. Restore them before adding a booking.").

### Audit events

Written in the same transaction as the change:

- `supplier.created`, `supplier.updated` (changed field names), `supplier.archived`, `supplier.restored`
- `booking.created`, `booking.updated` (changed field names, plus `status: {from, to}` and `totalMinor: {from, to}` when those change), `booking.archived`, `booking.restored`
- `booking_component.added`, `booking_component.updated`, `booking_component.removed`
- `passenger.added`, `passenger.updated`, `passenger.removed`: passenger ID and booking ID only, no name or date of birth

### Not added

No `Idempotency-Key` on these routes. Handover §5 requires it "for checkout, refund and financial writes", meaning Stage 4 money movement. Version checks stop a repeated edit (the second gets 409), and every form disables its submit button while saving.

## Screens

The look and components match the client screens from Plan 1b (v1 tokens, shadcn/ui). Layouts follow `design/admin-prototype/screens.js` lines 297–460 without the later-stage parts. Dates show in America/Nassau time and money with thousands separators.

| Screen | Route | Content |
|---|---|---|
| A13 All bookings | `/admin/bookings` | Table: trip title with the BK reference under it, client, type, travel dates, total, status. Search, status and type filters, travel date range, "Show archived" checkbox, pagination, "New booking" |
| A14 Create booking | `/admin/bookings/new` | A14 fields. Client picker: a search box with up to 8 matching active clients as radio buttons. Type as radio buttons, as in the prototype. Total in dollars. End date checked as you type. "Save as draft" and "Create booking". Opened from a client profile, the client is pre-filled (`?clientId=`) |
| A15 Booking details | `/admin/bookings/$bookingId` | Header: title, reference, client (links to A10), dates, passenger count, status. Actions: Edit, Archive (confirmation) or Restore. Cards: Trip (type, destination, total, notes), Components (list, Manage), Passengers ("2 of 2 added", Manage), Total changes (adjustment history) |
| A16 Edit booking | `/admin/bookings/$bookingId/edit` | Pre-filled form. Client and currency shown read-only. When the total changes outside Draft, a required Reason field appears with a preview of old total, new total and difference |
| A17 Components | `/admin/bookings/$bookingId/components` | Table: type, details, supplier, reference, dates, status, cost marked Internal, total supplier cost row. Note: "Statuses are set by staff. They record what you did with the supplier and don't confirm anything automatically." (prototype line 358) |
| A18 Add/edit component | `/admin/bookings/$bookingId/components/new` and `/admin/bookings/$bookingId/components/$componentId` | Component form. Supplier picker lists active suppliers (plus the current one when editing). On edit: "Remove component" with confirmation |
| A19 Passengers | `/admin/bookings/$bookingId/passengers` | Table with an inline "Add passenger" form (prototype layout). Edit in a side panel (the installed Sheet component, a modal dialog). Remove with confirmation. Privacy note: "Store only what this booking needs. Passport numbers are not kept here." |
| A22 All suppliers | `/admin/suppliers` | Table: name, category, contact, reference. Search, category and status filters. Add and edit in a side panel (the installed Sheet component, a modal dialog); the prototype uses a dialog (line 433) |
| A23 Supplier details | `/admin/suppliers/$supplierId` | Contact card, reference, notes, related bookings table. Edit (side panel), Archive (confirmation) or Restore |
| A10 Client profile (change) | `/admin/clients/$clientId` | New Bookings card with that client's non-archived bookings and "New booking" |

On an archived booking, A15 shows an "Archived" notice with Restore. Edit, Manage and add actions are hidden.

### States on every screen

Required by AGENTS.md "UI and UX":

- **Loading**: skeletons, never a blank page.
- **Empty**: what is missing and what to do next, e.g. "No components yet. Add the flight, hotel, cruise or transport that make up this trip."
- **Error**: a plain message and Retry.
- **Not found or no access**: the same "can't find this" message, revealing nothing.
- **Version conflict**: "Someone else changed this booking. Reload to see their changes."
- **Double submits**: submit buttons are disabled while saving.
- **Long text**: truncated in tables, shown in full on details pages.
- **Large totals**: formatted with separators.
- **Expired session**: the existing session-end handling from Plan 1b.

## Testing

### API

`bun test` against the real Postgres, like `api/test/clients.test.ts`. Each item is a test that fails if the rule breaks:

- Every new route answers 401 when signed out and 403 for a client account.
- References count up from BK-1001 and are unique.
- An end date before the start date gets 422 from the API, and the database check also refuses it.
- Creating a booking for an archived client and adding a component with an archived supplier both get 422.
- A total change in Draft writes no adjustment. Outside Draft, no reason gets 422, and a reason writes exactly one adjustment with the right difference.
- UPDATE and DELETE on `booking_adjustments` fail.
- A stale version gets 409 on suppliers, bookings, components and passengers.
- An archived booking refuses edits and component and passenger changes with 409. Restore allows them again.
- A removed component is gone from the list and later edits get 404, but the row is still in the database.
- A removed passenger's row is gone, and the `passenger.removed` audit event contains no name or date of birth.
- Marking a second lead passenger leaves exactly one lead.
- Search and each filter return the expected rows. A total of 100,000,000,000 round-trips exactly.

### Web

The whole app mounted in happy-dom with `fetch` faked, the Plan 1b approach (`web/test/app.tsx`):

- Loading, empty, error and not-found states for each new screen.
- Create and edit forms: dollars to cents, end date check, the Reason field appearing only outside Draft.
- Archive and remove confirmations, and the version conflict message.

### Visual check

Rendered screenshots of every new screen at 390px and 1280px with `impeccable shot`, reviewed before the work is called done.

## Build order

Each step uses only what earlier steps created:

1. Schema and migration (tables, enums, sequence, checks, append-only trigger)
2. Suppliers API
3. Bookings API with adjustments
4. Components and passengers API
5. Booking list, create and details (A13, A14, A15)
6. Edit booking (A16)
7. Supplier screens (A22, A23) and the sidebar entry. They come after the booking screens because A23 reuses the bookings table and links to booking pages.
8. Components (A17, A18)
9. Passengers (A19)
10. Bookings card on A10
11. Screenshot check and roadmap update

The web app uses only components already installed. No new shadcn component is added.

## Roadmap update when finished

In `docs/ROADMAP.md` Stage 1: tick A13–A19, A22 and A23. Update the tables line to mark suppliers, bookings, booking_adjustments, booking_components and passengers done. Note that A13's Balance column arrives in Stage 4.
