-- 2048 gains a second Classic Quick Play board for the active time to the
-- first 2048 tile. Existing saves that recorded the milestone keep their time
-- on the new board; this backfill includes finished and unfinished runs because
-- the milestone stops the clock before the run ends.
INSERT INTO leaderboard_results(save_id,owner_id,game_id,board_key,board_kind,board_meta,
  level_id,level_revision,pack_id,pack_revision,pack_stop,level_title,pack_title,seed_code,puzzle_key,
  score_value,value_unit,lower_is_better,aids,rules_version,completed_at,recorded_at,status)
SELECT s.id, s.owner_id, '2048', 'quick:classic:time', 'quick',
  '{"difficulty":"Classic","size":4,"label":"Time to 2048"}'::jsonb,
  p.id, p.revision, NULL, NULL, NULL, p.title, NULL,
  CASE WHEN p.seed IS NULL THEN NULL
    ELSE '2048-V' || COALESCE(p.generator_version, 1)::text || '-' || p.seed END,
  encode(sha256(convert_to(
    '2048|' || COALESCE(p.seed, 'static') || '|' || COALESCE(p.generator_version, 1)::text || '|' ||
    COALESCE((SELECT string_agg(value, ',' ORDER BY ord)
      FROM jsonb_array_elements_text(p.content->'start') WITH ORDINALITY AS tile(value, ord)), '')
  , 'UTF8')), 'hex'),
  (s.data->>'reached2048At')::bigint, 'ms', true, NULL, 1,
  COALESCE(
    CASE WHEN (s.data->>'completedAt') ~ '^[0-9]+$'
      THEN to_timestamp((s.data->>'completedAt')::bigint / 1000.0) END,
    s.updated_at, now()),
  now(), 'active'
FROM saves s
JOIN published_levels p ON p.id=s.data->>'level' AND p.revision=(s.data->>'levelRevision')::int
  AND p.game_id='2048'
WHERE s.data->>'game'='2048'
  AND s.data->>'reached2048At' IS NOT NULL
  AND p.source IN ('Generated','Challenge')
  AND jsonb_typeof(p.content->'start') = 'array'
ON CONFLICT (save_id, board_key) DO NOTHING;

-- The score board and the new time board now need a visible distinction.
UPDATE leaderboard_results
SET board_meta = board_meta || '{"label":"Score"}'::jsonb
WHERE game_id='2048' AND board_key='quick:classic';

UPDATE leaderboard_results
SET board_meta = board_meta || '{"label":"Time to 2048"}'::jsonb
WHERE game_id='2048' AND board_key='quick:classic:time';
