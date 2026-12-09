CREATE TABLE `mutation_guards` (
	`operation_id` text PRIMARY KEY NOT NULL,
	`ok` integer NOT NULL,
	CONSTRAINT "mutation_guards_ok" CHECK("mutation_guards"."ok" = 1)
);
