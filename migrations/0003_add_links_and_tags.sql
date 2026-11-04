-- 0003_add_links_and_tags.sql: Support tags and related memory graph linking
ALTER TABLE memories ADD COLUMN tags TEXT;
ALTER TABLE memories ADD COLUMN related_ids TEXT;
