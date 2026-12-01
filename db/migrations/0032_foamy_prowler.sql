ALTER TABLE `users` ADD `fee_email_hash` text;--> statement-breakpoint
ALTER TABLE `users` ADD `fee_heir_user_id` text;--> statement-breakpoint
CREATE INDEX `users_fee_email_hash_idx` ON `users` (`fee_email_hash`);