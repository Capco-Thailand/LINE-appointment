---
title: Gathering MVP experience
status: draft
---

# Gathering MVP experience

The primary path is create and publish → share → sign in → RSVP and order → view summaries → finish. The PRD and accepted ticket requirements govern behavior. Each mockup uses synthetic data and shows the interaction without a live LINE channel or server. [PRD v1.1](../customer-requirement/PRD.md) · [Prototype index](page/index.html)

## Access and home

**A01–A03.** The share entry retains the intended destination through LINE sign-in. Consent denial and provider errors offer a retry. An expired session prompts sign-in again. Invalid or inaccessible invitations use generic Thai copy without event details. Sign-out returns to sign-in. The server owns token verification, access decisions and session validity. [Access preview](page/access.html)

**A04.** Created shows events owned by the viewer. Joined is based on a submitted RSVP. Past shows accessible completed and cancelled events with read-only status. Every signed-in user sees the create action. [Home preview](page/home.html)

## Organizer

**O01–O02.** The owner edits draft details, restaurant, menu and configuration. Group fields by event details, food and settings. Show the difference between a missing price and ฿0.00. A disabled menu item keeps its previous order history. Show field errors beside the controls and preserve draft inputs. [Organizer preview](page/organizer.html)

**O03–O04.** Preview presents publish requirements before a share link becomes available. When food is enabled, publishing requires restaurant and active menu details. A published event offers LINE sharing and a copy fallback. An owned duplicate opens as an independent draft with a fresh identity and empty date, deadline and response history. [Organizer preview](page/organizer.html)

**O05.** Management shows the effective event state and the owner actions allowed in that state. Show explicit controls for reopening and cancelling, with a consequence before a destructive confirmation. Show terminal events as read-only. The exact CLOSED field allowlist remains under review. [Organizer preview](page/organizer.html)

## Response and payment

**R01–R03.** A participant chooses one response. GOING reveals a headcount that includes the participant and offers food when enabled. Keep the personal response and any pending changes visible. Show server capacity or deadline conflicts with a recovery action. Preserve edits across recoverable failures. Distinguish exact, partly known and unknown totals. Preserve history for disabled items while eligibility to edit their quantities is under review. [Response preview](page/response.html)

**P01.** When a change affects a previously reported payment, explain the reset before confirming. Organizers preview the affected paid count before applying a price change. A stale preview requires fresh values. Notify affected participants in the app on return. [Response preview](page/response.html) · [Organizer preview](page/organizer.html)

**P02.** Expose a payment action to the eligible response owner as a self-report. An unknown amount can still be eligible. CLOSED allows eligible payment updates. The UI hides disabled tracking and shows terminal states read-only. When a payment revision is stale, prompt for the latest state. [Response preview](page/response.html)

## Dashboard and history

**P03.** The dashboard shows participant, food and payment summaries to authorized viewers, including those who have yet to RSVP. People and accounts have separate totals. Food and payment summaries use GOING responses. Show known-only totals, missing prices and a no-payment-data state when no account is GOING. Keep sensitive notes within the permitted view. [Dashboard preview](page/dashboard.html)

**P04.** Copy the latest permitted summary and omit restricted notes. Completion warns about unpaid GOING accounts while allowing the owner to continue. Completed and cancelled events appear in read-only history. [Dashboard preview](page/dashboard.html) · [Organizer preview](page/organizer.html) · [Home preview](page/home.html)

**P05.** Show Thai loading, empty, error and conflict states as close as possible to their actions. Support narrow layouts, wrapping Thai copy, programmatic labels, keyboard focus and announced results. Analytics contract and privacy approval are tracked in the ticket. [Core previews](page/index.html)

## UI01 shared event header

- Show the same status, event name and available date and place details on the response and dashboard routes. Keep the current event facts, organizer actions and return path from Home or Past available where applicable.
- Use links between the canonical views. Identify the destination on direct navigation and move focus to its heading when switching views. Browser Back returns to the prior view. Preserve unsaved response fields in memory when switching between these two views for the same event and session.
- Refresh the active view without submitting edits. Retain the last available facts and the pending draft during refresh or a recoverable failure. Announce loading, success or failure in Thai and allow retry. Reconcile a server state change with the current access and lifecycle rules.
- Before event data arrives, show loading or a retryable initial error. Use a generic unavailable screen for denied access. Terminal events show the read-only history status and use the Past return path. Sign-out and expired-session recovery use the existing access flow.
- Put the `ข้อมูลส่วนบุคคล` disclosure after the event content when D03 provides approved copy. Apply the existing theme and header identity while the proposed rebrand is under review.

The preview represents navigation and asynchronous states with synthetic data. [Response](page/rsvp-event.html#response) · [Attendance](page/rsvp-event.html#attendees) · [Loading](page/rsvp-event.html?scenario=loading#response) · [Initial failure](page/rsvp-event.html?scenario=initial-error#response) · [Refresh failure](page/rsvp-event.html?scenario=refresh-error#response) · [Unavailable](page/rsvp-event.html?scenario=unavailable#response) · [Read-only history](page/rsvp-event.html?scenario=history#response) · [Organizer](page/rsvp-event.html?scenario=organizer#attendees)

## UI02 RSVP form states

- An unanswered event starts unselected. Save becomes available after the participant picks `ไป`, `ยังไม่แน่ใจ` or `ไม่ไป` and completes the applicable fields. Non-going choices hide guest and food controls. Preserve the existing server-side confirmation for leaving GOING with saved orders.
- For GOING, show additional guests first and the total including the respondent separately. Zero additional guests means one person in the current API. Omit the stepper when additional guests are disabled. Respect the currently available total and keep the draft available when the server rejects a save, including after a capacity or revision change.
- Show menu items only when the event allows ordering and the participant is going. Use labeled increments, decrements and a numeric field. Show optional notes for a positive quantity. Keep previously ordered inactive items visible and allow only the existing retain, reduce or remove operations.
- Show the selected lines with their amounts, including a genuine zero price. An empty order has its own message. For partial prices, label the known subtotal and explain that the amount is incomplete. For all-unknown prices, show `ยังไม่ระบุราคา`. One ฿60.00 item plus one ฿75.00 item displays ฿135.00.
- Preserve the existing payment-reset preview and order-removal confirmations. Cancelling retains the saved state and returns to the draft. During a pending save, disable changes and repeated submission and announce progress. Display Thai failure and retry guidance in place without clearing the draft.

The preview uses synthetic data. [Unanswered](page/rsvp-form.html) · [Editing](page/rsvp-form.html?scenario=editing) · [Guests disabled](page/rsvp-form.html?scenario=no-guests) · [Food disabled](page/rsvp-form.html?scenario=no-food) · [Price and inactive-item states](page/rsvp-form.html?scenario=prices) · [Capacity recovery](page/rsvp-form.html?scenario=conflict) · [Confirmation](page/rsvp-form.html?scenario=paid)

## UI03 saved response and editing

- With no saved response, show the UI02 form. After a confirmed save or a normal return with a saved response, show the saved summary. Display the create and update times, attendance, and the additional guests and inclusive total for GOING. Show the signed-in participant's own order lines and notes. Distinguish empty, zero, partial and unknown prices using the saved response view. A successful write announces confirmation and moves keyboard focus to that result. A normal return loads the current saved response.
- For an open event, `แก้ไขคำตอบ` opens the UI02 form with the saved values and focuses its heading. A same-event pending draft takes precedence over those defaults. Keep drafts across the response and attendee views within the same event and session. Cancelling editing returns to the prior saved summary. Existing food removal and payment reset confirmations still apply.
- Keep the draft visible during a pending save. Prevent repeated submission. A recoverable failure leaves the saved snapshot unchanged and keeps edited values available. A stale response or event revision requires refresh and review before a retry. Deadline or lifecycle rejection keeps the draft available for review and makes it read-only while responses are closed. Maintain generic access recovery when the event or session is unavailable.
- Closed, completed and cancelled events retain a read-only saved response. Eligible closed events allow the existing payment self-report. Completed and cancelled events display eligible payment history without controls. Keep applicable reset notices and separate payment feedback. Hiding disabled food or payment uses the existing authorized response view.
- The next dashboard read after a successful response update reflects the confirmed state. The design preview uses synthetic values to illustrate these transitions. The implementation checks the real response, dashboard, lifecycle, payment and access behavior against the existing API.

[Saved response](page/rsvp-saved.html) · [Confirmed](page/rsvp-saved.html?scenario=confirmed) · [Partial price](page/rsvp-saved.html?scenario=partial) · [Stale edit](page/rsvp-saved.html?scenario=stale) · [Failed save](page/rsvp-saved.html?scenario=failed) · [Deadline during editing](page/rsvp-saved.html?scenario=deadline) · [Closed and eligible payment](page/rsvp-saved.html?scenario=closed) · [Completed](page/rsvp-saved.html?scenario=completed) · [Cancelled](page/rsvp-saved.html?scenario=cancelled) · [Payment reset](page/rsvp-saved.html?scenario=reset)

## UI04 attendance filters and navigation

- Show whole-event going accounts, additional guests and people. Two going responses with headcounts one and two give 2 accounts, 1 guest and 3 people. MAYBE and NOT_GOING contribute zero to those totals. Use the dashboard aggregate fields and exact arithmetic.
- Filters cover all responses, GOING, MAYBE and NOT_GOING. Use the existing whole-event account counts for their labels. When a filter is selected, start at the first participant cursor. Skip pages without matches while loading the first or next matching page. Keep a usable previous control for already visited matching pages. Zero matches show a Thai empty state. When the final cursor has been inspected, there are no more results to load.
- Keep the selected filter on refresh and restart cursor navigation from the first page. Loading and recoverable failure preserve the latest available results for the current filter. Expose retry at the failed operation. Ignore abandoned requests when the filter, event or access changes.
- Show the permitted photo or initials, name, status and additional guests for GOING. Keep the response time and available orders reachable. Only the server-authorized response owner or organizer can see private order notes. Copy actions use the existing whole-event summaries and exclude private notes. The `ผู้จัด` badge is deferred pending a trusted per-row field.
- The dashboard is available before RSVP and in permitted terminal history. Keep original access and session handling, unactionable unavailable screens, read-only history, and the existing food and payment sections. A participant filter applies to the participant list only.

[Attendee reference](page/rsvp-attendees.html) · [Later-page matches](page/rsvp-attendees.html?scenario=multipage) · [No responses](page/rsvp-attendees.html?scenario=empty) · [Refresh failure](page/rsvp-attendees.html?scenario=refresh-error) · [Page retry](page/rsvp-attendees.html?scenario=page-error) · [Before responding](page/rsvp-attendees.html?scenario=unanswered) · [Unavailable](page/rsvp-attendees.html?scenario=unavailable) · [Read-only history](page/rsvp-attendees.html?scenario=completed)

## UI05 RSVP visual review

- Use the same event fixture for the supplied comparison: มื้อกลางวันกับเพื่อน, Central World, 9 December 2569 at 14:20. The editing reference has zero additional guests, ข้าวผัด and กะเพราไก่ at one each with notes, and a ฿135.00 total. The attendee reference has 2 going accounts, 1 additional guest and 3 people.
- The unanswered form offers ไป, ยังไม่แน่ใจ and ไม่ไป. With food enabled, the unanswered view may show an empty summary. Guest and food inputs require ไป and the applicable event setting. Preserve the existing stepper bounds, notes, amount states, save confirmation, feedback, and draft recovery.
- The saved summary includes recorded times and the eligible payment region. Keep existing edit, access recovery and read-only rules. The attendees view includes the ยังไม่แน่ใจ filter, permitted response details, paging, and food, payment and copy actions.
- Use existing note visibility and access rules. The `ผู้จัด` row badge depends on a trusted role field. Use D03-approved disclosure copy when available. Use the `มาจอย` identity for the four signed-in RSVP views. Other routes retain their existing branding.
- Compare the implemented views with the supplied PNGs on mobile and desktop using the synthetic review fixture. Verify wrapping and action targets of at least 44 px at 320 px and again with 200% text. Check keyboard focus along both navigation paths and rerun live RSVP, access and payment regressions.

[Unanswered](page/rsvp-form.html?appearance=ui05) · [Editing](page/rsvp-form.html?appearance=ui05&scenario=editing) · [Submitted](page/rsvp-saved.html?appearance=ui05&scenario=confirmed) · [Attendees](page/rsvp-attendees.html?appearance=ui05)

## Decisions awaiting review

The mockups show settled behavior. The following choices still govern the affected ticket contracts. Record accepted answers in the existing decision log.

| IDs | Decision |
| --- | --- |
| Q-01, Q-04, P-09 | Required draft fields, feature toggles after responses, and reducing capacity |
| Q-02, Q-03, P-05 | Order retention when leaving GOING, editing inactive quantities, and amount/date presentation |
| Q-05 | CLOSED edit allowlist and explicit reopening |
| Q-07, Q-12, P-06 | Payment eligibility, reset notice when already unpaid, and preview confirmation contract |
| Q-08, P-03, P-04 | Forwarded or cancelled link access, session duration, and access-grant persistence |
| P-08 | Proposed green theme and mobile navigation |

[Customer decisions](../customer-requirement/docs/DECISIONS.md) · [Customer UX proposal](../customer-requirement/docs/UX_UI.md)
