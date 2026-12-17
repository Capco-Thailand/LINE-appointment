# [Story] UI02 — Update the RSVP response form

**Feature ID:** UI02

**Labels:** Pending project label confirmation

**GitHub Issue:** [#76](https://github.com/Capco-Thailand/LINE-appointment/issues/76)

**Product context:** [PRD v1.1, RSVP management](../../customer-requirement/PRD.md#88-rsvp-management)

**Risk:** Medium. Changes to quantity controls and form states can produce incorrect guest counts or orders.

**State:** Not Started

## Summary and objective

Refresh the unanswered and editing states with attendance choices, guest and food controls, and an order summary.

## User story or requirement

As a participant, I can choose my attendance, add guests and food when eligible, and review my answer before saving.

## Business or technical context

The form edits only the signed-in viewer’s response. For `GOING`, the UI displays additional guests and the API receives total headcount including the respondent. The server continues to validate deadline, capacity, guest limits, food eligibility and required confirmations. Exact amounts use integer satang and preserve the distinction between free and unpriced items. [Response API](../../customer-requirement/docs/API.md) · [Product decisions](../../customer-requirement/docs/DECISIONS.md)

## Acceptance criteria

- [ ] UI02-AC1. An unanswered event starts without an attendance selection. Save is disabled with a Thai explanation until the participant picks `ไป`, `ยังไม่แน่ใจ` or `ไม่ไป`. Guest and food controls appear for `GOING` when enabled. Non-GOING responses submit without guest or food selections.
- [ ] UI02-AC2. The guest stepper shows additional guests and the resulting total separately. Zero additional guests submits one person for `GOING`. Guest and capacity limits govern available values. A server rejection explains the conflict and preserves the draft.
- [ ] UI02-AC3. Food rows have labeled quantity controls and optional notes for selected items. One ฿60.00 item and one ฿75.00 item show ฿135.00 in the live summary. The summary distinguishes empty selections, free items, partial subtotals and unknown prices. Inactive items retain their existing edit rules.
- [ ] UI02-AC4. Changing away from `GOING` retains applicable order-removal and payment-reset confirmations. Cancelling confirmation leaves the saved response and orders intact. Pending and disabled controls explain their state without permitting repeated saves.
- [ ] UI02-AC5. The form and long Thai labels fit at 320 px with 200% text and at desktop. Steppers and notes have programmatic labels, visible keyboard focus and applicable 44 px action targets. Validation and save status are announced.

## Scope and out of scope

- **In scope.** Unanswered and editing layouts, guest and food inputs, preview amounts and existing save confirmations.
- **Out of scope.** Server rule or API changes, menu administration, payment reporting and the post-save summary layout.

## Dependencies

[UI01 shared event layout](ui01-share-event-header-and-navigation.md) · [R01 RSVP rules](r01-submit-rsvp-with-capacity-guards.md) · [R02 food and pricing](r02-order-food-with-exact-totals.md) · [P01 payment reset](p01-reset-payment-when-obligation-changes.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requester approved the backlog, supplied mockups and refreshed UI02 UX handoff. The accepted direction keeps all three PRD choices and shows guest and food inputs only when eligible. The handoff covers disabled features, uncertain prices, pending saves, validation, capacity recovery and confirmations. The requirements and handoff merged in [PR #75](https://github.com/Capco-Thailand/LINE-appointment/pull/75).

The requester approved opening the UI02 ticket/UX PR while the existing POD 4 startup failure remains unresolved. The normal quality check remains part of review. [Policy run](https://github.com/Capco-Thailand/LINE-appointment/actions/runs/49968403753)

## UX handoff references

[UI02 visual design](../../design/DESIGN.md#ui02-rsvp-form) · [UI02 experience and edge states](../../design/EXPERIENCE.md#ui02-rsvp-form-states) · [Interactive form](../../design/page/rsvp-form.html) · [Unanswered HTML](<../new-ui-desin/RSVP · ยังไม่ได้ตอบ/RSVP · ยังไม่ได้ตอบ.html>) · [Unanswered PNG](<../new-ui-desin/RSVP · ยังไม่ได้ตอบ/RSVP · ยังไม่ได้ตอบ.png>) · [Editing HTML](<../new-ui-desin/RSVP · คำตอบของคุณ/RSVP · คำตอบของคุณ.html>) · [Editing PNG](<../new-ui-desin/RSVP · คำตอบของคุณ/RSVP · คำตอบของคุณ.png>)

## Definition of Done

- [ ] Criteria verified with synthetic response, capacity, order and confirmation scenarios, including keyboard and narrow-layout browser evidence.
- [ ] Reviewed UX handoff, applicable tests and CI results linked.
- [ ] Documentation, related Issue and PR links, and handover updated. Blocking dependencies resolved.
