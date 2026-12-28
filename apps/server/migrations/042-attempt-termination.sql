-- Games now declare terminal/resumable attempt state with generic fields.
-- Backfill historical saves once so old game-over attempts stay non-resumable
-- without the platform continuing to interpret game-owned lives.
UPDATE saves
SET data = data || jsonb_build_object(
  'ended', (data->>'completed' = 'true' OR data->>'lives' = '0'),
  'resumable', NOT (data->>'completed' = 'true' OR data->>'lives' = '0')
)
WHERE NOT (data ? 'ended') AND NOT (data ? 'resumable');
