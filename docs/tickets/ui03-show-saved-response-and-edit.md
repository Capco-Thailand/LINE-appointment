# [Story] UI03 — Show the saved response and let participants edit it

**Feature ID:** UI03

**Labels:** Pending project label confirmation

**GitHub Issue:** Pending ticket/UX PR merge

**Product context:** [PRD v1.1, response management](../../customer-requirement/PRD.md#812-response-management) · [RSVP UI backlog](../RSVP_UI_BACKLOG.md#ui03--show-the-saved-response-and-let-participants-edit-it)

**Risk:** Medium. A saved-state layout can misrepresent a pending or rejected write and obscure recovery.

**State:** Not Started

## Summary and objective

Give participants a summary of the response the server saved and a clear path to edit or recover a draft.

## User story or requirement

As a participant, I can verify what the server recorded and reopen my response for editing while responses are open.

## Business or technical context

Use the existing own-response API and its revision and lifecycle rules. The saved view uses server-confirmed values. Food notes in this view belong to the signed-in viewer. Self-reported payment has its own eligibility and revision rules, including eligible payment reporting after RSVP closure. [Response and payment API](../../customer-requirement/docs/API.md) · [Product decisions](../../customer-requirement/docs/DECISIONS.md)

## Acceptance criteria

- [ ] UI03-AC1. After a confirmed save or on return with a saved response, use the saved summary as the default. Display the saved attendance, additional guests and inclusive total for GOING, first and last saved times, food quantities, own notes and the applicable amount state. Distinguish empty, zero, partial and unknown totals. Announce a successful write only after server confirmation. A normal return shows the previously saved response without a new save announcement.
- [ ] UI03-AC2. `แก้ไขคำตอบ` opens the UI02 form prefilled from the saved response or resumes the same-event draft. Keep existing confirmation before a payment reset or order removal. A stale edit keeps the draft and asks the participant to refresh and review before saving again. A deadline conflict keeps the draft available to review and prevents resubmission while closed.
- [ ] UI03-AC3. Closed, completed and cancelled events keep RSVP read-only. Eligible closed events retain their self-reported payment action. Terminal payment history stays read-only and applicable payment-reset notices remain visible.
- [ ] UI03-AC4. After a confirmed response update, the next dashboard read reflects the updated response. A failed save keeps the user in a recoverable editing state and the prior saved data remains intact.
- [ ] UI03-AC5. The saved view fits at 320 px with 200% text and at desktop. Focus and status announcements make the save result and edit action discoverable by keyboard.

## Scope and out of scope

- **In scope.** Saved summary, edit transition, confirmation and recovery messaging, and existing lifecycle and payment presentation.
- **Out of scope.** New persistence rules, editing another user’s response, changes to payment eligibility, and the attendee list redesign.

## Dependencies

[UI02 RSVP form](ui02-update-rsvp-response-form.md) · [R03 atomic response save](r03-save-and-refresh-own-response.md) · [O05 event lifecycle](o05-enforce-event-lifecycle.md) · [P02 own payment](p02-report-own-payment-status.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requester approved the backlog and mockup references on 2026-12-17. UI02 is merged and verified on staging. Review the refreshed UI03 handoff before implementation. It extends the supplied saved-response mockup to cover failed and stale saves, deadline closure, closed-event payment and terminal history. The Gathering theme, UI01 event header and navigation, and UI02 form remain the project baseline. [Backlog decisions](../RSVP_UI_BACKLOG.md#design-decisions-before-implementation)

## UX handoff references

[UI03 visual design](../../design/DESIGN.md#ui03-saved-response) · [UI03 states and recovery](../../design/EXPERIENCE.md#ui03-saved-response-and-editing) · [Interactive saved response](../../design/page/rsvp-saved.html) · [Supplied saved response HTML](<../new-ui-desin/RSVP · ส่งคำตอบแล้ว/RSVP · ส่งคำตอบแล้ว.html>) · [Saved response PNG](<../new-ui-desin/RSVP · ส่งคำตอบแล้ว/RSVP · ส่งคำตอบแล้ว.png>)

## Definition of Done

- [ ] Criteria verified through browser submit, reload, edit, conflict, payment and history scenarios, with narrow and desktop evidence.
- [ ] Reviewed UX handoff, applicable tests and CI results linked.
- [ ] Documentation, related Issue and PR links, and handover updated. Blocking dependencies resolved.
