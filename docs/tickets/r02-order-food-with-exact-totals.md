# [Story] R02 — Select food and see exact or partial totals

**Feature ID:** R02

**Phase:** 3 — Participant

**Labels:** Pending project label confirmation

**GitHub Issue:** [#25](https://github.com/Capco-Thailand/LINE-appointment/issues/25)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** Medium — Incorrect menu validation or money arithmetic can misstate order amounts.

**State:** Not Started

## Summary and objective

Let GOING participants choose quantities and notes from the event menu and see meaningful Thai price information.

## User story or requirement

As a GOING participant, I can select food when enabled and tell which portion of my total is known.

## Business or technical context

Use integer satang, event-scoped menu IDs and explicit unknown pricing. Restrict sensitive notes to the response owner and organizer. Preserved inactive orders remain historical records. [Database design](../../customer-requirement/docs/DATABASE.md) · [API proposal](../../customer-requirement/docs/API.md) · [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-009 — A GOING participant shall be able to save selected same-event items, quantities and optional notes.
- [ ] AC-010 — A participant’s attempt to create a menu item or submit another event’s item shall be rejected.
- [ ] Quantity zero shall leave the item unselected. A GOING response shall allow an empty order.
- [ ] AC-016 — The server shall return the exact line-item sum when every selected item has a price.
- [ ] AC-017 — The UI shall show a labeled known subtotal for mixed prices and an unspecified-price state for all unknown prices.
- [ ] AC-040 — A previously ordered disabled item shall remain visible as unavailable with its existing order preserved.
- [ ] AC-050 — Unknown, zero and fractional-baht prices shall remain distinct during storage and calculation.

## Scope and out of scope

- **In scope.** Food selection, quantities, notes, inactive-item preservation, exact totals and Thai warnings.
- **Out of scope.** VAT, service charges, discounts, cost splitting, and payment reset implementation.

## Dependencies

[F04 Prove D1 atomicity and concurrency locally](f04-prove-local-d1-atomic-writes.md), [O02 Manage restaurant details and event menus](o02-manage-restaurant-and-menu.md), [R01 Submit an RSVP within event capacity](r01-submit-rsvp-with-capacity-guards.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

Open question: Confirm Q-03 for reducing or removing a previously selected inactive item. Confirm Q-04 for feature toggles after responses. Validate proposed amount transport P-05.

## UX handoff references

Food selection, quantity controls, item notes, inactive items, and partial or unknown totals. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#response-and-payment) · [Prototype 1](../../design/page/response.html#response-form). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
