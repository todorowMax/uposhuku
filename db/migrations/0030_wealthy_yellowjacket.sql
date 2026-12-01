CREATE TABLE `fee_disputes` (
	`id` text PRIMARY KEY NOT NULL,
	`deal_id` text NOT NULL,
	`stage_id` text NOT NULL,
	`round` integer NOT NULL,
	`customer_user_id` text NOT NULL,
	`opened_by_user_id` text NOT NULL,
	`side` text NOT NULL,
	`reason` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	`decided_by_email` text,
	`decide_comment` text,
	FOREIGN KEY (`deal_id`) REFERENCES `deals`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `fee_disputes_deal_idx` ON `fee_disputes` (`deal_id`);--> statement-breakpoint
CREATE INDEX `fee_disputes_status_idx` ON `fee_disputes` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `fee_disputes_customer_idx` ON `fee_disputes` (`customer_user_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `fee_disputes_open_idx` ON `fee_disputes` (`deal_id`,`stage_id`) WHERE "fee_disputes"."status" = 'open';--> statement-breakpoint
DROP INDEX `fee_entries_accrual_idx`;--> statement-breakpoint
ALTER TABLE `fee_entries` ADD `round` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `fee_entries_accrual_idx` ON `fee_entries` (`deal_id`,`stage_id`,`round`) WHERE "fee_entries"."kind" = 'accrual';