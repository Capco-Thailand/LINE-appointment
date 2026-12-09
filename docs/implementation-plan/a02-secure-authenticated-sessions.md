---
title: Protect sessions and authenticated writes
type: feature
ticket: a02-secure-authenticated-sessions
created: '2026-12-09'
status: in-review
baseline_revision: fe7d65274123dbd7771eec6f8d3bc8b0f4027a0b
route: full
route_source: manual
review: quick
review_source: pinned
lenses_ran: [quick]
risk: high
context:
  - docs/CODING_STANDARD.md
  - docs/TESTING_STANDARD.md
  - foundation/docs/TESTING_STANDARD.md
  - customer-requirement/docs/API.md
  - customer-requirement/docs/SECURITY.md
  - customer-requirement/docs/DATABASE.md
  - customer-requirement/docs/DECISIONS.md
  - design/EXPERIENCE.md
  - design/page/access.html
---

**Ticket:** docs/tickets/a02-secure-authenticated-sessions.md
**Plan approval:** https://github.com/Capco-Thailand/LINE-appointment/issues/18#issuecomment-7542666613

<frozen-after-approval reason="human-owned intent">

## Intent

Extend the verified A01 bootstrap to issue a durable opaque session. A signed-in user can reload the page and sign out. Protected operations require a current session and authenticated mutations additionally require same-origin and CSRF validation.

## P-03 proposal to review

Use a seven-day absolute expiry. Issue at least 256 bits of cryptographically random session token in a `__Host-gathering_session` cookie with Secure, HttpOnly, SameSite=Lax, Path=/, and no Domain. The distinct unprefixed `gathering_session` cookie can omit Secure only with explicit local configuration and a trusted loopback origin. Staging and production require HTTPS. Persist only token hashes, timestamps, revocation state, and the internal user ID.

Use the raw session cookie as the key to a purpose-separated HMAC-SHA-256 derivation for a stable per-session CSRF value. Store its hash and expose the derived value only through the authenticated, same-origin bootstrap and `GET /api/me` responses, with private no-store caching. Keep the CSRF value in client memory. Do not expose session or provider tokens in JSON, storage, or logs. Origin and CSRF are checked before authenticated mutation handlers run.

After verified login, revoke the previous presented session and insert its successor atomically in D1. Issue the new cookie after commit. A failed rotation leaves the prior session valid. Use a protected logout operation to revoke the presented session and clear the same cookie. A captured revoked cookie remains invalid. On ordinary page loads, check the existing session through `/api/me`. If it is missing, revoked or expired, require an explicit Gathering sign-in even if the LIFF SDK still has a valid LINE login. Process the app-started LIFF callback as part of that sign-in intent. Show expiry recovery when expired state is observable. Use the normal signed-out entry when the browser has already discarded the cookie. Event authorization stays with A03.

## I/O & Edge-Case Matrix

| Scenario | Expected result |
| --- | --- |
| Verified sign-in and reload | New opaque cookie, only hashes in D1, and a valid `/api/me` returns the public user and CSRF value. Reload uses the session without another LINE bootstrap. |
| Expired or revoked token | Protected endpoints reject it. The browser uses the reviewed Thai sign-in or expiry state. |
| Logout and replay | Current same-origin logout revokes the row and clears the cookie. Replay of the captured cookie returns 401. Reload remains signed out even when LIFF still has a verified login. |
| Missing or invalid CSRF; wrong or missing mutation origin | Denied before any data changes. Compare before and after session rows. |
| Bootstrap and storage failure | No session cookie until the new session is durable. Failed rotation leaves the previous session valid. No provider credentials, raw session token, or private provider details appear in response JSON or logs. |

</frozen-after-approval>

## Readiness

The independent reviewer approved the proposed P-03 session duration, cookie rules, rotation, CSRF and browser rehydration contract in `98746c3ffa667d6fffc30e35bc991d4fb47e1bd6`. The current baseline includes A01 on `main`, the staged Worker configuration, and the LINE verification compatibility fix.

The requester confirmed that the official LINE SDK may continue managing its existing browser credential cache. The storage checks cover Gathering's use of the provider token, Gathering's HttpOnly session cookie, and in-memory CSRF handling. Real-device verification remains necessary because the browser test fixture replaces the SDK.

Implementation worktree is the directory containing this plan and project files. The Foundation submodule documentation is available from the primary repository worktree if that read-only submodule is absent here. Keep application and protocol changes on this branch and use disposable fixtures during verification.

## Code Map

- `src/server/auth/line-login.ts` verifies LINE and upserts the public user.
- `src/server/worker.ts` routes the same-origin Worker API.
- `src/server/db/schema.ts` and `migrations/` own D1 schema history.
- `src/client/access-gate.tsx` and `design/page/access.html#expired` provide the sign-in and recovery entry points.

## Tasks & Acceptance

1. Add an integration test for `POST /api/auth/line` and `GET /api/me` against disposable D1. Red is a missing cookie, missing endpoint, or unintended raw stored credential. Add the session migration, hashed token storage, cookie issuance and session lookup after a verified identity. Verify expiry at the boundary, unchanged profile identity, and no provider details. Inject a failure during rotation and confirm the previous cookie still works.
2. Test `POST /api/auth/logout` with a valid cookie, absent or incorrect CSRF, and incorrect or absent Origin. Red is a missing endpoint or a durable unauthorized change. Implement the shared mutation boundary and revocation, then recheck replay of the original cookie and the clear-cookie attributes.
3. Add Chromium checks for reload, logout followed by reload with LIFF still signed in, and expired session recovery using controlled LINE and disposable D1. Red is absent persisted sign-in or Thai recovery. Wire the access gate while retaining A01 callback cleanup and event return. Check screenshot evidence at the approved narrow width.
4. Confirm the approved auth UX and security choices before enabling any staging path. Run the focused A02 checks and the shared quality checks. Record expected and observed statuses, row changes, and credential channels for each scenario.

## Verification

Run the focused Worker and browser checks, `npm run check`, and `npm run test:routing`. Keep the complete browser report and inspect generated production artifacts and application logs for test fixtures and raw credentials.

### Local acceptance evidence

Verified on 2026-12-09 in the A02 worktree based on `69f4ebd78a6d16a7566cf6edf9305d9fd34bfa35` with the implementation changes applied. The frozen plan matches the approved revision. Verification used disposable D1, controlled LINE responses and Chromium. [Worker checks](../../tests/auth-session.test.mjs) · [A01 regression checks](../../tests/line-login.test.mjs) · [Browser scenarios](../../tests/browser/auth-session.spec.ts)

| Criterion | Expected result and local observation |
| --- | --- |
| Session issuance and reload | Bootstrap and `/api/me` returned 200 with private, no-store responses. The opaque token appeared only in the HttpOnly cookie. D1 held the session and CSRF hashes, the same internal user ID, timestamps and a null revocation time. Reload restored the invitation with one LINE bootstrap total. |
| Expiry and rotation | The current cookie returned 200 one millisecond before expiry and 401 `SESSION_EXPIRED` at the boundary. Successful rotation preserved the user ID, set the predecessor's revocation time and issued a successor. The predecessor returned 401. Chromium rendered the reviewed Thai expiry copy at 320 px with no horizontal overflow and a focused 44 px action, then opened the original invitation after explicit sign-in. |
| Logout and replay | Valid logout returned 204, changed only the current row's revocation time and cleared the session cookie with matching attributes. Replayed reads and writes returned 401. Reload with the controlled LINE login still active showed the normal sign-in screen. |
| Mutation rejection | Wrong or missing Origin and wrong or missing CSRF returned 403. Missing session returned 401. Each rejected request left the session rows unchanged and sent no cookie. A foreign Origin on `GET /api/me` returned 403. |
| Failure and credential handling | An injected session insert failure returned a generic 500 without issuing a cookie. The session snapshot was unchanged and the prior cookie still returned 200. The API and app logs contained no raw session or provider token or provider-private details. The local HTTP cookie required explicit loopback configuration, and the HTTPS route used the Secure cookie even with the local option set. |

The test-first bootstrap check failed on the missing cookie. The logout check failed with 404 for the absent route. The Chromium reload check observed two LINE bootstraps before session restoration was implemented. The focused checks passed after the corresponding changes. A separate populated D1 upgrade from migration 0002 to 0003 preserved the existing user and created an empty session table.

`npm run check` passed lint, typecheck, 28 Node tests and the production build. The client review fixes passed lint, typecheck and all 20 `npm run test:routing` scenarios on Chromium 159.0.8154.6. The complete report includes 27 screenshots, with current and reference captures for signed-out and expired states at 1280 px and 320 px. [Local browser report](../../playwright-report/index.html) · [Report archive](../../.wrangler/a02-verification/playwright-review-report.zip)

Before the review fixes, Chromium reproduced the stale-CSRF logout failure after rotation in another tab, the lost invitation after a transient primary LIFF initialization failure, and the missing close-and-reopen guidance for rejected credentials inside LINE. On rerun, the initial logout returned 403 `INVALID_CSRF`. A successful same-origin `/api/me` refresh was followed by one logout that returned 204. A refresh that returned 401 instead showed the expiry or sign-in screen without a second POST. A primary LIFF retry restored the invitation. Repeated in-LINE credential rejection displayed the Thai close-and-reopen guidance while preserving the reload and sign-in actions.

Controlled Chromium checks confirmed that Gathering's session cookie is HttpOnly, that Gathering's browser storage held no session, CSRF or provider tokens from the fixture, and that an unsolicited callback stayed signed out after logout. The initial production bundles and verification logs contained no fixture or credential indicators. Live LINE devices and deployed environments were outside this local verification.
