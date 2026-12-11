# AGENTS.md

These rules apply to all work in this repository: code, UI, tests, docs and reviews. They are mandatory, not suggestions.

## Project

Ka'Mello Escape Phase 1: a travel agency admin system and secure client portal sharing one PostgreSQL database. The specs are the two PRD files in the repo root. `KaMello_Phase1_Developer_Handover_PRD.docx` is the primary reference. If the two PRDs disagree, the Handover PRD wins.

The build stages, their screens and their status are tracked in `docs/ROADMAP.md`. Update a stage's checkboxes and status as work finishes.

Stack:

- Frontend: Vite, React, TypeScript, TanStack Router, TanStack Query, shadcn/ui
- Backend: Bun, Hono, TypeScript, Drizzle ORM, PostgreSQL, Better Auth
- Jobs: pg-boss (runs inside the same PostgreSQL database)
- Storage: Cloudflare R2 (private buckets, signed downloads)
- Email: Brevo (transactional)

Do not add a dependency when the platform or an existing dependency already does the job.

## Chat replies

- Answer in one short message: the answer first, then only the proof and result the reader needs to trust it.
- Cut anything that doesn't change what the reader knows or does next, such as narration of steps, reasons for what you didn't do, and restating the answer.
- Short must stay complete and readable. Keep every fact the answer depends on, and give full detail when the user asks for it.

## Code quality

- No generic AI slop. Every line must exist for a reason.
- No placeholder logic, no `TODO: implement`, no fake return values, no lazy mocks standing in for real behavior. If something cannot be built yet, say so plainly and stop instead of faking it.
- No unrequested features, abstractions, config options or "future-proofing".
- Choose the simplest approach that solves the problem without lowering quality. Do not over-engineer.
- Write code a junior developer with one year of experience can read and understand without help. Clear names beat clever code. Short functions beat long ones. Comments explain why, not what.
- Deliver complete work: type-safe, maintainable, and matching the conventions already in the codebase. Read nearby code before writing new code.

## Plans and self-review

This is critical. Plans and code must arrive already reviewed. The user should never be the one who finds a flaw you could have caught yourself.

Before presenting any plan or code, do a separate review pass, after writing and apart from it. Read it as a strict senior reviewer would, looking for anything you would reject in someone else's work. Fix everything you find before you show it. At minimum, check:

- Structure: every piece of code lives where the code that needs it can reach it, each file and folder has one clear job, and dependencies run one way.
- Correctness: types, names and signatures match what is true at runtime and stay consistent everywhere they appear.
- Proof: every behavior or rule the work claims is covered by a test that would fail if it broke.
- Order: each step depends only on what earlier steps have already created.
- Finish: the work contains only its final form, with no leftover drafts, corrections or hedges.

Report only what needs the user's decision or cannot be verified without running code, and say how and when it will be verified. Say plainly what is fixed on paper and what is proven by passing checks.

## TypeScript

- Always use `type`. Never use `interface`, except where TypeScript requires one to extend a library's types (module augmentation, such as TanStack Router's `Register`). Mark each such place with a comment and a lint-ignore that say why.
- No complex type gymnastics: no deeply nested conditional types, no clever mapped-type tricks, no type-level programming. If a type is hard to read, simplify the code it describes.
- No `any`. Use `unknown` and narrow it when the type is truly unknown.
- Validate all external input (requests, webhooks, env vars) at the boundary and derive types from the validation schema.

## UI and UX

Build UI that looks designed by a senior product designer:

- Clear visual hierarchy. The most important thing on a screen is obvious at a glance.
- Generous spacing. Let content breathe.
- Crisp, readable typography with a small, consistent type scale.
- Accessible contrast (WCAG AA minimum), visible focus states, full keyboard navigation, labeled inputs.
- Banned: gaudy gradients, heavy drop shadows, decorative clutter, random colors, icons used as decoration.
- Use shadcn/ui components and the project's design tokens. Do not invent one-off styles.

Design every flow end to end. Every screen and component that loads or changes data must handle:

- Loading: skeletons or non-blocking indicators. Never a blank screen, never a full-page spinner that hides existing content.
- Empty: explain what is missing and what the user can do next.
- Error: say what went wrong in plain words and give a clear action (retry, fix the field, go back).
- Permission denied: show a clear message without leaking protected data.
- Edge cases: slow networks, double submits, invalid input, missing or partial data, expired sessions, long text, large numbers.

No happy-path-only dead ends. A user must always know where they are and what to do next.

## Project rules that must never be broken

- Money is stored as integer minor units plus an ISO currency code. Never use floating point for money.
- A payment is successful only after a verified gateway webhook or server-to-server status check. A browser redirect is never proof of payment.
- Clients must never see supplier costs, commission, driver payable or profit. Client-facing endpoints return dedicated client-safe shapes.
- Every endpoint checks the user's role and that the user owns the record. `/me` routes take the client identity from the session, never from the request.
- Never store card numbers, CVV, card images or raw identity documents.
- Never put secrets in source code, logs or API responses.
- Financial records and audit events are never hard deleted through the app.
- Do not build Phase 2 features (see the PRDs) without written approval.

## Skills to load every session

At the start of every session, before any other work, invoke these skills with the Skill tool and keep them active for the whole session:

- `caveman` with `args: "ultra"`. Chat replies only. Code, comments, docs, commits and memory files stay in normal prose.
- `unslop`. Applies to all writing, including chat, docs, comments and UI copy.
- `ponytail`. Applies to all coding work. It never overrides AGENTS.md. The simplest solution must still be complete, type-safe and handle every UI state.

## Agent Browser Walkthrough 

Always use "vercel-agent-browser" for browser walkthroughs.
