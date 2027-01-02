CREATE TABLE IF NOT EXISTS packs (
  id TEXT NOT NULL, version INTEGER NOT NULL, owner TEXT NOT NULL,
  status TEXT NOT NULL,            -- pending | live | rejected | removed
  name TEXT NOT NULL, author TEXT NOT NULL, about TEXT NOT NULL, counts TEXT NOT NULL,
  bytes INTEGER NOT NULL, sha256 TEXT NOT NULL, cover_sha256 TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL,
  PRIMARY KEY (id, version));
CREATE INDEX IF NOT EXISTS packs_status ON packs (status, created);
CREATE INDEX IF NOT EXISTS packs_owner ON packs (owner);
CREATE TABLE IF NOT EXISTS reports (id TEXT NOT NULL, who TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (id, who));
CREATE TABLE IF NOT EXISTS uses (who TEXT NOT NULL, day INTEGER NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (who, day, kind));
