ALTER TABLE `requests` ADD `hidden_at` integer;--> statement-breakpoint
ALTER TABLE `requests` ADD `hidden_by_email` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `hidden_reason` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `hidden_from` text;