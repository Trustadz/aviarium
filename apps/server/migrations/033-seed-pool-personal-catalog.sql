-- Seed pools are a shared catalog plus a per-player play history. A board is
-- not globally consumed when one player plays it; it is only hidden from that
-- player. The worker grows the catalog so every player still has the target
-- number of unplayed boards.
ALTER TABLE game_seed_pool_settings
  ADD COLUMN IF NOT EXISTS store_content boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS game_seed_plays (
  account_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id text NOT NULL,
  generator_version integer NOT NULL,
  seed text NOT NULL,
  tier text NOT NULL,
  played_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, game_id, generator_version, seed)
);

CREATE INDEX IF NOT EXISTS game_seed_plays_pool_idx
  ON game_seed_plays (game_id, generator_version, tier, account_id);
