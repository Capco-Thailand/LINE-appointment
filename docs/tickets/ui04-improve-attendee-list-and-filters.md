# [Story] UI04 — Improve attendee totals, filters and rows

**Feature ID:** UI04

**Labels:** Pending project label confirmation

**GitHub Issue:** [#84](https://github.com/Capco-Thailand/LINE-appointment/issues/84)

**Product context:** [PRD v1.1, participant dashboard](../../customer-requirement/PRD.md#102-participant-dashboard) · [Dashboard experience](../../design/EXPERIENCE.md#ui04-attendance-filters-and-navigation)

**Risk:** Medium. Filtering across pages can misstate attendance, and attendee rows contain permission-filtered details.

**State:** Not Started

## Summary and objective

Make the attendance dashboard easy to scan and filter while retaining the existing shared summaries and data boundaries.

## User story or requirement

As an authorized viewer, I can see who responded and distinguish going accounts, additional guests and total people.

## Business or technical context

Use the existing dashboard read and its session and event-access checks. Whole-event counts come from `summary`. Subtract the GOING account count from the inclusive GOING headcount exactly to display the number of additional guests. The participant filter follows the existing unfiltered cursor pages on demand. Participant rows may contain private food notes only when the server permits them for the response owner or event organizer. The API returns opaque response IDs and the viewer’s role. A per-row organizer badge requires a trusted per-row field. [Dashboard API](../../customer-requirement/docs/API.md#shared-event-dashboard) · [Product decisions](../../customer-requirement/docs/DECISIONS.md)

## Acceptance criteria

- [ ] UI04-AC1. The three whole-event totals show going accounts, additional guests and total people. Two going accounts with headcounts of one and two display 2 accounts, 1 guest and 3 people. `MAYBE` and `NOT_GOING` contribute zero to these totals.
- [ ] UI04-AC2. The filters cover all saved responses and each of the three RSVP statuses. Filter counts describe the whole event. A status selection starts at the first cursor and skips pages without matching responses until a match or the final cursor. A zero whole-event count shows a Thai empty state. A requested page that fails shows a retry. Refresh keeps the selected filter, starts at the first cursor, and updates whole-event counts and rows. Pending and failed reads retain the last available results for the same filter and communicate their state.
- [ ] UI04-AC3. Rows show a name, photo or initials, response status and additional guests for a GOING response, including zero. Timestamps and permitted order details remain reachable. Other participants’ sensitive notes are absent from the UI and unauthorized API responses.
- [ ] UI04-AC4. Authorized viewers can open the list before responding. Inaccessible events return the generic unavailable state. Existing food and payment summaries, summary copy actions and read-only terminal history remain reachable under the current rules.
- [ ] UI04-AC5. At 320 px with 200% text and at desktop, filters and rows wrap without horizontal overflow. Filter selection is conveyed programmatically, with visible keyboard focus and applicable 44 px action targets.

## Scope and out of scope

- **In scope.** Attendance totals, filters across pages, row presentation and continued access to existing dashboard sections.
- **Out of scope.** Changes to dashboard authorization, payment or food calculations, and the `ผู้จัด` badge pending a separately approved API contract.

## Dependencies

[UI01 shared event layout](ui01-share-event-header-and-navigation.md) · [P03 shared dashboard](p03-show-shared-event-dashboard.md) · [P04 summaries and history](p04-copy-summaries-and-finish-events.md). UI01, UI02 and UI03 are deployed to staging.

## Related subtasks

None planned.

## Accepted decisions and readiness

The requester approved the backlog and mockup references on 2026-12-17. The requester approved the [refreshed UI04 handoff](https://github.com/Capco-Thailand/LINE-appointment/pull/83) on 2026-12-17. It adds `ยังไม่แน่ใจ` to the supplied filter set and uses the current aggregate counts and cursor contract. It covers multiple pages, empty results, failed reads, and read-only history. The existing Gathering theme and UI01 event navigation apply.

## UX handoff references

[UI04 visual design](../../design/DESIGN.md#ui04-attendance-dashboard) · [UI04 states and behavior](../../design/EXPERIENCE.md#ui04-attendance-filters-and-navigation) · [Interactive attendee preview](../../design/page/rsvp-attendees.html) · [Supplied attendee HTML](<../new-ui-desin/RSVP · ใครไปบ้าง/RSVP · ใครไปบ้าง.html>) · [Attendee PNG](<../new-ui-desin/RSVP · ใครไปบ้าง/RSVP · ใครไปบ้าง.png>)

## Definition of Done

- [ ] Criteria verified with multi-page, empty, unauthorized and privacy fixtures. Browser evidence covers all filters, refresh, terminal history and desktop and narrow layouts.
- [ ] Reviewed UX handoff, applicable tests and CI results linked. If dashboard API changes are approved, include corresponding API contract evidence.
- [ ] Documentation, related Issue and PR links, and handover updated. Blocking dependencies resolved.
