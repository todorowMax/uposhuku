CREATE TABLE `telegram_support_tickets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_chat_id` integer NOT NULL,
	`group_chat_id` integer NOT NULL,
	`start_message_id` integer NOT NULL,
	`thread_id` integer,
	`creating_until` integer,
	`closed_by_update` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `telegram_support_open_idx` ON `telegram_support_tickets` (`user_chat_id`) WHERE "telegram_support_tickets"."closed_by_update" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `telegram_support_topic_idx` ON `telegram_support_tickets` (`group_chat_id`,`thread_id`);--> statement-breakpoint
CREATE TABLE `telegram_support_updates` (
	`update_id` integer PRIMARY KEY NOT NULL,
	`claimed_at` integer NOT NULL,
	`done` integer DEFAULT false NOT NULL
);
