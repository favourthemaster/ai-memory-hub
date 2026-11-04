-- 0002_add_blobs.sql: Support large blobs and attachments via Cloudflare R2 (Pattern B)

ALTER TABLE memories ADD COLUMN blob_key TEXT;
ALTER TABLE memories ADD COLUMN blob_bytes INTEGER;
