# [Story] UI05 — Match the four RSVP screens to the supplied new design

**Feature ID:** UI05

**Labels:** Pending project label confirmation

**GitHub Issue:** [#88](https://github.com/Capco-Thailand/LINE-appointment/issues/88)

**Product context:** [RSVP management](../../customer-requirement/PRD.md#88-rsvp-management) · [Participant dashboard](../../customer-requirement/PRD.md#102-participant-dashboard)

**Risk:** Medium. The visual changes span a shared header, navigation and four states of the live RSVP flow.

**State:** Not Started

## Summary and objective

Bring the visual treatment of the four shipped RSVP screens into line with the supplied `docs/new-ui-desin` exports. Review the actual application side by side with the references using matching synthetic event data.

## User story or requirement

As an attendee, I see a consistent event flow whose visual hierarchy, controls and state treatments match the reviewed design when I respond, edit, view a saved response or open the attendee list.

## Business or technical context

UI01–UI04 delivered the functional flows on staging using the existing Gathering theme. UI05 covers the remaining visual differences on `/events/:id` and `/events/:id/dashboard`, including the signed-in header shown on those screens. Use the supplied PNGs as visual references and the HTML exports to inspect typography, colors, spacing, shapes and assets. Apply the existing RSVP, payment, access and privacy rules to the visual design.

## Acceptance criteria

- [ ] **UI05-AC1 — Shared visual treatment.** The four screens use the reviewed colors, Thai typography, spacing, cards, button shapes, status indicators, icons and active navigation treatment. Apply the approved header identity consistently across the four screens.
- [ ] **UI05-AC2 — Unanswered and editing forms.** Match the reference hierarchy and styling for attendance choices, guest and food steppers, optional notes, the order summary and the save action. Include a reviewed visual treatment for the existing `ยังไม่แน่ใจ` option and empty, disabled, validation and pending states.
- [ ] **UI05-AC3 — Saved response.** Match the confirmation treatment, saved attendance and headcount layout, food line items, total and full-width edit action. The approved layout accommodates the existing timestamps, payment information and read-only states.
- [ ] **UI05-AC4 — Attendees.** Match the totals cards, status filters, avatars and row layout. The approved design accounts for all four filters, authorized response details, paging and existing food, payment and copy sections.
- [ ] **UI05-AC5 — Visual and functional verification.** Capture each supplied state with matching fixtures at mobile and desktop widths. Review the four PNG pairs and document any approved differences. At 320 px and 320 px with 200% text, verify wrapping, visible keyboard focus and 44 px action targets. Run existing browser scenarios for saving, draft recovery, filtering, access and payment.

## Scope and out of scope

- **In scope.** Visual fidelity of the four supplied RSVP states and the shared presentation they use. Extend the same visual treatment to their existing loading, error, empty and terminal states.
- **Out of scope.** An app-wide rebrand, changes to RSVP or payment rules, new dashboard fields or permission changes, and authoring privacy copy.

## Dependencies

[UI01 event header](ui01-share-event-header-and-navigation.md) · [UI02 response form](ui02-update-rsvp-response-form.md) · [UI03 saved response](ui03-show-saved-response-and-edit.md) · [UI04 attendees](ui04-improve-attendee-list-and-filters.md). These changes are deployed to staging. [D03](d03-approve-security-privacy-and-operations.md) owns approval of privacy copy.

## Related subtasks

None planned.

## Accepted decisions and readiness

On 17 December 2026, the requester approved the supplied `มาจอย` wordmark and mascot for the four signed-in RSVP views. Use the original four exports as the visual target and the interactive handoff for supported states.

Use the font and icons documented in the design handoff. Keep the existing third attendance choice, conditional food and guest input, saved times, payment, authorized response details and dashboard actions. The organizer badge depends on a trusted per-row role field. Use D03-approved disclosure copy when available.

## UX handoff references

- [Unanswered RSVP PNG](<../new-ui-desin/RSVP · ยังไม่ได้ตอบ/RSVP · ยังไม่ได้ตอบ.png>) · [HTML](<../new-ui-desin/RSVP · ยังไม่ได้ตอบ/RSVP · ยังไม่ได้ตอบ.html>)
- [Editing RSVP PNG](<../new-ui-desin/RSVP · คำตอบของคุณ/RSVP · คำตอบของคุณ.png>) · [HTML](<../new-ui-desin/RSVP · คำตอบของคุณ/RSVP · คำตอบของคุณ.html>)
- [Saved response PNG](<../new-ui-desin/RSVP · ส่งคำตอบแล้ว/RSVP · ส่งคำตอบแล้ว.png>) · [HTML](<../new-ui-desin/RSVP · ส่งคำตอบแล้ว/RSVP · ส่งคำตอบแล้ว.html>)
- [Attendees PNG](<../new-ui-desin/RSVP · ใครไปบ้าง/RSVP · ใครไปบ้าง.png>) · [HTML](<../new-ui-desin/RSVP · ใครไปบ้าง/RSVP · ใครไปบ้าง.html>)
- [UI05 visual design](../../design/DESIGN.md#ui05-rsvp-visual-design) · [UI05 experience](../../design/EXPERIENCE.md#ui05-rsvp-visual-review) · [Interactive comparison](../../design/page/index.html#ui05-preview) · [Staging](https://gathering-staging.gathering-line-c286c13e.workers.dev)

## Definition of Done

- [ ] Brand scope, asset choices and any visual differences recorded in the reviewed UX handoff.
- [ ] All four screenshot comparisons reviewed and acceptance criteria verified with browser evidence and passing CI.
- [ ] GitHub Issue and PR links recorded with handover.
