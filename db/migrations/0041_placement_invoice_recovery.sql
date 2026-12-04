CREATE TABLE `placement_invoice_recoveries` (
	`invoice_local_id` text PRIMARY KEY NOT NULL,
	`admin_user_id` text NOT NULL,
	`user_id` text NOT NULL,
	`bank_status` text NOT NULL,
	`checked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER `placement_invoice_recoveries_no_update` BEFORE UPDATE ON `placement_invoice_recoveries`
BEGIN SELECT RAISE(ABORT, 'placement invoice recovery audit is append-only'); END;
--> statement-breakpoint
CREATE TRIGGER `placement_invoice_recoveries_no_delete` BEFORE DELETE ON `placement_invoice_recoveries`
BEGIN SELECT RAISE(ABORT, 'placement invoice recovery audit is append-only'); END;
