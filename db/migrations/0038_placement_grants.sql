CREATE TABLE `placement_grants` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`operation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`tier` integer,
	`reason` text NOT NULL,
	`actor_user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "placement_grants_tier" CHECK("placement_grants"."tier" between 2 and 6)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `placement_grants_operation_id_unique` ON `placement_grants` (`operation_id`);--> statement-breakpoint
CREATE INDEX `placement_grants_user_id_idx` ON `placement_grants` (`user_id`,`id`);