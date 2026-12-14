# Decisions and open questions

Source: PRD v1.1. Approved product decisions are not to be overwritten by agent preference. Proposed technical defaults can be reviewed at the relevant phase; unresolved product behavior needs owner confirmation before implementation. No actual approval beyond PRD/Option B is asserted.

## Selected / baseline
| ID | Decision | Basis |
|---|---|---|
| D-01 | Cloudflare Native Option B: React/Vite, Hono, Workers Static Assets, D1, Drizzle, Wrangler | Explicit user choice / PRD §17 |
| D-02 | Every authenticated user can create; event-level owner/participant | PRD §4.3,8.3 |
| D-03 | LINE authentication, shared link/dashboard, one response/account/event | PRD §§4,8,12 |
| D-04 | Self-reported paid/unpaid, no gateway, slips or organizer confirmation; reset rules | PRD §9 |
| D-05 | Exact satang physical representation, null != zero; atomic D1 writes | PRD §14.7,17.6 |
| D-06 | One full-stack Worker per environment, isolated dev/staging/prod, no extra infra in MVP | PRD §17.3–4 |
| D-07 | MVP scope and post-MVP exclusions | PRD §5,24 |

## Proposed implementation defaults — verify before related task
| ID | Proposal | Approval / validation needed |
|---|---|---|
| P-01 | npm, strict TS, React Router, Zod, Vitest, Playwright; folder layout and scripts | Phase 0 compatibility and dependency review |
| P-02 | D1 CHECK guard table, event revision, payment revision, set-based price update | Local + remote D1 POC; fail closed if not atomic |
| P-03 | Hashed opaque session + CSRF, 7-day expiry; technical session table | Auth UX/security review |
| P-04 | Persistent event_access grant after authenticated token resolution; explicit POST to mutate access | Confirm access duration, terminal link behavior, link forwarding, draft cancellation |
| P-05 | Decimal baht strings in API, UTC ISO date transport, integer satang storage | API contract review; Thai date display choice |
| P-06 | Nonmutating preview endpoints and revision-bound confirmation | API/UI review; stale conflict tests |
| P-07 | Stable resource names, develop/main, Workers Paid prod, APAC hint, workers.dev or custom domain | Actual cloud resources, budget, data location and release approval |
| P-08 | Proposed UI routes, basic green accent and mobile layout | Product/design review |
| P-09 | Reject lowering maxParticipants below current GOING sum; no auto-removal | Product owner review |

## Open product / implementation questions
| ID | Question | Safe interim handling |
|---|---|---|
| Q-01 | Draft date: PRD §8.3 requires date/time, duplicate has none and §14 requires before publish. Can incomplete drafts save? | Propose title required and date/restaurant required at publish; confirm before O01. |
| Q-02 | When GOING becomes MAYBE/NOT_GOING, retain inactive orders or clear them? PRD only says exclude and reset. | Propose clear own active orders with warning; confirm before R01; do not silently delete. |
| Q-03 | Existing inactive menu quantity: can user reduce/remove but not increase? | Preserve stored order; propose reduce/remove allowed, increase forbidden; confirm before R02. |
| Q-04 | If organizer disables/re-enables food or payment after responses, how to handle preserved orders, totals and reset? | Confirmed for R02 food history and P02 payment tracking. See the dated decisions below. |
| Q-05 | Which general fields are editable CLOSED? Does expired deadline edit reopen implicitly? | Propose title/description/date/time/location/restaurant contact/deadline only, no menu/price or settings affecting responses; explicit reopen required. Confirm before O05. |
| Q-06 | Numeric/text limits, max event size, page sizes, load profile and rate limits? | Bound safely; derive from POC/usage and confirm no hidden product restriction before release. |
| Q-07 | What counts as payment-eligible GOING response, behavior for no food orders and payment flag changes? | Confirmed for P02. Payment reporting requires a saved GOING response with a saved food order and enabled tracking. |
| Q-08 | Repeat link access and canceled published event access for newly forwarded link? | Preserve prior grants; propose valid published token still displays read-only cancellation. Confirm before A03. |
| Q-09 | Privacy notice, retention/deletion, data location and operational owner? | No public release until approved. |
| Q-10 | RPO/RTO, alert thresholds, backup/export and maintenance mechanism? | Define and rehearse before release; no guarantee in docs. |
| Q-11 | Deployment credentials, LINE channels, domains, exact plan and budget? | Local only until owner provides access/approval. |
| Q-12 | If price changes while user already unpaid, whether to show reset notice on next visit? | Track revision regardless; propose notice for actually reset paid responses only. |

Record decisions as append-only dated entries with rationale, evidence, owner approval and affected files; update PRD only on explicit approval of product requirement change. Technical docs are not evidence of POC success.

### 2026-12-09 — Q-01 Draft save requirements

The requester confirmed that O01 organizer draft saves require a title, date, and time. The decision applies to the draft form and its API validation. O04 creates duplicate drafts with the date and time cleared so the organizer supplies new values on save. O03 checks its publishing requirements when the organizer publishes. [O01 acceptance criteria](../../docs/tickets/o01-create-and-edit-event-drafts.md#acceptance-criteria)

## 2026-12-09 · P-03 session contract

The independent reviewer approved the seven-day absolute expiry, HTTPS cookie policy, atomic session rotation, per-session CSRF derivation, and explicit Gathering sign-in after session loss. These choices support reload and logout across LINE and external browser sessions. See the [approved A02 plan and review](../../docs/implementation-plan/a02-secure-authenticated-sessions.md) and [security contract](SECURITY.md).

The requester confirmed retaining the official LINE SDK's credential cache on 2026-12-09. Gathering uses the provider token for verification, keeps its own session token in the HttpOnly cookie, and stores only credential hashes in D1. Gathering logout revokes the Gathering session. A user can still have an active LINE login managed by the SDK.

## 2026-12-09 · Forwarded cancelled invitations

The requester confirmed that a newly forwarded valid invitation to a previously published cancelled event opens the read-only cancellation view. Existing access is retained. Published, active invitations remain forwardable. Drafts and cancelled events that were never published remain ineligible for invitation access. A03 tests these cases before enabling the path.


### 2026-12-14 — Q-05 Limited edits and explicit reopening

The requester approved the CLOSED edit allowlist for O05. The owner may edit the event title, description, date and time, location name and URL, restaurant contact, and response deadline. Menu, price, and response-affecting settings remain locked.

A limited edit that changes or clears the deadline leaves the event CLOSED. If it was effectively CLOSED through an expired PUBLISHED deadline, the edit also persists CLOSED in the same write. Only the explicit Reopen action restores PUBLISHED, with a cleared deadline or a deadline strictly in the future at write time. [O05 plan and approval](../../docs/implementation-plan/o05-enforce-event-lifecycle.md)

### 2026-12-14 — Q-02 Confirm before clearing own food orders
The requester approved warning the participant and asking for confirmation before clearing their own food orders when they change from GOING to MAYBE or NOT_GOING. Confirmation applies to the response version shown for review. The RSVP and order removal commit together, so cancelling or failing to save preserves both. Changes that require a payment reset remain gated until P01. [R01 plan and approval](../../docs/implementation-plan/r01-submit-rsvp-with-capacity-guards.md)

### 2026-12-14 — Q-03, Q-04 and P-05 food orders

R02 preserves orders for unavailable menu items and allows participants to reduce or remove those quantities. When food ordering is disabled, the food view is hidden and saved orders are available again when it is enabled. Food amounts use integer satang for storage and calculation and decimal baht strings in the API. [R02 plan](../../docs/implementation-plan/r02-order-food-with-exact-totals.md)

### 2026-12-14 — Q-04 and Q-07 payment reporting

P02 requires a saved GOING response with at least one saved food order and enabled payment tracking. Orders with unknown or zero prices qualify. Disabled tracking hides the status and controls, blocks payment reports, and preserves the saved history. Re-enabling tracking restores eligible saved status subject to P01 obligation resets. O05 governs organizer permissions on published events. [P02 plan and approval](../../docs/implementation-plan/p02-report-own-payment-status.md)
