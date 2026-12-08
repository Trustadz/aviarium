-- Daily challenges draw an unplayed seed from the approved pool. Mark a seed
-- when a challenge consumes it so the same board is not used twice.
ALTER TABLE game_seed_ratings ADD COLUMN IF NOT EXISTS challenge_used_at timestamptz;
CREATE INDEX IF NOT EXISTS game_seed_ratings_challenge_pool
  ON game_seed_ratings (game_id, generator_version, tier)
  WHERE status = 'rated' AND challenge_used_at IS NULL;
