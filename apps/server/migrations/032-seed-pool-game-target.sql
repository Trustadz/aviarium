-- Seed-pool targets are configured once per game. The value is the minimum
-- unplayed approved reserve for each difficulty, not a total to split.
ALTER TABLE game_seed_pool_settings ADD COLUMN IF NOT EXISTS target integer NOT NULL DEFAULT 250;
