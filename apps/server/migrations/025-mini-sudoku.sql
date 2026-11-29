ALTER TABLE published_levels DROP CONSTRAINT published_levels_grid_check;
ALTER TABLE published_levels ADD CONSTRAINT published_levels_grid_check CHECK (
  CASE WHEN game_id = 'sudoku' AND ruleset = 3
    THEN grid ~ '^[0-6]{36}$'
    ELSE grid ~ '^[0-9]{81}$'
  END
);
