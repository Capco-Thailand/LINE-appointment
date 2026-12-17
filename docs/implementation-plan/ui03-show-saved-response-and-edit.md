---
title: 'UI03 Show the saved response and let participants edit it'
type: feature
ticket: UI03
created: '2026-12-17'
status: built
baseline_revision: 7d30ecb830ff3fdfd46004408cab27b59f2e58f0
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 1
context:
  - docs/tickets/ui03-show-saved-response-and-edit.md
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - docs/UX_THEME_FOUNDATION.md
  - design/DESIGN.md
  - design/EXPERIENCE.md
  - design/page/rsvp-saved.html
  - customer-requirement/docs/API.md
---

**Ticket:** docs/tickets/ui03-show-saved-response-and-edit.md

**Issue:** [#80](https://github.com/Capco-Thailand/LINE-appointment/issues/80)

<frozen-after-approval reason="Accepted UI03 intent">

## Intent

**Traces:** UI03-AC1–UI03-AC5, FR-013–FR-018, FR-020, FR-022, AC-012 and AC-030.

**Problem.** After saving, participants see both the latest response and the editable form. They need to recognize what was saved and choose when to edit it.

**Approach.** Show the confirmed summary by default, with an explicit transition to the UI02 form. Retain the existing response, payment and event contracts.

## Boundaries & Constraints

**Always.** Use the current authorized response snapshot. Preserve event and response revision checks, same-event draft isolation, confirmation, duplicate-save protection, and eligible closed-event payment.

**Scope.** The participant's own response, recovery and payment display. UI04 owns attendee presentation. The existing routes and API govern all reads and writes.

## I/O & Edge-Case Matrix

| ID | State or action | Expected result |
| --- | --- | --- |
| UI03-AC1 | Unanswered, confirmed save, or return | An unanswered open event shows the form. A confirmed save shows the summary and announces success. A return shows the saved summary without a new success announcement. Show saved attendance, GOING guest and people counts, both saved times, own order lines and notes. Distinguish empty, zero, partial and unknown amounts. |
| UI03-AC2 | Edit, stale write, or deadline | Edit focuses the UI02 form and starts from saved values or a same-event draft. Confirm applicable payment resets and order removal. Stale writes keep the draft and require refresh and review even after switching event views. Deadline closure keeps a clearly labeled read-only draft and blocks submitting it. |
| UI03-AC3 | Closed, completed, cancelled | Keep RSVP read-only. Retain eligible payment reporting for closed events and read-only payment history for terminal events, including reset notices when applicable. |
| UI03-AC4 | Confirmed update or failed attempt | The next dashboard read reflects the confirmed update. A failed write keeps the editor recoverable and preserves the prior saved response. |
| UI03-AC5 | Keyboard or narrow viewport | Fit at 320 and 1280 px and at 320 px with 200% text. Keep visible focus and 44 px actions. Focus the confirmed result or editor heading at the corresponding transition. |

</frozen-after-approval>

## Code Map

- `src/client/event-rsvp.tsx` owns the response snapshot, save, confirm, error refresh and payment. Keep `accept` and `reconcile` ordering. A successful PUT awaiting reconciliation keeps its existing refresh recovery. Separate the confirmed snapshot from the editable draft.
- `src/client/event-response-draft.tsx` provides same-event/session edits, delayed access and closure, pending save and detached feedback. Keep explicit edit state and the stale-retry gate in this scope. Collapse after a confirmed save when no newer edits need review.
- `src/client/event-rsvp-food.tsx` owns `SavedFood` and `FoodFields`. Reuse exact satang formatting for saved line amounts and the server's saved total. Keep UI02 inputs, selection rules and pending behavior. Use `src/client/styles.css` with the existing theme.
- `src/client/event-access.tsx` and `event-dashboard.tsx` already coordinate canonical snapshots and fresh dashboard reads. Exercise those seams through navigation.

## Tasks & Acceptance

- [x] UI03-AC1, AC4, AC5. In `tests/browser/ui03-saved-response.spec.ts`, add `UI03 saved summary and keyboard edit`. Run `npm run test:routing -- --grep 'UI03 saved summary and keyboard edit'`. Expect Red on the visible editor after a confirmed write or missing edit action. Verify a paused first save, GOING counts, times, two food lines totaling ฿135.00, own notes, persisted reload, explicit edit, edit cancel and next dashboard read. Capture the app and reviewed preview at 320 and 1280 px and check 200% text with a long Thai label.
- [x] UI03-AC1, AC3. In the same spec add `UI03 saved amounts and payment history`. Run `npm run test:routing -- --grep 'UI03 saved amounts and payment history'`. Expect Red on the saved panel treating an empty order as a total. Cover MAYBE, NOT_GOING, empty, free, partial and unknown pricing, an eligible closed payment update, terminal history and an applicable reset notice. A known ฿0.00 subtotal with an unknown line remains partial.
- [x] UI03-AC2, AC4. Add `UI03 stale and failed saves keep the draft` and `UI03 deadline keeps a read-only draft`. Run `npm run test:routing -- --grep 'UI03 stale and failed|UI03 deadline'`. Expect Red on loss of the stale refresh requirement after navigation, and loss of the visible draft on closure. Exercise real revision and lifecycle rejection, controlled request failure, re-entry after switching views, unsaved value preservation and unchanged saved data. Verify reopen and retry, and retain the existing payment-preview and order-removal regression assertions.

## Implementation Notes

- The requester approved this plan on 2026-12-17. Implement in the isolated checkout at `/tmp/line-ui03-ticket-EdNchF` on `feature/ui03-saved-response`. Run commands with that checkout as the working directory. The original workspace contains unrelated changes. Run Chromium and the local fixture Worker outside the macOS sandbox if necessary, as in UI02.

## Plan Change Log

## Review Triage Log

| Finding | Verdict and route | Evidence |
| --- | --- | --- |
| Confirmed write awaiting reconciliation showed stale or empty response details | Medium, patch | The successful PUT clears the submitted draft. Failed reconciliation leaves the prior snapshot available to render. Show refresh recovery until an accepted snapshot is available. |
| Closed draft hid an unsaved note at quantity zero | Medium, patch | A saved order makes `pendingNoteWithoutOrder` false even when its edited quantity is zero. Preserve that edited note for read-only review. |
| Edit focus dropped on automatic deadline closure | Medium, patch | The event route timer switches to closed. The Edit action unmounts outside the original form focus tracker. Include the action in focus recovery. |
| Confirmed payment reset still exposed the prior payment snapshot | Medium, patch | The old paid state could remain actionable during refresh recovery. Hide it until a fresh snapshot establishes the reset status. The focused case confirms a paid order reset and then forces a reconciliation failure. |
| Review evidence paths were checkout-local | Plan metadata | Replace checkout-specific links with scenario names. Gathering quality uploads the complete report, and the implementation PR will link that archive after CI. |


## Design Notes

Separate a normal return from actual save feedback. Explicit edit cancellation returns to the last accepted response and clears the discarded draft. A closed draft remains separate from the saved facts, with its original inputs visible for review. Restore the edit action after explicit reopening and recovery. Keep the reset notice with payment history. Keep existing response, UI01 and UI02 browser behaviors covered when adding explicit edit actions to their normal entry points.

## Verification

- `npm run check`
- `npm run test:routing -- --grep UI03`
- `npm run test:routing`
- Record Red and Green and link criteria to Playwright report evidence. Attach paired app and approved preview screenshots.


### Browser evidence

Chromium 159.0.8154.6 ran the six UI03 scenarios on 2026-12-17 against the built preview and the real application API with synthetic D1 fixtures. The implementation checkout is based on `7d30ecb830ff3fdfd46004408cab27b59f2e58f0`.

| Criterion | Browser result |
| --- | --- |
| UI03-AC1 | Passed. The first PUT pauses with saving feedback and no duplicate write. Its success opens the confirmed summary with the saved counts, two timestamps, own notes and ฿135.00 total. Reload opens the summary without a new success message. MAYBE, NOT_GOING, empty, free, partial and unknown amounts are covered, including a partial ฿0.00 subtotal. `UI03 saved summary and keyboard edit` · `UI03 saved amounts and payment history` |
| UI03-AC2 | Passed. Explicit edit restores saved values and cancellation discards changes. Stale menu and own-response revisions, confirmation, order removal and a real deadline rejection preserve the draft. Switching views retains the refresh requirement and read-only fields. A closed draft retains its own edited note even at quantity zero. Reopening through the lifecycle API restores Edit and allows the retained draft to be submitted. `UI03 stale and failed saves keep the draft` · `UI03 deadline keeps a read-only draft` |
| UI03-AC3 | Passed. A closed event retains eligible payment reporting. Completed and cancelled history keeps the saved payment status and any applicable reset notice while withholding payment and RSVP actions. `UI03 saved amounts and payment history` |
| UI03-AC4 | Passed. The next attendee dashboard read reflects the confirmed headcount. A controlled connection failure leaves the editor and previous saved response available, and a manual retry succeeds. The R03 and UI03 cases verify refresh recovery for an existing and a first confirmed write. A confirmed paid-order reset with a failed refresh leaves the prior payment state out of view until the latest snapshot arrives. `UI03 saved summary and keyboard edit` · `UI03 stale and failed saves keep the draft` |
| UI03-AC5 | Passed. The confirmed result and editor heading receive focus, and Tab reaches Edit from the focused result. Automatic deadline closure moves focus from Edit to the read-only response notice. All measured visible actions meet 44 × 44 px. The paired captures show readable wrapped labels and no horizontal overflow at 320 px, 1280 px and 320 px with 200% text. `UI03 saved summary and keyboard edit` |

### Red and Green

- `npm run test:routing -- --grep 'UI03 saved summary and keyboard edit'` reproduced the editor remaining mounted after the confirmed save. The same scenario passed with the saved summary and edit transition.
- `npm run test:routing -- --grep 'UI03 saved amounts and payment history'` reproduced the empty order displaying `ยอดรวม ฿0.00`. The same scenario passed with the empty state, exact line totals and payment history.
- `npm run test:routing -- --grep 'UI03 stale and failed|UI03 deadline'` reproduced Save becoming enabled after a stale draft switched views and the absence of the read-only draft after a real closure rejection. Both scenarios passed with scoped recovery and the read-only draft.

- `npm run check` passed lint, strict type checking, 96 Node tests and the production build.
- `npm run test:routing -- --grep UI03` passed 6 of 6 scenarios. The focused report includes the paired application and reviewed preview screenshots at each size and screenshots of the recovery and payment states.
- `npm run test:routing` passed 90 of 90 scenarios, including the existing R01, R02, R03, P01, P02, UI01 and UI02 coverage. The complete report archive passed its integrity check.

### Visual comparison

The paired captures show the confirmation, saved attendance and headcount, food lines and total, timestamps, and Edit action in the same order as the reviewed preview. The live view includes the event header, current participation totals and a separate self-reported payment section. In the 320 px layout, the long Thai dish name and both timestamps wrap within the card. Keyboard focus remains visible on Edit.

Gathering quality uploads the full Playwright HTML report with the paired captures. The implementation PR will link to that archive after CI.
