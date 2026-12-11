# Technical design — Gathering MVP

Status: proposed implementation design under approved PRD v1.1 stack. See DECISIONS.md; not validated by POC.

## Architecture
```mermaid
flowchart LR
  U[LINE or external browser] --> SPA[React SPA / Worker static assets]
  SPA -->|same origin JSON| API[Hono Worker API]
  API --> AUTH[Session and event authorization]
  API --> DOMAIN[Event / RSVP / Menu / Payment domain]
  AUTH --> LINE[LINE token verification]
  AUTH --> D1[(D1 SQLite)]
  DOMAIN --> REPO[Drizzle + prepared SQL repository]
  REPO --> D1
```
One Worker per environment. SPA fallback for non-API deep links; `/api/*` always handled by Worker. No SSR, webhooks, background jobs, realtime sockets or external DB in MVP. Prefer pure domain functions; no runtime Node-only APIs without checking Worker compatibility. Cloudflare Vite plugin or compatible Vite/Wrangler build flow to be pinned in F01.

## Module boundaries
| Module | Responsibility |
|---|---|
| client/app | Router, session bootstrap, Thai layout, global error states |
| client/features/auth | LIFF adapter, login/resume, logout |
| client/features/events | Home, create/edit/preview/share/duplicate, lifecycle |
| client/features/responses | RSVP form, guest/food controls, own response and payment |
| client/features/dashboard | Participants/food/payment summaries and copy |
| server/http | Hono routes, validation, error mapper, request ID, no-store |
| server/auth | LINE verifier, session store, CSRF, access grants |
| server/domain | Pure policy, lifecycle, pricing, payment reset, input invariants |
| server/repositories | D1 access, indexed reads, atomic mutation builder |
| shared | Enums, DTO schemas, date/money helpers with no secrets |

Dependency direction: UI → typed API client → route → authorization/domain → repository. Route never relies on UI guards. Keep D1 bindings in server only. Proposed supporting libraries: React Router, Zod, Vitest, Playwright; select and pin compatible versions during foundation.

## Core flows
### Login and event access
Initialize LIFF at stable HTTPS endpoint; preserve safe relative return path. Send ID token to server only; verify against configured LINE channel and expiry. Upsert profile based on verified subject; issue session. Resolve share link for authenticated user, record access grant, redirect to canonical event route (token excluded from later API URLs). No membership inference. See SECURITY.md.

### Create and publish
Create DRAFT with the owner from the authenticated subject. Saving a draft requires a title, date, and time under Q-01. An existing undated draft can be opened and needs its date and time set on save. Draft edits check ownership, DRAFT status, and the expected revision in the write. Publishing has its own validation, including datetime and restaurant/active menu when food is enabled. Generate cryptographic token, publish atomically. Do not auto-RSVP organizer. Share URL based on configured LIFF ID and encoded event path, test actual LIFF path handling. Copy fallback when picker unavailable.

### Duplicate
Owner only. Read original snapshot; copy event settings and menus with new IDs; new DRAFT, no token, no event datetime/deadline, no response or payment data. Source ID set. Batch insert with guard on source revision for consistent snapshot. Reject rather than partially duplicate if resource limits exceeded.

### Submit response
Validate enum, integers, active menu and notes. Non-GOING canonical guest count 0 and no active contribution; proposed clear orders on transition away from GOING (owner approval, PRD only specifies exclusion). Compute old/new payment signatures and candidate reset. Preview reset when needed, require confirmation with current revisions. Atomic batch validates ownership/access, effective status/deadline, capacity excluding current user's old count, menu membership and revision; upsert single response, reconcile orders, reset payment if needed, bump revision. Return fresh own response; refetch dashboard. Conflict → 409, keep user's edits visible but require review of fresh values.

### Price change and payment reset
Organizer preview calculates impacted paid accounts from a consistent snapshot; display count. Apply only when confirmed against same event revision. Recalculate signature for each affected response and update price plus all resets in one atomic batch. No partial fan-out. Use set-based SQL where possible. Other menu mutations must preserve historical order identity. All price and order changes that affect payment obligation bump payment revision even if already UNPAID. Mark paid/unpaid with observed revision; stale request rejected. See DATABASE.md.

## Payment signature (PRD §9)
Use exact integer satang known subtotal, sorted `(menuId, quantity)` pairs for selected unknown-price items and GOING status. Reset when known total changes, unknown items/quantities or price completeness change, or GOING transitions to MAYBE/NOT_GOING. Equal complete totals, notes-only edits, and guest-only edits do not reset. Proposed conservative interpretation: also reset when known subtotal changes despite other unknowns; when an ordered item changes between null/numeric, reset even if subtotal remains same. Do not infer actual receipt, amount paid, or refund. Compare before/after in same revision; if signature changes, increment payment_revision for stale-update protection, whether paid or unpaid.

## Lifecycle
Effective CLOSED when stored PUBLISHED and now >= deadline; server UTC time, equality is closed. All reads and writes use same policy. Reopen requires cleared/future deadline and explicit action; editing expired deadline must not silently reopen (proposed persist CLOSED on relevant organizer mutation). CLOSED limited fields; menu/price changes require reopen. Terminal states immutable except duplicate/read. Completion warns on unpaid GOING accounts, no mandatory full payment.

## Read model and freshness
Use indexes and bounded pagination for user lists/details; summary totals computed on server across ALL qualifying rows (never paginated sample). Avoid N+1. Dashboard built from one consistent SQL statement or read batch with tested snapshot behavior. Count accounts and guests separately. Exclude non-GOING from food and payment totals; hide payment section if disabled. For unknown price, known subtotal may be null if no known items, 0 if known free items; show completeness separately. Privacy-filter notes per viewer, not merely hide in UI. `Cache-Control: private, no-store`; re-fetch on entry, refresh and successful mutation. No read replication initially. Do not expose internal line_user_id.

## Reliability and performance
PRD goals: event page <=3 s typical network, response backend <=2 s under agreed load; actual workload pending. Track latency, error rates, D1 rows and CPU; use EXPLAIN QUERY PLAN. Retry safe reads; mutation retry only with clear semantics and fresh revision. Never report success until persisted. Use request ID for correlation, no PII in logs. POC before release on actual D1 Worker, not SQLite-only mocks.
