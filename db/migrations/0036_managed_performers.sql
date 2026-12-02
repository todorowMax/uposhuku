CREATE TABLE managed_performers (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tier INTEGER NOT NULL CONSTRAINT managed_performers_tier CHECK (tier BETWEEN 2 AND 6),
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TRIGGER managed_performers_limit
BEFORE INSERT ON managed_performers
WHEN (SELECT count(*) FROM managed_performers) >= 20
BEGIN
  SELECT RAISE(ABORT, 'managed_performers_limit'); END;
