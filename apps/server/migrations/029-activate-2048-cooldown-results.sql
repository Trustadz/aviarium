-- 2048 no longer uses the per-exact-puzzle cooldown. Results that the old rule
-- hid are completed runs too, so promote them to active instead of leaving
-- them invisible to the Classic board.
UPDATE leaderboard_results
SET status = 'active'
WHERE game_id = '2048' AND status = 'cooldown';
