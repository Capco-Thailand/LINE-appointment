CREATE TABLE `event_responses` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`user_id` text NOT NULL,
	`rsvp_status` text NOT NULL,
	`guest_count` integer DEFAULT 0 NOT NULL,
	`is_paid` integer DEFAULT false NOT NULL,
	`payment_updated_at` integer,
	`payment_reset_at` integer,
	`payment_revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "event_responses_rsvp_status_valid" CHECK("event_responses"."rsvp_status" IN ('GOING', 'MAYBE', 'NOT_GOING')),
	CONSTRAINT "event_responses_guest_count_valid" CHECK(typeof("event_responses"."guest_count") = 'integer' AND
    (("event_responses"."rsvp_status" = 'GOING' AND "event_responses"."guest_count" >= 1)
    OR ("event_responses"."rsvp_status" <> 'GOING' AND "event_responses"."guest_count" = 0))),
	CONSTRAINT "event_responses_paid_boolean" CHECK("event_responses"."is_paid" IN (0, 1)),
	CONSTRAINT "event_responses_payment_revision_nonnegative_integer" CHECK(typeof("event_responses"."payment_revision") = 'integer' AND "event_responses"."payment_revision" >= 0)
);
--> statement-breakpoint
CREATE INDEX `event_responses_event_rsvp_idx` ON `event_responses` (`event_id`,`rsvp_status`);--> statement-breakpoint
CREATE INDEX `event_responses_user_event_idx` ON `event_responses` (`user_id`,`event_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `event_responses_event_user_unique` ON `event_responses` (`event_id`,`user_id`);--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`organizer_id` text NOT NULL,
	`source_event_id` text,
	`share_token` text,
	`title` text NOT NULL,
	`description` text,
	`event_datetime` integer,
	`location_name` text,
	`location_url` text,
	`restaurant_name` text,
	`restaurant_address` text,
	`restaurant_map_url` text,
	`restaurant_contact` text,
	`response_deadline` integer,
	`max_participants` integer,
	`allow_additional_guests` integer DEFAULT true NOT NULL,
	`max_guests_per_response` integer,
	`enable_food_ordering` integer DEFAULT true NOT NULL,
	`enable_payment_tracking` integer DEFAULT true NOT NULL,
	`payment_instructions` text,
	`status` text DEFAULT 'DRAFT' NOT NULL,
	`published_at` integer,
	`completed_at` integer,
	`cancelled_at` integer,
	`revision` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`organizer_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "events_status_valid" CHECK("events"."status" IN ('DRAFT', 'PUBLISHED', 'CLOSED', 'COMPLETED', 'CANCELLED')),
	CONSTRAINT "events_capacity_positive" CHECK("events"."max_participants" IS NULL OR (typeof("events"."max_participants") = 'integer' AND "events"."max_participants" > 0)),
	CONSTRAINT "events_guest_limit_positive" CHECK("events"."max_guests_per_response" IS NULL OR (typeof("events"."max_guests_per_response") = 'integer' AND "events"."max_guests_per_response" > 0)),
	CONSTRAINT "events_additional_guests_boolean" CHECK("events"."allow_additional_guests" IN (0, 1)),
	CONSTRAINT "events_food_ordering_boolean" CHECK("events"."enable_food_ordering" IN (0, 1)),
	CONSTRAINT "events_payment_tracking_boolean" CHECK("events"."enable_payment_tracking" IN (0, 1)),
	CONSTRAINT "events_revision_nonnegative_integer" CHECK(typeof("events"."revision") = 'integer' AND "events"."revision" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `events_share_token_unique` ON `events` (`share_token`);--> statement-breakpoint
CREATE INDEX `events_organizer_datetime_idx` ON `events` (`organizer_id`,`event_datetime`);--> statement-breakpoint
CREATE TABLE `food_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`response_id` text NOT NULL,
	`menu_item_id` text NOT NULL,
	`quantity` integer NOT NULL,
	`notes` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`response_id`) REFERENCES `event_responses`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`menu_item_id`) REFERENCES `menu_items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "food_orders_quantity_positive_integer" CHECK(typeof("food_orders"."quantity") = 'integer' AND "food_orders"."quantity" > 0)
);
--> statement-breakpoint
CREATE INDEX `food_orders_menu_idx` ON `food_orders` (`menu_item_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `food_orders_response_menu_unique` ON `food_orders` (`response_id`,`menu_item_id`);--> statement-breakpoint
CREATE TABLE `menu_items` (
	`id` text PRIMARY KEY NOT NULL,
	`event_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`price_satang` integer,
	`is_active` integer DEFAULT true NOT NULL,
	`display_order` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`event_id`) REFERENCES `events`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "menu_items_price_nonnegative_integer" CHECK("menu_items"."price_satang" IS NULL OR (typeof("menu_items"."price_satang") = 'integer' AND "menu_items"."price_satang" >= 0)),
	CONSTRAINT "menu_items_active_boolean" CHECK("menu_items"."is_active" IN (0, 1)),
	CONSTRAINT "menu_items_display_order_nonnegative_integer" CHECK(typeof("menu_items"."display_order") = 'integer' AND "menu_items"."display_order" >= 0)
);
--> statement-breakpoint
CREATE INDEX `menu_items_event_order_idx` ON `menu_items` (`event_id`,`display_order`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`line_user_id` text NOT NULL,
	`display_name` text NOT NULL,
	`picture_url` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_line_user_id_unique` ON `users` (`line_user_id`);