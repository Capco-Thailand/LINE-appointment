-- Isolated RSVP fixtures. All dates use UTC epoch milliseconds.
INSERT INTO users (id, line_user_id, display_name, created_at, updated_at) VALUES
  ('host', 'synthetic-host', 'Synthetic host', 0, 0),
  ('responder-a', 'synthetic-a', 'Synthetic A', 0, 0),
  ('responder-b', 'synthetic-b', 'Synthetic B', 0, 0);

WITH scenarios(id, deadline) AS (
  VALUES ('roomy', 1796778000001), ('last-seat-1', NULL), ('last-seat-2', NULL),
         ('last-seat-3', NULL), ('last-seat-4', NULL), ('last-seat-5', NULL),
         ('deadline', 1796778000000)
)
INSERT INTO events (id, organizer_id, title, status, max_participants, response_deadline, revision, created_at, updated_at)
SELECT id, 'host', id, 'PUBLISHED', 5, deadline, 10, 0, 0 FROM scenarios;

INSERT INTO event_responses (id, event_id, user_id, rsvp_status, guest_count, created_at, updated_at)
SELECT id || '-host', id, 'host', 'GOING', CASE WHEN id LIKE 'last-seat-%' THEN 4 ELSE 3 END, 0, 0
FROM events;

-- Each price scenario owns an independent set of menu, response, and order rows.
WITH scenarios(id) AS (VALUES ('price-rollback'), ('price-guard'), ('stale-payment'), ('money'))
INSERT INTO events (id, organizer_id, title, status, revision, created_at, updated_at)
SELECT id, 'host', id, 'PUBLISHED', 20, 0, 0 FROM scenarios;

WITH items(suffix, price, position) AS (VALUES ('unknown', NULL, 0), ('free', 0, 1), ('priced', 8050, 2))
INSERT INTO menu_items (id, event_id, name, price_satang, display_order, created_at, updated_at)
SELECT events.id || '-' || suffix, events.id, suffix, price, position, 0, 0
FROM events CROSS JOIN items WHERE events.revision = 20;

WITH participants(user_id, paid, revision) AS (VALUES ('host', 1, 8), ('responder-a', 1, 4), ('responder-b', 0, 6))
INSERT INTO event_responses (
  id, event_id, user_id, rsvp_status, guest_count, is_paid,
  payment_revision, payment_updated_at, payment_reset_at, created_at, updated_at
)
SELECT events.id || '-' || user_id, events.id, user_id, 'GOING', 1, paid, participants.revision, 100, 25, 0, 0
FROM events CROSS JOIN participants WHERE events.revision = 20;

WITH selections(user_id, suffix, quantity) AS (
  VALUES ('responder-a', 'unknown', 2), ('responder-a', 'free', 1), ('responder-a', 'priced', 3),
         ('responder-b', 'priced', 1), ('host', 'free', 1)
)
INSERT INTO food_orders (id, response_id, menu_item_id, quantity, created_at, updated_at)
SELECT responses.id || '-' || suffix, responses.id, responses.event_id || '-' || suffix, quantity, 0, 0
FROM event_responses AS responses
JOIN selections ON selections.user_id = responses.user_id
JOIN events ON events.id = responses.event_id
WHERE events.revision = 20;
