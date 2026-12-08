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

## Prototype verification

Chromium loaded all six pages at 320 px and 1280 px. At both widths, the checks found no horizontal overflow, visible keyboard focus on each page, and 44 px targets for the measured buttons, form controls and action links. JavaScript parsed cleanly. The browser also exercised Home tabs, the cancelled-history link, dashboard payments, and the organizer publish, duplicate, reopen and price-warning flows.

Measured theme contrast was ink/surface 15.92:1, muted/canvas 6.66:1, surface/accent 7.16:1, focus/surface 6.55:1, success-ink/success-bg 7.53:1, warning-ink/warning-bg 7.33:1, danger-ink/danger-bg 6.80:1. The review also checked Thai labels, responsive layout, status feedback and accessible navigation against the customer UX proposal and UI/UX Pro Max guidance. Real LINE, server enforcement and device testing remain implementation checks. [UI/UX Pro Max guidance](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/.claude/skills/ui-ux-pro-max/SKILL.md)
