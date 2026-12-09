CREATE TRIGGER food_orders_require_same_event_on_insert
BEFORE INSERT ON food_orders
WHEN NOT EXISTS (
  SELECT 1
  FROM event_responses AS responses
  JOIN menu_items AS menu ON menu.event_id = responses.event_id
  WHERE responses.id = NEW.response_id AND menu.id = NEW.menu_item_id
)
BEGIN
  SELECT RAISE(ABORT, 'Order menu item must belong to the response event');
END;
--> statement-breakpoint
CREATE TRIGGER food_orders_require_same_event_on_update
BEFORE UPDATE OF response_id, menu_item_id ON food_orders
WHEN NOT EXISTS (
  SELECT 1
  FROM event_responses AS responses
  JOIN menu_items AS menu ON menu.event_id = responses.event_id
  WHERE responses.id = NEW.response_id AND menu.id = NEW.menu_item_id
)
BEGIN
  SELECT RAISE(ABORT, 'Order menu item must belong to the response event');
END;
--> statement-breakpoint
CREATE TRIGGER event_responses_keep_order_event_on_insert
BEFORE INSERT ON event_responses
WHEN EXISTS (
  SELECT 1
  FROM food_orders AS orders
  JOIN menu_items AS menu ON menu.id = orders.menu_item_id
  WHERE orders.response_id = NEW.id AND menu.event_id <> NEW.event_id
)
BEGIN
  SELECT RAISE(ABORT, 'Order menu item must belong to the response event');
END;
--> statement-breakpoint
CREATE TRIGGER event_responses_keep_order_event_on_update
BEFORE UPDATE OF id, event_id ON event_responses
WHEN EXISTS (
  SELECT 1
  FROM food_orders AS orders
  JOIN menu_items AS menu ON menu.id = orders.menu_item_id
  WHERE orders.response_id = NEW.id AND menu.event_id <> NEW.event_id
)
BEGIN
  SELECT RAISE(ABORT, 'Order menu item must belong to the response event');
END;
--> statement-breakpoint
CREATE TRIGGER menu_items_keep_order_event_on_insert
BEFORE INSERT ON menu_items
WHEN EXISTS (
  SELECT 1
  FROM food_orders AS orders
  JOIN event_responses AS responses ON responses.id = orders.response_id
  WHERE orders.menu_item_id = NEW.id AND responses.event_id <> NEW.event_id
)
BEGIN
  SELECT RAISE(ABORT, 'Order menu item must belong to the response event');
END;
--> statement-breakpoint
CREATE TRIGGER menu_items_keep_order_event_on_update
BEFORE UPDATE OF id, event_id ON menu_items
WHEN EXISTS (
  SELECT 1
  FROM food_orders AS orders
  JOIN event_responses AS responses ON responses.id = orders.response_id
  WHERE orders.menu_item_id = NEW.id AND responses.event_id <> NEW.event_id
)
BEGIN
  SELECT RAISE(ABORT, 'Order menu item must belong to the response event');
END;
