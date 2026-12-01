CREATE TABLE `map_removals` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`reason` text NOT NULL,
	`refunded` integer NOT NULL,
	`admin_user_id` text NOT NULL,
	`admin_email` text NOT NULL,
	`created_at` integer NOT NULL,
	`lifted_at` integer,
	`lifted_by_email` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `map_removals_active_idx` ON `map_removals` (`user_id`) WHERE "map_removals"."lifted_at" is null;