# Stage 3a: Commission (Design)

Date: 10 December 2026. Status: approved by the user on 10 December 2026, with the answers to the review questions at the end. The decision log (`DECISIONS.local.md`) records each one.

This spec is the input for the Stage 3a implementation plan. Stage 3 is split into 3a commission, 3b transport operations, 3c payment plans and 3d client portal (decision log, 10 Dec 2026).

## References

- **Handover PRD**: `KaMello_Phase1_Developer_Handover_PRD.docx`. Primary source; it wins when the PRDs disagree (AGENTS.md, "Project").
  - §3 screens A25, A26, A27 (and A15, A23 for the panels on those pages).
  - §4 "Commission": "Gross = eligible base × rate or fixed amount; host share = gross × agreed share rate or recorded fixed share; net = gross − host share. Snapshot rule/base/currency at record creation; changes use adjustments. Example 50000 gross − 10000 host = 40000 net. Received status reflects recorded receipt, not automated payout. Do not count transportation profit twice."
  - §5 Commissions: "GET/POST /commission-rules; PATCH /commission-rules/{id}; GET/POST /commissions; PATCH /commissions/{id}; POST /commissions/{id}/adjustments; GET /commissions/summary" with fields "supplierId,bookingId,baseMinor,rate or fixedMinor,hostShare,receivedAt,status; computed gross/host/net."
  - §6: "commission_rules → supplier; commissions → booking/rule: base, gross, host, net, currency, received status; commission_adjustments."
  - §7 acceptance row COMM: "fixed and percentage, override, host split, adjustments and export match expected arithmetic."
- **Escape PRD**: `KaMello_Escape_Phase1_Developer_PRD.docx`, Module A "Commission logic": "Commission rate may be fixed amount or percentage; allow configurable defaults and booking-level override. Calculate estimated gross commission, subtract recorded host-agency split, and show estimated net commission. Track pending versus received commission and allow clearly logged manual adjustments."
- **Admin design**: `design/KaMello-Admin-Screens-CodeClub.pdf`, page 25 (A15 commission panel), page 33 (A23), page 35 (A25), page 36 (A26), page 37 (A27).
- **Prototype**: `design/admin-prototype/screens.js` lines 323–332 (A15 panel), 441 (A23 rules card), 464–557 (A25–A27), 1141–1153 (rule and adjustment dialogs); `design/admin-prototype/data.js` lines 101–122.
- **Roadmap**: `docs/ROADMAP.md`, Stage 3 "Commission".
- **Implementation plan**: `docs/superpowers/plans/2026-12-10-stage3a-commission.md`. "Plan decision N" below refers to its list "Decisions this plan makes beyond the spec".

## Goal

Staff record the commission each booking earns from each of its suppliers, see how much goes to the host agency and how much Ka'Mello keeps, mark it received when the supplier pays, correct it only through logged adjustments, and export it to Excel. Clients never see any of it.

## Terms

- **Commission**: the money a supplier (a cruise line, resort, tour operator) pays Ka'Mello for selling its product. The client never pays it and never sees it.
- **Eligible base**: the part of the price commission is worked out on. Suppliers usually exclude taxes and port fees, so staff type it in. Design p.36: "Eligible base: fare without taxes and port fees."
- **Host agency**: a larger agency Ka'Mello books through, which keeps a share of every commission. The prototype's example is "Horizon Travel Network, takes 20% host share" (`data.js` line 109). The supplier category `host_agency` already exists.
- **Gross**: the full commission. **Host share**: the host agency's part. **Net**: what Ka'Mello keeps.
- **Supplier on a booking**: a booking is made of components (A17), and each component names its own supplier (`booking_components.supplier_id`). One booking can mix suppliers, for example a Caribe Air flight, a Harbourline hotel night and a Coral Line cruise. Each supplier that pays commission pays its own, at its own rate and on its own schedule.
- **Rule**: how commission is worked out. A percentage of the base (12%) or a fixed amount ($600), plus the host share.
- **Received**: the supplier has paid. Staff record it by hand; no money moves through the system.

Worked example from design p.36: base $5,980.00 at 12% gives gross $717.60; host share 20% gives $143.52; net $574.08.

## Scope

In scope:

- A25 Commission dashboard
- A26 Commission configuration (rules)
- A27 Commission transactions (records, mark received, adjustments)
- The commission panel on A15 Booking details, marked internal
- The commission rules card on A23 Supplier details
- Excel-compatible export of commission records
- Commission in the admin sidebar

Out of scope, with where each part goes:

- A48 Financial reports, Commission tab: Stage 4 ("Dashboards, reports and settings"). It reuses the 3a summary and export.
- A05 dashboard commission figures: Stage 4.
- Transport profit: Stage 3b. Commission is recorded on bookings only, never on transport bookings, so the two can't be counted twice (Handover §4 "Do not count transportation profit twice").
- Automatic commission records when a booking is confirmed. The prototype's empty state suggests it (`screens.js` line 557), but Handover A27 says "create/edit" and the eligible base has to be typed. Staff create each record (review question 1 below).
- Other currencies. Bookings are USD only (Stage 1c spec, "Currency"), so every rule and record is USD.

## Decisions

### Rules

Handover A26: "Fixed/percentage defaults, booking override, host share, preview and save." Design p.36 rules table: "All suppliers (default)", one row per supplier, and "KE-1044 (booking override)".

A rule applies at one of three levels:

| Level | Applies to | Example |
|---|---|---|
| Default | Every supplier with no rule of its own | All suppliers, 10%, host share 20% |
| Supplier | Commission from that supplier | Coral Line Cruises, 12%, host share 20% |
| Booking override | That booking's commission from that supplier | BK-1044 · Azure Bay Resort, fixed $600, host share 20% |

When a record is created, the most specific active rule wins: booking override, then supplier, then default. If none applies, the record can't be created and the form says "No commission rule applies to this supplier. Add one in Commission rules."

Each rule has:

- **Commission type**: Percentage or Fixed amount.
- **Rate**: for percentages, 0% to 100%, two decimal places (12.5% is allowed). 0% is a supplier that pays no commission (plan decision 1). Stored as basis points, an integer where 1250 means 12.50%, so no floating point touches it.
- **Fixed amount**: for fixed rules, $0.01 to $100,000.00, stored in cents with the currency (USD).
- **Host share**: Percentage (0% to 100%, two decimals, basis points) or Fixed amount (cents). Handover §4 allows both: "gross × agreed share rate or recorded fixed share". The design shows only a percentage; the fixed choice is one more option on the same control (User, 10 Dec: follow the PRD). A rule with no host agency uses 0%.
- **Host agency**: optional, a supplier with the `host_agency` category, chosen with the host share. It lets A25 say who the share goes to, as design p.35 does ("20% to Horizon Travel Network"). It is copied onto the record with the rest of the rule.

A supplier with no commission (the prototype's "Caribe Air: No commission") gets a supplier rule of 0%, so it doesn't fall through to the default.

At most one active rule per level and target: one default, one per supplier, one per booking and supplier. Partial unique indexes in the database enforce it. A booking override names a booking and a supplier because commission is recorded per supplier (review question 2); A26 shows it as "BK-1044 · Azure Bay Resort (booking override)".

Editing a rule changes only records created afterwards. Existing records keep the numbers they were created with (design p.36: "Changes apply to new commission records only"). The editor says so.

Rules can be archived (`POST /commission-rules/{id}/archive`, like bookings and suppliers; plan decision 2), so a booking override made by mistake can be dropped and the booking falls back to its supplier's rule. Archived rules disappear from A26 and from rule lookup; records that used them keep their snapshot. Handover §5 has no `DELETE` for rules, and records point at them, so rules are never deleted. The prototype's "Applies from" date (`screens.js` line 1144) is left out: Handover A26 doesn't mention it, and snapshots already keep old records as they were.

### Records

Handover A27: "List, create/edit, adjustments, received status, reference, gross/host/net and export." Design p.37: "One commission record per booking, with a full change history."

- **One record per booking and supplier**, enforced by a unique key on (`booking_id`, `supplier_id`) (User, 10 Dec, review question 2). A booking with one commission-paying supplier, the common case, has one record, as the design shows. A package with a Harbourline hotel night (8%) and a Coral Line cruise (12%) has two, because each supplier pays separately. Handover §5 and §6 put a supplier and a booking on every record and say nothing about how many a booking has.
- Staff create a record from A27 ("Add commission") or from the A15 panel. They choose the booking (if not already on it), the supplier from that booking's components (removed components excluded), the eligible base, and optionally the expected date.
- The form shows the rule that will apply and the gross, host share and net before saving.
- On save the API looks up the rule again, works out the numbers and stores them with a copy of the rule: type, rate or fixed amount, host share type and value, and currency. This is the snapshot Handover §4 asks for. The record also keeps `rule_id` to show which rule it came from.
- The booking must not be archived. Any status is allowed: commission is often known at deposit time.
- **Never edited**: base, rule snapshot, gross, host share, net and currency can't change after creation. The `PATCH` route doesn't accept them, and a database trigger rejects an `UPDATE` that changes them, the same way `booking_adjustments` and `audit_events` are protected.
- **What staff can change** (`PATCH /commissions/{id}`, version checked): status, received date, payment reference and expected date.

### Arithmetic

All amounts are integer cents. Percentages are basis points.

- Gross, percentage rule: `round(base × rateBps / 10000)`.
- Gross, fixed rule: the fixed amount. The base is still recorded.
- Host share, percentage: `round(gross × hostBps / 10000)`.
- Host share, fixed: the fixed amount. It can't be more than the gross; the form says "The fixed host share is more than the commission."
- Net: `gross − host share`.

`round` goes to the nearest cent, halves away from zero (`Math.round` on the absolute value, sign put back). Going away from zero means reversing an amount gives exactly the negative of the original, which a full reversal adjustment needs.

The largest product is $1,000,000,000.00 × 10000 basis points = 10^15, under JavaScript's exact integer limit of about 9 × 10^15.

Examples the tests use:

| Base | Rule | Gross | Host | Net | Source |
|---|---|---|---|---|---|
| $5,980.00 | 12%, host 20% | $717.60 | $143.52 | $574.08 | design p.36 |
| $5,000.00 | 10%, host 20% | $500.00 | $100.00 | $400.00 | Handover §4 (50000 − 10000 = 40000) |
| $7,450.00 | fixed $600, host 20% | $600.00 | $120.00 | $480.00 | `data.js` line 118 |
| $5,980.00 | 12%, host fixed $100 | $717.60 | $100.00 | $617.60 | Handover §4 "recorded fixed share" |
| $0.05 | 10%, host 20% | $0.01 | $0.00 | $0.01 | half rounds up (0.5 cent) |

### Received status

Handover §4: "Received status reflects recorded receipt, not automated payout."

- Statuses: `pending` and `received`.
- **Mark received**: received date (today or earlier, Nassau date) and an optional payment reference, up to 200 characters, such as the supplier's remittance number.
- **Mark received for several records at once** (User, 10 Dec, review question 6): staff tick pending rows on A27 and give one received date and reference, because a supplier often pays several commissions in one remittance. All the records change in one transaction or none do: if any has been changed by someone else (stale version) or is already received, nothing is saved and the message names the booking references to reload. Each record gets its own audit event. Up to 100 records per action, the page size limit.
- **Undo received** sets it back to pending and clears the date and reference, after a confirm. It covers a wrong click. Both write audit events.
- **Expected date**: optional, editable while pending. A27 shows the expected date for pending records and the received date for received ones (design p.37: "expected or received date").

### Adjustments

Handover §4: "changes use adjustments". Design p.37: "corrections are adjustments with a reason, author and date". Prototype dialog (`screens.js` lines 1148–1153): staff type a gross change with a minus sign to reduce it.

- Staff enter the **gross change** (positive or negative, not zero) and a **reason** (required, up to 500 characters).
- The host share change follows the record's snapshot: for a percentage host share, `round(grossChange × hostBps / 10000)`; for a fixed host share, the share stays fixed but never above the gross: `min(fixed share, new gross) − current host share` (plan decision 3, waiting on the user's confirmation; with "zero" a fixed-share record could never be fully reversed). The net change is the difference. The dialog shows all three before saving.
- Stored in `commission_adjustments`, append-only (a trigger rejects `UPDATE` and `DELETE`), with the actor and time.
- The record's current gross, host share and net are its original values plus all adjustments. A27, A15 and A25 show the current values; the record sheet shows the original values and each adjustment.
- An adjustment that would take the current gross below zero, or leave the host share above the gross, is refused with a plain message. The API locks the record row while it checks, so two adjustments at once can't get past the check together.
- The request carries the record's `version`, which goes up on every adjustment. A double submit gets 409 instead of a second adjustment. This matches Stage 1c, where `Idempotency-Key` was kept for Stage 4 money movement (Stage 1c spec, "No `Idempotency-Key`").
- Adjustments are allowed on received records, for example when the supplier paid less than expected.

Reversing a whole record ("Booking cancelled, commission reversed", design p.37) is an adjustment of minus the current gross. Halves-away-from-zero rounding makes a percentage host share reverse exactly, and a fixed one falls to the zero gross, so everything ends at zero.

### Dates on the dashboard and filters

A25 groups commission by month and A25 and A27 filter by date. Both use the **booking's created date** in Nassau time, matching the prototype's report note "Bars show commission on bookings made each month, received or not" (`screens.js` line 998). A record and its adjustments count in its booking's month. One date rule means the A27 export adds up to the A25 figures for the same filters.

### Export

Handover A25 and A27: "export". §4: "Excel-compatible export". The roadmap: "Excel-compatible export".

- CSV, UTF-8 with a byte order mark so Excel shows accents correctly, comma separated, every text cell quoted. No library: the format is a few lines of code and none of the installed packages write spreadsheets.
- One row per record with the filters applied: booking reference, client, supplier, trip type, booking date, rule (as text, "12%" or "Fixed $600.00"), base, gross, host share, net (current values), currency, status, expected date, received date, payment reference, adjustment count.
- Amounts are plain decimals like `717.60` so Excel can add them.
- **Spreadsheet formula injection**: a text cell starting with `=`, `+`, `-`, `@`, tab or carriage return gets a leading `'`, so Excel shows it as text instead of running it. Amount cells are written by the server from integers and never pass through this.
- File name `commission-YYYY-MM-DD.csv`. The A25 Export and A27 Export both download this file with the page's current filters.
- Built on the request, not as a background job: one row per booking and supplier stays small. The list's 100-row page limit doesn't apply to the export; a hard cap of 10,000 rows answers 422 "Too many rows to export. Narrow the dates." when passed.

### Audit events

Written in the same transaction as the change: rule created, rule edited (old and new values), rule archived, record created, marked received (one event per record, also for the bulk action), received undone, expected date changed, adjustment added. Money amounts are fine in audit metadata (staff only); nothing about clients beyond IDs.

### Access

Owner and admin, like every staff route. The prototype's role card gives admins "Commission, transport and payment plans" (`screens.js` line 1055). Clients get no route: the portal's `/me` endpoints arrive in 3d and their shapes leave commission out. A test checks that a client session gets 403 on every commission route.

## Data model

New tables. Mutable ones have `id`, `created_at`, `updated_at`, `version` (Handover §6).

**`commission_rules`** → supplier, booking
`level` (`default`, `supplier`, `booking`), `supplier_id` (set for `supplier` and `booking`), `booking_id` (set only for `booking`), `commission_type` (`percentage`, `fixed`), `rate_bps` (set only for percentage, 0–10000), `fixed_minor` (set only for fixed, in range), `host_share_type` (`percentage`, `fixed`), `host_share_bps` (0–10000) or `host_share_minor`, `host_agency_id` (nullable, a `host_agency` supplier), `currency` (USD), `archived_at`, `archived_by`, `created_by`.
Check constraints tie each level to its target column and each type to its value column. Partial unique indexes: one active `default` row; one active `supplier` row per `supplier_id`; one active `booking` row per (`booking_id`, `supplier_id`).

**`commissions`** → booking, supplier, rule
`booking_id`, `supplier_id` (unique together), `rule_id`, snapshot `commission_type`, `rate_bps`, `fixed_minor`, `host_share_type`, `host_share_bps`, `host_share_minor`, `host_agency_id`, `base_minor`, `gross_minor`, `host_minor`, `net_minor`, `currency`, `status` (`pending`, `received`), `expected_on`, `received_on`, `payment_reference` (all three nullable), `created_by`.
Checks: `net_minor = gross_minor − host_minor`; amounts in range; `received_on` set exactly when status is `received`. A trigger rejects changes to the snapshot and amount columns. Indexes on `supplier_id` and `status` (the unique key covers `booking_id`).

**`commission_adjustments`** → commission
`commission_id`, `gross_delta_minor`, `host_delta_minor`, `net_delta_minor`, `currency`, `reason`, `actor_user_id`, `created_at`. Check `net_delta = gross_delta − host_delta` and `gross_delta <> 0`. Append-only trigger. Index on `commission_id`.

Current values are worked out in the query (`original + sum of adjustments`), not stored twice.

## API

Paths follow Handover §5 Commissions under `/api/v1`. All need owner or admin.

| Method and path | What |
|---|---|
| `GET /commission-rules` | Active rules. Filters `supplierId`, `bookingId`, `level`. Default first, then suppliers by name, then overrides by booking reference. Standard list shape |
| `GET /commission-rules/applicable?bookingId=&supplierId=` | The rule a new record would use, or 404 with "No commission rule applies". Used by the create form's preview |
| `GET /commission-rules/{id}` | One active rule. The A26 editor opens from `?rule=<id>` (plan decision 2) |
| `POST /commission-rules` | Creates a rule. 409 if one is already active at that level and target |
| `PATCH /commission-rules/{id}` | Edits type, rate, fixed amount, host share and host agency. Version checked |
| `POST /commission-rules/{id}/archive` | Archives the rule. 404 if it is already archived |
| `GET /commissions` | Records with current values. `q` (booking reference, client name, supplier name), `status`, `supplierId`, `bookingId`, `from`/`to` on booking date, pagination. Newest booking first |
| `GET /commissions/{id}` | One record with its snapshot, original values, current values and adjustments (with author names) |
| `POST /commissions` | `{ bookingId, supplierId, baseMinor, expectedOn? }`. Looks up the rule and snapshots it. 409 if the booking already has a record for that supplier. 422 if the supplier isn't on the booking or no rule applies |
| `PATCH /commissions/{id}` | `{ status?, receivedOn?, paymentReference?, expectedOn?, version }`. Any other field is a 422 |
| `POST /commissions/{id}/adjustments` | `{ grossDeltaMinor, reason, version }` |
| `POST /commissions/mark-received` | `{ records: [{ id, version }], receivedOn, paymentReference? }`, 1 to 100 records. All or nothing; 409 names the stale or already received bookings |
| `GET /commissions/summary` | `from`, `to`, `supplierId`, all optional; without both dates there is no prior period (plan decision 4). Totals (gross, host, net, net received, net pending, pending booking count, record count), whether any record exists at all, the same totals for the period of equal length just before, gross, net and host by month, net by trip type, pending net by supplier with booking counts, and the host agency the share went to when every record in range names the same one |
| `GET /commissions/export` | Same filters as the list. Returns the CSV file |

- `GET /commissions/{id}`, `GET /commission-rules/{id}`, `/applicable`, `/archive`, `/mark-received` and `/export` aren't in Handover §5's list; the list there is "the proposed internal interface" (Handover §5, last line), and each serves a screen feature Handover names (record history, preview, export).
- Every write rejects bad input with 422 and field errors and changes nothing. Stale versions answer 409.

## Screens

All screens use the existing shadcn components and project patterns: `PageHeader`, `QueryStates`, `Pager`, `Sheet`, `Field`, `DatePicker`, `RadioChoices`, `SearchPicker`, `ConflictNotice`, and `parseMoney`/`formatMoney` from `web/src/lib/money.ts`. These pages are staff only; the A15 panel carries an "Internal" badge because it sits on a page about the client's booking.

Sidebar: one "Commission" item after Suppliers, opening A25. A25, A26 and A27 share a row of links under the page header (Dashboard, Records, Rules) so staff can move between them.

### A25 Commission dashboard, `/admin/commission`

Following design p.35.

Every element on design p.35 stays (User, 10 Dec: the client has seen and approved the designs, and welcomes a better look where there is room).

- Header "Commission", line "Gross, host share and net, from recorded commission. Staff record received commission by hand; no money moves through the system.", and Export.
- Filters: booking date from/to (default: the last six months including this one) and supplier.
- Four figure cards, as on the design:
  - "Gross commission" for the period, with the change against the period of equal length just before ("+22% vs previous period", plan decision 5; "No earlier commission" when that period is empty) and a sparkline of gross by month.
  - "Host agency share", with "20% to Horizon Travel Network" under it: the share as a percent of gross, and the host agency's name when every record in range names the same one. Otherwise "20% of gross".
  - "Net to Ka'Mello", with "After host share" and a sparkline of net by month. "$X received" sits under the figure, to cover Handover A25's "received/pending".
  - "Pending net", with "N bookings awaiting supplier payment" (bookings with at least one pending record).
- "Commission by month": stacked bars per month, net to Ka'Mello and host share, with the amount above each bar and a line naming the peak month ("Net commission peaked in Nov at $5.8k."). The current month is marked month to date.
- "Net commission by trip type": a donut with the net total in the middle and a legend listing hotel, resort, cruise and package with amount and percent, largest first, and a line naming the top type.
- "Pending net commission by supplier": a list, largest first, each row with the amount, the number of bookings and a bar under it, as the design draws it (plan decision 6), and "All commission" linking to A27 filtered to pending.
- Charts use shadcn's Chart component (review question 3 below), with the project's colour tokens: gold for net to Ka'Mello, neutral for host share. Tooltips show exact amounts. Each chart has a text alternative: the same numbers in a visually hidden table, so screen reader and keyboard users get every figure.
- States: skeleton figures and charts while loading; error with retry; empty ("No commission recorded yet. Commission appears here once you add a record for a booking." with a link to A27); filters with no matches ("No commission in these dates." with "Clear filters").

### A26 Commission configuration, `/admin/commission/rules`

Following design p.36.

- Header "Commission rules", line "A default for all suppliers, a rule per supplier, and overrides for single bookings.", and "Add rule".
- Rules table: Applies to, Type, Rate, Host share. Default first.
- Selecting a row opens the editor beside the table (stacked below on narrow screens): commission type, rate or fixed amount, host share type and value, a "Preview with a base amount" field and the worked gross, host share and net, updating as staff type. Notice: "Changes apply to new commission records only. Existing ones keep their rule." Buttons Save rule, Cancel, and "Archive rule" with a confirm.
- "Add rule" opens a dialog: level (Default, Supplier, Booking override), then the supplier (the existing `SearchPicker`), or for a booking override the booking and then one of its suppliers, then the same fields. A level and target that already has a rule shows "Coral Line Cruises already has a rule. Edit it instead." with a button that selects it.
- The preview math runs in the browser so it updates on every keystroke. It is the same formula as the API, and both have tests with the examples table above.
- States: skeleton table; error with retry; empty ("No commission rules yet. Add a default rule for all suppliers first."); field errors; 409 conflict notice with reload.

### A27 Commission transactions, `/admin/commission/records`

Following design p.37.

- Header "Commission records", line "One record per booking and supplier. The rule, base and currency are fixed when the record is created; changes go through adjustments.", buttons "Add commission" and Export.
- Filters: search, Status, Supplier, booking date from/to. Pagination.
- Columns: Booking (reference and client), Supplier, Rule, Base, Gross, Host share, Net, Status, Expected or received date. A small "Adjusted" mark when a record has adjustments.
- Clicking a row opens a side sheet, opened by `?record=<id>` like A30: the snapshot, original and current values, status with "Mark received" or "Undo received", expected date, and "Adjustments" listing reason, author, date and change, with "Add adjustment". The design's page-wide adjustments table is replaced by this per-record history (review question 4 below).
- Row checkboxes, as on the design, with a select-all for the page. Received rows' checkboxes are disabled and labelled "Already received". Selecting rows shows a bar with the count and "Mark received", which opens a dialog for the date and reference and lists the selected bookings and their total net.
- "Add commission" dialog: booking (search picker), supplier (from the booking's components), eligible base, expected date, then the preview of the applied rule and numbers. The supplier list marks suppliers that already have a record on this booking and can't be picked again. Errors: no rule applies (with a link to A26), a record already exists for that supplier (with a link to it), supplier not on the booking.
- States: skeleton rows; error with retry; empty ("No commission records yet. Add one for a booking whose supplier pays commission."); filtered empty with "Clear filters"; double submit guarded with a ref, the pattern from Stage 2 (decision log, 9 Dec); 409 conflict notice.

### A15 Booking details, commission panel

Following design p.25: "Commission panel, marked internal and never shown to the client."

- Card "Commission" with an "Internal" badge.
- One row per record (usually one): supplier, rule, base, gross, host share, net (current values), status, and a link to the record on A27. With more than one, a total net line.
- No records: "No commission recorded for this booking." and "Add commission", opening the same dialog with the booking filled in. The button stays while the booking has a supplier without a record.
- Archived booking: the records or the text only, no button.
- Own loading skeleton and error with retry, so the rest of the page isn't held up.

### A23 Supplier details, commission rules card

Following design p.33 ("Related bookings, commission rules and contact details") and `screens.js` line 441.

- Card "Commission rules": the supplier's own rule, or "Uses the default rule: 10%, host share 20%", or "No rule applies" when there is no default either. Pending net from this supplier. Link "Edit in Commission rules".
- Booking overrides for this supplier are listed under it ("BK-1044: fixed $600"), each linking to A26.

## Tests

Each rule above gets a test that fails if the rule breaks:

- Arithmetic (API and web): every row of the examples table; halves away from zero for positive and negative amounts; a full reversal ends at zero for gross, host and net; fixed host share above gross refused.
- Rules: rule lookup order (booking override over supplier over default); archived rules skipped; one active rule per level and target (409); level and target must match; rate and amount ranges; editing a rule leaves existing records' numbers unchanged.
- Records: one per booking and supplier (409), two suppliers on one booking allowed; supplier must be on the booking; archived booking refused; no applicable rule gives 422; snapshot stored; `PATCH` refuses money fields; the database trigger refuses an `UPDATE` to snapshot columns.
- Received: mark received needs a date not in the future; undo clears date and reference; stale version 409; bulk mark received saves all or none (one stale or already received record leaves every record unchanged), writes one audit event per record, and refuses more than 100.
- Adjustments: host change follows the snapshot (percentage and fixed); zero refused; going below zero refused; two adjustments sent at once with the same version give one 201 and one 409; the adjustments table refuses `UPDATE` and `DELETE`; current values are original plus adjustments.
- Summary: totals, months by booking date in Nassau time, trip types, pending by supplier, the prior-period totals behind the "vs prior" change, the host agency name only when every record names the same one; supplier and date filters; the export's net column adds up to the summary's net for the same filters.
- Export: header row, byte order mark, quoting, amounts as decimals, formula-injection guard on text cells, the 10,000-row cap.
- Access: 401 signed out and 403 for a client on every commission route; audit rows written for each audited action.
- Web: A26 preview follows typing; add-rule duplicate message; A27 filters, sheet opens from the URL, mark received and undo, row selection and bulk mark received (received rows can't be ticked), adjustment preview and double-submit guard; A15 panel with no record, one record and two; A25 empty and filtered-empty states.
- Browser walkthrough with agent-browser and impeccable screenshots at 1280 and 390px before handing over, as in Stage 2.

## Review questions

All answered by the user on 10 December 2026.

1. **Answered (User, 10 Dec): staff create every commission record by hand**, from A27 or A15. The eligible base comes from the supplier's invoice (a $6,800 cruise is a $5,980 fare plus $820 taxes and port fees, and 12% applies to the $5,980), so the system can't work it out.
2. **Answered (User, 10 Dec): one record per booking and supplier.** One record per booking would leave a second commission-paying supplier on the same booking unrecorded. Booking overrides name a booking and a supplier.
3. **Answered (User, 10 Dec): keep every element of the approved designs.** A25 keeps the stacked bars, donut, sparklines and period comparison. They are drawn with shadcn's Chart component, which adds the `recharts` package. AGENTS.md allows a dependency when nothing installed does the job: nothing installed draws charts, and drawing a donut, sparklines and tooltips by hand in SVG would be more code to own than shadcn's ready component.
4. **Answered (User, 10 Dec): yes.** Adjustment history lives in each record's side sheet on A27.
5. **Answered (User, 10 Dec): follow the PRD.** Host share can be a percentage or a fixed amount (Handover §4).
6. **Answered (User, 10 Dec): A27's row checkboxes select pending records for a bulk "Mark received"** with one received date and payment reference, all or nothing, one audit event per record.
