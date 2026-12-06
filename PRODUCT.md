# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Owner (privileged admin).** Runs Ka'Mello Escapes, a small travel agency in Nassau, The Bahamas. Opens the admin dashboard once or twice a day, mostly in the morning, to see how the money is doing, what is at risk, and what needs her decision. This is the primary user of the dashboard.
- **Admins (staff agents).** One to three people who create clients and bookings, chase payments, quote and assign transport, and upload documents.
- **Clients.** Use a separate secure portal to see their own bookings and documents and pay installments. They never see the admin console.

## Product Purpose

One system for running the agency: clients, bookings, suppliers, commission, transport, payment plans and identity checks, sharing one PostgreSQL database with the client portal. Success means the owner knows each morning what was collected, what is owed, what is late, and what to act on, without opening a spreadsheet.

## Positioning

A small agency's own ledger, built around installment payment plans for travel. Clients pay trips off over time through a verified gateway, with identity verification before the first payment. Commission (gross, host agency share, net) and transport profit are tracked next to client money.

## Operating Context

- Time zone America/Nassau. Currency USD (BSD trades 1:1).
- Payments run through one hosted gateway (Scotiabank eCom+ preferred, Powertranz as the alternative); a payment counts only after a verified webhook or server-side status check.
- Didit verifies government ID, selfie and liveness before a payer's first payment.
- Email by Brevo; documents in private Cloudflare R2 storage with signed downloads.
- Staff share invitation and payment links over email and WhatsApp.

## Capabilities and Constraints

- Phase 1 scope: 52 admin screens (A01–A52) and 24 client and guest screens (C01–C24), as listed in `KaMello_Phase1_Developer_Handover_PRD.docx`, which wins over the other PRD when they disagree.
- Money is stored as integer minor units with an ISO currency code.
- Clients never see supplier costs, commission, driver payable or profit.
- No public sign-up; staff create clients and send single-use invitations.
- Card numbers, CVV, card images and raw ID documents are never stored.
- Financial records and audit events are never hard deleted.
- Phase 2 features need written approval.

## Brand Commitments

- Name: Ka'Mello Escapes. Tagline on the logo: "Curated journeys. Elevated experiences."
- Logo: gold KE monogram with an aeroplane on black (`kamello-logo.jpeg`). The PRD asks for the gold KE artwork on an ivory base.
- Colours must stay within the logo's black and gold family.

## Evidence on Hand

- Logo file `kamello-logo.jpeg` in the repo root.
- No real client, booking or payment data. All prototype data is sample data and must be labelled as such.
- No testimonials, metrics or customer claims exist; do not invent them.

## Product Principles

1. Money truth first: every figure on screen comes from verified records and adds up across screens.
2. Point to the next action: every warning links to the screen where it is resolved.
3. Protect what clients must not see: internal figures are marked internal and never leak into client-facing shapes.
4. Calm under pressure: overdue and risk items stand out without turning the whole screen into an alarm.

## Accessibility & Inclusion

WCAG AA contrast minimum, visible focus states, full keyboard navigation and labelled inputs, per AGENTS.md.
