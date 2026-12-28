-- 0004: Verified Discord identity and auditable whitelist role grants.
-- Run after 0002_staff_requests and 0003_staff_accounts.
CREATE TABLE IF NOT EXISTS discord_oauth_states (
 state_hash TEXT PRIMARY KEY,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS discord_applicant_sessions (
 session_hash TEXT PRIMARY KEY,
 discord_user_id TEXT NOT NULL,
 discord_username TEXT NOT NULL,
 expires_at TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_discord_sessions_expiry ON discord_applicant_sessions(expires_at);
ALTER TABLE staff_requests ADD COLUMN discord_user_id TEXT;
ALTER TABLE staff_requests ADD COLUMN discord_username TEXT;
ALTER TABLE staff_requests ADD COLUMN discord_role_status TEXT NOT NULL DEFAULT 'not_requested';
ALTER TABLE staff_requests ADD COLUMN discord_role_error TEXT;
ALTER TABLE staff_requests ADD COLUMN discord_role_updated_at TEXT;
CREATE INDEX IF NOT EXISTS idx_staff_requests_discord_user ON staff_requests(discord_user_id);
