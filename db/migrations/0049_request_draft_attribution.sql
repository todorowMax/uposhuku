ALTER TABLE `requests` ADD `draft_source_id` text;--> statement-breakpoint
ALTER TABLE `requests` ADD `draft_reply_ref` text;--> statement-breakpoint
CREATE INDEX `requests_draft_source_idx` ON `requests` (`created_at`) WHERE "requests"."draft_source_id" is not null;