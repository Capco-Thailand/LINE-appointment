# [Story] P01 — Reset payment status when the order obligation changes

**Feature ID:** P01

**Phase:** 4 — Payment and shared dashboard

**Labels:** Pending project label confirmation

**GitHub Issue:** [#26](https://github.com/Capco-Thailand/LINE-appointment/issues/26)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — A stale or partial reset can misrepresent who still needs to pay.

**State:** Not Started

## Summary and objective

Keep self-reported payment consistent when orders, prices, or eligibility change.

## User story or requirement

Participants see the effect of an order change before saving. Organizers see the count of affected paid responses before applying a price change.

## Business or technical context

Apply PRD §9’s exact and conservative-reset rules. Price, affected response resets and revisions commit together. Bind confirmation to current data and advance payment revision when the obligation changes, including on an unpaid response. [Database design](../../customer-requirement/docs/DATABASE.md) · [Technical design](../../customer-requirement/docs/TDD.md) · [API proposal](../../customer-requirement/docs/API.md) · [Decision log](../../customer-requirement/docs/DECISIONS.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-022 / AC-023 — Increasing or decreasing a paid user’s food total shall reset their status to UNPAID.
- [ ] AC-024 — A note-only edit shall preserve payment status.
- [ ] A guest-only edit shall preserve payment status when the food obligation stays the same.
- [ ] AC-025 — An edit with the same fully known total shall preserve payment status.
- [ ] AC-026 / AC-050 — Changing unknown items, their quantities, or price completeness shall reset affected PAID responses to UNPAID.
- [ ] The server shall advance payment revision on obligation changes even when the response is already UNPAID.
- [ ] Leaving GOING shall reset the response to UNPAID.
- [ ] AC-027 — A confirmed organizer price change shall reset only the affected paid responses.
- [ ] A stale confirmation shall be rejected without changing prices, orders or payment state.
- [ ] AC-041 / AC-047 — A price change racing with a payment update shall never leave PAID against a superseded obligation.
- [ ] AC-046 — A batch failure shall roll back the price change and every related reset together.
- [ ] An affected participant shall see an in-app reset notice on return after an organizer price change resets their status.

## Scope and out of scope

- **In scope.** Pure comparison logic, previews, confirmation, atomic reset and revision integration, and in-app notices.
- **Out of scope.** LINE notifications, payment toggles, money movement or refunds.

## Dependencies

[F04 Prove D1 atomicity and concurrency locally](f04-prove-local-d1-atomic-writes.md), [O02 Manage restaurant details and event menus](o02-manage-restaurant-and-menu.md), [R03 Edit and save the current user’s response atomically](r03-save-and-refresh-own-response.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

Open question: Confirm Q-12 for notices when a user was already unpaid. Review the proposed preview contract P-06. Integrate this before enabling payment-affecting published mutations.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Exercise both price/payment interleavings and a null-to-zero change with an unchanged known subtotal.

## UX handoff references

Order reset warning, price change impact preview, conflict and return notice. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#response-and-payment) · [Prototype 1](../../design/page/response.html#payment) · [Prototype 2](../../design/page/organizer.html#price-impact). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
