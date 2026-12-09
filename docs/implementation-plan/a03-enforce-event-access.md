---
title: Enforce ownership and shared-link access
type: feature
ticket: a03-enforce-event-access
created: '2026-12-09'
status: in-review
baseline_revision: 7b3774ef8ecabdf92474fff7320ee2a2f25ac6ca
route: full
route_source: manual
review: quick
review_source: pinned
lenses_ran: [quick]
risk: high
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/API.md
  - customer-requirement/docs/DATABASE.md
  - customer-requirement/docs/DECISIONS.md
  - customer-requirement/docs/SECURITY.md
  - design/EXPERIENCE.md
  - design/page/access.html
---

**Ticket:** docs/tickets/a03-enforce-event-access.md
**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/27#issuecomment-7542768377

<frozen-after-approval reason="human-owned intent">

## Intent

Derive the authenticated actor through A02, resolve eligible invitations, and use the same stored event ownership or access grant for canonical reads. AC-042 requires that an outsider guessing an event identifier receives no event or dashboard data.

## Approved access behavior

On December 9, 2026, the requester confirmed that a newly forwarded valid invitation to a previously published cancelled event grants access to its read-only cancellation state. Existing grants remain available. Invitation forwarding is allowed for active published events. Resolving an invitation can grant access without an RSVP. Drafts and never-published cancelled events have no invitation access.

Keep the grant scoped to the resolved event and authenticated account. Record it with an explicit authorized POST and preserve it after canonical navigation. An invitation conveys no ownership, LINE group membership or RSVP. The server derives owner permissions from the stored organizer and authenticated actor. Existing authorized users can read terminal events under the applicable lifecycle rules.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Signed-in outsider guesses an event ID or dashboard path | Generic 404 with no event or dashboard fields. |
| Eligible published-event invite with no RSVP | Authorized POST creates one event-specific grant and returns a canonical route. The canonical read succeeds without a response row. |
| Non-owner guesses a draft ID or presents a draft or never-published cancelled-event link | Generic 404 and no grant or private event data. |
| A previously published cancelled event reaches an authenticated new link holder | Valid invitation opens the read-only cancellation view. Existing grantees retain read access. |
| Grant for one event and guessed ID for a second event | Access stays scoped to the first event. The second event remains inaccessible. |
| Client attempts to supply identity or ownership | Use the A02 session and the stored organizer. Emit no raw token in canonical responses or application logs. |

</frozen-after-approval>

## Readiness

The baseline includes A02 session validation and CSRF on `main`. The independent approval is recorded above. The intent and user-approved forwarded cancellation behavior remain the approved revision.

Implement locally in the project worktree under `C:/Users/STPT/AppData/Local/Temp/gathering-a03-plan`. Read Foundation submodule documentation from the primary repository if the linked worktree has an empty submodule directory. Dependencies are being prepared in this worktree. Coordinate before launching dependency-based checks. Use disposable D1 and the controlled LINE browser fixture throughout verification.

## Code Map

- The A02 session and mutation boundary owns actor derivation.
- `src/server/db/schema.ts` and `migrations/` own the event access table and its references.
- `src/server/worker.ts` mounts authorization-aware event routes and shared private no-store errors.
- The SPA event link entry and `design/page/access.html#unavailable` supply the canonical transition and private Thai fallback.

## Tasks & Acceptance

1. At the Worker routes, add disposable D1 checks for owner, grantee, outsider, cross-event and draft access. Red is missing allowed access or a leaked restricted response. Implement an authorization helper used by canonical reads and available to the future P03 dashboard. Confirm unauthorized dashboard requests stay generic and repeat against the implemented dashboard in P03.
2. Exercise the invitation POST through the A02 mutation boundary. Red is an absent valid grant, a duplicated grant, or any leaked or wrong-event grant. Use the published token and actor in a single guarded insert, then verify the canonical route and access without creating an RSVP.
3. Cover previously published cancellation links, never-published cancellations, and persisted grants. Assert that the cancellation view has no write actions and the server refuses event mutations outside ownership and lifecycle scope as routes are introduced.
4. Exercise token-to-canonical navigation and unavailable Thai states in Chromium. Assert the invite URL is replaced by the canonical path. Verify logs and public canonical responses contain no raw invite token.

## Verification

Run the focused A03 API and Chromium cases, `npm run check`, and `npm run test:routing`. Record the published cancellation and draft fixtures and archive the browser evidence.

## Local verification — 2026-12-09

Verification ran on the local changes over `7a90258` with disposable D1 and the controlled LINE fixture. The [API suite](../../tests/event-access.test.mjs) passed 4/4. `npm run test:routing` passed 29/29 in Chromium 159.0.8154.6, including all nine [A03 browser cases](../../tests/browser/event-access.spec.ts).

- **AC-042 and cross-event isolation.** Worker requests for unrelated or missing events returned the same private, no-store 404 fields as the unimplemented dashboard route. Chromium showed the same Thai unavailable state for guessed event and dashboard paths. P03 needs to repeat AC-042 against its actual dashboard data route.
- **Invitation access without an RSVP.** The authenticated GET returned only the canonical destination and left grants empty. The CSRF-protected POST accepted both a bodyless request and a zero-byte request stream. Concurrent and repeated POSTs stored one grant for the session account and invited event. No RSVP row was written. Chromium replaced the invite path, used the canonical route on reload, and confirmed browser Back skipped the invite.
- **Draft and lifecycle restrictions.** The API fixture changed a published event to cancelled and a separate draft to cancelled without a publication timestamp. The published cancellation remained accessible to its grantee and resolved for a newly forwarded holder. The unpublished cancellation and draft remained private. A completed invitation resolved only for the owner or an existing grantee. The [browser fixtures](../../tests/support/browser-events.ts) cover separate active, published cancelled, draft, never-published cancelled, and unrelated events. Chromium showed the published cancellation as read-only and rendered generic Thai recovery for the rejected links, including malformed links.
- **Actor and mutation boundaries.** Canonical role came from the stored organizer and the A02 session. Spoofed identity and event fields, cross-origin requests, and mismatched CSRF could not grant access. The cancellation response offered no write actions and the current Worker rejected representative event-edit and reopen requests without changing rows. O01 and O05 need to verify these authorization and lifecycle rules when their mutation routes are implemented.
- **Token exposure.** The API suite checked canonical and grant responses, application logs, and the response to a forced D1 failure. Chromium checked the invite POST referrer, canonical reload response, and browser application logs. These surfaces omitted the raw invite token.

The focused red runs identified the missing canonical and invite routes, rejected published-cancellation and completed-link access, rejection of a zero-byte request stream, the missing read-only resolver, and incorrect Chromium destinations for valid and malformed invitations. These cases passed after the fixes.

The full [local Playwright report](../../playwright-report/index.html) was archived as `gathering-a03-browser-report-20261209.zip` with 37 screenshot attachments. The unavailable view and reviewed mockup were compared at 320 and 1280 px. Archive SHA-256 is `1B912FE7ECB1923EAB25CB7A22AB157300787F7863660B9F809246E37E4C2AAD`.

Local lint, typecheck, and the production build passed. The fixture scan found no controlled LINE or A03 fixtures in the production Worker or SPA output. The local `npm run check` attempt reached the Node tests and timed out after 30 seconds in the Wrangler subprocesses used by the existing F02 and F04 suites (`spawnSync ... ETIMEDOUT`). The full shared gate is pending hosted Linux CI.

The first hosted run exposed timing dependence in the F04 race harness. Both independent D1 batches now start in the same test Worker turn. The focused F04 suite passed all 11 cases locally, including every last-seat race.
