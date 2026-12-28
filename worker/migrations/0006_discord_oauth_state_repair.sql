-- RomeCraft II: dedicated, account-bound Discord OAuth state store.
-- Does not modify or delete website accounts, linked Discord identities, or
-- older discord_oauth_states tables. Safe to apply more than once.
-- The Discord OAuth endpoint also creates this table idempotently if missing.
CREATE TABLE IF NOT EXISTS website_discord_oauth_states (
 state_hash TEXT PRIMARY KEY,
 website_account_id INTEGER NOT NULL,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
