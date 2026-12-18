-- Data-only presentation facts for individual level and pack records. Values
-- are language-independent tokens and never authoritative gameplay state.
ALTER TABLE published_levels ADD COLUMN IF NOT EXISTS presentation jsonb;
ALTER TABLE pack_revisions ADD COLUMN IF NOT EXISTS presentation jsonb;
