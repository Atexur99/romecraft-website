-- Additive; apply before enabling email recovery.
CREATE TABLE IF NOT EXISTS website_password_resets (
 account_id INTEGER PRIMARY KEY REFERENCES website_accounts(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE,
 credential_salt TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_website_password_resets_expiry ON website_password_resets(expires_at);
