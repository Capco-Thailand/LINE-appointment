CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`csrf_token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "sessions_token_hash_valid" CHECK(length("sessions"."token_hash") = 64 AND "sessions"."token_hash" NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "sessions_csrf_hash_valid" CHECK(length("sessions"."csrf_token_hash") = 64 AND "sessions"."csrf_token_hash" NOT GLOB '*[^0-9a-f]*'),
	CONSTRAINT "sessions_duration_valid" CHECK(typeof("sessions"."created_at") = 'integer'
    AND typeof("sessions"."expires_at") = 'integer' AND "sessions"."expires_at" > "sessions"."created_at")
);
--> statement-breakpoint
CREATE INDEX `sessions_user_idx` ON `sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `sessions_expiry_idx` ON `sessions` (`expires_at`);