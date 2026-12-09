# Security, identity and privacy

PRD §§4,8.1,10,12,16.3–16.4,17.4. Threat model: forwarded link, forged LINE identity, cross-event/response access, CSRF, XSS, stale write, stolen session, accidental production binding or PII logs.

## Authentication
Use LIFF SDK with `openid` and profile scopes as needed. Initialize, detect login, and preserve only supported relative paths. The client sends `liff.getIDToken()` over HTTPS to `POST /api/auth/line`. The Worker validates it with LINE using the configured channel ID, then checks the verified subject, audience, issuer, and expiry. The Worker upserts the verified LINE subject and returns the public Gathering profile. Gathering uses the provider token for verification and keeps it out of application storage and logs. The official LIFF SDK manages its own credential cache in browser storage, as confirmed by the requester.

## Sessions and CSRF

Gathering issues a 256-bit opaque session in the HTTPS-only `__Host-gathering_session` cookie with Secure, HttpOnly, SameSite=Lax and Path=/ and no Domain. The session expires seven days after issuance. Verified login revokes the presented session and inserts its replacement in one D1 batch before setting the cookie. Logout revokes the current session and clears the same cookie. The local HTTP cookie `gathering_session` requires `ALLOW_INSECURE_LOCAL_SESSION_COOKIE=true` and a configured loopback origin. Staging and production use HTTPS.

The Worker derives a per-session CSRF value with a purpose-separated HMAC-SHA-256 keyed by the cookie token. D1 stores only hashes of the token and CSRF value, the internal user ID, and session timestamps. Only same-origin bootstrap and `GET /api/me` responses carry the CSRF value. They use private, no-store caching and the app keeps the value in memory. Mutations require the current session, exact Origin, and the `X-CSRF-Token` header. The login bootstrap checks Origin and JSON content type before provider verification.

Ordinary page loads restore the Gathering session through `GET /api/me`. Missing, expired or revoked sessions require an explicit Gathering sign-in, even with a current LINE login. Keep application credentials out of browser storage and logs. Only public LIFF configuration belongs in `VITE_*` variables. Rate limits and LIFF-compatible CSP and frame policy remain separate release checks. See the [approved session plan](../../docs/implementation-plan/a02-secure-authenticated-sessions.md).

## Authorization matrix
| Action | Rule |
|---|---|
| Create | authenticated only; session user becomes owner |
| Read DRAFT | owner only |
| Read non-draft | owner or valid link grant; terminal events retain previous authorized visibility |
| Event config/menu/publish/lifecycle/duplicate | owner, status permitting; duplicate own event only |
| RSVP/order/payment | authenticated viewer with access, own response only, status/feature guards |
| Dashboard/copy/share | accessible viewer, privacy-filtered |
| Sensitive notes | response owner or event organizer only |

Share tokens use URL-safe encoding, at least 128 bits of cryptographic randomness and a unique database constraint. A share link conveys an invitation. Canonical routes require ownership or the viewer's persisted event grant. Resolve the token with the authenticated GET and record grants only through the session- and CSRF-protected POST. Keep token paths out of application logs, strip the token from navigation after resolution, and use `no-referrer` on token-bearing pages. A valid forwarded link to a previously published cancelled event opens its read-only view. Existing authorized viewers retain access. The draft and never-published cancelled states stay private to the organizer. RSVP and payment controls remain scoped to the relevant event and user.

Serve scripts for invitation pages from the same origin. Organizers and authorized participants can forward published invitations. Invite-only membership and grant revocation are outside the MVP. A link grant provides event access within the viewer's assigned role.

## Validation and defense
Strict server schemas, reject unknown writable fields, prepared SQL, safe text rendering (no raw HTML), validate external URLs http/https; escape copied text if necessary. Rate limit login/share resolution and mutation endpoints using approved Cloudflare controls, thresholds pending traffic test; no new distributed storage by default. Enforce body/field/quantity bounds and query pagination, safe money multiplication and summation. Never trust forwarded client time; all permission/financial checks at atomic mutation. Unknown/inaccessible IDs generic 404 to prevent enumeration. Error UI friendly Thai, request ID only.

## Privacy and data lifecycle
Collect only LINE identifier, name/picture and event data needed. Notify user that authorized link viewers can see name/picture, attendance, selected foods and self-reported payment; sensitive notes restricted. Do not collect card/bank account or transfer data; optional payment instruction text may contain sensitive content, do not log or send to analytics. Analytics event names only with minimal non-identifying properties. No real data in staging/CI. Before public release: approve Privacy Notice, consent/notice placement, retention/deletion handling (including backup retention), data location review (APAC hint not guarantee), operational owner and incident procedure. Unresolved; no legal compliance claim.

## Security review checklist
Test forged tokens, wrong LINE audience, expiry, session fixation, cross-origin mutation, IDOR for events/menu/orders, draft leak, unauthorized payment, stale revision, malicious input, exposed secrets and logs, token forwarding behavior, isolation of staging/production. Review headers against actual LIFF devices. Use least-privilege cloud tokens and separate LINE channels. Report vulnerabilities with reproducible tests, never use real accounts without permission.

Reference: https://developers.line.biz/en/docs/liff/using-user-profile/
