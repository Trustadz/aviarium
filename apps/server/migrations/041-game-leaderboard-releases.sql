-- A beta game's progress and leaderboard results are temporary. When it
-- graduates, remove all of its saves, completions, Challenge attempts and
-- leaderboard rows (including Challenge standings), and record the stable
-- release boundary. Published levels and other non-player history are kept.
--
-- Every save records the cartridge package version that first created it.
-- A stable release accepts progress and results only from cartridges at or
-- above its minimum version and completions at or after graduation. This stops
-- cached beta cartridges and offline beta progress from restoring after the
-- wipe.
ALTER TABLE saves ADD COLUMN IF NOT EXISTS cartridge_version integer;

CREATE TABLE IF NOT EXISTS game_leaderboard_releases (
  game_id text PRIMARY KEY,
  minimum_cartridge_version integer NOT NULL CHECK (minimum_cartridge_version >= 1),
  stable_at timestamptz NOT NULL DEFAULT now()
);

-- Reusable game-scoped release operation. A future graduation migration calls
-- this with the stable package version; it must be higher than every beta
-- package version so cached beta cartridges cannot restore progress.
CREATE OR REPLACE FUNCTION graduate_game_to_stable(p_game text, p_minimum_cartridge_version integer)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_minimum_cartridge_version IS NULL OR p_minimum_cartridge_version < 1 THEN
    RAISE EXCEPTION 'minimum cartridge version must be positive';
  END IF;

  -- Remove standings first: moderation rows cascade and Challenge results
  -- reference Challenge attempts/slots.
  DELETE FROM leaderboard_results WHERE game_id = p_game;
  DELETE FROM challenge_attempts
  WHERE slot_id IN (SELECT id FROM challenge_slots WHERE game_id = p_game);

  -- Save rows reference their parent attempt; clear that link before deleting
  -- the game's complete save tree.
  UPDATE saves SET parent_id = NULL WHERE data->>'game' = p_game;
  DELETE FROM saves WHERE data->>'game' = p_game;

  DELETE FROM completions
  WHERE (level_id, level_revision) IN (
    SELECT id, revision FROM published_levels WHERE game_id = p_game
  );

  -- A replayed offline mutation must not return an old saved body from a
  -- receipt after the wipe.
  DELETE FROM sync_receipts WHERE result->'data'->>'game' = p_game;

  INSERT INTO game_leaderboard_releases(game_id, minimum_cartridge_version, stable_at)
  VALUES (p_game, p_minimum_cartridge_version, now())
  ON CONFLICT (game_id) DO UPDATE
  SET minimum_cartridge_version = EXCLUDED.minimum_cartridge_version,
      stable_at = EXCLUDED.stable_at;
END;
$$;
