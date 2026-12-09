# REST API specification — proposed v0.1

Source PRD §15; concrete payloads, preview and logout routes are proposed technical defaults, not final product changes. Same-origin `/api`, JSON UTF-8; server validates all inputs, authenticated requests use session cookie; state-changing calls require CSRF and origin verification except login bootstrap (origin checked). No user ID/role accepted from client. All event data responses private/no-store.

## Shared contract
Success: `{ "data": ... }` with HTTP 200/201; list `{ "data": {"items": [], "nextCursor": null} }`; no response body for 204 logout. Errors: `{ "error": {"code":"CAPACITY_EXCEEDED","message":"จำนวนผู้เข้าร่วมเต็มแล้ว","requestId":"...","fields":{}} }`. Status 400 malformed, 401 unauthenticated, 403 unauthorized action on accessible event, 404 missing/inaccessible event, 409 conflict/stale/closed/capacity, 422 invalid domain field, 429 rate limit, 500 generic unexpected. Use consistent error mapping; never include internal DB/LINE details. Dates ISO 8601 UTC strings; API money decimal baht string (`"80.00"`, `"0.00"`) or null; exact parse to satang, reject >2 decimal places, invalid signs/overflow. IDs opaque UUID strings. `revision` and `paymentRevision` safe nonnegative integers. Return fresh server state after mutation.

## Endpoint matrix
A=authenticated; V=event access (owner or recorded valid-link grant); O=owner; S=own response. Status restrictions apply additionally to all mutations.

| Method / path | Access | Input / output |
|---|---|---|
| POST /auth/line | login bootstrap | `{idToken, returnTo?}` → user, csrfToken and validated returnTo, and set the rotated session cookie |
| POST /auth/logout | A | Exact Origin and `X-CSRF-Token` header. Revoke session, clear cookie, return 204. |
| GET /me | A | Public user (id, displayName, pictureUrl) and csrfToken. Return 401 with `SESSION_EXPIRED` for a presented session that expired. |
| GET /events | A | query view=created/joined/past, cursor, limit; event cards and own RSVP/payment only |
| POST /events | A | EventInput; 201 DRAFT EventView, owner from session |
| GET /events/share/:token | A | validate token, resolve canonical event ID; see access caveat below |
| POST /events/share/:token/access | A | record grant, return EventView/id (proposed explicit mutation) |
| GET /events/:id | V | EventView, effectiveStatus, viewerRole, revision, allowedActions |
| PATCH /events/:id | O | partial EventInput + expectedRevision → EventView |
| POST /events/:id/publish | O | expectedRevision → EventView and share URL |
| POST /events/:id/duplicate | O | expectedRevision → 201 new DRAFT, no old response/date |
| POST /events/:id/close | O | expectedRevision → CLOSED |
| POST /events/:id/reopen | O | expectedRevision + deadline (null/future) → PUBLISHED |
| POST /events/:id/complete | O | expectedRevision, confirmUnpaid if warning → COMPLETED |
| POST /events/:id/cancel | O | expectedRevision → CANCELLED |
| GET /events/:id/menu | V | menu DTOs (active, selected historical inactive where needed) |
| POST /events/:id/menu | O | MenuInput + expectedRevision → created menu |
| PATCH /events/:id/menu/:menuId | O | partial MenuInput + expectedRevision + confirmReset if needed → updated item |
| POST /events/:id/menu/:menuId/preview | O | proposed patch + expectedRevision → reset impact/count (non-mutating, proposed) |
| GET /events/:id/my-response | V/S | response or null; own totals/paymentRevision |
| PUT /events/:id/my-response | V/S | ResponseInput + expectedRevision + confirmReset if needed → persisted response |
| POST /events/:id/my-response/preview | V/S | ResponseInput + expectedRevision → total/reset warning (non-mutating, proposed) |
| PATCH /events/:id/my-payment | V/S | `{isPaid,paymentRevision}` → own payment state/current revision |
| GET /events/:id/dashboard | V | overview, aggregates, participant rows, food and payments (if enabled) |
| GET /events/:id/summary | V | query section=event/participants/food/payments; latest Thai copy text |

All paths are prefixed `/api`. Share GET resolves without persisting a grant; it may return minimal event ID/availability to authenticated token holder, not dashboard/notes. POST records grant with CSRF; canonical access requires owner or grant. This extra endpoint avoids state changes on GET; confirm design in DECISIONS.md. Draft token unavailable; canceled unpublished draft is not externally accessible. Unknown/invalid token returns generic 404. Do not return share token to unrelated users; authorized viewers can share published link as PRD permits.

## DTO examples
```json
{
  "title":"นัดกินข้าว", "description":null,
  "eventDateTime":"2026-12-11T11:30:00Z", "locationName":null,
  "locationUrl":null, "restaurantName":"ร้านตัวอย่าง", "restaurantAddress":null,
  "restaurantMapUrl":null, "restaurantContact":null, "responseDeadline":null,
  "maxParticipants":20, "allowAdditionalGuests":true, "maxGuestsPerResponse":4,
  "enableFoodOrdering":true, "enablePaymentTracking":true, "paymentInstructions":null
}
```
EventInput: title required on create; datetime and restaurant conditional validated at publish; all optional strings nullable; defaults per PRD §8.3. URL http/https only (prefer HTTPS); nonnegative/positive integer limits per field; reject invalid dates. PATCH excludes owner/id/status/share token; dedicated lifecycle endpoints. On capacity reduction below current GOING total, reject (proposed default). Closed configuration allowlist TBD in DECISIONS.md.
```json
{"name":"ข้าวผัด","description":null,"price":"80.00","isActive":true,"displayOrder":0,"expectedRevision":4}
```
Menu price null distinct from "0.00". No hard-delete endpoint; disable instead. Menu IDs must match event. Price change preview returns `{expectedRevision,affectedPaidCount,requiresConfirmation}` and confirm recomputes; old revision → 409.
```json
{"rsvpStatus":"GOING","guestCount":2,"foodOrders":[{"menuItemId":"uuid-example","quantity":2,"notes":null}],"expectedRevision":5,"confirmReset":false}
```
Own-response PUT full replacement: one response per account; quantity 0 omitted; no duplicate menu IDs. For MAYBE/NOT_GOING guestCount=0 and foodOrders empty (retention policy pending). No food ordering when disabled. Return own response with computed amount `{knownSubtotal:"160.00",hasUnknownPrice:false,unknownItemCount:0,totalAmount:"160.00"}` and `isPaid`, `paymentRevision`, `updatedAt`, `paymentResetAt`. No known items → knownSubtotal null when selected items all unknown; no orders → total 0.00 (proposed). Dashboard returns count of accounts and guests, GOING/MAYBE/NOT_GOING, aggregate item quantity + amount, payment account counts and percentage null when no GOING. Never include LINE user ID; notes visible only to owner of response and organizer. Pagination must not alter summary totals.

## Errors and confirmation
`STALE_REVISION`, `STALE_PAYMENT_REVISION`, `CAPACITY_EXCEEDED`, `RESPONSES_CLOSED`, `INVALID_MENU`, `PAYMENT_DISABLED`, `CONFIRMATION_REQUIRED`, `INVALID_TRANSITION`, `PUBLISH_VALIDATION_FAILED`, `UNAUTHENTICATED`, `EVENT_NOT_FOUND`. On stale error refresh event/response and allow user to re-apply after review. Never treat failed confirmation or payment preview as saved. All confirm calls bind to same revision as preview; recompute at apply, reject stale. Complete warning only if tracking enabled and unpaid GOING (proposed). API examples are not live contracts yet; generate OpenAPI later from implemented validated schemas.
