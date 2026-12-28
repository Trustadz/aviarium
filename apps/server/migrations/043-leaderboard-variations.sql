-- Replace the former Nonogram-specific color board flag with the generic
-- game-declared variation metadata. Board keys stay unchanged.
UPDATE leaderboard_results
SET board_meta = (board_meta - 'color') ||
  '{"variation":"color","variationLabel":"Color"}'::jsonb
WHERE game_id = 'nonograms'
  AND board_meta->>'color' = '1';
