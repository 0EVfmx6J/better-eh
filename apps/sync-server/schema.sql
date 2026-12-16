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

-- 文件摘要和拼图覆盖页码由缓存服务维护，文件被淘汰时一并清理。
CREATE TABLE IF NOT EXISTS cache_files (
  key TEXT PRIMARY KEY,
  digest TEXT NOT NULL,
  indexes TEXT
) STRICT;

-- 封面文件可供多本画廊共用，仅同步图片时也能根据画廊找到封面。
CREATE TABLE IF NOT EXISTS cache_covers (
  gallery TEXT PRIMARY KEY,
  key TEXT NOT NULL REFERENCES cache_files(key) ON DELETE CASCADE
) STRICT;

CREATE INDEX IF NOT EXISTS cache_covers_by_key ON cache_covers (key);
