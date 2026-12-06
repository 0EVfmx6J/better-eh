CREATE TABLE IF NOT EXISTS records (
  site TEXT NOT NULL,
  collection TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT,
  progress_at INTEGER,
  deleted_revision INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL,
  PRIMARY KEY (site, collection, key)
) STRICT;

CREATE UNIQUE INDEX IF NOT EXISTS records_by_revision ON records (site, revision);

CREATE TABLE IF NOT EXISTS receipts (
  site TEXT NOT NULL,
  id TEXT NOT NULL,
  status TEXT NOT NULL,
  PRIMARY KEY (site, id)
) STRICT;
