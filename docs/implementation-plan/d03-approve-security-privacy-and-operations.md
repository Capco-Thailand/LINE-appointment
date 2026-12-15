---
title: 'D03 Approve security, privacy and operating requirements'
type: feature
ticket: ''
created: '2026-12-15'
status: ready-for-dev
baseline_revision: cebc37f4b2ada7d97ca99d17e45e4db8f56ab53e
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/SECURITY.md
  - customer-requirement/docs/DEPLOYMENT.md
  - customer-requirement/docs/DECISIONS.md
  - customer-requirement/docs/TEST_PLAN.md
---

**Ticket:** docs/tickets/d03-approve-security-privacy-and-operations.md

**Issue:** [#12](https://github.com/Capco-Thailand/LINE-appointment/issues/12)

<frozen-after-approval reason="Accepted release review scope">

## Intent

**Traces:** AC-002 LINE verification, AC-018 note privacy, AC-036 summary privacy, AC-042 event access, AC-048 staging isolation, Q-06 workload, Q-09 data handling, Q-10 recovery, Q-11 plan and budget.

**Problem:** Verified app controls and production operating decisions need evidence before public release. The recovery drill requires owner-approved targets and responsibilities.

**Approach:** Record the defensive review and its findings, then obtain explicit owner decisions for handling user data, operating the service, and recovering from an incident.

## Boundaries & Constraints

**Always:** Use synthetic test data and authorized read-only staging observations. Record the revision, source and limits of each result. Keep the release gate open for unresolved critical security or privacy findings and missing required approvals.

**Never:** Deploy production, restore D1, enable collection, commit secrets or personal data, or claim legal compliance. D02 owns remote correctness and workload measurements. D04 owns the recovery drill. D05 owns release sign-off.

## I/O & Edge-Case Matrix

| Criterion | Scenario | Expected evidence |
| --- | --- | --- |
| Verified controls | Invalid LINE login, invalid session or mutation origin, and requests outside the actor's event or response | Existing Worker and disposable D1 checks confirm denial and unchanged protected state. Note and summary checks confirm visibility by role. |
| Verified controls | Normal and error responses, staging logs and telemetry, and deployment settings | Sanitized output confirms the intended headers, error shape and event payloads. Check for credentials, LINE identifiers, bearer links and private notes. Verify staging isolation and record any inaccessible setting or evidence. |
| Q-09 data handling | Owner reviews the Thai notice, data inventory, lifecycle and data-location options | Approved notice, placement, recipients, retention and deletion workflow, backup handling, location decision and owner are recorded. |
| Q-06 and Q-11 operations | Owner reviews a release workload against the actual plan | Expected and peak traffic, rate-limit choices, measured usage, quotas, cost assumptions, budget and owner are recorded. Unavailable D02 measurements leave workload validation open. |
| Q-10 recovery | Owner reviews incident and restoration responsibilities | Approved RPO, RTO, alerts and recipients, restore authority, backup/export decision and pause/resume steps are recorded for D04. |
| Release gate | A critical finding or required approval remains open | D03 identifies the blocker, evidence and owner. Public release stays blocked. |

</frozen-after-approval>

## Code Map

- `src/server/auth/line-identity.ts` and `src/server/auth/session.ts` implement verified LINE identity, sessions, exact Origin and CSRF checks. Reuse `tests/line-login.test.mjs`, `tests/auth-session.test.mjs` and `tests/event-access.test.mjs`.
- `src/server/events.ts` and `src/server/event-dashboard.ts` scope access and notes. Review A03, P03 and P04 evidence and rerun their relevant existing tests.
- `src/server/worker.ts`, `index.html`, `src/shared/product-analytics.ts` and `src/client/product-analytics.ts` define error output, referrer policy and analytics. P05 has a names-only test sink. Confirm actual staged headers, platform logging and capture settings separately.
- `scripts/staging.mjs`, `wrangler.jsonc`, `.github/workflows/deploy-staging.yml` and `tests/staging-target.test.mjs` define and verify the staging guard. Use D01's deployment evidence and confirm current settings through approved metadata access.

## Tasks & Acceptance

- [ ] **Controls.** Run the existing authority, privacy, analytics and staging guard tests. Record each control, test, result and finding disposition here. Review actual staging responses, headers, log and telemetry settings through approved access. Use synthetic markers and retain only sanitized observations. Document gaps in rate limiting, LIFF-compatible headers, provider configuration or log redaction with a severity, owner and next action.
- [ ] **Data handling.** Draft Thai notice copy and placement in `customer-requirement/docs/SECURITY.md`. Document visibility through forwarded invitations, private notes, session/profile handling and the current analytics setting. Record a named owner and approved lifecycle, deletion handling and data-location decision in `customer-requirement/docs/DECISIONS.md`.
- [ ] **Operations and recovery.** In `customer-requirement/docs/DEPLOYMENT.md`, map the agreed demand and available D02 usage to the actual Worker/D1 plan and budget. Record alert owners, RPO/RTO, backup/export choice, restoration authority and validation criteria for D04. Document any measurement still needed before approval.
- [ ] **Handover.** Record approvals and verification in this plan, `customer-requirement/PROGRESS.md` and the issue handover. Close a criterion only when its entire evidence record is available.

## Implementation Notes

The requester approved the plan on 2026-12-15 ICT. Independent approval of the exact plan commit is required on issue #12 before implementation.

## Plan Change Log
## Review Triage Log

## Design Notes

D01's APAC hint records a location preference. Confirm actual placement and any jurisdiction requirement with the owner. Compare the supported Time Travel window with the proposed recovery targets and leave the measured recovery result to D04. [D1 data location](https://developers.cloudflare.com/d1/configuration/data-location/) · [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

The D02 staging profile covers 10, 50 and 100 affected accounts. Production traffic, incident handling and spend need separate decisions. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

## Verification

- `node --test tests/line-login.test.mjs tests/auth-session.test.mjs tests/event-access.test.mjs tests/product-analytics.test.mjs tests/staging-target.test.mjs`
- `npm run test:routing -- --grep 'A01|A02|A03|P03|analytics'`
- Compare staged response, header, log, credential scope and analytics evidence with the security checklist. Record owner approvals for Q-06, Q-09, Q-10 and Q-11 with dates and source links.
- Run `npm run check` before review if any app code changes are separately approved.
