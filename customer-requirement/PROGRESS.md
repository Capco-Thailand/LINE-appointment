# Project progress and handoff

Initialized 2026-12-08 from PRD v1.1. The task log records verified implementation and deployment results.

| Phase | Status | Evidence / blockers |
|---|---|---|
| Documentation | Ready for review | PRD preserved; supporting technical documents are proposed defaults |
| P0 | Verified | Foundation tickets F01–F05 merged into main |
| P1–P4 | In progress | A01 LINE sign-in and A02 sessions are on main and deployed to staging. A03 event access is merged into main |
| P5 | In progress | D01 Cloudflare staging is live. LINE console setup and real-device verification are pending |

## Current open items
See docs/DECISIONS.md for pending choices: access grant/session details, mutation guard POC, configuration edge cases, limits, privacy/retention, RPO/RTO and actual domains. No real credentials belong in these files.

## Log template (append per task)
### YYYY-MM-DD — task ID / summary
- Status: not started / in progress / blocked / verified
- PRD/AC references:
- Changes and files:
- Tests actually run (command, result, evidence):
- Tests not run and reason:
- Decisions / deviations (approval reference if applicable):
- Risks / blockers:
- Next recommended task:

### 2026-12-09 — D01 staging deployment

- Applied three migrations to the dedicated APAC staging D1 database and confirmed none remain pending.
- Deployed `gathering-staging` version `f5e58e4a-f7c7-4af0-8434-be937c69cae2`. Verified the staging binding, disabled preview URLs, HTTPS shell, event deep link and API responses.
- The LINE Developers Console endpoint and scopes still need confirmation. Real-device sign-in is tracked in D02. [D01 verification](../docs/implementation-plan/d01-deploy-isolated-staging.md#verification)

### 2026-12-09 — A02 sessions and logout

- Verified seven-day opaque sessions, reload, expiry, CSRF validation, logout, and rejection of revoked cookies. A populated disposable D1 database upgraded to migration `0003_authenticated_sessions.sql` and retained its existing user.
- The 28 Node tests, lint, typecheck, build, and 20 Chromium scenarios passed. The browser run covered the Thai expiry screen at 320 px, recovered logout after another tab rotated the session, and preserved the event link during sign-in. [A02 verification](../docs/implementation-plan/a02-secure-authenticated-sessions.md#verification)
- A02 was merged and deployed to staging. Real LINE device verification remains in D02. [Staging deployment](https://github.com/Capco-Thailand/LINE-appointment/issues/18)

### 2026-12-09 — A03 event access

- Implemented event-scoped invitation grants, a read-only invitation resolver, and canonical event authorization. Previously published cancelled events open in their read-only state.
- Disposable D1 and controlled LINE Chromium tests cover owner and grantee access, generic 404s, draft privacy, invitation resolution without an RSVP, and token removal from the browser URL. [A03 verification](../docs/implementation-plan/a03-enforce-event-access.md#verification)
- A03 merged into main. Staging is on A02.

### 2026-12-09 — A04 My Events

- Implemented the signed-in Thai Created, Joined and Past views, with an authenticated create entry and canonical event links.
- The private, paged collection reuses A03 access rules and returns attendance totals and the viewer's own RSVP and relevant payment state.
- Review follow-up added a return link to the originating Home view and verified keyboard focus through Load More and Retry. Disposable D1 query plans showed indexed Created lookup and event scans for Joined and Past.
- Local lint, typecheck, production build, 33 Node tests and 31 Chromium scenarios passed. The browser report includes 1280 and 320 px app and prototype captures. [A04 verification](../docs/implementation-plan/a04-show-my-events-home.md#local-verification--2026-12-09)

### 2026-12-11 — O01 create and edit event drafts

- Implemented the Thai draft form and owner-only editing from My Events. The API uses the session account as organizer and checks DRAFT status and the expected revision in the update.
- Draft saves require a title, date and time under Q-01. The form uses Bangkok time, preserves input on field errors, and supports reviewing local edits against the latest saved version after a conflict.
- Disposable D1 and Chromium evidence covers draft defaults, session ownership, validation, retries, and concurrent edits. The two-minute event creation target still needs timed sessions with real users. [O01 verification](../docs/implementation-plan/o01-create-and-edit-event-drafts.md#verification)

### 2026-12-11 — O02 restaurant and event menus

- Added the Thai organizer page for event restaurant details and menu management. Blank prices stay unknown and free items show ฿0.00. Menu edits use event revisions and preserve orders when an item is disabled.
- Verified ownership, cross-event rejection, effective deadlines, exact satang values, atomic rollback, and browser access with disposable D1 and Chromium. P01 still owns published price changes that affect payments. [O02 verification](../docs/implementation-plan/o02-manage-restaurant-and-menu.md#verification)

### 2026-12-11 — O03 preview, publish and share

- Added the organizer preview and a publication write that checks draft fields, ownership, session and revision before issuing one stable invitation. Existing A03 access rules still govern shared event links.
- Verified private preview, atomic publication, validation and authorization failures, concurrent requests, collision recovery, and controlled LINE and clipboard flows with D1 and Chromium. Live LINE devices and recipient RSVP remain D02 and R01. [O03 verification](../docs/implementation-plan/o03-publish-and-share-events.md#verification)

### 2026-12-14 — O04 independent event drafts

- Added owner-only event duplication across all lifecycle states. The atomic copy preserves allowed event details, settings and menu values, and starts with a new identity and empty schedule, invitation and participant history.
- Verified protected source access, rollback on partial failures, idempotent recovery, independent edits, and distinct publication links through disposable D1 and controlled LINE Chromium scenarios. [O04 verification](../docs/implementation-plan/o04-duplicate-owned-events.md#verification)

### 2026-12-14 — O05 event lifecycle and deadlines

- Added owner controls for closing, reopening, completing and cancelling. D1 checks effective deadlines, ownership, revision and the current session at the write boundary. Q-05 limits edits after closure and reserves reopening for an explicit action.
- Verified the production close route against a guarded synthetic RSVP and food-order transaction, along with terminal permissions and the Thai management UI. R01/R02 still own participant HTTP coverage, and P02/P04 own payment and history UX. [O05 verification](../docs/implementation-plan/o05-enforce-event-lifecycle.md#verification)

### 2026-12-14 — R01 RSVP and capacity
- Added the Thai RSVP form and private own-response API. A guarded D1 transaction applies the current session, event access, deadline, headcount limits and own-response version before saving.
- Added confirmation for clearing the participant's own orders when they stop attending. P01 owns payment-affecting changes, and P03 owns the Dashboard presentation of totals.
- Tested concurrent saves, last-seat contention, rollback, O05 closure and reopen, and the form against disposable D1 and Chromium. AC-045 still needs remote D1 race evidence. [R01 verification](../docs/implementation-plan/r01-submit-rsvp-with-capacity-guards.md#verification)

### 2026-12-14 — R02 food selections and exact totals

- Added private food editing and read-only order history to the Thai RSVP form. D1 rechecks menu and order data in the same guarded write as the RSVP. The API calculates exact, partial and unknown amounts from integer satang.
- Verified own-note access, unavailable-item recovery, disabled-feature preservation, concurrent menu changes and rollback with disposable D1 and Chromium. P01 retains the payment reset work. [R02 verification](../docs/implementation-plan/r02-order-food-with-exact-totals.md#verification)

### 2026-12-14 — R03 atomic response edits and refresh

- Equivalent stale retries without a confirmation token return the persisted own response and current RSVP counts without advancing either revision. Concurrent edits with different selections still conflict. [Own RSVP API](docs/API.md#own-rsvp)
- A confirmed save reconciles against a newer event with a fresh own-response read. If that read fails, the participant can retry the refresh separately. After a genuine conflict, refresh keeps the draft edits and applies the latest values to untouched fields.
- The focused disposable D1 and Chromium checks cover duplicate and conflicting edits, identity and access, rollback, recovery, current counts and read-only history. [R03 verification](../docs/implementation-plan/r03-save-and-refresh-own-response.md#verification) · [Issue #33](https://github.com/Capco-Thailand/LINE-appointment/issues/33)

### 2026-12-14 — P01 payment obligation reset

- Participants review their revised obligation before confirming a payment-affecting RSVP or order edit. Organizers review aggregate impact before confirming a published price change that affects existing orders. The forms keep unsaved edits after cancellation and stale confirmations.
- Exact integer satang, unknown item quantities, price completeness and GOING eligibility determine which payment revisions advance. D1 applies the edit and any PAID resets in one guarded write. Only the affected account can see its own reset notice.
- Migration `0006_p01_session_confirmation.sql` backfills confirmation signing keys for existing sessions. Apply it before deploying the Worker. [API contract](docs/API.md#own-food-order) · [P01 verification](../docs/implementation-plan/p01-reset-payment-when-obligation-changes.md#verification) · [Issue #26](https://github.com/Capco-Thailand/LINE-appointment/issues/26)
- Lint, strict typecheck, 81 Node tests, the production build and 61 Chromium scenarios passed before review follow-up. The race and rollback evidence uses disposable D1. The release-wide 100% payment reset accuracy target remains open pending remote D1 verification with the P02 payment route. [Quality log](../.wrangler/p01-verification/quality.log) · [Browser report archive](../.wrangler/p01-verification/playwright-report.zip)

### 2026-12-14 — P02 participant payment reporting

- Eligible participants can report their own PAID or UNPAID status, including for saved orders with unknown or zero prices. CLOSED accepts changes. COMPLETED and CANCELLED show the saved status read-only. Disabling tracking hides the status and preserves the saved history. [API contract](docs/API.md#own-payment-status) · [Issue #29](https://github.com/Capco-Thailand/LINE-appointment/issues/29)
- The D1 write checks current access, eligibility, and payment revision. Disposable D1 covers both commit orders against the production payment and P01 price handlers. The quality gate passed 87 Node tests, and the isolated Chromium suite passed 62 scenarios, including stale recovery and preservation of pending RSVP edits. Remote D1 verification remains open for the release-wide payment reset accuracy target. [Verification](../docs/implementation-plan/p02-report-own-payment-status.md#verification)

### 2026-12-14 — P03 shared event dashboard

- Organizers and participants with access can open a Thai dashboard before submitting an RSVP. One private D1 read returns the authorized participant page and whole-event summaries. Food notes are visible to the response owner and organizer, and disabled sections stay hidden while history is retained. [API contract](docs/API.md#shared-event-dashboard) · [Issue #30](https://github.com/Capco-Thailand/LINE-appointment/issues/30)
- Focused disposable D1 checks cover exact quantities and amounts, the GOING payment denominator, stable totals across pages, and fresh reads after RSVP, payment and price updates. [Verification](../docs/implementation-plan/p03-show-shared-event-dashboard.md#verification)
- Lint, strict typecheck, all 89 Node tests and production build passed. All 64 Chromium scenarios passed against the isolated preview. The two final dashboard scenarios also cover an organizer's confirmed price edit, note visibility, keyboard pagination, empty and disabled states, and the 320 and 1280 px reference comparisons. [Browser report archive](../.wrangler/p03-verification/playwright-report.zip) · [Focused dashboard report](../.wrangler/p03-verification/focused-browser-report-final/index.html)

### 2026-12-15 — P04 copy summaries and finish events

- The dashboard copies current Thai text for the selected section. The server excludes participant identities, private notes, contact fields and identifiers. When clipboard access fails, the dashboard selects the fresh text for manual copy. [API contract](docs/API.md#copy-current-summaries) · [Issue #31](https://github.com/Capco-Thailand/LINE-appointment/issues/31)
- Completion checks the current unpaid GOING account count in D1 and requires the organizer to confirm a changed positive count. Completed and cancelled cards in Past open read-only dashboards, with saved responses and a link back to Past. [Lifecycle contract](docs/API.md#event-lifecycle)
- Lint, strict typecheck, 93 Node tests, production build and 67 Chromium scenarios passed. The browser report includes application and approved-reference captures at 320 px and 1280 px. [Verification](../docs/implementation-plan/p04-copy-summaries-and-finish-events.md#verification) · [Local browser report archive](../.wrangler/p04-verification/playwright-report.zip)

### 2026-12-15 — P05 Thai accessibility and names-only analytics

- Local Chromium verified in-place Thai retries for event and read-only response failures, keyboard recovery when dashboard actions disappear, and Thai fallback and empty views. The report includes paired application and approved mockup captures for six core screens at 320 and 1280 px, with separate 200% text checks at 320 px.
- Local API and browser tests verified the 16 allowed analytics events with a single `name` field on confirmed outcomes. Normal builds have no capture destination. D03 owns any approval for deployed collection.
- Lint, strict typecheck, 96 Node tests, the production build and 73 Chromium scenarios passed after review. [Verification](../docs/implementation-plan/p05-polish-thai-accessibility-and-analytics.md#verification) · [Local browser report archive](../.wrangler/p05-verification/playwright-report-final.zip)
- The coverage audit links all 30 MVP Must requirements to owners and local evidence or named blockers. It records D02–D05 release work and leaves the proposed KPI targets unmeasured. [MVP coverage audit](docs/MVP_COVERAGE.md) · [Issue #32](https://github.com/Capco-Thailand/LINE-appointment/issues/32)
