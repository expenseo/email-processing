-- The user's own order. With the same position, the oldest goes first.
ALTER TABLE categories ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
