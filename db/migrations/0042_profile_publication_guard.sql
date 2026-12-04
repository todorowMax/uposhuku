CREATE TRIGGER `profiles_guard_insert`
BEFORE INSERT ON `profiles`
BEGIN
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM `users` WHERE `id` = NEW.`user_id` AND `deleted_at` IS NOT NULL)
      THEN RAISE(ABORT, 'profile_write_deleted')
    WHEN NEW.`published` = 1 AND EXISTS (
      SELECT 1 FROM `map_removals` WHERE `user_id` = NEW.`user_id` AND `lifted_at` IS NULL
    ) THEN RAISE(ABORT, 'profile_write_blocked')
  END; END;
--> statement-breakpoint
CREATE TRIGGER `profiles_guard_update`
BEFORE UPDATE ON `profiles`
BEGIN
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM `users` WHERE `id` = NEW.`user_id` AND `deleted_at` IS NOT NULL)
      THEN RAISE(ABORT, 'profile_write_deleted')
    WHEN NEW.`published` = 1 AND EXISTS (
      SELECT 1 FROM `map_removals` WHERE `user_id` = NEW.`user_id` AND `lifted_at` IS NULL
    ) THEN RAISE(ABORT, 'profile_write_blocked')
  END; END;
