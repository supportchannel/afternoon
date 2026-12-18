-- Keep package visibility separate from optional display tags.
ALTER TABLE packages ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';
