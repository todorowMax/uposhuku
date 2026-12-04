CREATE INDEX `conversations_customer_created_idx` ON `conversations` (`customer_user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `conversations_performer_created_idx` ON `conversations` (`performer_user_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `users_live_created_idx` ON `users` (`created_at`,`id`) WHERE "users"."deleted_at" is null;