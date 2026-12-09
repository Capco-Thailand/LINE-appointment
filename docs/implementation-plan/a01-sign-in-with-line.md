---
title: Sign in with LINE and resume the intended page
type: feature
ticket: a01-sign-in-with-line
created: '2026-12-09'
status: built
baseline_revision: 141d9b5f724c30b171b505c5035feffbf2b64a1a
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/API.md
  - customer-requirement/docs/SECURITY.md
  - design/DESIGN.md
  - design/EXPERIENCE.md
  - design/page/access.html
---

**Ticket:** docs/tickets/a01-sign-in-with-line.md

<frozen-after-approval reason="human-owned intent">

## Intent

Initialize LIFF, recover from denied or failed sign-in, and resume an allowed event or home path after the Worker verifies the LINE identity and upserts its internal user. Follow the reviewed Thai access states. A02 owns session issuance and A03 owns event authorization.

## Boundaries & Constraints

Use the F05 verifier contract. The Worker validates the token with LINE using the configured channel and accepts only a valid issuer, audience, current expiry and provider subject. Persist the verified subject and public profile fields with one stable internal ID. Keep raw tokens and provider payloads out of logs and storage. Validate the login bootstrap origin and body before any verification or writes. Keep the synthetic verifier in test support. Permit only the configured application origin and a supported relative return route. The home route is the fallback.

## I/O & Edge-Case Matrix

| Trace | Scenario | Observable result |
| --- | --- | --- |
| AC-001 | Verified login after entering a supported event link, and verified login from home. | Browser lands on the intended local event path or home. |
| AC-001 | Denied consent, bad provider response or failed initialization. | Thai recovery state offers retry and exposes no token or provider detail. |
| AC-001 | Off-site, protocol-relative or malformed return location. | Browser and Worker use an allowed local fallback. |
| AC-002 | First, repeat and simultaneous first logins for one verified subject. | Each valid login returns the same internal user ID and one row exists. |
| AC-002 | Invalid, expired or wrong-channel token, or invalid request origin. | The API rejects it and the user table remains unchanged. |

</frozen-after-approval>

**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/17#issuecomment-7539858585

## Code Map

- `src/server/auth/line-identity.ts` defines the verifier seam. `tests/support/mock-line-identity.ts` provides test cases with synthetic identity only.
- Mount the login bootstrap handler from `src/server/worker.ts` and reuse the shared JSON error, correlation and cache contracts.
- Reuse the F02 users table and its unique LINE subject in `src/server/db/schema.ts`.
- Wire LIFF, the reviewable Thai states, and safe navigation from the existing SPA router, using `design/page/access.html` as the UX reference.

## Tasks & Acceptance

1. At `POST /api/auth/line`, test the normal verified request and failed token, wrong channel, expired claims, invalid origin and provider failure cases. Red reports a missing endpoint or incorrect response/storage. Add the handler and test profile upsert with two simultaneous first requests against disposable D1. Both must resolve to one stored user and one internal ID.
2. At the browser boundary, add Playwright scenarios for LIFF entry, external login return, recoverable Thai failure, and off-site destination fallback. Use a controlled SDK/verifier boundary for local runs. Red shows a missing route or incorrect destination/state. Implement the reviewed screens and run the scenarios again.
3. Verify the client submits only the ID token as the verification credential and initializes LIFF before processing redirects. Check application responses and test logs for unintended provider data. Record local mocked evidence and leave real-device LIFF verification to D02.

## Implementation Notes

The Worker requires the exact browser origin in `APP_ORIGIN` and the LINE Login channel ID in `LINE_CHANNEL_ID`. Build the client with the public `VITE_LIFF_ID`. Configure the LIFF endpoint at the same origin’s root with `openid` and `profile` scopes, and apply the existing D1 migrations.

The login bootstrap accepts the ID token and optional relative return path. It returns the public user and validated destination. A single D1 upsert refreshes the profile and retains the user ID across repeat and concurrent requests. For external sign-in, the app keeps only the allowlisted path in same-tab storage, calls LINE with the bare root callback, and clears the path after success. The app falls back to home if it cannot recover the path. LINE manages its SDK credential cache separately.

## Verification

Run the focused auth integration and browser scenarios, `npm run check`, and `npm run test:routing`. Archive the browser report with screenshots of the accepted states. Human plan approval is required before adding tests or application code.

### Local results

Chromium 159.0.8154.6 on Windows started at 04:15 UTC on 2026-12-09 and ran for 83 seconds. The run covered the working tree based on commit `185c80a1b8d5903ffdc249b7df95c3502004c676`.

| Criterion | Verification | Result |
| --- | --- | --- |
| AC-001 | `tests/browser/line-login.spec.ts` starts with a controlled LIFF primary redirect, follows external sign-in to the event and home, exercises denial, initialization failure, verification failure and invalid-credential retry, and checks fallback for unsafe paths or unavailable storage. `tests/line-login.test.mjs` checks Worker fallback independently. | Nine A01 browser scenarios passed. The Worker returned home for every malformed or off-site destination. The browser sent the ID token as its only verification credential and recovered without displaying provider details. |
| AC-002 | `tests/line-login.test.mjs` uses disposable D1 and the Worker’s real LINE adapter with synthetic provider responses. | Simultaneous first logins and a repeat returned the same ID with one stored row. Invalid origin or body skipped LINE verification. Invalid, wrong-channel and expired claims and provider failures left users unchanged. Responses and test logs passed the credential and provider-data checks. |

- `node --test tests/line-login.test.mjs` first reported the missing endpoint (404). The final run passed all five tests.
- `npm run test:routing -- tests/browser/line-login.spec.ts` first reported the missing Thai sign-in heading. The final `npm run test:routing` passed all 12 scenarios. The test build substitutes the LIFF SDK and the browser fixture routes bootstrap requests through the application handler with the F05 verifier and disposable D1.
- `npm run check` passed lint, strict typecheck, all 10 Node tests and the production build. The production SPA and Worker bundles passed the test-fixture scan.
- The complete Playwright HTML report is in the local `gathering-a01-plan-evidence/a01-playwright-reviewed.zip` archive, alongside the worktree. The archive contains 14 PNG attachments. Desktop and 320 px captures were compared with the reviewed access mockup for Thai copy, control styling and layout. Browser checks covered visible keyboard focus and the narrow screen’s target height and overflow.

D02 owns verification on real LINE devices. A02 owns session issuance, and A03 owns event authorization.

[LINE ID token verification](https://developers.line.biz/en/reference/line-login/#verify-id-token) · [LIFF initialization and login](https://developers.line.biz/en/reference/liff/#initializing-liff-apps)
The final reviewed patch passed all 12 browser scenarios, all five focused API test results, ESLint and strict TypeScript. The complete final report is archived locally. The browser run preserved the existing production Wrangler deployment pointer.

## Review Triage Log

- The browser build now uses a dedicated Vite root and deployment pointer. A mock preview build preserved the existing production pointer byte for byte. Normal Worker and client artifacts contain no synthetic SDK or identity fixtures.
- The app now clears OAuth query fields and LIFF credential fragments as initialization settles, before the bootstrap request. Controlled denial and failed initialization exercise the real SDK's rejection behavior and assert URL cleanup before retry.
- The A01 return-path allowlist covers app-controlled redirects. Navigation selected by the real LIFF primary redirect before the app regains control remains part of D02 real-device verification.
