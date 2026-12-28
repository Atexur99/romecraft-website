-- RomeCraft II player credentials and permanent Discord verification.
-- Apply once, after migrations 0001–0004. Back up D1 first.
CREATE TABLE IF NOT EXISTS website_accounts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 username TEXT NOT NULL UNIQUE COLLATE NOCASE,
 password_hash TEXT NOT NULL,
 salt TEXT NOT NULL,
 iterations INTEGER NOT NULL,
 discord_user_id TEXT UNIQUE,
 discord_username TEXT,
 discord_verified_at TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS website_account_sessions (
 token_hash TEXT PRIMARY KEY,
 account_id INTEGER NOT NULL,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 FOREIGN KEY(account_id) REFERENCES website_accounts(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_web_sessions_expires ON website_account_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_web_sessions_account ON website_account_sessions(account_id);
CREATE TABLE IF NOT EXISTS website_login_limits (
 ip_hash TEXT PRIMARY KEY,
 failures INTEGER NOT NULL DEFAULT 0,
 reset_at TEXT NOT NULL
);
-- OAuth state is now bound to an authenticated website account. This prevents
-- reusing an unassociated Discord OAuth login to claim an existing account.
ALTER TABLE discord_oauth_states ADD COLUMN website_account_id INTEGER;
