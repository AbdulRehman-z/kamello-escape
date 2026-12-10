# Stage 2: Transport Requests and Quotes (Design)

Date: 9 December 2026. Status: approved by the user on 9 December 2026. The four choices marked "User" were the user's own; the rest were Claude's proposals, approved with the spec. The decision log (`DECISIONS.local.md`) records each one.

This spec is the input for the Stage 2 implementation plan.

## References

- **Handover PRD**: `KaMello_Phase1_Developer_Handover_PRD.docx`. Primary source; it wins when the PRDs disagree (AGENTS.md, "Project").
- **Escape PRD**: `KaMello_Escape_Phase1_Developer_PRD.docx`, Module B "Transportation request and fulfillment".
- **Admin design**: `design/KaMello-Admin-Screens.pdf`, page 39 (A29), page 40 (A30), page 41 (A31).
- **Client design**: `design/KaMello-Client-Screens-CodeClub.pdf`, page 25 (C22), page 26 (C23).
- **Prototypes**: `design/admin-prototype/screens.js` lines 64–79 and 591–612; `design/client-prototype/screens.js` lines 459–493.
- **Roadmap**: `docs/ROADMAP.md`, Stage 2.

## Goal

For the 22 December demo (Handover §7: "Booking and transportation progress demonstration: request, quote and core booking operations"), a guest can ask for an airport transfer on a public form, staff can review the request, write a quote and send it, and the guest can open the quote from a link and see it or decline it.

## Terms

- **Transfer**: a car trip between the airport and where the guest is staying. Example from `design/admin-prototype/data.js` line 126: Grace Albury, 4 passengers, from Lynden Pindling International Airport (LPIA) to Westwind Villas on 18 December, and back on 23 December.
- **Arrival**: airport to the guest's hotel after their flight lands. **Departure**: hotel to the airport before their flight leaves. **Round trip**: both.
- **Leg**: one car trip. A round trip has two legs (arrival and return); arrival and departure have one.
- **Guest**: anyone using the public form. Guests have no account (Handover §1: "guest submits transportation requests and uses scoped checkout links").
- **Quote**: the price Ka'Mello offers for a request, with the legs, a validity date and a note. The guest sees it through a private link.

## Scope

In scope:

- C22 Guest transport request (public, rate limited)
- A29 Transportation requests (list)
- A30 Request details (side panel over A29)
- A31 Create/edit quote, including sending by email or by copied link
- C23 Transport quote, read-only: details, Decline, and the expired and already-answered states (User, 9 Dec)
- Transportation in the admin sidebar
- The quote email (Handover §6 "Email, storage and jobs": "Templates: ... quote and confirmation")

Out of scope, with where each part goes:

- C23 "Accept and pay", quote acceptance and the linked booking (Handover §5 Quotes: "acceptance creates linked booking once"): Stage 4, with Didit and the gateway.
- A28 dashboard, A32 transport booking, A33 drivers, A34 assignment, A35 expenses and leg statuses: Stage 3 (Handover §7, 23 Dec–10 Jan: "transport legs/driver/expenses").
- A06 Notifications, which is how staff would hear about new requests (Escape PRD Module B: "Store request and notify admin"): its own stage. Until then staff check A29, which lists the newest requests first.
- Staging environment: blocked by the open "Hosting and domain" decision, not part of this spec. The roadmap's "Booking operations ... running end to end on staging" cannot be met until it is decided.

## Decisions

### Transfer types (User)

Arrival, Departure, Round trip. Handover C22 says "arrival/return"; the C22 design (client PDF p.25) shows "Arrival, Departure, Round trip". The Escape PRD's "private transport" (Module B, "Request intake") is left out.

### Request fields

Handover C22: "Public form: contact, arrival/return, flight, pickup/drop-off, dates, passengers, luggage, notes." Handover §5 Transport requests: "contact,flight,legs,pickup,dropoff,local date/time,timezone,passengers,luggage,notes".

| Field | Rule | Source |
|---|---|---|
| Full name | Required, 1–200 characters | C22 "contact" |
| Email | Required, valid address. The quote goes here | C22 "contact" |
| Phone or WhatsApp | Optional, up to 40 characters, hint "Include the country code" | C22 "contact"; design p.25 |
| Transfer type | Arrival, Departure or Round trip | see above |
| Arrival flight, date, landing time | Required for Arrival and Round trip | C22 "flight", "dates"; design p.25 |
| Departure flight, date, departure time | Required for Departure and Round trip | same |
| Pickup, drop-off | Required, 1–300 characters each. For a round trip the return leg reverses them | C22 "pickup/drop-off" |
| Passengers | Required, whole number 1–99 | C22 "passengers" |
| Bags | Optional, whole number 0–99 | C22 "luggage" |
| Notes | Optional, up to 2,000 characters | C22 "notes" |

- Flights are free text up to 100 characters, such as "CB 214 from Miami". Nothing is checked against an airline.
- Dates must be today or later in Nassau time. On a round trip the departure date must be on or after the arrival date; the same day is allowed.
- Times are stored as the local wall-clock time the guest typed, with the date and a time zone (Handover §5: "local date/time,timezone"). The time zone is always `America/Nassau`, the zone the app already uses (`web/src/lib/format.ts` line 2). Storing local time, not UTC, keeps "lands 14:10" correct even if Nassau's daylight saving rules change.
- The guest's "landing time" and "departure time" are flight times. Staff set the actual pickup times on the quote.

### Request reference

`TR-1001`, `TR-1002` and so on, from a database sequence, the same way bookings get `BK-1001` (`api/src/db/schema.ts` line 234). The guest sees it after sending (design p.25: "the guest gets a reference number"). The quote uses the same reference, since each request has at most one quote.

### Request status

Handover §4 "Transport": "Request → quoted → accepted/declined/expired → payment pending/confirmed → assigned → completed/cancelled."

Stage 2 stores `new`, `quoted` and `declined`. `accepted` and later values arrive with the stages that set them, following the 7 Dec decision that values arrive with their feature.

- **New**: just submitted, no quote sent.
- **Quoted**: a quote has been sent and not answered.
- **Declined**: staff declined the request (A30), or the guest declined the quote (C23).
- **Expired** is worked out when read, not stored: a quoted request whose quote's validity date has passed. A stored value would need a scheduled job to flip it, and scheduling arrives with the Stage 4 reminder job (roadmap, Stage 1 Infrastructure). The A29 status filter and C23 both use the same rule.

Saving a draft quote does not change the request status. Only sending makes it Quoted.

### Quote

Handover A31: "Arrival/return legs, client charge, validity, notes; save/send manually or email." Handover §5 Quotes: "requestId,chargeMinor,currency,expiresAt,legs".

- **One quote per request.** A unique key on `request_id` enforces it.
- **Legs**: one per direction the request asked for. Each leg has a date, pickup time, pickup place and drop-off place. They start filled in from the request (pickup time starts empty, because the guest gave a flight time). No vehicle field (User, 9 Dec).
- **Client charge**: one amount for the whole transfer (User, 9 Dec). Entered in dollars, stored as integer cents with the shared money helper (`web/src/lib/money.ts`). Range 1 cent to $100,000.00.
- **Currency**: USD only, as for bookings (Stage 1c spec, "Currency").
- **Valid until**: a date, today or later. The quote expires at the end of that day in Nassau time.
- **Note to guest**: optional, up to 2,000 characters. The guest sees it.
- A31 shows "What the guest sees" beside the form (design p.41), updated as staff type, and the line "Driver pay and expenses are never shown on quotes."

Quote statuses: `draft`, `sent`, `declined`.

- **Save draft**: stores the quote. The guest sees nothing.
- **Send**: two ways, matching Handover A31 "send manually or email" and Handover §6 "Manual WhatsApp sharing uses copied secure link only":
  - **Email**: queues the quote email through the existing pg-boss email queue (`api/src/email/queue.ts`).
  - **Copy link**: shows the link once in a dialog with a copy button, for staff to paste into WhatsApp.
  Both create a new link token and set the quote to Sent and the request to Quoted.
- **Editing a sent quote** puts it back to Draft and cancels its link, so the guest never sees a price that differs from the one in front of them. The request goes back to New, because the guest has no working link. Staff send the quote again to give the guest a new link. A31 warns before saving: "The guest's current link will stop working. Send the quote again after saving."
- A declined quote or request cannot be edited or sent.

### Quote link

Handover §5 "Auth": "Public token routes use scoped, expiring, revocable tokens stored hashed."

- 32 random bytes, stored as a SHA-256 hash, with the existing `newToken()` helper (`api/src/auth/tokens.ts`).
- The link is `/transfer/quote#token=…`, the token in the URL hash like the activation link (`web/src/routes/activate.tsx` line 22), so it never reaches server logs or `Referer` headers.
- It works until the quote expires. It stops working when the quote is edited or declined, or a new link is created.
- Because only the hash is stored, staff cannot see an old link again. "Copy link" on a sent quote creates a new one and cancels the old one; the dialog says so.

### Decline

- **Staff, from A30**: confirm dialog, then the request becomes Declined and any sent quote's link stops working. The design says the guest is emailed; no email is sent (decision 1 below).
- **Guest, from C23**: confirm, then the quote and request become Declined. Staff see it on A29.
- Both write an audit event. A declined request stays in the list; nothing is deleted.

### Rate limit

Handover §5 Transport requests: "rate limit". The public submit endpoint allows 5 requests per IP address per 15 minutes and answers 429 with the standard error shape after that. The C23 read and decline endpoints allow 30 per IP per 15 minutes, which also slows guessing of tokens (a guess is already hopeless at 256 bits; the limit stops pointless load).

The counter is kept in memory in the API process, the same way Better Auth already keeps its sign-in limits (`api/src/auth/auth.ts` lines 45–52, no storage set, so in memory). The ceiling is one API process: a restart resets the counts, and two processes would each allow 5. The IP comes from the first `X-Forwarded-For` entry when the API sits behind a proxy. Both points depend on the hosting decision and get rechecked there (decision 3 below).

### Audit events

Written in the same transaction as the change: quote sent (with method), quote edited after sending, request declined by staff, quote declined by guest. Guest actions have no actor user; the event says "guest". A new request is not audited: the request row itself records when it arrived.

## Data model

New tables, all with `id`, `created_at`, `updated_at`, `version` (Handover §6: "all mutable entities include id, created_at, updated_at, version"):

**`transport_requests`**
`reference` (unique, `TR-` sequence), `status` (`new`, `quoted`, `declined`), `transfer_type` (`arrival`, `departure`, `round_trip`), `guest_name`, `guest_email`, `guest_phone` (nullable), `arrival_flight`, `arrival_date`, `arrival_time` (all nullable, required together for arrival and round trip by a check constraint), `departure_flight`, `departure_date`, `departure_time` (same, for departure and round trip), `time_zone` (default `America/Nassau`), `pickup`, `dropoff`, `passengers`, `bags` (nullable), `notes` (nullable), `declined_at`, `declined_by` (nullable).

**`transport_quotes`** → request
`request_id` (unique), `status` (`draft`, `sent`, `declined`), `charge_minor` (bigint), `currency`, `valid_until` (date), `note_to_guest` (nullable), `token_hash` (nullable, unique), `sent_at`, `sent_method` (`email`, `link`, nullable), `declined_at` (nullable), `created_by`.

**`transport_legs`** → quote
`quote_id`, `direction` (`arrival`, `departure`), `service_date`, `pickup_time`, `pickup`, `dropoff`. Unique on (`quote_id`, `direction`). The API only accepts the directions the request's type asks for. Screens call the departure leg "Return" on a round trip. Handover §6 lists `transport_legs`; in Stage 3 the transport booking points at the accepted quote's legs and leg status and driver columns are added.

Indexes: requests by status, by arrival and departure date, by created date; legs by service date (Handover §6: "transport leg date/driver").

The "service date" shown and filtered on A29 is the arrival date, or the departure date for a departure-only request.

## API

Paths follow Handover §5 Transport requests and Quotes, under `/api/v1`. Staff routes need owner or admin, like every staff route.

| Method and path | Who | What |
|---|---|---|
| `POST /public/transport/requests` | Anyone, rate limited | Creates a request. Returns `{ data: { reference } }` and nothing else |
| `GET /transport/requests` | Staff | List: `q` (name, email, reference), `status` (`new`, `quoted`, `expired`, `declined`, or `open` = new and quoted not expired), `type`, `from`/`to` on service date, pagination. Newest first |
| `GET /transport/requests/{id}` | Staff | One request with its quote and legs, if any |
| `PATCH /transport/requests/{id}` | Staff | Decline only in Stage 2: `{ status: "declined", version }` |
| `POST /transport/quotes` | Staff | Creates the draft quote for a request |
| `PATCH /transport/quotes/{id}` | Staff | Edits a quote, with version check. A sent quote goes back to Draft |
| `POST /transport/quotes/{id}/send` | Staff | `{ method: "email" \| "link", version }`. Returns the link only for `link` |
| `GET /public/transport/quotes/{token}` | Token holder, rate limited | The client-safe quote: reference, guest name, type, legs, charge, currency, note, valid until, status (`sent`, `expired`, `declined`), and the agency reply address (`EMAIL_REPLY_TO`) |
| `POST /public/transport/quotes/{token}/decline` | Token holder, rate limited | Declines |

- Handover §5 also lists `GET /transport/quotes`. Nothing in Stage 2 lists quotes on their own (A29 lists requests), so it waits until a screen needs it.
- The public quote endpoint takes the token in the path, as Handover §5 names it. The web page reads it from the hash and puts it in the API request path. The API has no request logger (`api/src/app.ts`), so the app itself records no paths; a reverse proxy's access log would, which gets checked at the hosting decision.
- An unknown or cancelled token answers 404 "This link isn't valid", with no detail about why. An expired token answers 200 with status `expired` so C23 can show the right message (design p.26: "an expired quote says so and offers a new request").
- Every write rejects bad input with 422 and field errors and changes nothing (Handover screen acceptance: "invalid input is rejected without mutation"). Stale versions answer 409, as in Stage 1.

## Screens

All screens use the existing shadcn components, `Field`, `DatePicker`, `RadioChoices`, `Sheet`, `PageHeader`, `QueryStates` and `CopyButton`. Times use a plain `Input type="time"`; the shared date picker rule covers dates only.

### C22 Guest transport request, `/transfer`

Public page with the guest header (Ka'Mello brand, no sign-in), following design p.25: "Book an airport transfer", cards for "Your details", "Your trip", "Where and who", the note "No payment now. We email you a quote. You pay only if you accept it.", and "Send request". The design's office hours and phone line is left out until Ka'Mello supplies real details (decision 4 below).

- The trip card shows arrival fields, departure fields or both, by transfer type. Hidden fields are not sent.
- Labels follow the design: "Landing time" with hint "Nassau time"; "Departure time" with hint "We pick you up about 3 hours before".
- States: submitting (button reads "Sending…", disabled, so a double click sends once); field errors next to each field; 429 shows "Too many requests from this connection. Try again in 15 minutes."; network or server error keeps everything typed and offers "Try again".
- Success replaces the form with "Request sent", the reference, the email the quote goes to, and focus moves to that message.

### A29 Transportation requests, `/admin/transport`

Following design p.39 and the prototype table (`screens.js` lines 64–79).

- Columns: Request (name and reference), Type, Route (pickup → drop-off, ↔ for round trip), Service (date and time, flight underneath), Party ("4 pax · 6 bags"), Status, Received.
- Filters: search, Status (default Open), Type, service date from/to with the shared date picker. Pagination with the existing `Pager`.
- Header button "Copy public form link". Empty state (default Open filter, nothing waiting): "No open requests. New requests from the public form show up here. Share the form link so guests can ask for a transfer." with the copy button. Filtered-empty state offers "Clear filters".
- Loading skeleton rows, error with retry, as on the other lists.
- Clicking a row opens A30. The design's bulk Decline and Export are left out: Handover A29 says only "Guest inquiries, date/status filters, view and quote."

### A30 Request details, side panel

Following design p.40: a `Sheet` over A29, opened by `?request=<id>` in the URL, so a reload or a shared link reopens it.

- Sections: Guest (name, email, phone, received), Arrival (flight, date, landing time, pickup, drop-off), Return or Departure, Party (passengers, bags, notes). Notes keep line breaks and wrap long text.
- If a quote exists: its status, charge, valid until, and "Edit quote".
- Footer: "Decline" (confirm dialog) and "Create quote". Declined requests show a read-only panel with when and who.
- States: loading skeleton inside the panel; "This request didn't load" with retry; not found says "We couldn't find this request" with a Close button back to the list.

### A31 Create/edit quote, `/admin/transport/$requestId/quote`

Following design p.41 without the vehicle and per-leg charge.

- Back link to the request. Header "New quote" or "Edit quote", with reference, guest name and type.
- Form: one section per leg (Date, Pickup time, Pickup, Drop-off); Client charge (USD); Quote valid until; Send by (Email, Copy link); Note to guest.
- Right column: "What the guest sees" (legs with date and pickup time, total, valid until) and the driver pay note.
- Buttons: "Save draft" and "Send quote". Sending saves the form, then calls send. If the send step fails, the quote stays saved as a draft and the error says the guest has not received it. On email, a toast "Quote emailed to <name>"; on link, the copy dialog.
- States: field errors; 409 shows the existing conflict notice with reload; a sent quote shows the "link will stop working" warning before save; declined shows read-only with a notice.

### C23 Transport quote, `/transfer/quote#token=…`

Following design p.26, read-only for Stage 2.

- "Your transfer quote, TR-1001" for the guest. Card "Your transfer" (type, legs with date and pickup time, places, passengers and bags) and card "Price" (total in USD, valid until, note).
- "Decline" with confirm. Where "Accept and pay" will go, the page says: "To accept, email <reply address> with your reference, TR-…", with a `mailto:` link whose subject names the reference.
- States: loading skeleton; expired ("This quote has expired. It was valid until … Send a new request and we'll quote again." with a link to `/transfer`); declined ("You declined this quote."); invalid link ("This link isn't valid. It may have been replaced by a newer quote."); network error with retry.
- Never shows anything internal: the API shape has no costs, no staff names, no request notes beyond what the guest typed.

## Email

- **Quote email**: subject "Your Ka'Mello Escapes transfer quote, TR-1001"; legs, total, valid until, note, and the link. Uses the existing Brevo adapter and queue. A pg-boss retry re-runs the same job, so it never sends a second copy; sending again from A31 is a new email with a new link, on purpose.
- **Decline email**: none (decision 1 below).

## Tests

Each rule above gets a test that fails if the rule breaks:

- API: request validation per type (missing arrival fields, past dates, return before arrival, passenger limits); reference format; rate limit 429 on the sixth submit; staff-only access on every staff route (401 signed out, 403 for a client); decline with stale version 409; quote create and edit validation; one quote per request; edit-after-send cancels the old token; send by link returns a working token and email queues one job; the public quote shape has exactly the client-safe fields; expired derived from `valid_until` in Nassau time; invalid and cancelled tokens 404; guest decline; audit rows written.
- Web: C22 shows the right fields per type, keeps input after an error, shows the reference on success, sends once on double click; A29 filters and empty states; A30 opens from the URL; A31 preview follows the form, save and send flows, conflict notice; C23 states (sent, expired, declined, invalid).
- Browser walkthrough with agent-browser and impeccable screenshots at 1280 and 390px before handing over, as in Stage 1d.

## Decisions on the review questions

Approved by the user with the spec on 9 December 2026.

1. **No decline email.** The A30 design (p.40) says "decline (the guest is emailed)", but the Handover PRD's template list (§6 "Email, storage and jobs": "invite, reset, receipt, due/overdue reminder, quote and confirmation") has none, and Handover A30 says only "quote or decline". Staff contact the guest themselves if they want to.
2. **C23 tells the guest to accept by email.** It shows the `EMAIL_REPLY_TO` address (added 10 Dec 2026, because a quote sent by link has no email to reply to and `EMAIL_FROM` is a no-reply address). Every email also carries it as Reply-To. No phone number: the only one in the repo is the prototype's made-up `+1 242 555 0100` (`design/client-prototype/data.js` line 7).
3. **Rate limit counts stay in memory** and get rechecked at the hosting decision. If production runs more than one API process, they move to a Postgres table.
4. **No office hours or phone on C22, and no "or call us" in messages**, until Ka'Mello supplies real details. The prototype's hours and phone are placeholders.
5. **A29 keeps "Copy public form link"**, because it is the empty state's next step and adds no data or rules.
