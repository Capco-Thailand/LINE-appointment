# Gathering UX theme

**Status:** Draft for review

Gathering serves Thai-speaking organizers and participants in LINE on iOS and Android and in external browsers. The review baseline is a 320 px viewport, with support for text enlargement and keyboard input. The customer UX proposal calls for a neutral canvas, green accent, and Thai-first mobile forms. The typography and color values below are review choices. [Customer UX proposal](../customer-requirement/docs/UX_UI.md)

## Design tokens

The prototype stylesheet owns the token values. `--canvas`, `--surface` and `--line` separate content regions. `--ink` and `--muted` cover primary and supporting text. `--accent` is used for the primary action, `--focus` for keyboard focus, and the success, warning, and danger pairs for labeled states. [Shared stylesheet](../design/global.css)

Use Leelawadee UI on Windows, Thonburi on Apple devices, then available Thai system fonts. Use a generous line height so Thai marks and wrapped labels stay readable. Page headings, section headings, body and supporting text maintain a clear size hierarchy.

## Controls and accessibility

Provide a persistent label for every form control, a visible focus ring and a minimum 44 px action target. Use text alongside color for state and validation. Keep forms in one column at narrow widths. The preview index links to the key flows and edge states. [Design notes](../design/DESIGN.md) · [Interactive previews](../design/page/index.html)
