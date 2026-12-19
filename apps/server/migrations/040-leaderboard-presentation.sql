-- Data-only presentation facts on recorded leaderboard results for shared
-- surfaces such as leaderboard annotations. Historical rows are backfilled
-- from the matching completion where available.
ALTER TABLE leaderboard_results ADD COLUMN IF NOT EXISTS presentation jsonb;
UPDATE leaderboard_results r
SET presentation = c.presentation
FROM completions c
WHERE r.presentation IS NULL
  AND c.presentation IS NOT NULL
  AND c.owner_id = r.owner_id
  AND c.level_id = r.level_id
  AND c.level_revision = r.level_revision;
