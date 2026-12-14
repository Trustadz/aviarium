-- Leaving beta clears every Zip leaderboard submission posted during the beta
-- period. Beta results were temporary: none may compete with stable results.
-- This includes challenge results; their moderation rows cascade. Completions,
-- saves, seed plays and published levels are player history, not leaderboard
-- submissions, and are intentionally kept.
DELETE FROM leaderboard_results WHERE game_id = 'zip';
