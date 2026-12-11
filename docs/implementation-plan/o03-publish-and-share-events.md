---
title: Preview, publish and share events
type: feature
ticket: o03-publish-and-share-events
created: '2026-12-11'
status: draft
baseline_revision: ea4fb0afc853285b2f8a57be7c63eb5266edfd04
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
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

- [ ] Red then Green for `node --test --test-name-pattern='O03 preview' tests/event-access.test.mjs`. Expect 404 before implementation. Verify owner-only preview, missing title/time/restaurant/active menu, and zero writes or token exposure.
- [ ] Red then Green for `node --test --test-name-pattern='O03 publish|O03 share' tests/event-access.test.mjs`. Expect 404 before the new handlers. Verify guarded publication, denial cases, concurrent publish and O02 edits, collision handling, lost-response recovery, authorized share reads and A03 invitation resolution. Assert unchanged database state after failures and absence of tokens from legacy DTOs and errors.
- [ ] Red then Green for `npm run test:routing -- --grep O03`. Expect missing preview/share links or screen. Exercise Thai validation, menu editing followed by refreshed preview, successful publication and reload, explicit picker success and cancellation, copy fallback, recipient access and narrow-screen focus. Use the controlled LIFF adapter and actual disposable D1.

## Implementation Notes

## Plan Change Log

## Review Triage Log

## Design Notes

Use the Organizer reference for preview and share, with navigation back to O01 and O02 as applicable. Refresh the preview after a stale save and require a new explicit publish action. Keep success, validation, clipboard and delivery feedback available to keyboard and screen-reader users.

## Verification

Run `npm run check` and `npm run test:routing`. Capture app and approved reference at 1280 and 320 px, archive the browser HTML report, and map evidence to each criterion. AC-006 access can be verified locally with A03. RSVP and real-device verification remain R01 and D02.
