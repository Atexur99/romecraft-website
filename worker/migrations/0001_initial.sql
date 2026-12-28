PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS players (
  uuid TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL,
  first_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_player_name ON players(username COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_player_seen ON players(last_seen DESC);
CREATE TABLE IF NOT EXISTS player_fields (
  uuid TEXT NOT NULL,
  field_key TEXT NOT NULL,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (uuid, field_key),
  FOREIGN KEY (uuid) REFERENCES players(uuid) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uuid TEXT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  field_key TEXT,
  old_value_json TEXT,
  new_value_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_player ON audit_log(uuid, id DESC);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON admin_sessions(expires_at);
CREATE TABLE IF NOT EXISTS admin_login_attempts (
  ip_hash TEXT PRIMARY KEY,
  failures INTEGER NOT NULL,
  reset_at TEXT NOT NULL
);
