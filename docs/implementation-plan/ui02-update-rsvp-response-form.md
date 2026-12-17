---
title: 'UI02 Update the RSVP response form'
type: feature
ticket: UI02
created: '2026-12-17'
status: built
baseline_revision: 1cb8e37b8d3f9cb83d8ee9c27cdaad0d3d66813c
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context:
  - docs/tickets/ui02-update-rsvp-response-form.md
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - docs/UX_THEME_FOUNDATION.md
  - design/DESIGN.md
  - design/EXPERIENCE.md
  - design/page/rsvp-form.html
  - customer-requirement/docs/API.md
---

**Ticket:** docs/tickets/ui02-update-rsvp-response-form.md

**Issue:** [#76](https://github.com/Capco-Thailand/LINE-appointment/issues/76)

<frozen-after-approval reason="Accepted product intent">

## Intent

**Traces:** UI02-AC1–UI02-AC5, FR-013–FR-017 and FR-020.

**Problem.** The current RSVP form accepts total headcount and direct food quantities. Participants need the reviewed Thai form with additional-guest and food steppers and a live order summary.

**Approach.** Update the form inside the existing UI01 event view and keep the authorized RSVP and order transaction.

## Boundaries & Constraints

**Always.** Preserve the three RSVP states, authorization, lifecycle, concurrency checks, same-event draft retention and server confirmation rules. Use integer satang and the current pricing contract.

**Out of scope.** Server or API changes, menu management, payment reporting, the UI03 saved-response redesign and the UI04 attendee list.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected behavior |
| --- | --- | --- |
| UI02-AC1 | Unanswered, GOING, MAYBE, or NOT_GOING | Start unselected with Thai guidance and disabled save. Offer `ไป`, `ยังไม่แน่ใจ`, and `ไม่ไป`. Guest and food fields appear only when eligible. A non-GOING submit uses zero headcount and omits food selections. |
| UI02-AC2 | Guest stepping, a cap change, or a server rejection | Display additional guests and total people separately. Zero additional guests sends a headcount of one. Steppers respect current limits. An invalid draft can be corrected, and a server rejection preserves it with Thai recovery feedback. |
| UI02-AC3 | Food selection, pricing, or menu changes | Use labeled quantity controls and optional notes. ฿60.00 plus ฿75.00 shows ฿135.00. Distinguish empty, free, partial and all-unknown amounts. Previously ordered inactive items can retain or decrease the saved quantity. |
| UI02-AC4 | Leaving GOING, a payment-reset preview, or an in-flight save | Existing confirmations apply. Cancelling retains saved data. Pending and disabled controls explain their state and prevent repeated saves. |
| UI02-AC5 | Narrow viewport, enlarged text, and keyboard input | Fit at 320 px and desktop, including 200% text at 320 px. Use programmatic labels, visible focus, 44 px applicable targets and live validation and save feedback. |

</frozen-after-approval>

## Code Map

- `src/client/event-rsvp.tsx` owns the form, save and confirmations. `event-response-draft.tsx` keeps same-event edits and tracks pending saves across remounts. Guard repeat writes across views while allowing newer unsaved edits on return. Keep saved-status labels as-is and use the new labels in the editable form.
- `src/client/event-rsvp-food.tsx` owns food lines, inactive limits and notes. Reuse `foodAmount` and `formatSatang` from `src/shared/event-response.ts` for exact amounts. Keep saved orders and payment presentation separate from the editing summary.
- `src/client/styles.css` provides themed actions and state styles. Reuse a labeled stepper across guest and food rows, retaining numeric input and field-level recovery.

## Tasks & Acceptance

**Execution**

- [x] **UI02-AC1, AC2 and AC5.** Add `UI02 RSVP choices and guest totals` in `tests/browser/ui02-rsvp-form.spec.ts`. Run `npm run test:routing -- --grep "UI02 RSVP choices and guest totals"`. Expect Red on enabled save before selection or the absent additional-guest stepper. Verify choice eligibility, caps and correction, outbound total headcount including zero additional guests, capacity rejection with draft retention, keyboard focus and narrow layouts.
- [x] **UI02-AC3.** Add `UI02 food quantities and exact previews` in the same spec. Run `npm run test:routing -- --grep "UI02 food quantities and exact previews"`. Expect Red on the missing labeled steppers and order lines. Verify the combined ฿135.00 order, notes, empty and free selections, partial and all-unknown prices, disabled food selection, and an inactive item at its saved limit.
- [x] **UI02-AC4 and AC5.** Add `UI02 preserves the draft through confirmations and pending saves`. Run `npm run test:routing -- --grep "UI02 preserves the draft through confirmations and pending saves"`. Expect Red on missing pending guidance or a repeat save after a view switch. Verify expected preview and application requests, cancellation without persistence, ignored repeat submission, Thai announcements and signed-in route retention. Keep existing response and UI01 browser assertions about persisted headcount and RSVP states when updating their input labels and values.

**Acceptance**

Each matrix criterion maps to a browser result or a documented check with synthetic data. Capture app and reviewed preview screenshots at 320 and 1280 px. Measure the form at 320 px with 200% text and keep the full Playwright report.

## Implementation Notes

- The requester approved this plan on 2026-12-17. Implement in the isolated checkout at `/tmp/line-ui02-ticket-Jld7OR` on `feature/ui02-rsvp-form`. Use that checkout as the working directory. The original workspace contains unrelated drafts.
- The isolated checkout has the pinned Foundation submodule and the existing dependencies. Local Chromium and the disposable Worker may need execution outside the macOS sandbox. Use synthetic fixtures and the project's Playwright server.

## Plan Change Log

## Review Triage Log

BMad quick review completed on 2026-12-17. All findings were resolved.

| Finding | Resolution and evidence |
| --- | --- |
| A delayed closure could leave the remounted response writable | Keep the closure in the same-event draft scope. The delayed-closure browser test verifies a read-only response and a usable explicit refresh. |
| A delayed save or preview denial could leave a stale event visible | Recover 401 and 404 in the active event scope. Three browser tests cover session recovery, revoked access and isolation from a previous sign-in. |
| Keyboard focus could leave a stepper at its limit | Keep the boundary buttons focusable with `aria-disabled` and block their actions. The guest and food tests exercise both limits and visible focus. |
| The resize fixture used only short food labels | Use a long Thai dish name throughout the editing form and capture the result at 320 px with 200% text. |
| The visual comparison lacked a written outcome | Compare the application and reviewed preview as described below. |


## Design Notes

Keep the raw additional-guest input in the existing route-scoped draft and convert once to the total-person API field on GOING submit. Compute the upper stepper bound as one less than the server’s inclusive headcount limit. Treat zero available seats as unavailable for GOING. If refreshed constraints exclude an edited count, keep the draft visible for correction and offer a solo correction when guests are disabled.

## Verification

- `npm run check`
- `npm run test:routing -- --grep UI02`
- `npm run test:routing`
- Attach paired captures and link the complete Playwright report from the implementation PR.


### Local verification evidence

Final verification completed on 2026-12-17 in Chromium 159.0.8154.6. The browser suite used synthetic fixtures and the project Worker in the implementation checkout based on `baseline_revision` above.

| Criterion | Browser scenario | Result |
| --- | --- | --- |
| UI02-AC1 | `UI02 RSVP choices and guest totals` | Passed. The unanswered form starts unselected. Selecting MAYBE or NOT_GOING hides guest and food controls and sends zero people without food orders. |
| UI02-AC2 | `UI02 RSVP choices and guest totals` | Passed. Steppers show additional guests and total people, a solo answer sends one person, a capacity rejection retains the draft, refreshed caps can be corrected, and a full event disables GOING. |
| UI02-AC3 | `UI02 food quantities and exact previews` | Passed. ฿60.00 and ฿75.00 yield ฿135.00. The summary and controls cover empty, free, partial and unknown prices, optional notes, inactive quantities and disabled ordering. |
| UI02-AC4 | `UI02 preserves the draft through confirmations and pending saves` and the existing `R01` order-removal scenario | Passed. The cancellation keeps the saved response, the paid departure submits the reviewed token and order-removal flag, and a forced repeat submit after a route switch is ignored while newer edits are retained. |
| UI02-AC5 | `UI02 RSVP choices and guest totals` and `UI02 food quantities and exact previews` | Passed. Browser measurements show no horizontal overflow at 320 and 1280 px or at 320 px with 200% text. Applicable controls measured at least 44 by 44 px. Keyboard focus, live validation and Thai save announcements passed. |

- `npm run check` passed lint, strict typecheck, 96 Node tests and the production build.
- `npm run test:routing -- --grep UI02` passed all seven UI02 scenarios. The original three focused Red runs exposed enabled save before selection, a missing food increment and enabled save after switching routes with a pending request.
- `npm run test:routing` passed all 84 browser scenarios, including the seven UI02 scenarios. The local report is generated at `playwright-report/index.html` in the checkout. The verified full archive is at `/tmp/line-ui02-final-evidence-9fobaU/ui02-playwright-report.zip`. The GitHub quality workflow uploads its report with the implementation run.

### Visual comparison

The paired captures at 320 and 1280 px show the reviewed order of Thai attendance choices, guest count, food controls, live summary and primary save action. At 320 px with 200% text, the application keeps the quantity controls in one row and wraps the long Thai dish label and notes without horizontal overflow. The application includes the live UI01 header and refresh control, current capacity and saved response when available. The mockup includes separate controls for switching between example scenarios.
