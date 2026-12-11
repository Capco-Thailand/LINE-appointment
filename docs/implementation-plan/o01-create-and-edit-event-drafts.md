---
title: Create and edit event drafts
type: feature
ticket: o01-create-and-edit-event-drafts
created: '2026-12-11'
status: built
baseline_revision: d81695d43f70438c299943ebfef1cabef562def2
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context: [docs/CODING_STANDARD.md, docs/TESTING_STANDARD.md, foundation/docs/TESTING_STANDARD.md, design/DESIGN.md, design/EXPERIENCE.md, design/page/organizer.html, customer-requirement/docs/API.md]
---

**Ticket:** docs/tickets/o01-create-and-edit-event-drafts.md

<frozen-after-approval reason="human-owned intent">

## Intent

**Traces:** AC-003, FR-003–004, BR-004, O01 acceptance criteria, Q-01.

A signed-in organizer or participant can create a draft and reopen it from My Events. Draft saves require a name and a valid date and time, shown in Asia/Bangkok and stored as UTC.

## Boundaries & Constraints

**Always:** Derive ownership from the authenticated session. Apply the existing Origin and CSRF checks. Atomic updates require stored ownership, DRAFT status, and the expected revision. Protect draft details with canonical event access and keep field values visible after validation errors.

**Later tickets:** O02 owns restaurant and menu management. O03, O04 and O05 own publication, duplication and lifecycle actions.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Participant creates a draft with a name and date/time | 201, owned by the caller, DRAFT, the three feature flags enabled, null deadline and participant cap |
| Owner reopens and edits the draft | Current draft fields load. A valid PATCH returns the saved draft and increases the revision |
| Missing title/date/time, invalid dates/URLs/counts, or immutable fields | Field-level validation errors or invalid-request error. Database remains unchanged |
| Other account, changed lifecycle, or stale revision | Access denial or conflict. Rejected requests leave the database unchanged |
| Existing draft has no date | The form opens with blank date/time. A new save requires both |

</frozen-after-approval>

## Code Map

- `src/server/events.ts` owns accessible reads and event routes. Reuse session mutation middleware, Drizzle schema defaults, canonical path and response conventions.
- `src/server/event-drafts.ts` holds draft validation and writes. Use one revision-guarded UPDATE with RETURNING for each edit.
- `src/client/main.tsx`, `src/client/event-access.tsx` and `src/client/my-events.tsx` own routes, event details and the existing create link. Wire a Thai draft form into the new and edit routes and allow safe LINE return to the edit route.
- `tests/event-access.test.mjs` and `tests/browser/` provide disposable D1 and authenticated Chromium fixtures.

## Tasks & Acceptance

- [x] Run `node --test --test-name-pattern='O01 AC-003' tests/event-access.test.mjs`. Expect 404 for the missing create route. Implement POST and rerun for ownership, defaults and protected input.
- [x] Run `node --test --test-name-pattern='O01 owner' tests/event-access.test.mjs`. Expect a missing edit action or PATCH 404. Implement draft retrieval and revision-guarded PATCH, then rerun for cross-account access, invalid input, lifecycle and concurrent edits.
- [x] Run `npm run test:routing -- --grep 'O01'`. Expect the create placeholder to lack fields. Implement create, reopen, save, error recovery and keyboard behavior, then rerun against the Worker.

## Implementation Notes

- The create route derives ownership from the session and uses the D1 schema defaults. The edit route checks canonical access, then matches event ID, stored owner, DRAFT status, and expected revision in the same UPDATE with RETURNING.
- Canonical reads expose editable fields and the edit action for an owned draft. Draft mutation bodies accept the O01 event details and settings. Restaurant and lifecycle actions belong to later tickets.
- The form treats entered dates and times as Asia/Bangkok and sends UTC to the API. An edit sends changed fields so existing timestamps keep their precision. After a stale conflict, loading the latest revision keeps local changes and incorporates newer values in untouched fields. The user reviews the result before saving again.

## Plan Change Log

## Review Triage Log

- Fixed a duplicate title ID found by the accessible-label check.
- The first full routing run found the persisted O01 fixtures in A04's empty view. O01 now uses a separate disposable database, and the full suite passes.

| Review finding | Verdict and action |
| --- | --- |
| Whitespace-only input could overwrite a concurrent title or URL edit during conflict recovery | Medium. Fixed by sharing the normalized change comparison between PATCH and conflict recovery. Chromium exercises the whitespace case. |
| Retrying after the server committed a draft and the response was lost could duplicate the draft | Medium. Fixed with an optional account-scoped key. D1 and Chromium verify that an identical retry keeps one draft. |
| A late response could navigate away from My Events after the user left the form | Medium. Fixed by aborting in-flight requests on unmount. Chromium holds the save response until the user navigates away. |
| Session rotation could show a misleading ownership error | Medium. Fixed with a separate session message and explicit refresh. Chromium checks that the form keeps its inputs until refresh. |
| A late UTC timestamp in year 9999 could exceed the Bangkok editor range | Low. Fixed with the editor boundary in API validation and a D1 scenario. |
| The proposed API example still described a draft save without a date | Medium. Updated the API and technical design to record Q-01 and the O01 contract. |
| The browser fixture bypassed the preview Worker for the new endpoints | Low. Verified both direct requests return the Worker JSON 401 with private caching. |
| The two-minute Event Creation Time target was absent from the verification gaps | Deferred measurement. PRD §19 calls for timing real users. The Chromium run reports automated execution only. |

## Design Notes

Use the approved Organizer form grouping and the app's existing controls. Include event details, attendance settings and payment settings. Keep inputs visible and focus the first invalid field when a save is rejected. Use the same canonical event detail route from My Events and offer Edit only when the current response permits it.

## Verification

Run `npm run check` and `npm run test:routing`. Capture the form at 320 px and desktop, attach the approved draft mockup and record the API and browser evidence against each criterion.

### Test-first results

| Seam | Red result | Green result |
| --- | --- | --- |
| `node --test --test-name-pattern='O01 AC-003' tests/event-access.test.mjs` | POST returned 404 | Creation passed with session ownership, defaults, validation and unchanged rows after rejection |
| `node --test --test-name-pattern='O01 owner' tests/event-access.test.mjs` | Canonical draft had no edit action | Read, edit, stale revision, lifecycle rejection and concurrent request assertions passed |
| `npm run test:routing -- --grep 'O01'` | Create and edit fields were missing and LINE return fell back to Home | All six O01 Chromium scenarios passed after review |

### Acceptance evidence

| Criterion | Layer and expected result | Latest result |
| --- | --- | --- |
| AC-003 participant creates an owned draft | API checks a participant's authenticated account against the stored organizer. Chromium creates after showing the participant's RSVP in Joined. | Pass |
| DRAFT and three enabled defaults | API checks the returned status and flags. Chromium checks the three initial switches. | Pass |
| Default deadline and participant cap | API checks both fields are null. Chromium checks the corresponding inputs are empty. | Pass |
| Ownership and edit permissions | API rejects protected payload fields and cross-account edits with unchanged rows. Chromium verifies a direct LINE return stays private and a participant has no edit action on an accessible event. | Pass |
| Required title, date and time | API rejects missing and invalid values. Chromium checks each required field and recovers from a legacy draft with blank date and time. The create result crosses Bangkok midnight while the browser runs in Los Angeles. | Pass |
| Field errors preserve values | Chromium checks adjacent accessible errors, keyboard focus on the first invalid field, preserved values after a real HTTP 422 and successful correction. A separate stale-save scenario checks recovery with local changes preserved. | Pass |

Verification ran on 2026-12-11 against local changes over `d81695d43f70438c299943ebfef1cabef562def2` with disposable D1 and controlled LINE sign-in. `npm run check` passed lint, strict typecheck, 36 Node tests, and the production build. This includes the repeatability and integrity check for migration 0005 and three O01 D1 scenarios. [API scenarios](../../tests/event-access.test.mjs) · [Final quality run](../../.wrangler/o01-verification/quality-final.txt)

`npm run test:routing` passed 37/37 with Chromium 159.0.8154.6 in 13.6 seconds, including six O01 scenarios. The 320 and 1280 px app captures were compared with the approved Organizer reference for Thai labels, grouped event and settings controls, and the green save action. The app stacks its fields at 320 px and pairs related fields on desktop. Browser assertions verify no horizontal overflow and 44 px action targets at both widths. The full HTML report includes 76 screenshot attachments. [Browser scenarios](../../tests/browser/event-drafts.spec.ts) · [HTML report](../../playwright-report/index.html) · [Report archive](../../.wrangler/o01-verification/gathering-o01-browser-report-20261211-final.zip)

Archive SHA-256 is `01235f2598bf471562a957556238d53f529e99af17ad0188066b0df3c3fcbbe7`. All O01 acceptance criteria have local evidence. LINE sign-in was verified with the controlled provider in Chromium.

Migration `0005_o01_draft_create_idempotency.sql` adds a nullable request digest for safe create retries and passed the disposable D1 migration checks. Remote D1 and real-user timing are outside these results.
