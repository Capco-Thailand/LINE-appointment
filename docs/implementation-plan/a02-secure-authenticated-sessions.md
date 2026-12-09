---
title: Protect sessions and authenticated writes
type: feature
ticket: a02-secure-authenticated-sessions
created: '2026-12-09'
status: draft
baseline_revision: fe7d65274123dbd7771eec6f8d3bc8b0f4027a0b
route: full
route_source: manual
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

Confirm the P-03 duration, production cookie attributes, and rehydration contract through auth UX and security review. The high-risk implementation approval is required before code changes. The current baseline includes A01 on `main`, the staged Worker configuration, and the LINE verification compatibility fix. The reviewable intent from `98746c3ffa667d6fffc30e35bc991d4fb47e1bd6` remains unchanged.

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
