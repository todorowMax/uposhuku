CREATE TRIGGER `placement_invoice_recoveries_no_replace` BEFORE INSERT ON `placement_invoice_recoveries`
WHEN EXISTS (SELECT 1 FROM `placement_invoice_recoveries` WHERE `invoice_local_id` = NEW.`invoice_local_id`)
BEGIN SELECT RAISE(ABORT, 'placement invoice recovery audit is append-only'); END;
