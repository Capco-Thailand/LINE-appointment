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
| POST /events | A | Draft input; 201 DRAFT EventView, owner from session |
| GET /events/share/:token | A | resolve an eligible invitation to `eventId` and `canonicalPath` without changing grants |
| POST /events/share/:token/access | A | apply the session and CSRF checks, record any eligible grant, and return `eventId` and `canonicalPath` |
| GET /events/:id | V | EventView, effectiveStatus, viewerRole, revision, allowedActions |
| PATCH /events/:id | O | Partial draft or approved CLOSED fields + expectedRevision → EventView |
| GET /events/:id/preview | O | Read-only draft snapshot, active menu and publication field errors |
| POST /events/:id/publish | O | expectedRevision → EventView and invitation path |
| GET /events/:id/share | V | Invitation path and share message fields for a previously published event |
| POST /events/:id/duplicate | O | expectedRevision → 201 independent DRAFT |
| POST /events/:id/close | O | expectedRevision → CLOSED |
| POST /events/:id/reopen | O | expectedRevision + deadline (null/future) → PUBLISHED |
| POST /events/:id/complete | O | expectedRevision and optional confirmUnpaid → COMPLETED or current unpaid account warning |
| POST /events/:id/cancel | O | expectedRevision → CANCELLED |
| PATCH /events/:id/restaurant | O | Partial restaurant fields + expectedRevision → restaurant fields and new revision |
| GET /events/:id/menu | V | Active items for participants. Organizers also see inactive items, restaurant details, and revision |
| POST /events/:id/menu | O | MenuInput + expectedRevision → 201 item and new revision |
| PATCH /events/:id/menu/:menuId | O | Partial MenuInput + expectedRevision and confirmationToken when required → item and new revision |
| POST /events/:id/menu/:menuId/preview | O | Proposed price patch + expectedRevision → aggregate impact and confirmationToken when required. Read-only. |
| GET /events/:id/my-response | V/S | OwnResponseView with own saved RSVP or null and the event headcount summary |
| PUT /events/:id/my-response | V/S | RsvpInput + expectedRevision and confirmationToken when required → OwnResponseView |
| POST /events/:id/my-response/preview | V/S | Proposed RsvpInput + expectedRevision → revised amount, reset impact and confirmationToken when required. Read-only. |
| PATCH /events/:id/my-payment | V/S | `{isPaid,paymentRevision}` → saved OwnResponseView |
| GET /events/:id/dashboard | V | optional cursor and limit → event overview, participant page and whole-event summaries |
| GET /events/:id/summary | V | query section=event/participants/food/payments → current Thai text or null |

All paths are prefixed `/api`. The share GET is read-only. The share POST takes an empty body, uses the authenticated actor, and records any eligible grant. Canonical reads use event ownership or the persisted grant. Draft, never-published cancelled, invalid, and unavailable invitations return the generic 404. Previously published cancelled invitations can grant a read-only view. A completed event's invitation resolves for an existing owner or grantee. Canonical response data omits the invitation token.

## My Events

`GET /api/events` returns cards for the authenticated viewer. It defaults to `view=created` and `limit=20`.

- `created` includes the viewer's owned events in every status, including drafts.
- `joined` includes accessible events with the viewer's own saved RSVP. An invitation grant alone does not add an event to Joined.
- `past` includes completed and cancelled events the viewer owns or can open through an existing grant. The views can overlap.

Each card contains `id`, `canonicalPath`, `title`, `eventDateTime`, `locationName`, `restaurantName`, `effectiveStatus`, `goingCount`, `rsvpStatus`, and `isPaid`. The date uses ISO 8601 UTC or null. `goingCount` sums the guest counts of all GOING responses for that event, including each responder. `rsvpStatus` is the viewer's own saved status or null. `isPaid` is the viewer's boolean payment state for a GOING response when payment tracking is enabled, and null otherwise.

Cards are sorted by event date descending, with undated events last and event ID ascending for ties. `limit` accepts integers from 1 to 50. Use the returned `data.nextCursor` unmodified in the same view for the next page. A null cursor marks the last page. Invalid or repeated list parameters return `400 INVALID_REQUEST`. All reads use the session identity and responses are private, no-store.


## Draft create and edit

```json
{
  "title": "นัดกินข้าว",
  "eventDateTime": "2026-12-11T11:30:00.000Z",
  "locationName": "จุดนัดพบ"
}
```

Draft saves require a nonblank title and a valid UTC event timestamp. POST sets the session account as organizer and creates a DRAFT with additional guests, food ordering, and payment tracking enabled by default. The response deadline and participant limit default to null.

POST also accepts an optional `Idempotency-Key` of 1–128 URL-safe characters. Repeating the same validated input and key as the same account returns the existing draft with 200 while it is still a DRAFT. Reusing that key with different validated input returns `409 IDEMPOTENCY_CONFLICT`.

Draft input supports description, location name and HTTP(S) URL, response deadline, participant and guest limits, the three feature switches, and payment instructions. Optional text, URL, deadline, and limit fields accept null. Numeric limits must be positive safe integers. Restaurant and menu settings are covered by O02.

PATCH requires the draft owner's current revision as `expectedRevision`. It validates the resulting title and timestamp, so an existing undated draft requires a timestamp on its next save. Owner, ID, status, share token, and other unknown fields are rejected. A successful edit returns the saved state with an incremented revision. Stale revisions or a change away from DRAFT return 409. Invalid field values return 422 with a map of field names to messages in `error.fields`.

## Restaurant and menu management

```json
{"name":"ข้าวผัด","description":null,"price":"80.00","isActive":true,"displayOrder":0,"expectedRevision":4}
```

Restaurant updates accept `restaurantName`, `restaurantAddress`, `restaurantMapUrl`, and `restaurantContact`. Fields accept null and map links must use HTTP(S). Restaurant and menu writes require the current event revision, the event owner, and status DRAFT or PUBLISHED before its response deadline. The event revision advances with each successful write.

Menu reads order by `displayOrder` and then item ID. Omit `displayOrder` on create to append. If the next position exceeds the safe-integer range, supply an explicit order. Price uses decimal baht strings with at most two decimal places up to `"9999999999.99"`, or null for unknown. Responses return known prices with two decimal places. Set `isActive: false` to disable an item and preserve existing food orders. Menu IDs must belong to the event in the path.

Menu POST supports the same optional `Idempotency-Key` format as draft creation. The key is scoped to the organizer and event. A retry still includes `expectedRevision`, but the server compares the original normalized input without the revision. An identical retry returns the current item and event revision with 200. Reusing the key with different input returns `409 IDEMPOTENCY_CONFLICT`.

A price change in a published event requires confirmation when one or more GOING responses have ordered the item. An unconfirmed PATCH returns `409 PRICE_AFFECTS_PAYMENT`. POST the same proposed patch, including `price` and `expectedRevision`, to `/api/events/:id/menu/:menuId/preview`. The preview returns `previousPrice`, `price`, `affectedCount`, `affectedPaidCount` and an opaque `confirmationToken` or null. Counts are responses, with one response per account. The payload contains no participant identities or notes.

Apply the reviewed patch with the returned `confirmationToken`. The guarded write changes the price, advances the event revision and increments the payment revision of every affected response. Affected PAID responses become UNPAID and receive payment update and reset timestamps. Draft changes, unchanged prices and published prices with no affected orders are eligible for a direct PATCH.

## Preview, publish and share

Preview is a private read of the owner's draft. It returns the draft revision, event details, active menu and a map of missing publication fields. The publish request takes only `expectedRevision`. It requires a valid title and timestamp, plus a restaurant name and an active menu item from the same event when food ordering is enabled.

Publish verifies ownership, session, revision and required fields when it writes PUBLISHED status and the new invitation token. Invalid publication fields return `422 PUBLISH_VALIDATION_FAILED`. A stale preview or a draft already published by another request can return 409. Refresh the preview before retrying a draft. If the event was published, retrieve its existing link through the share endpoint.

The share response provides a relative `invitationPath` and the title, timestamp and available location for the message. The saved map URL can supply the location if its name is absent. A03 access rules apply, including the eligibility of previously published cancelled or completed events. Canonical event and collection responses omit invitation tokens.

## Duplicate a saved event

An owner can copy an event in any lifecycle state using its current `expectedRevision`. The copy starts as a private DRAFT with a new ID, revision zero, new menu item IDs, and the allowed event details, restaurant fields, settings and menu values. The event date, response deadline, invitation, lifecycle timestamps and participant records start empty. The source event and menu stay as saved.

Copying the event and its menu is one D1 operation. A stale revision returns `409 STALE_REVISION`. An optional `Idempotency-Key` uses the same format as draft creation and is scoped to the organizer and source event. Retrying with that key and the same expected revision returns 200 and the existing copy's current event view and canonical path. Reusing the key with another revision returns `409 IDEMPOTENCY_CONFLICT`.

The organizer must set a new date and time before the copy can be published. Publication uses the usual checks and issues a distinct invitation.

## Event lifecycle

The owner sends `expectedRevision` to close, reopen, complete, or cancel an event. Reopen also requires `deadline`, which is either null or a UTC timestamp strictly after the database write clock. At the response deadline, a stored PUBLISHED event reads as effectively CLOSED.

Close applies to an open published event. Reopen and complete apply to an effectively CLOSED event. Cancel applies to DRAFT, PUBLISHED, or CLOSED. Each transition checks the session, owner, revision, and allowed state in its D1 update. Terminal events keep their existing history and invitation permissions.

For completion, send only `expectedRevision` on the first attempt. When tracking is enabled and one or more GOING accounts have yet to report payment, the response is `409 COMPLETION_CONFIRMATION_REQUIRED` with the positive integer `error.unpaidAccountCount`. The event stays CLOSED. The count includes every GOING account once, regardless of its guest count or saved orders. To confirm, submit the same event revision and the reviewed count as `confirmUnpaid`.

D1 checks the unpaid count as part of the completion update. If it changed to another positive count, the API returns that count and requires another confirmation. With tracking disabled or zero unpaid GOING accounts, completion proceeds subject to the same owner, session, revision, and lifecycle checks.

While effectively CLOSED, PATCH accepts title, description, event date and time, location name and URL, restaurant contact, and response deadline. Saving those fields persists CLOSED even when the deadline is changed or cleared. Invalid transitions return 409 and an invalid reopen deadline returns 422.

## Own RSVP

`GET /api/events/:id/my-response` returns the viewer's `response` or null, `expectedRevision`, event `revision`, `effectiveStatus`, the event date and time, location and response deadline, and the current guest settings. `response` includes `rsvpStatus`, `guestCount`, `createdAt`, `updatedAt`, and `hasFoodOrders`. The `summary` includes `goingCount`, `goingAccountCount`, and `maxParticipants`. `goingCount` sums people in GOING responses and is null if the total exceeds the safe-integer range. `maxHeadcount` describes how many people the viewer can RSVP for under the current settings, with their own previous count excluded.

```json
{"rsvpStatus":"GOING","guestCount":2,"expectedRevision":null}
```

`PUT /api/events/:id/my-response` requires the session, exact Origin and CSRF token. Use the `expectedRevision` from the viewer's GET or last save. This version belongs to the viewer's response and is null until the first save. The write checks current access, open PUBLISHED status, guest limits and remaining seats in the same transaction. `guestCount` includes the respondent and must be a positive integer for GOING. For MAYBE or NOT_GOING, send zero or omit it. A substantive edit preserves `response.createdAt` and advances the own response and event revisions in the transaction.

An equivalent retry without a `confirmationToken` returns `200` with the current persisted own-response view, including its current RSVP counts, even when the supplied own or event revision is stale. The RSVP status and headcount must match the persisted values. When supplied, the full positive food selection and its notes must also match. Omitting `foodOrders` keeps the existing selection. Normal request validation, current event access and response eligibility still apply. An equivalent retry performs no write and leaves both revisions unchanged. A supplied token is still checked against the reviewed proposal and current state. Reusing a stale token returns `409 STALE_CONFIRMATION` even when the saved values already match.

When a viewer moves from GOING to MAYBE or NOT_GOING with existing food orders, review the saved response version and send `confirmOrderRemoval: true` to clear those orders in the same transaction. Without confirmation the API returns `409 CONFIRMATION_REQUIRED`. `409 STALE_REVISION`, `CAPACITY_EXCEEDED`, and `RESPONSES_CLOSED` let the caller refresh the latest state.

### Own food order

`PUT /api/events/:id/my-response` accepts an optional `foodOrders` array for an enabled food feature and a GOING response.

```json
{"rsvpStatus":"GOING","guestCount":2,"foodOrders":[{"menuItemId":"uuid-example","quantity":2,"notes":"ไม่ใส่พริก"}],"expectedRevision":5,"expectedEventRevision":12}
```

When supplied, the array replaces the viewer's selections. Omit it to keep existing orders except on a confirmed departure from GOING. Use an empty array to clear the order. A quantity is a nonnegative safe integer and zero leaves the item unselected. Notes are strings or null and default to null. Duplicate IDs, unknown IDs, IDs from another event, invalid quantities, and orders submitted with food disabled or a non-GOING RSVP return `422 INVALID_MENU`. A saved unavailable item can stay at its previous quantity, decrease, or be removed. A new positive quantity or an increase for an unavailable item returns `422 INVALID_MENU`.

The own-response view's `food` field contains `menu` (items with `id`, `name`, `price`, and `isActive`), `foodOrders` (the viewer's saved positive quantities and notes), and `amount`. The menu includes active items and unavailable items the viewer previously selected. With food disabled, `food` is null. Existing orders become visible again when food is enabled. This endpoint returns only the authenticated viewer's notes.

`amount` is null until the viewer has a GOING response. For GOING, it contains `knownSubtotal`, `totalAmount`, `hasUnknownPrice`, and `unknownItemCount` (the number of selected menu items with no price). All monetary values are decimal baht strings with two decimal places or null. The server sums integer satang exactly. An empty order has subtotal and total `"0.00"`. Mixed orders have a known subtotal and a null total. If every selected price is unknown, both amounts are null.

An RSVP and its food edits commit together. Clients displaying food prices, including the RSVP form, send `expectedEventRevision` with `foodOrders` using the top-level `revision` from the same view. This binds a state-changing save to the event the participant reviewed. After `409 STALE_REVISION`, fetch the latest state and review current prices with any unsaved edits before resubmitting. Correct any selection rejected by `INVALID_MENU`. Existing callers may omit `expectedEventRevision`.

If a successful PUT returns an own-response view behind a newer canonical event snapshot, fetch the latest authorized own-response view and RSVP counts with GET. If that read fails, the PUT is still confirmed and the refresh can be retried independently.

Changes to an existing response's exact known subtotal, unknown item quantities, price completeness or GOING eligibility advance its payment revision. Affected PAID responses become UNPAID. Notes, headcount and changes that keep the same fully known total preserve the payment revision and status. An all-unknown order and an order with a known free item have different completeness even when the known sum is zero in both.

With payment tracking enabled, a change to an existing obligation without confirmation returns `409 PAYMENT_RESET_REQUIRED`. POST the same proposal to `/api/events/:id/my-response/preview`. It returns `amount` (the proposed food amount or null), `obligationChanged`, `resetsPaid`, `removesOrders` and a `confirmationToken` or null. Send the same normalized proposal and token with the PUT. A confirmed departure that clears food also requires `confirmOrderRemoval: true`.

The private own-response view includes `paymentResetAt` as a UTC timestamp when the viewer's current UNPAID state comes from a recorded PAID reset and tracking is enabled. Otherwise it is null. Changes to an already UNPAID response do not create a reset timestamp. The response and organizer preview routes use the usual exact Origin and CSRF checks.

For both preview routes, confirmation binds to the requesting session's actor, the normalized proposal and the reviewed event and payment state. A changed proposal or stale payment snapshot returns `409 STALE_CONFIRMATION`. A changed event or own-response revision can return `409 STALE_REVISION`. Refresh the current data and request a new preview before confirming. All checks that affect the write are revalidated in the same D1 transaction.

Preview requests accept up to 64 KiB of JSON. The two apply routes allow bounded space above that limit for the confirmation token and, on the own-response route, the order-removal flag. Apply requests without a confirmation token keep the 64 KiB limit.

## Own payment status

The private `OwnResponseView.payment` is `{isPaid, paymentRevision, paymentUpdatedAt}` for the signed-in viewer's saved GOING response when it has at least one saved food order and payment tracking is enabled. Otherwise `payment` is null. Orders with prices that are unknown or zero qualify. `paymentUpdatedAt` is an ISO 8601 UTC timestamp or null before any status change. History remains stored while tracking is disabled and becomes visible again for eligible responses when tracking is enabled.

```json
{"isPaid":true,"paymentRevision":4}
```

`PATCH /api/events/:id/my-payment` accepts only these two fields and requires the current session, exact Origin, and CSRF token. The session identifies the response owner. The D1 write checks current access, order and RSVP eligibility, the event state, enabled tracking, and the supplied payment revision. Both PUBLISHED and CLOSED accept changes, including automatic closure at the response deadline. Eligible COMPLETED and CANCELLED responses show the saved status in read-only history.

Success returns the saved `OwnResponseView`. A change advances `paymentRevision` by one and `paymentUpdatedAt` monotonically. A request with the current revision and saved status returns 200 without changing any fields. The event revision and RSVP revision are independent of a payment report. An obsolete revision returns `409 STALE_PAYMENT_REVISION` even when the requested status matches. Refresh `GET /api/events/:id/my-response` before choosing whether to apply the change again.

An unavailable event returns the generic 404. Disabled tracking returns `403 PAYMENT_DISABLED`, an absent or ineligible response returns `403 PAYMENT_INELIGIBLE`, and a state that disallows updates returns `409 PAYMENT_CLOSED`. Payment reports are self-reported status updates. Existing obligation changes continue to apply the P01 revision and reset rules.

## Shared event dashboard

`GET /api/events/:id/dashboard` uses the same event owner or stored grant as the canonical event read, regardless of the viewer's RSVP. The read uses one D1 snapshot and returns `Cache-Control: private, no-store`. Missing or inaccessible events return the generic 404. An absent or expired session returns 401.

- `title`, `eventDateTime`, `restaurantName`, `locationName`, `responseDeadline`, `effectiveStatus`, `viewerRole`, and `snapshotAt` describe the event and read time. Dates use ISO 8601 UTC or null where the event has no saved date.
- `summary` contains `goingCount` (people across GOING responses), `goingAccountCount`, `maybeAccountCount`, `notGoingAccountCount`, and `responseAccountCount` (all saved responses). The dashboard returns headcounts and order quantities as decimal integer strings to preserve precision.
- `participants.items` contains `id` (opaque response ID), `displayName`, `pictureUrl`, `rsvpStatus`, `guestCount`, and `updatedAt`. When food is enabled, each row also includes `foodOrders` with `menuItemId`, `name`, and `quantity` for GOING responses and `foodAmount` for GOING accounts using the same exact amounts as the own-response API. An order includes `notes` only for its response owner and the event organizer. When tracking is enabled, each GOING row also includes the self-reported `isPaid`. The read omits LINE identifiers, invitation tokens, and session metadata.
- `food` contains whole-event `items` (`menuItemId`, `name`, `quantity`, `knownAmount`), `totalQuantity`, `knownSubtotal`, and `unknownItemCount` (distinct selected items with no price). It includes only GOING orders from the event. Amounts use exact decimal baht strings or null for unknown. A free item has amount `"0.00"`. An all-unknown selection has a null subtotal and an empty selection has subtotal `"0.00"`.
- `payments` contains `paidAccountCount`, `unpaidAccountCount`, and `completionPercent` (100 × paid GOING accounts ÷ all GOING accounts, without whole-percent rounding). Every GOING account counts, including accounts without orders. With no GOING accounts, the percentage is null. The figures represent self-reported payment. The dashboard displays up to two decimal places and uses `<0.01%` or `>99.99%` for partial results beyond those bounds.

When a feature is disabled, the read omits its dashboard data and retains its history. Participant pages are sorted by ascending response ID. `limit` defaults to 20 and accepts integers from 1 to 50. Pass `participants.nextCursor` back unchanged for the next page of the same event. A null cursor means the page is last. Malformed cursors and repeated pagination parameters return `400 INVALID_REQUEST` for authorized viewers. Every page returns current aggregate totals across the whole event.

## Copy current summaries

`GET /api/events/:id/summary?section=event` returns `{"data":{"text":"..."}}` with Thai plain text regenerated from the current authorized dashboard totals. Choose exactly one of `event`, `participants`, `food`, or `payments`. Requests use the dashboard's read access and `Cache-Control: private, no-store`. An invalid or repeated section returns `400 INVALID_REQUEST` for authorized viewers. Unauthenticated callers receive 401. Missing and inaccessible events share the generic 404.

Participant and payment text uses whole-event aggregates. Food includes item names, quantities, and exact known baht amounts, including ฿0.00 for free items. Unknown prices have a separate label and any partial subtotal is labeled as known-only. Disabled food or payment tracking returns `{"data":{"text":null}}` for the corresponding section. The summary omits participant profiles, private notes, contact fields, and identifiers for every viewer. Copying makes no state change.

## Errors and confirmation
`STALE_REVISION`, `STALE_PAYMENT_REVISION`, `CAPACITY_EXCEEDED`, `RESPONSES_CLOSED`, `INVALID_MENU`, `PAYMENT_DISABLED`, `PAYMENT_INELIGIBLE`, `PAYMENT_CLOSED`, `CONFIRMATION_REQUIRED`, `COMPLETION_CONFIRMATION_REQUIRED`, `INVALID_TRANSITION`, `PUBLISH_VALIDATION_FAILED`, `UNAUTHENTICATED`, `EVENT_NOT_FOUND`. On stale error refresh event/response and allow user to re-apply after review. Never treat failed confirmation or payment preview as saved. All confirm calls bind to same revision as preview; recompute at apply, reject stale. Generate OpenAPI from the implemented validated schemas as the remaining endpoints are added.
