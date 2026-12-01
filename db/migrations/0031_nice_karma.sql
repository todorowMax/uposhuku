CREATE TABLE `fee_reminders` (
	`user_id` text NOT NULL,
	`due_at` text NOT NULL,
	`stage` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `due_at`, `stage`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
