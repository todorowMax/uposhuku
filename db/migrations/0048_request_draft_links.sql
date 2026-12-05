CREATE TABLE `request_draft_links` (
	`id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`draft_json` text NOT NULL,
	`created_by_user_id` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`created_by_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `request_draft_links_token_hash_unique` ON `request_draft_links` (`token_hash`);--> statement-breakpoint
CREATE INDEX `request_draft_links_expiry_idx` ON `request_draft_links` (`expires_at`);