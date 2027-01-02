-- A level id is a global name in the installation: one game owns it, while
-- that game may publish multiple revisions under the same id. Keep the owner
-- separately so deleted level rows cannot free an id for a different game.
DO $$
DECLARE
  conflict_id text;
  conflict_games text;
BEGIN
  SELECT l.id, string_agg(DISTINCT l.game_id, ', ' ORDER BY l.game_id)
    INTO conflict_id, conflict_games
  FROM published_levels l
  GROUP BY l.id
  HAVING count(DISTINCT l.game_id) > 1
  LIMIT 1;
  IF conflict_id IS NOT NULL THEN
    RAISE EXCEPTION 'Level id "%" is already used by multiple games: %', conflict_id, conflict_games
      USING HINT = 'Resolve the conflicting level rows before upgrading.';
  END IF;
END
$$;

CREATE TABLE level_id_owners (
  level_id text PRIMARY KEY,
  game_id text NOT NULL
);

INSERT INTO level_id_owners(level_id, game_id)
SELECT id, min(game_id) FROM published_levels GROUP BY id;

CREATE FUNCTION enforce_level_id_owner() RETURNS trigger AS $$
DECLARE
  owner text;
BEGIN
  INSERT INTO level_id_owners(level_id, game_id)
  VALUES (NEW.id, NEW.game_id)
  ON CONFLICT (level_id) DO NOTHING;
  SELECT game_id INTO owner FROM level_id_owners WHERE level_id = NEW.id;
  IF owner IS DISTINCT FROM NEW.game_id THEN
    RAISE EXCEPTION 'Level id "%" belongs to game "%", not "%"', NEW.id, owner, NEW.game_id
      USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER published_levels_level_id_owner
  BEFORE INSERT OR UPDATE OF id, game_id ON published_levels
  FOR EACH ROW EXECUTE FUNCTION enforce_level_id_owner();
