# [Story] P03 — Show live attendance, food and payment summaries

**Feature ID:** P03

**Phase:** 4 — Payment and shared dashboard

**Labels:** Pending project label confirmation

**GitHub Issue:** [#30](https://github.com/Capco-Thailand/LINE-appointment/issues/30)

**Product context:** [PRD v1.1](../../customer-requirement/PRD.md) · [Customer backlog](../../customer-requirement/TASKS.md)

**Risk:** High — An authorization or aggregation error can expose private notes or misstate attendance and payment.

**State:** Not Started

## Summary and objective

Give authorized event viewers a current, privacy-filtered picture of the gathering.

## User story or requirement

As an authorized viewer, I can see attendance and food summaries and, when enabled, the payment summary.

## Business or technical context

Compute summaries across all qualifying records. Distinguish account count from people, and apply note visibility in server responses. Participation status and payment eligibility have different roles in the shared view. [API proposal](../../customer-requirement/docs/API.md) · [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [Security guide](../../customer-requirement/docs/SECURITY.md) · [Acceptance test plan](../../customer-requirement/docs/TEST_PLAN.md)

## Acceptance criteria

- [ ] AC-014 — GOING responses of two and three people shall display five attendees across two accounts.
- [ ] AC-017 — Mixed pricing shall show a labeled known subtotal and the number of unknown-price items.
- [ ] AC-018 — An authorized viewer shall be able to open the dashboard without responding GOING.
- [ ] AC-029 — Non-GOING responses shall be excluded from attendance headcount, food and payment aggregates.
- [ ] AC-039 — Disabled payment tracking shall hide the payment section.
- [ ] Payment completion shall use GOING accounts as the denominator and show the empty state when there are none.
- [ ] Sensitive notes shall be visible only to the author of the response and the event organizer.
- [ ] The dashboard shall refresh on entry and after a successful relevant mutation.

## Scope and out of scope

- **In scope.** Participant rows, food totals, payment progress, privacy and current data refresh.
- **Out of scope.** Automatic LINE group membership, payment receipts and push notifications.

## Dependencies

[A03 Enforce ownership and shared-link access](a03-enforce-event-access.md), [R03 Edit and save the current user’s response atomically](r03-save-and-refresh-own-response.md), [P02 Let eligible participants report their own payment status](p02-report-own-payment-status.md).

## Related subtasks

None planned.

## Accepted decisions and readiness

The requirements and UX handoff merged in [PR #16](https://github.com/Capco-Thailand/LINE-appointment/pull/16). Open product decisions remain implementation dependencies.

An approved implementation plan is required before development under the POD 4 workflow. [Plan approval](../../foundation/docs/TICKETING.md#plan-approval-for-high-risk-and-critical-bugs)

Additional verification. Verify pagination changes the displayed participant rows while leaving aggregate totals consistent.

## UX handoff references

Participants, food, payments, unknown-price, zero-GOING and disabled-section states. Handoff merged in PR #16. [Visual design](../../design/DESIGN.md) · [Experience handoff](../../design/EXPERIENCE.md#dashboard-and-history) · [Prototype 1](../../design/page/dashboard.html#summaries). [Customer UX proposal](../../customer-requirement/docs/UX_UI.md) · [UX handoff standard](../../foundation/docs/DESIGN_STANDARD.md#bmad-ui-handoff)

## Definition of Done

- [ ] Acceptance criteria satisfied with applicable test evidence.
- [ ] Relevant documentation and progress updated.
- [ ] Code review and required checks completed where applicable.
- [ ] Related Issue and PRs linked, with handover recorded.
- [ ] Blocking dependencies resolved.
