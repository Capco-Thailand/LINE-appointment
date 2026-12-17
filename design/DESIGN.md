---
name: Gathering
description: Thai-first mobile controls for coordinating a group event
status: draft
---

# Gathering visual design

## Brand & Style

Present each event as an easy-to-scan schedule and set of actions. Use plain Thai labels familiar from a group chat, with a restrained green accent and clear state descriptions. Keep event facts above related actions.

## Colors

Use the semantic colors in the project theme. Green marks primary actions and confirmed attendance. Amber highlights a partially priced order or an action that needs review. Red highlights errors and destructive actions. Pair each state with a readable text label. [Project theme](../docs/UX_THEME_FOUNDATION.md)

## Typography

Use the theme's Thai font stack. Give event titles the most visual weight, then dates, location and the next action. Keep order quantities and baht values tabular where supported. Allow Thai titles, labels and validation messages to wrap without clipping.

## Layout & Spacing

Stack event facts and controls on narrow screens. Align the primary action with its form. Use a short wrapping toolbar for navigation among views. Keep long invitation URLs in a field that can scroll internally.

## Components

- Event cards group date, location, state and the viewer's own response.
- Forms put errors beside their fields and keep entered values visible when a save conflicts.
- Status labels pair Thai text with a semantic color. Disabled or unavailable actions include supporting text where the next step needs explanation.
- Dashboard summaries distinguish account totals from people and label known-only food subtotals.
- Copy and state-change actions provide inline feedback in the region where the user acted.

Product behavior and permissions are documented in the experience handoff. Synthetic examples illustrate the visual contract. [Experience handoff](EXPERIENCE.md) · [Prototype index](page/index.html)

## UI01 event header and navigation

The approved RSVP mockups place the event status and refresh action above the event title and labeled facts. Apply that hierarchy to both views with a single-column event card. Use the existing Gathering wordmark, Thai font stack and semantic palette for this handoff. The proposed มาจอย name, mascot and alternate typography remain a separate design decision.

The two navigation links wrap on narrow screens. The active link uses a visible underline and a programmatic current-page indicator. Keep action targets at least 44 px, focus visible and refresh feedback beside its control. Use the same event card for both views. Only the content below the navigation changes. [Response preview](page/rsvp-event.html#response) · [Attendance preview](page/rsvp-event.html#attendees) · [UI/UX Pro Max guidance](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md)

Chromium preview checks passed at 320 px, 1280 px and 320 px with 200% text. Both views had no horizontal overflow and measured action targets were at least 44 px. Keyboard navigation, focus, Back, simulated refresh failure and retry, draft retention, initial loading and retry, unavailable and read-only history were checked. Live access, session and refresh behavior remain application checks.

## UI02 RSVP form

Keep the UI01 event card and the project’s typography and green accent. Place the three labeled attendance choices first. Use a clear outline and a selected treatment with a checked radio. Show the guest and food sections under the choice that makes them available.

Place each stepper beside its quantity label with a visible editable count. Give the minus and plus controls their own 44 px targets and labels. Wrap controls and notes beneath long Thai labels at narrow widths. Use a distinct summary surface below the menu for the current line items and amounts, with Thai text for free, unknown and partial pricing. Put disabled, validation and pending feedback beside the related control. [Interactive form preview](page/rsvp-form.html) · [Project theme](../docs/UX_THEME_FOUNDATION.md)

Chromium verified the unanswered and editing previews at 320 px and 1280 px, including 200% text at 320 px. The preview kept visible keyboard focus and 44 px targets without horizontal overflow. The synthetic scenarios covered the ฿135.00 total, empty, free, partial and unknown amounts, inactive items, disabled guest and food features, capacity recovery, and confirmation and cancel. Server and session behavior remain application checks. [UI/UX Pro Max guidance](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md)

## UI03 saved response

Use the supplied saved-response layout within Gathering's UI01 event header and navigation. Place the confirmation above the saved summary after a successful submission. Put attendance first, then additional guests and total people for GOING. Organize food lines with their quantities, prices and the participant's notes. Use a neutral inset surface for the order and give the amount a clear label. Place first and last saved times above the full-width `แก้ไขคำตอบ` action. Keep payment status and reset notices in a separate region.

Use the existing Thai font stack and semantic colors. Let long labels, notes and timestamps wrap, and align values beside their labels when space allows. Keep keyboard focus visible and action targets at least 44 px. Use text alongside color for success, warnings and read-only states. [Interactive preview](page/rsvp-saved.html) · [UI/UX Pro Max guidance](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md)

Chromium 159 verified 15 preview scenarios and the editor at 320 px, 1280 px, and 320 px with 200% text. Checked horizontal fit, 44 px action targets, visible focus, success and failure feedback, stale refresh, draft retention, order-removal confirmation, closed-event payment and read-only history. The desktop and mobile captures show the supplied summary and edit hierarchy with Gathering typography, saved times and the existing payment region. These results cover the synthetic preview.

## UI04 attendance dashboard

Use the supplied attendee hierarchy within the UI01 event status, facts, and navigation. Put the event totals above the filters, with total people emphasized in green. Place compact name and status rows under the filters. The name carries the most visual weight in each row. Use the permitted profile photo or initials, show the additional guest count for GOING, and keep the response time and permitted food details one action away. Keep food and payment summaries and copy actions reachable in the existing dashboard sections.

Wrap filter buttons and all Thai content at narrow widths. Let the totals reflow as text grows. Use a visible selected treatment plus `aria-pressed`, a visible keyboard outline and 44 px targets. Announce loading and retry near the affected controls. [Interactive attendee preview](page/rsvp-attendees.html) · [UI/UX Pro Max guidance](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md)

Chromium 159 checked 14 synthetic preview scenarios and a later-page match at 320 px, 1280 px, and 320 px with 200% text. All measured actions met 44 px and focused filters had a visible outline. The preview exercises the three totals, all four filters, later-page navigation and retry, refresh, permitted details, copy, and terminal history. The implementation will verify live pagination, access, and note filtering through the application and API.

## Prototype verification

Chromium loaded all six pages at 320 px and 1280 px. At both widths, the checks found no horizontal overflow, visible keyboard focus on each page, and 44 px targets for the measured buttons, form controls and action links. JavaScript parsed cleanly. The browser also exercised Home tabs, the cancelled-history link, dashboard payments, and the organizer publish, duplicate, reopen and price-warning flows.

Measured theme contrast was ink/surface 15.92:1, muted/canvas 6.66:1, surface/accent 7.16:1, focus/surface 6.55:1, success-ink/success-bg 7.53:1, warning-ink/warning-bg 7.33:1, danger-ink/danger-bg 6.80:1. The review also checked Thai labels, responsive layout, status feedback and accessible navigation against the customer UX proposal and UI/UX Pro Max guidance. Real LINE, server enforcement and device testing remain implementation checks. [UI/UX Pro Max guidance](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md)
