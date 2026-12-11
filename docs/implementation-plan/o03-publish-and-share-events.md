---
title: Preview, publish and share events
type: feature
ticket: o03-publish-and-share-events
created: '2026-12-11'
status: built
baseline_revision: ea4fb0afc853285b2f8a57be7c63eb5266edfd04
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/CODING_STANDARD.md, docs/UX_THEME_FOUNDATION.md, docs/TESTING_STANDARD.md, foundation/docs/ENGINEERING_GUARDRAILS.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/organizer.html, customer-requirement/docs/API.md, customer-requirement/docs/SECURITY.md, customer-requirement/docs/TEST_PLAN.md]
---

**Ticket:** docs/tickets/o03-publish-and-share-events.md

<frozen-after-approval reason="human-owned intent">

## Intent

**Traces:** AC-004, AC-005, AC-006, FR-005, FR-006, FR-012, BR-004 and BR-024.

An organizer previews an owned draft, sees missing publication fields, publishes it, and shares the resulting stable invitation through LINE or by copying the link. Recipients use the existing event access flow.

## Boundaries & Constraints

**Always:** Preview requires the owner and DRAFT status. Publish requires current session, exact Origin and CSRF, owner, DRAFT status, and the revision shown in preview. Require a nonblank title and valid saved date/time. When food ordering is enabled, require a nonblank restaurant name and an active menu item on that event. Evaluate these predicates in the same database write that sets PUBLISHED, a fresh unique cryptographically random URL-safe token with at least 128 bits of entropy, publication timestamps, and the next revision. Failed validation, loss of ownership, or a stale snapshot leaves the event unchanged. An older draft token, if present in legacy data, stays private and is replaced on successful publication.

**Sharing:** Only an owner or viewer with established A03 access can retrieve the link for a previously published event. Apply existing cancellation and completion rules. Keep tokens out of canonical and list DTOs, previews, and error messages. Send the share message only from an explicit picker action. Copy and manual selection remain available on cancellation, picker failure or unavailability. Keep recipient RSVP implementation in R01 and live LINE verification in D02.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Owner previews an incomplete draft or attempts publication | Preview identifies missing fields. Publish responds with field errors and leaves status DRAFT with no issued invitation. |
| Owner publishes a complete draft | Single write returns a published event and its stable invitation path. Food-disabled drafts can publish without restaurant or menu. Timeout recovery can retrieve the same published link. |
| Concurrent publish, menu/configuration edit, or uniqueness conflict | Exactly one publication can commit for a draft. Changes to the previewed revision cannot be published against stale input. A token collision cannot change another event. |
| Non-owner, anonymous request, unrelated user, unpublished event | Publication or share retrieval is denied as applicable. Preview or share errors do not reveal private fields or tokens. |
| Authorized recipient opens invitation | Existing A03 flow grants permitted access, then uses the canonical URL. Canonical data omits the token. The test records R01 and D02 coverage gaps. |
| LINE picker, cancel, network error, unsupported clipboard | Thai share controls report the result accurately. Copy remains available, and an unavailable clipboard leaves the read-only link selectable. |

</frozen-after-approval>

## Code Map

- Extend `src/server/events.ts` or a focused publication module. Reuse its canonical access predicate, invitation eligibility, O02 event revision and menu ownership, shared request validators, and `events.shareToken` unique constraint. No schema change is needed. Keep static A03 invitation handlers ahead of overlapping dynamic routes.
- Use private `GET /api/events/:id/preview`, `POST /api/events/:id/publish` with `expectedRevision`, and private `GET /api/events/:id/share`. Derive expected revision, preview fields, and active-menu data from a consistent read. The dedicated share response exposes the validated invitation path and safe message fields.
- Add owner preview and authorized share routes to `src/client/main.tsx`, the canonical details affordances and `src/shared/return-to.ts`. Reuse LIFF initialization in `line-access.ts`. Use the configured LIFF ID and authorized `/e/:token` path for the share URL. Use the app origin when LIFF is absent. Show title, Bangkok date/time and available location. [LINE opening behavior](https://developers.line.biz/en/docs/liff/opening-liff-app/) · [LIFF API reference](https://developers.line.biz/en/reference/liff/)

## Tasks & Acceptance

- [x] Red then Green for `node --test --test-name-pattern='O03 preview' tests/event-access.test.mjs`. Expect 404 before implementation. Verify owner-only preview, missing title/time/restaurant/active menu, and zero writes or token exposure.
- [x] Red then Green for `node --test --test-name-pattern='O03 publish|O03 share' tests/event-access.test.mjs`. Expect 404 before the new handlers. Verify guarded publication, denial cases, concurrent publish and O02 edits, collision handling, lost-response recovery, authorized share reads and A03 invitation resolution. Assert unchanged database state after failures and absence of tokens from legacy DTOs and errors.
- [x] Red then Green for `npm run test:routing -- --grep O03`. Expect missing preview/share links or screen. Exercise Thai validation, menu editing followed by refreshed preview, successful publication and reload, explicit picker success and cancellation, copy fallback, recipient access and narrow-screen focus. Use the controlled LIFF adapter and actual disposable D1.

## Implementation Notes

The preview selects the draft revision, publication checks and active menu in one D1 read. Publishing updates the row only when the same revision, ownership, DRAFT state, publication fields and authenticated session still qualify. It generates 24 cryptographically random bytes per invitation and retries occupied tokens within the existing unique constraint. The new share endpoint reuses A03 access and invitation eligibility. A response lost after commit can recover the issued link through an authorized share read.

Preview links to the existing draft and menu editors. A stale publication reloads the preview and requires another explicit action. The share screen uses Thai Bangkok time, a saved venue or eligible restaurant name, and a LIFF invitation URL when configured. LINE delivery requires a click. Clipboard failure focuses and selects the read-only link.

## Plan Change Log

- The requester approved this plan and explicitly waived the independent plan reviewer requirement for O03. [Requester comment](https://github.com/Capco-Thailand/LINE-appointment/issues/28#issuecomment-7615356383). The comment is from the implementation PR account. The waiver is a requester decision and does not satisfy the automated independent-review check.

## Review Triage Log

| Review finding | Verdict and action |
| --- | --- |
| Older LINE versions can open the picker without returning a delivery result | Medium. Report an unconfirmed result separately from a confirmed cancellation and keep copy available. |
| Preview and share omitted a venue saved only as a map URL | Medium. Use the saved URL when no venue name is available and respect the food switch. |
| A stalled publish response kept preview busy after the database committed | Medium. Bound the request and recover through safe reads. Verify the behavior with a stalled response. |

## Design Notes

Use the Organizer reference for preview and share, with navigation back to O01 and O02 as applicable. Refresh the preview after a stale save and require a new explicit publish action. Keep success, validation, clipboard and delivery feedback available to keyboard and screen-reader users.

## Verification

Run `npm run check` and `npm run test:routing`. Capture app and approved reference at 1280 and 320 px, archive the browser HTML report, and map evidence to each criterion. AC-006 access can be verified locally with A03. RSVP and real-device verification remain R01 and D02.

### Test-first results

| Check | Before implementation | After implementation |
| --- | --- | --- |
| `node --test --test-name-pattern='O03 preview' tests/event-access.test.mjs` | Owner preview returned 404 | The owner could review the incomplete draft. Other viewers could not read it. The draft row stayed unchanged. |
| `node --test --test-name-pattern='O03 publish\|O03 share' tests/event-access.test.mjs` | Publish and share routes returned 404 | Validation, atomic publication, stale edits, token collisions and authorized share retrieval passed. A concurrent revocation test first reproduced a successful write after revocation, then passed with a 401 and an unchanged draft. |
| `npm run test:routing -- --grep O03` | The preview link and publish button were absent | All three O03 browser scenarios passed with the controlled LIFF adapter and disposable D1. |

### Acceptance evidence

| Criterion | Evidence | Result |
| --- | --- | --- |
| AC-004 incomplete publication | The API checks title, date/time, restaurant and active menu on the same draft. An item from another event does not qualify. The failed publish leaves the stored draft and legacy token untouched. Chromium verifies Thai validation and confirms that an incomplete draft has no issued token. | Pass |
| AC-005 atomic publication and stable link | D1 tests exercise concurrent publishing, stale O01/O02 edits, changes at the SQL boundary, collisions and replacement of a legacy token. Chromium publishes by keyboard, reloads to the same link, and separately recovers from a dropped success response. | Pass |
| AC-006 recipient access | D1 verifies A03 grant and terminal-state eligibility. A separate synthetic recipient opens the generated invitation in Chromium, lands on the token-free canonical URL, and retrieves the same share link with an established grant. | Local access passed. R01 covers recipient RSVP and D02 covers delivery and opening on real LINE devices. |
| Clipboard fallback and explicit LINE sharing | Chromium exercises picker success, cancellation, failure and unavailability. It verifies successful copying, manual selection when clipboard access is unavailable, and zero picker calls before the first user action. | Pass |
| Owner-only publication | The API rejects missing or revoked sessions, invalid Origin or CSRF, non-owner requests and ownership loss at the write boundary. Chromium checks that a recipient cannot open the preview. | Pass |

[API scenarios](../../tests/event-access.test.mjs) · [Browser scenarios](../../tests/browser/event-publication.spec.ts)

On 2026-12-11, `npm run check` passed lint, typecheck, all 54 Node tests and the production build over `fb98f301175f5614a4ea81b33580ff2e191ca87f` plus the local O03 changes. [Quality run](../../.wrangler/o03-verification/quality-final.txt)

`npm run test:routing` passed all 47 scenarios in 17.4 seconds on Chromium 159.0.8154.6. The O03 report includes preview and share captures alongside the Organizer reference at 1280 and 320 px. Visual review checked Thai wrapping, status and action hierarchy, the focused feedback and heading, and the invitation field. Browser assertions verified 44 px controls and no horizontal overflow. [Routing run](../../.wrangler/o03-verification/routing-final.txt) · [HTML report](../../playwright-report/index.html) · [Report archive](../../.wrangler/o03-verification/gathering-o03-browser-report-20261211-final.zip)

The complete HTML report archive passed its ZIP integrity check and contains 99 PNG attachments. Its SHA-256 is `5f83c7d2a7a7cf84ea6c84607ce43160f7c57b0ea104fd40f6a6f5bb95b63dc1`.

The final run also covers a stalled publish and stalled recovery read, map-only venues, unconfirmed delivery on older LINE versions, and an oversized title that still shares its time, location, and intact invitation. The share message uses LINE's UTF-16 text limit. [LINE text message specification](https://developers.line.biz/en/reference/messaging-api/#text-message) · [Character counting](https://developers.line.biz/en/docs/messaging-api/text-character-count/)
