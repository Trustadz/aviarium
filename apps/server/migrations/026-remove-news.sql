-- Retire the News feature and delete every stored post, like, translation,
-- and translation job along with the tables that held them.
DROP TABLE IF EXISTS news_translation_jobs, news_likes, news_translations, news_posts;
