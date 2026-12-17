# Stage 3b: Transport Operations (Design)

Date: 15 December 2026. Status: approved by the user on 15 December 2026. Choices marked "User" are the user's own; the rest were Claude's proposals, approved with the spec. The decision log (`DECISIONS.local.md`) records each one.

This spec is the input for the Stage 3b implementation plan. Stage 3 is split into 3a commission (built), 3b transport operations, 3c payment plans and 3d client portal (decision log, 10 Dec 2026).

## References

- **Handover PRD**: `KaMello_Phase1_Developer_Handover_PRD.docx`. Primary source; it wins when the PRDs disagree (AGENTS.md, "Project").
  - §2 A28: "Requests, quotes, confirmed legs, driver assignment, revenue, expenses and estimated profit."
  - §2 A32: "Accepted quote, booking link, payment status, legs, confirmation and operational status."
  - §2 A33: "Internal driver name/contact/status; add/edit/archive; no driver login."
  - §2 A34: "Choose driver per leg, date/time and notes; flag conflicts; manual confirmation."
  - §2 A35: "Driver payable, expenses, completion date/notes/docs; calculate estimated profit."
  - §4 "Transport": "Request → quoted → accepted/declined/expired → payment pending/confirmed → assigned → completed/cancelled. Keep separate leg statuses for arrival and return. Admin can assign before payment only if operational policy permits. Estimated profit = client charge − driver payable − recorded expenses; distinguish collected cash from estimated profit. Driver assignment is manual."
  - §5 Transport operations: "GET/POST /transport/bookings; GET/PATCH /transport/bookings/{id}; GET/POST /drivers; PATCH /drivers/{id}; POST /transport/legs/{id}/assignment; POST /transport/bookings/{id}/expenses, /complete; GET /transport/summary" with fields "driverId,legId,driverPayableMinor,expenseMinor,category,completionAt,notes".
  - §6: "transport_bookings → booking/quote; transport_legs; drivers; assignments → leg/driver; expenses → transport_booking" and the index "transport leg date/driver".
  - §7 acceptance row TRANS: "guest request → quote → accept → payment → driver assignment → arrival/return completion; profit calculation correct."
- **Escape PRD**: `KaMello_Escape_Phase1_Developer_PRD.docx`, Module B "Operations and internal profitability": "Store client charge, driver payable and manually entered expenses as separate fields."
- **Admin design**: `design/KaMello-Admin-Screens-CodeClub.pdf`, page 38 (A28), 42 (A32), 43 (A33), 44 (A34), 45 (A35).
- **Prototype**: `design/admin-prototype/screens.js` lines 561–589 (A28), 614–668 (A32–A35), 1155–1164 (driver dialog), 1182–1187 (expense dialog); `data.js` lines 125–148 and 224–238.
- **Stage 2 spec**: `docs/superpowers/specs/2026-12-09-stage2-transport-requests-quotes-design.md`. 3b builds on its requests, quotes and legs.
- **Roadmap**: `docs/ROADMAP.md`, Stage 3 "Transport".
- **Implementation plan**: `docs/superpowers/plans/2026-12-15-stage3b-transport-operations.md`. Its list "Decisions this plan makes beyond the spec" adds the details this spec leaves open.

## Goal

When a guest accepts a quote, staff record it, put a driver on each car ride, record what the drivers are owed and what the trip cost, and close the trip. The dashboard shows what needs doing and what transport earns. Guests and clients never see drivers' pay, expenses or profit.

## Terms

- **Leg**: one car ride. A round trip has two, arrival and return. Each leg has its own driver and status.
- **Transfer**: the confirmed trip, created when a quote is accepted. It has one or two legs. Handover calls it a "transport booking", and so do the API and the database. Screens say "transfer", so staff don't mix it up with trip bookings.
- **Trip booking**: a normal booking for a client (`BK-1045`), from Stage 1.
- **Driver payable**: what Ka'Mello owes a driver for a leg.
- **Estimated profit**: client charge − driver payable − expenses. It is an estimate because it says nothing about whether the guest has paid.

Example used throughout: Grace Albury accepts a $140.00 quote. Dion Clarke drives the arrival leg on 18 December for $35.00, and Keno Smith the return on 23 December for $35.00. Fuel is $12.00 and parking $5.00. Estimated profit is $140.00 − $70.00 − $17.00 = $53.00, a 38% margin.

## Scope

In scope:

- "Record acceptance" on A30, and the accepted state on C23
- A28 Transportation dashboard
- A32 Transportation booking
- A33 Driver management
- A34 Driver assignment
- A35 Expenses and completion
- Moving A29 to its own address, with a row of links between the transport pages

Out of scope, with where each part goes:

- "Accept and pay" on C23, payment status, receipts and the confirmation email: Stage 4 (roadmap, "Checkout and payments" and "Emails").
- Refunds for cancelled transfers: Stage 4, after the open "Cancellation and refund policy" decision.
- Transport on A05, A07 and A48: Stage 4.
- Messages to drivers. Design p.44 and the prototype say staff contact them. A driver app and automatic dispatch are Phase 2 (Handover §1).
- Transfers in the client portal. C05 to C11 don't list them.

## Decisions

### Recording acceptance (User, 15 Dec)

C23 can't take an acceptance until Stage 4. It tells the guest to email Ka'Mello instead.

- A30 gets a "Record acceptance" button when the quote has been sent, whether or not its valid-until date has passed. A confirm dialog names the guest, the total and the legs, and says "Do this once the guest has told you they accept."
- One database transaction sets the quote and the request to `accepted` and creates the transfer. A unique key on `quote_id` means a quote makes one transfer, however many times someone clicks (Handover §5: "acceptance creates linked booking once").
- The transfer keeps the request's `TR-` reference.
- **Expired quotes can be accepted too** (User, 15 Dec). A guest may say yes on the last day and staff read it later, and sending the quote again would annoy the guest. The dialog then adds "This quote was valid until Dec 11. Recording acceptance keeps the $140.00 price." Staff who don't want to honour the old price edit the quote and send a new one instead. The audit event records that the quote had expired.
- An accepted request can't be declined, and an accepted quote can't be edited, sent again or declined. The API answers 409 with a plain message. A database trigger also refuses a change to an accepted quote's charge or currency, because profit and the Stage 4 payment both depend on them.
- The guest's link keeps working and shows "You accepted this quote", even after the valid-until date. The guest can't decline from there.
- In Stage 4 the guest's own "Accept and pay" calls the same function.

Staff and a guest can act on the same quote at the same moment. Every transaction that changes a request or its quote therefore locks the request row first. The Stage 2 edit, send and decline handlers get the same lock, so two of them can't block each other.

### Statuses

Handover §4 puts acceptance, payment, assignment and completion on one line. They move separately in practice, so each is kept where it belongs:

| What | Values | Who sets it |
|---|---|---|
| Request | adds `accepted` to `new`, `quoted`, `declined` | Recording acceptance |
| Quote | adds `accepted` to `draft`, `sent`, `declined` | Recording acceptance |
| Transfer (operational status) | `scheduled`, `in_progress`, `completed`, `cancelled` | Staff. Design p.42 |
| Leg | `pending`, `assigned`, `completed`, `cancelled` | Follows the driver choice, then staff |
| Payment | none stored | Stage 4 |

- A29 shows an accepted request as Accepted, Completed or Cancelled, worked out from its transfer. The status filter gets the same three. "Open" still means new and quoted.
- **Leg**: choosing a driver makes it Assigned and clearing the driver makes it Pending. Staff press "Mark done" on A32 once the ride has happened. That needs a driver and a service date of today or earlier. "Undo" returns it to Assigned while the transfer is open.
- **Transfer**: staff switch between Scheduled and In progress on A32. Completed comes only from "Mark completed" on A35, because it needs costs and a date. Cancelled comes from a confirm dialog with a required reason.
- **Cancelling the transfer** sets its legs to Cancelled, so those rides stop counting for the driver. It can't be undone and is refused once any leg is done. A cancelled transfer is read-only.
- **Cancelling one leg** covers a guest who takes the arrival ride and then drops the return. "Cancel leg" on A32, with a confirm, works on an unfinished leg while the transfer's other leg isn't cancelled. It can't be undone. The client charge stays as quoted until Stage 4 settles refunds. If the cancelled leg has a driver, its payable can still be entered and still counts, in case the driver is owed something.

### Payment (User, 15 Dec)

Staff can assign drivers before payment. Handover §4 allows it "only if operational policy permits", and the rule gets looked at again when payments arrive in Stage 4. Until then A32 shows "No payment recorded" for Payment and "None" for Receipt. Both are true for every transfer, since nothing in the system can take a payment yet.

### Linked trip booking (User, 15 Dec)

Optional. Staff can link a transfer to an existing trip booking, change the link or remove it on A32. Archived bookings can't be picked. With a link, the Client row shows that booking's client and links to them. Without one it says "Guest, no client account". The link moves no money: the transfer's charge is not added to the trip booking's total.

Transport profit exists only on transfers and commission only on trip bookings, so neither is counted twice (Handover §4).

### Drivers

- Fields: full name (required, up to 200 characters), phone (required, up to 40, hint "Include the country code."), vehicle (optional, up to 200, "Make, model and seats"), plate (optional, up to 20), status.
- Handover A33 lists only name, contact and status. Vehicle and plate come from the approved designs, which show them on A32, A33 and A34.
- Statuses are Active and Inactive. Inactive is Handover's "archive": the driver stays in the list and in past legs but can't be given new ones (design p.43). Nothing is deleted.
- A driver who still has unfinished legs dated today or later can't be made inactive. The message says "Dion Clarke has 3 upcoming legs. Give them to another driver first." with a link to the first of those days on A34.
- "Legs this month" counts the driver's legs in the current Nassau month, except cancelled ones.
- The design's "Off this week" is not built. Handover lists no driver schedule, and the prototype's own edit dialog offers only Active and Inactive.

### Assignment and overlaps

- A34 shows one day. Staff choose a driver per leg and save the whole day at once, all or nothing.
- The day and pickup time come from the accepted quote and can't be changed here.
- **Expected length**: a leg needs an end time to find overlaps. The design shows "07:15 to 08:05", and neither PRD says where the end comes from. Each leg has an expected end, 60 minutes after pickup unless staff change it. It is stored as minutes, 15 to 720, so a 23:30 pickup ending at 00:30 works.
- **Overlap**: the same driver has two unfinished legs whose times cross. One leg ending at 14:20 and the next starting at 14:20 is fine. No driving time between places is added.
- The page flags an overlap as soon as it is chosen, as on design p.44: "Ricardo Fox is busy until 14:20 with Owen Rahming (TR-1025). Choose Keno Smith, who is free then, or confirm the overlap." The suggestion is the first active driver by name who is free. With nobody free, the message only offers to confirm.
- Staff tick "Assign anyway" to confirm. This is how the spec reads Handover's "flag conflicts; manual confirmation".
- The API checks again on save, including legs on the days either side, and refuses an overlap nobody confirmed. It locks the drivers involved first, so two staff can't give one driver two crossing legs at the same moment.
- **Note**: optional, up to 500 characters per leg, staff only. Handover lists it and the design doesn't draw it, so it sits behind an "Add note" button on each row.
- Finished and cancelled legs can't be reassigned.

### Costs and profit

- **Driver payable is per leg** (User, 15 Dec). A35 has one field per leg, labelled with the driver: "Arrival · Dion Clarke". $0.00 to $100,000.00. Empty means "not entered", which is different from $0.00.
- A leg without a driver has no payable field, only "Assign a driver first" with a link to A34.
- Changing a leg's driver clears that leg's payable, so one driver's pay is never shown against another's name. A34 says so before saving.
- **Expenses** belong to the transfer: category (Fuel, Tolls, Parking, Airport fee, Other), amount ($0.01 to $100,000.00), optional note up to 500 characters. They save at once from a dialog, as in the prototype.
- "Remove" asks first, then hides the expense and records who removed it and when. The row stays in the database (AGENTS.md: "Financial records ... are never hard deleted").
- **Estimated profit** = client charge − all driver payables − all expenses not removed. It can be negative. Margin is profit ÷ client charge, rounded to a whole percent.
- While a payable is missing, the figure is too high. A35 says "Driver payable is missing for 1 leg, so this will drop."
- All amounts are integer cents in the quote's currency, USD.

### Completing a trip

"Mark completed" on A35 saves the form and closes the trip in one step. It needs:

- a driver and a payable on every leg that isn't cancelled
- a completed date, from the last such leg's service date up to today in Nassau

Any assigned leg not yet marked done becomes done. Completion notes (up to 2,000 characters) and attachments are optional.

Receipts often turn up late, so payables, expenses, notes, attachments and the completed date can still be changed afterwards. "Reopen trip", with a confirm, undoes a wrong click: the transfer goes back to In progress, its completed date is cleared, and its legs stay done. All of this is audited.

### Attachments

Design p.45: "Attachment", "Optional. Receipts or notes." Handover A35: "docs". A transfer can have several files. They follow the A20 document rules: PDF, JPG or PNG recognised by content, up to 10 MB, private storage, five-minute download links, archived instead of deleted. They are always staff only. The file checks in `api/src/bookings/documents.ts` move to a shared file so both features use one copy.

They get their own table. `documents` needs a trip booking and can be shared with clients, and neither fits here.

### Dashboard figures

Every date is a Nassau date. A transfer counts on the service date of its **first leg that isn't cancelled**. Cancelled transfers count nowhere except in the funnel's earlier steps.

| Element (design p.38) | What it shows |
|---|---|
| Open requests | New, plus quoted and not expired. Under it: "1 new today, 1 quote waiting" |
| Awaiting payment | Scheduled and in-progress transfers with no payment. In 3b that is all of them. Under it: the next one's guest and date |
| Legs in the next 21 days | Unfinished legs from today through 20 days ahead. Under it: "1 without a driver", linking to that day on A34 |
| Estimated profit, last full month | The design, dated 2 December, shows November. With margin, and a sparkline of the eight weeks below |
| From request to completed trip | Requests received in the last 90 days: Requests, Quoted, Accepted, Paid, Completed, each with its percent of the step before |
| When pickups happen | Legs in the last 90 days by weekday and time, darker for more |
| Weekly transport revenue | The last eight weeks, starting Mondays, the current one "to date". Stacked driver payable, expenses and estimated profit, with the client charge above |
| Next legs | The next day that has unfinished legs: up to four with time, guest, route and driver or "Unassigned", then "2 more". "Assign" opens A34 on that day |

- **Paid** stays in the funnel with a dash and "Counts start with online payments". Completed is compared with Accepted until Stage 4. A zero there would claim nobody paid.
- The design's pickup slots run from 5:00 to 23:00. A seventh column, "23–5", is added so a late-night pickup isn't dropped.
- When costs are higher than the charge, that part of the bar goes below zero. The three parts still add up to the client charge.
- When transfers in the last full month have no driver payable yet, the profit card says "2 trips have no driver pay yet", linking to the first one's A35.
- The design says profit is a share "of what clients paid". The page says "of client charges", because nothing has been paid through the system.

### Audit events

Written in the same transaction as the change: acceptance recorded, driver added or edited, driver assigned, changed or cleared (with whether an overlap was confirmed), leg done, undone or cancelled, operational status changed, trip booking linked or unlinked, payables changed (old and new amounts), expense added or removed, attachment added or archived, trip completed, reopened or cancelled (with the reason). The events are also the history of who drove what, so assignments need no history table.

### Access

Owner and admin, like every staff route. Drivers have no login. Guests get one new value, `accepted`, in the existing C23 status. Nothing about drivers, transfers, costs or profit is added to any public response.

## Data model

New tables have `id`, `created_at`, `updated_at` and `version` (Handover §6).

**`drivers`**
`name`, `phone`, `vehicle` (nullable), `plate` (nullable), `status` (`active`, `inactive`), `created_by`. Index on `status`.

**`transport_bookings`** → quote, trip booking
`quote_id` (unique), `booking_id` (nullable), `status` (`scheduled`, `in_progress`, `completed`, `cancelled`), `accepted_by`, `completed_on` (date), `completion_notes`, `cancelled_at`, `cancelled_by`, `cancel_reason`. `created_at` is when acceptance was recorded.
Checks: `completed_on` is set exactly when the status is `completed`; the three cancel columns are set exactly when it is `cancelled`. Indexes on `booking_id` and `status`.

**`transport_expenses`** → transport booking
`transport_booking_id`, `category` (`fuel`, `tolls`, `parking`, `airport_fee`, `other`), `amount_minor`, `currency`, `note`, `created_by`, `removed_at`, `removed_by`. Index on `transport_booking_id`.

**`transport_attachments`** → transport booking
`transport_booking_id`, `file_name`, `mime_type`, `size_bytes`, `checksum_sha256`, `object_key` (unique), `uploaded_by`, `archived_at`, `archived_by`. Index on `transport_booking_id`.

**`transport_legs`**, new columns
`status` (default `pending`), `driver_id` (nullable), `duration_minutes` (default 60), `assignment_note` (nullable), `driver_payable_minor` (nullable).
Checks: a pending leg has no driver; an assigned or completed leg has one; a payable needs a driver; ranges as above. Index on (`driver_id`, `service_date`).

**`transport_requests`** and **`transport_quotes`**: `accepted` added to each status type. Trigger on `transport_quotes` as described under "Recording acceptance".

Handover §6 lists an `assignments` table. A leg has one driver at a time, so it would hold exactly one row per leg. The columns sit on the leg instead.

Profit is worked out in queries and never stored.

## API

Under `/api/v1`, owner or admin. Paths follow Handover §5 unless noted.

| Method and path | What |
|---|---|
| `GET /transport/summary` | Everything on A28 |
| `POST /transport/bookings` | `{ quoteId, version }`, the quote's version. Records acceptance. 409 if it is already accepted, declined or not sent. An expired quote is allowed |
| `GET /transport/bookings/{id}` | The transfer with request, quote, legs and drivers, linked trip booking and client, expenses, attachments, profit and timeline dates |
| `PATCH /transport/bookings/{id}` | `{ version, status?, bookingId?, driverPayables?: [{ legId, version, amountMinor }], completionNotes?, completedOn? }`. `status` takes only `scheduled` or `in_progress`, on an open transfer. `completedOn` only on a completed one |
| `POST /transport/bookings/{id}/complete` | `{ version, completedOn, driverPayables, completionNotes? }` |
| `POST /transport/bookings/{id}/reopen` | `{ version }` |
| `POST /transport/bookings/{id}/cancel` | `{ version, reason }` |
| `POST /transport/bookings/{id}/expenses` | `{ version, category, amountMinor, note? }`. Raises the transfer's version, so a double submit gets 409 instead of a second expense |
| `DELETE /transport/expenses/{id}` | Hides the expense, as `DELETE /components/{id}` does |
| `POST /transport/bookings/{id}/attachments` | Multipart `file` |
| `GET /transport/attachments/{id}/download` | Short-lived signed link |
| `DELETE /transport/attachments/{id}` | Archives the file |
| `GET /transport/legs?date=` | One day's legs for A34, and every active driver with their legs that day |
| `POST /transport/assignments` | `{ legs: [{ id, version, driverId \| null, durationMinutes, note?, confirmOverlap? }] }`, 1 to 100. All or nothing. An unconfirmed overlap answers 409 `DRIVER_OVERLAP` with a message per leg in `fieldErrors` |
| `POST /transport/legs/{id}/done`, `/undo` and `/cancel` | `{ version }` |
| `GET /drivers` | `q` (name, phone, plate), `status`, pagination, legs this month. By name |
| `POST /drivers`, `PATCH /drivers/{id}` | Add, edit and change status |

- Handover §5 has `POST /transport/legs/{id}/assignment`, one leg per call. A34 saves a whole day with one button, and separate calls could save half a day and then fail. `POST /transport/assignments` replaces it.
- `GET /transport/bookings` as a list isn't built, because no screen shows one. A29 filtered to Accepted lists them.
- `/reopen`, both `/cancel` routes, `/done`, `/undo`, the attachment routes and the expense `DELETE` aren't in Handover §5's list. Each serves something A32 or A35 does.
- `GET /transport/requests/{id}` also returns the transfer's ID, so A30 can link to it.
- Bad input answers 422 with field errors and changes nothing. A stale version answers 409.

## Screens

All screens use the existing shadcn components and project patterns: `PageHeader`, `Card`, `Table`, `Field`, `DatePicker`, `SearchPicker`, `DetailList`, `ErrorState`, `ConflictNotice`, `Pager` and `Chart`. Anything showing costs or profit carries the "Internal" badge from 3a.

**Addresses.** "Transportation" in the sidebar now opens A28 at `/admin/transport`. A29 moves to `/admin/transport/requests`. A28, A29, A34 and A33 share a row of links under the header, as Commission does: Dashboard, Requests, Assignment, Drivers. A31 keeps its address.

### A30 Request details and A31 quote, changes

- Sent quote, expired or not: "Record acceptance" is the main button; "Edit quote" and "Decline" stay as secondary buttons.
- After recording: a toast, and the page opens the new transfer.
- Accepted request: no Decline or Edit, only "Open transfer". A31 for an accepted quote is read-only with a notice, like a declined one.

### A28 Transportation dashboard, `/admin/transport`

Design p.38, with the elements in the table above.

- Header "Transportation", line "Airport transfers. Quotes, drivers and costs are managed by staff.", button "Requests". The design says "Airport and private transfers", but private transfers were left out in Stage 2 (User, 9 Dec).
- Under each chart title, one sentence states its main point, as in the design: the biggest drop in the funnel, the busiest pickup window, and the margin.
- The funnel and the pickup grid are plain HTML, so their numbers are readable text. The weekly bars use recharts with a visually hidden table, as on A25.
- States: skeletons; error with retry; empty ("No transport activity yet. Guest requests from the public form appear here." with "Copy public form link"). A single chart with nothing to show says so in its own card.

### A32 Transportation booking, `/admin/transport/bookings/$id`

Design p.42.

- Back link "Requests". Header "TR-1001 · Grace Albury", line with type, route and status, button "Assign drivers" opening A34 on the first leg without a driver, or the first leg when all have one.
- A card per leg, titled Arrival, Return or Departure as on A31 (the design says "Outbound"): date, pickup time, route, driver or "Unassigned", vehicle and plate, note, leg status, "Mark done" or "Undo", and "Cancel leg". Until the service date, the button is disabled with "Available from Dec 18".
- "Status" timeline: Request received; Quote sent with the amount; Accepted, with the date and who recorded it; Drivers assigned ("Arrival done, return pending"); Completed. A cancelled transfer ends with "Cancelled", the date, who and why.
- "Booking" card: Linked booking with Link, Change or Remove; Client; Quote ("$140.00 (2 legs)"); Payment; Receipt; and "View request", which opens A30 for the contact details, flights and guest notes.
- "Operational status" card: the select, with Scheduled, In progress, Completed and Cancelled as in the design. Completed is disabled with "Set from Expenses and completion". Cancelled opens the reason dialog. Below it, "Expenses and completion".
- States: skeleton; not found; error with retry; conflict notice; completed and cancelled.

### A33 Driver management, `/admin/transport/drivers`

Design p.43.

- Header "Drivers", line "Internal records for assigning legs. Drivers don't log in.", button "Add driver".
- Search and a status filter (default All). Columns: Driver with initials, Phone, Vehicle with the plate under it, Legs this month, Status, Edit.
- Add and Edit use one dialog. Status appears only when editing, with "Inactive drivers can't be assigned new legs."
- States: skeleton rows; error with retry; empty ("No drivers yet. Add a driver with their phone and vehicle so you can assign legs."); no match with "Clear filters"; field errors; the upcoming-legs refusal; conflict notice.

### A34 Driver assignment, `/admin/transport/assignment?date=`

Design p.44.

- Header "Driver assignment", line "Choose a driver for each leg. Overlaps are flagged before you save."
- Day card: previous day, date picker, next day, leg count. Opens on today.
- A row per leg in pickup order: pickup time and "to" end time (a time field), guest, reference, party size, route, driver select (Unassigned plus active drivers), "Add note", and the overlap message when there is one.
- "Save assignments" sends the changed rows only and is disabled when nothing changed. The toast says "Assignments saved. Let the drivers know."
- "Drivers that day": each active driver with their vehicle, leg count and busy times, updating as staff choose. A driver with no legs says "Free". Line "Assignment is manual. There is no automatic dispatch."
- Leaving the page or changing the day with unsaved choices asks first.
- States: skeleton; error with retry; no legs ("No legs on this day. Pick another date, or record a quote acceptance to add legs."); no active drivers (with "Add driver"); an overlap found only by the API, shown on its row; a stale save, where the conflict notice offers to reload the day.

### A35 Expenses and completion, `/admin/transport/bookings/$id/costs`

Design p.45.

- Back link to the transfer. Header "Expenses and completion", line "TR-1001 · Grace Albury · Round trip".
- "Costs and completion": Client charge (read-only, "From the accepted quote."), a payable per leg, the expenses table with "Add expense" and "Remove", Completed on, Attachments, Completion notes.
- "Save" keeps payables and notes and leaves the trip open. Under Completed on: "Saved when you mark the trip completed." "Mark completed" closes the trip; what is missing shows on its field.
- "Estimated profit" card, Internal: charge, payable, expenses, profit, margin, and "Collected cash isn't part of this estimate." It updates as staff type. The browser and the API use the same formula, tested with the same examples.
- Completed: the same form with "Save" and "Reopen trip". Cancelled: read-only with the reason.
- States: skeleton; error with retry; field errors; upload progress and refusals; leaving with unsaved changes asks first; double submits blocked; conflict notice.

### C23 Transport quote, change

Accepted: "You accepted this quote." with the trip and the total, and "Questions? Email <reply address> with your reference, TR-1001." The Decline button and the "To accept" line are gone.

## Tests

Each rule gets a test that fails if the rule breaks.

- **Acceptance**: creates one transfer; a second attempt and two at once give one 201 and one 409; draft and declined quotes refused; an expired one accepted at its quoted price, with the expiry in the audit event; accepted quotes can't be edited, sent or declined by staff or guest; a guest decline and a staff acceptance at the same moment leave one winner; the trigger refuses a charge change.
- **C23**: shows accepted after the valid-until date; the public response has exactly the allowed fields.
- **Drivers**: validation; inactive refused for new legs; can't go inactive with upcoming legs; legs this month leaves out cancelled legs and other months.
- **Assignment**: assign, change and clear move the leg status; overlaps found on the same day and across midnight; back-to-back allowed; unconfirmed refused and confirmed saved; all or nothing when one leg is stale; two staff assigning one driver at once; finished and cancelled legs refused; a driver change clears the payable.
- **Legs and transfer**: done needs a driver and a date not in the future; undo; cancel needs a reason, cancels the legs and is refused after a done leg; cancelling one leg leaves the trip completable and refuses the last one; only the allowed status changes work.
- **Money**: the example gives $53.00 and 38%; two drivers; negative profit; a missing payable is reported, not treated as entered; a removed expense stops counting and its row stays; a double submit adds one expense.
- **Completion**: each requirement refused on its own; the date limits; remaining legs become done; late expenses on a completed trip; reopen.
- **Attachments**: file type by content, size limit, archived files answer 404.
- **Summary**: every figure in the table, including Nassau day boundaries, the 21-day edge, Monday week starts, a negative week, the 23–5 slot, cancelled transfers left out, and the weekly parts adding up to the charge.
- **Access**: 401 signed out and 403 for a client on every new route; an audit row for each audited action.
- **Web**: A30 acceptance; A34 live overlap, suggestion, confirm and unsaved warning; A35 live profit, missing payable and mark completed; A32 in each status; A33 dialog and refusal; A28 empty state and Paid step; C23 accepted.
- **Browser walkthrough** with agent-browser at 1280 and 390px: Grace's whole trip, from public form to completed, checking $53.00 on A35 and on A28.

## Review questions

1. **Answered (User, 15 Dec): staff can record acceptance of an expired quote.** Sending the quote again would annoy the guest.
2. **Answered (User, 15 Dec): expected ride length is 60 minutes unless staff change it.** Neither PRD gives a length. Handover A34 asks to "flag conflicts", which needs an end time, and the A34 design shows one for every leg.
3. **Answered (User, 15 Dec): vehicle and plate stay, both optional.** The approved designs show them, although Handover A33 doesn't list them.
4. **Answered (User, 15 Dec): transfers cancelled as a whole leave all profit figures**, even if a driver was already owed something. To be looked at again with the Stage 4 refund policy; the roadmap's open decisions list it.
