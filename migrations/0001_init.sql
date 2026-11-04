-- 0001_init.sql: Schema, external-content FTS5 virtual table, and sync triggers

CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,               -- decision | fact | preference | todo | handoff
  project TEXT,
  text TEXT NOT NULL,
  source TEXT,
  device TEXT,
  created_at INTEGER NOT NULL,      -- Unix epoch timestamp (seconds)
  superseded_by INTEGER REFERENCES memories(id)
);

CREATE INDEX IF NOT EXISTS memories_project_kind ON memories(project, kind, created_at);
CREATE INDEX IF NOT EXISTS memories_superseded ON memories(superseded_by);

CREATE VIRTUAL TABLE IF NOT EXISTS memories_fts USING fts5(
  text,
  project,
  content='memories',
  content_rowid='id',
  tokenize='porter unicode61'
);

-- Triggers to keep external content table memories_fts in sync
CREATE TRIGGER IF NOT EXISTS memories_ai AFTER INSERT ON memories BEGIN
  INSERT INTO memories_fts(rowid, text, project)
  VALUES (new.id, new.text, coalesce(new.project, ''));
END;

CREATE TRIGGER IF NOT EXISTS memories_ad AFTER DELETE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, text, project)
  VALUES ('delete', old.id, old.text, coalesce(old.project, ''));
END;

CREATE TRIGGER IF NOT EXISTS memories_au AFTER UPDATE ON memories BEGIN
  INSERT INTO memories_fts(memories_fts, rowid, text, project)
  VALUES ('delete', old.id, old.text, coalesce(old.project, ''));
  INSERT INTO memories_fts(rowid, text, project)
  VALUES (new.id, new.text, coalesce(new.project, ''));
END;
