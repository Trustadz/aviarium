-- Classic Nonogram difficulty now owns the board size, so the old grid-size
-- choice can no longer be edited. Clear active Nonogram daily-challenge
-- selections so an admin can re-add Nonograms with the five difficulty values.
-- Prepared slots stay playable until their occurrence closes; future
-- occurrences no longer include Nonograms until the admin adds them again.
UPDATE challenge_series
SET game_selections = COALESCE((
      SELECT jsonb_agg(element ORDER BY ordinality)
      FROM jsonb_array_elements(game_selections) WITH ORDINALITY AS items(element, ordinality)
      WHERE element->>'game' <> 'nonograms'
    ), '[]'::jsonb),
    game_options = game_options - 'nonograms'
WHERE game_selections @> '[{"game":"nonograms"}]'::jsonb
   OR game_options ? 'nonograms';

UPDATE challenge_occurrences
SET settings = jsonb_set(
      jsonb_set(settings, '{gameSelections}', COALESCE((
        SELECT jsonb_agg(element ORDER BY ordinality)
        FROM jsonb_array_elements(COALESCE(settings->'gameSelections', '[]'::jsonb)) WITH ORDINALITY AS items(element, ordinality)
        WHERE element->>'game' <> 'nonograms'
      ), '[]'::jsonb)),
      '{gameOptions}', COALESCE(settings->'gameOptions', '{}'::jsonb) - 'nonograms'
    )
WHERE ends_at > now()
  AND (settings->'gameSelections' @> '[{"game":"nonograms"}]'::jsonb
    OR settings->'gameOptions' ? 'nonograms');
