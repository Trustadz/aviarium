-- Data-only presentation facts for shared platform surfaces. Values are
-- validated by the cartridge contract and never replace authoritative gameplay
-- state or server validation. Historical rows keep a null value for platform
-- fallbacks.
ALTER TABLE saves ADD COLUMN IF NOT EXISTS presentation jsonb;
ALTER TABLE completions ADD COLUMN IF NOT EXISTS presentation jsonb;
