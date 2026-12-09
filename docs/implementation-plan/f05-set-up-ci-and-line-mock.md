---
title: Set up quality checks and a local LINE mock
type: feature
ticket: f05-set-up-ci-and-line-mock
created: '2026-12-09'
status: built
baseline_revision: 48c0b79bc18d3166119aa590692bcb9bd855ddb3
route: oneshot
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/SECURITY.md
---

**Ticket:** docs/tickets/f05-set-up-ci-and-line-mock.md

<frozen-after-approval reason="human-owned intent">

## Intent

Make the quality checks reproducible locally and on pull requests. Define a server-side LINE ID token verifier contract, and exercise synthetic success and rejection through a test-only implementation. The mock must refuse any environment other than local or test. Keep real LINE, remote D1 and environment isolation as pending staging evidence.

</frozen-after-approval>

## Tasks & Acceptance

- Run the adapter integration test at the verifier boundary. Before the test-only implementation exists, the test should fail to load its factory. Afterward, expect exactly the synthetic profile for the fixture token, rejection for invalid input, and a configuration error in staging, production, preview or an unset environment.
- Run lint, typecheck, the Node test suite and build with `npm run check`. Confirm an intentional temporary lint failure makes the same command used by the PR workflow exit unsuccessfully. Remove the temporary input and rerun.
- Configure a read-only GitHub Actions workflow for pull requests. Run the existing Chromium routing check on the built Worker. Verify the job status on the implementation PR when GitHub reports it.
- Document real LIFF, remote D1 and environment isolation as pending in the staging runbook.

## Verification

| Criterion | Evidence | Result |
| --- | --- | --- |
| PR quality checks | Parse the workflow and verify read-only `pull_request` execution of clean install, lint, typecheck, Node tests, build, and Chromium routing. | Configuration and commands verified locally. Hosted job status is tracked on the implementation PR. |
| Failing check fails the gate | Add a temporary undefined symbol to a lint input and run the workflow's `npm run check` command. | It stopped at lint with exit code 1. After removal, lint, typecheck, all five Node tests, and build passed. |
| Synthetic success and rejection | `node --test tests/line-identity.test.mjs`. | Red returned null and allowed non-local construction. Green verified the expected fixture identity and refused invalid input. |
| Non-local configurations | The same integration test checks staging, production, preview, unset, blank and incorrectly cased modes. Inspect the built Worker and asset output for fixture identifiers. | The factory refused each mode and the fixture identifiers were absent from the build. |
| Staging checklist | Review the deployment runbook's pending staging evidence. | It lists real LIFF, remote D1, and environment isolation. |

All three Chromium routing checks passed on the same build configuration. The GitHub job archives the complete HTML report, including attachments.

## Review Triage Log

- Added report archival to the PR workflow after review found that the ephemeral runner would otherwise discard the Playwright evidence.
