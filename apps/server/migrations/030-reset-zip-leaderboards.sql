-- Zip's difficulty and generation engine changed incompatibly: the boards,
-- tier labels and score distribution from the previous engine no longer
-- describe the current game. Remove every Zip leaderboard submission,
-- including challenge results (their moderation rows cascade), so no old
-- result competes with a current one.
--
-- Completions, saves and published levels are player history, not leaderboard
-- submissions, and are intentionally kept. The seed pool is reset separately
-- because its tier keys and ratings came from the retired engine; it refills
-- with the shipped Easy/Medium/Hard/Extreme/Genius tiers.
DELETE FROM leaderboard_results WHERE game_id = 'zip';

DELETE FROM game_seed_ratings WHERE game_id = 'zip';
UPDATE game_seed_pool_settings
SET targets = '{}'::jsonb, requested_at = now(), updated_at = now()
WHERE game_id = 'zip';
