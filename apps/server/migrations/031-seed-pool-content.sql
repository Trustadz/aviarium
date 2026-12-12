-- Quick Play should not re-run the exact uniqueness solver on every device.
-- Store the generated board with its approved seed so the client can render it
-- directly; grading and generation stay on the server/worker.
ALTER TABLE game_seed_ratings ADD COLUMN IF NOT EXISTS content jsonb;

-- Rows created before this column have no stored board. Zip's pool was reset
-- with the new engine, so regenerate those rows with content instead of
-- leaving a slow client-side fallback. Other games keep their rows; their
-- clients do not consume the new content field.
DELETE FROM game_seed_ratings WHERE game_id = 'zip';
UPDATE game_seed_pool_settings
SET targets = '{}'::jsonb, requested_at = now(), updated_at = now()
WHERE game_id = 'zip';
