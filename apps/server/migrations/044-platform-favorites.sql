-- Favourites were game-owned booleans under historical game preference keys.
-- Move them into the platform-owned favourite list and remove the game keys.
UPDATE preferences p
SET data = (p.data - ARRAY[
    'favorite', 'favorite2048', 'favoriteNonograms',
    'favoriteZip', 'favoriteMinesweeper', 'favoriteSokoban'
  ]) || jsonb_build_object('favoriteGames', COALESCE((
    SELECT jsonb_agg(legacy.game_id ORDER BY legacy.game_id)
    FROM (VALUES
      ('sudoku', 'favorite'),
      ('2048', 'favorite2048'),
      ('nonograms', 'favoriteNonograms'),
      ('zip', 'favoriteZip'),
      ('minesweeper', 'favoriteMinesweeper'),
      ('sokoban', 'favoriteSokoban')
    ) AS legacy(game_id, pref_key)
    WHERE p.data->>legacy.pref_key = 'true'
  ), '[]'::jsonb))
WHERE p.data ?| ARRAY[
  'favorite', 'favorite2048', 'favoriteNonograms',
  'favoriteZip', 'favoriteMinesweeper', 'favoriteSokoban'
];
