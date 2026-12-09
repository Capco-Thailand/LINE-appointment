---
title: Enforce ownership and shared-link access
type: feature
ticket: a03-enforce-event-access
created: '2026-12-09'
status: draft
baseline_revision: 98746c3ffa667d6fffc30e35bc991d4fb47e1bd6
route: full
route_source: manual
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

A02 session validation and CSRF must be available on `main` before implementation. The independent approval is recorded above. Keep the approved frozen intent intact when updating the integration base.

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
