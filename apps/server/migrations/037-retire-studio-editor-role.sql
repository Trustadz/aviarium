-- Studio authoring is retired, so the editor role no longer grants anything.
-- Keep the account and all of its saves; only its permission falls back to a
-- regular player.
UPDATE users SET role = 'user' WHERE role = 'editor';

ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'));
