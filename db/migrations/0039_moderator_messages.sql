ALTER TABLE `messages` ADD `moderator_user_id` text;--> statement-breakpoint
ALTER TABLE `messages` ADD `moderator_case_kind` text;--> statement-breakpoint
ALTER TABLE `messages` ADD `moderator_case_id` text;--> statement-breakpoint
ALTER TABLE `messages` ADD `moderator_case_opened_at` text;--> statement-breakpoint
ALTER TABLE `messages` ADD `moderator_request_id` text;--> statement-breakpoint
CREATE UNIQUE INDEX `messages_moderator_request_idx` ON `messages` (`moderator_user_id`,`moderator_request_id`) WHERE "messages"."moderator_request_id" is not null;