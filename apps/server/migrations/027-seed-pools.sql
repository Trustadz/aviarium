-- Rated seed pools let a game pre-generate boards whose difficulty is measured
-- rather than chosen. Games opt in by exposing generation.rate/ratingTiers.
CREATE TABLE IF NOT EXISTS game_seed_ratings (
  game_id text NOT NULL,
  generator_version integer NOT NULL CHECK (generator_version > 0),
  seed text NOT NULL CHECK (length(seed) BETWEEN 1 AND 200),
  tier text NOT NULL,
  score integer NOT NULL DEFAULT 0,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'rated' CHECK (status IN ('rated','pending','rejected')),
  source text NOT NULL DEFAULT 'pregen' CHECK (source IN ('pregen','played','shared')),
  shape text,
  width integer,
  height integer,
  cells integer,
  checkpoints integer,
  walls integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  rated_at timestamptz,
  last_played_at timestamptz,
  play_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (game_id, generator_version, seed)
);
CREATE INDEX IF NOT EXISTS game_seed_ratings_pool
  ON game_seed_ratings (game_id, generator_version, tier, status);
CREATE INDEX IF NOT EXISTS game_seed_ratings_pending
  ON game_seed_ratings (game_id, generator_version, created_at)
  WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS game_seed_pool_settings (
  game_id text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  schedule text NOT NULL DEFAULT '0 3 * * *',
  targets jsonb NOT NULL DEFAULT '{"Easy":250,"Medium":250,"Hard":250,"Extreme":250,"Genius":250}'::jsonb,
  schedule_since timestamptz NOT NULL DEFAULT now(),
  last_run_at timestamptz,
  last_error text,
  requested_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO game_seed_pool_settings (game_id) VALUES ('zip')
  ON CONFLICT (game_id) DO NOTHING;
