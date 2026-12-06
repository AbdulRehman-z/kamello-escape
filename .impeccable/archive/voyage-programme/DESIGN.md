---
name: Ka'Mello Escapes client portal
description: Voyage Programme. Each trip opens as a black magazine cover; everything dated below it is one printed programme.
colors:
  ink: "#0E0D0B"
  on-ink: "#F3EDE1"
  on-ink-dim: "#A39A8A"
  gold: "#D4AA4F"
  gold-field: "#EDB43C"
  gold-field-ink: "#15120C"
  paper: "#F6F2EA"
  sheet: "#FBF9F4"
  text: "#0E0D0B"
  muted: "#665F53"
  ok: "#2D6A4D"
  warn: "#8A5A00"
  bad: "#B42318"
  info: "#2F5B8A"
typography:
  cover-numeral:
    fontFamily: "Gloock, Georgia, serif"
    fontSize: "clamp(112px, 22cqw, 184px)"
    fontWeight: 400
    lineHeight: 0.8
    letterSpacing: "-0.04em"
  display:
    fontFamily: "Gloock, Georgia, serif"
    fontSize: "clamp(32px, 5.4cqw, 52px)"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Gloock, Georgia, serif"
    fontSize: "clamp(30px, 4.6cqw, 44px)"
    fontWeight: 400
    lineHeight: 1.06
  title:
    fontFamily: "Gloock, Georgia, serif"
    fontSize: "22px"
    fontWeight: 400
    lineHeight: 1.2
  money-lead:
    fontFamily: "Gloock, Georgia, serif"
    fontSize: "clamp(40px, 7cqw, 56px)"
    fontWeight: 400
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontFeature: "lnum, tnum"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
rounded:
  sm: "2px"
spacing:
  row: "14px"
  gutter: "24px"
  section: "32px"
  column: "40px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.sm}"
    height: "46px"
    padding: "0 20px"
  button-on-band:
    backgroundColor: "{colors.gold}"
    textColor: "{colors.gold-field-ink}"
    rounded: "{rounded.sm}"
    height: "46px"
  button-on-gold-field:
    backgroundColor: "{colors.gold-field-ink}"
    textColor: "{colors.gold-field}"
    rounded: "{rounded.sm}"
    height: "46px"
  input:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.text}"
    rounded: "{rounded.sm}"
    height: "48px"
  title-band:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.on-ink}"
  next-band:
    backgroundColor: "{colors.gold-field}"
    textColor: "{colors.gold-field-ink}"
---

# Design system: Ka'Mello Escapes client portal

Scope: the traveller portal and guest pages in `design/client-prototype` (C01 to C24). The admin prototype has its own ops-console look and does not follow this file.

## Overview

Voyage Programme fuses two print objects a cruise traveller already knows. The top of each trip is a travel-magazine cover: black, with the days to sail set as a huge gold numeral. Underneath is the nightly programme slid under the cabin door: hanging dates down the left, one line per event, rules between rows. Payments and travel days share that programme, so "what do I owe and when" reads like the rest of the trip.

It is a working app, phone first. The world lends type, palette and one signature device (the gold next band). Navigation, forms and controls stay standard.

## Colors

- Ink `#0E0D0B` carries the cover, every title band, the top bar and the phone tab bar. It is the frame of the page.
- Gold `#D4AA4F` is for type and lines on ink: the cover numeral, the active nav item, filled checkout steps, progress fills, the primary button on a title band.
- Gold field `#EDB43C` is a surface used once per screen at most: the next payment band. Type on it is gold-field ink `#15120C`, secondary text `#4A3C17`.
- Paper `#F6F2EA` is the page ground (the PRD's ivory base). Sheet `#FBF9F4` sits only inside inputs.
- Muted `#665F53` is secondary text on paper (5.6:1). On ink, secondary text is `#A39A8A`.
- Status colours (ok, warn, bad, info) appear only as small typographic status marks and notes, never as fills behind content.

The page is light by default. A `data-theme="dark"` root switches the paper tokens to their dark values; the cover and bands stay ink in both.

## Typography

Two families. Gloock (display serif) sets every title, date and money figure. Geist sets everything else.

- Cover numeral: 112 to 184px, gold, home screen only.
- Display (cover trip title) and headline (title bands) scale with the container.
- Title: 22px, used for section heads and programme dates (20px on phone, 24 to 30px inside the next band).
- Money lead: 40 to 56px, the amount on the next band and the big totals.
- Body 15px, labels 13px semibold.
- All money and dates use tabular, lining numerals.

## Layout

- Layout follows the `.stage` container (container queries), so the review bar's Phone switch shows the real phone layout. Breakpoints: 900px (single column) and 720px (phone: tab bar, stacked forms).
- Content column is 1080px wide (760px for checkout and guest flows), 24px gutter (20px on phone).
- Cover and title bands run full bleed using `.bleed`, which reaches the stage edges with container units.
- Programme rows: an 88px date column (76px on phone), the event, then an amount or status right-aligned.
- Home on phone: the next payment band must sit inside the first viewport. Paid rows fold into one "Paid" summary row there; the full list lives on Plan details.

## Elevation & Depth

Flat. Depth comes from the ink and paper contrast, not shadows. The only shadows are the phone review frame and the document preview sheet.

## Shapes

- 2px corners on buttons, inputs and notes. No rounded cards.
- A 3px double rule opens every section. 1px hairlines separate rows.
- Status marks are 7px squares, not dots.
- Avatars and the logo mark are circles.

## Components

- **Cover** (`.cover`): home only. Days-to-sail numeral, trip title, ship and dates, a Trip details link.
- **Title band** (`head()` in screens.js): every other screen. Back link, Gloock headline, short line, actions on the right (full width on phone). Checkout puts its step bar on a thin band above it.
- **Programme** (`.prog`, `pRow()`, `planRows()`, `itineraryRows()`): hanging date, event, amount or status. Past rows go muted. The next payment becomes `li.next`: gold field, money lead, ink Pay button, with a clip-path sweep as it enters (off under reduced motion).
- **Section** (`card()` in ui.js): double rule, Gloock title, optional link on the right. No box around it.
- **Trip cover** (`.tcover`): an ink tile per upcoming trip with the days-to-go numeral; past trips drop to a plain ruled entry.
- **Choice rows**: radio list with the amount in Gloock; the checked title gets a gold underline.
- **Buttons**: ink primary, outline secondary, ghost. 46px tall, 36px small.

## Do's and Don'ts

- Do keep one gold field per screen. If two things look urgent, only the soonest gets the band.
- Do set every date and amount in Gloock with tabular numerals.
- Do open sections with the double rule instead of drawing boxes.
- Don't put gold type on paper; gold is for ink grounds. On paper use ink, or the darker `#7E6020` for the gold status mark.
- Don't fade rows with opacity. Use the muted colour so small text keeps 4.5:1.
- Don't add icons as decoration. Icons appear only inside controls and notes.
- Don't show supplier cost, commission, driver payable or profit on any screen. Client screens use client-safe data only.
