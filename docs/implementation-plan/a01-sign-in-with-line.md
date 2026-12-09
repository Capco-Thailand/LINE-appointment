---
title: Sign in with LINE and resume the intended page
type: feature
ticket: a01-sign-in-with-line
created: '2026-12-09'
status: draft
baseline_revision: 141d9b5f724c30b171b505c5035feffbf2b64a1a
route: full
route_source: auto
risk: high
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

## Code Map

- `src/server/auth/line-identity.ts` defines the verifier seam. `tests/support/mock-line-identity.ts` provides test cases with synthetic identity only.
- Mount the login bootstrap handler from `src/server/worker.ts` and reuse the shared JSON error, correlation and cache contracts.
- Reuse the F02 users table and its unique LINE subject in `src/server/db/schema.ts`.
- Wire LIFF, the reviewable Thai states, and safe navigation from the existing SPA router, using `design/page/access.html` as the UX reference.

## Tasks & Acceptance

1. At `POST /api/auth/line`, test the normal verified request and failed token, wrong channel, expired claims, invalid origin and provider failure cases. Red reports a missing endpoint or incorrect response/storage. Add the handler and test profile upsert with two simultaneous first requests against disposable D1. Both must resolve to one stored user and one internal ID.
2. At the browser boundary, add Playwright scenarios for LIFF entry, external login return, recoverable Thai failure, and off-site destination fallback. Use a controlled SDK/verifier boundary for local runs. Red shows a missing route or incorrect destination/state. Implement the reviewed screens and run the scenarios again.
3. Verify the client submits only the ID token as the verification credential and initializes LIFF before processing redirects. Check application responses and test logs for unintended provider data. Record local mocked evidence and leave real-device LIFF verification to D02.

## Verification

Run the focused auth integration and browser scenarios, `npm run check`, and `npm run test:routing`. Archive the browser report with screenshots of the accepted states. Human plan approval is required before adding tests or application code.

[LINE ID token verification](https://developers.line.biz/en/reference/line-login/#verify-id-token) · [LIFF initialization and login](https://developers.line.biz/en/reference/liff/#initializing-liff-apps)
