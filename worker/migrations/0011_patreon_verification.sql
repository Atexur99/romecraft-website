CREATE TABLE IF NOT EXISTS website_patreon_links (
 account_id INTEGER PRIMARY KEY REFERENCES website_accounts(id) ON DELETE CASCADE,
 patreon_user_id TEXT NOT NULL UNIQUE,
 paid_verified INTEGER NOT NULL DEFAULT 0 CHECK(paid_verified IN (0,1)),
 verified_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS website_patreon_states (
 state_hash TEXT PRIMARY KEY,
 account_id INTEGER NOT NULL UNIQUE REFERENCES website_accounts(id) ON DELETE CASCADE,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS website_patreon_states_expiry ON website_patreon_states(expires_at);
