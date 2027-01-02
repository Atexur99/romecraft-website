-- 0012 is reserved for the separate partner-benefits draft.
-- Private, campaign-specific membership metadata. Existing OAuth links remain intact.
ALTER TABLE website_patreon_links ADD COLUMN member_id TEXT;
ALTER TABLE website_patreon_links ADD COLUMN tier_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE website_patreon_links ADD COLUMN lifetime_support_cents INTEGER;
ALTER TABLE website_patreon_links ADD COLUMN supporting_since TEXT;
ALTER TABLE website_patreon_links ADD COLUMN membership_status TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE website_patreon_links ADD COLUMN synced_at TEXT;
CREATE INDEX IF NOT EXISTS idx_patreon_membership_sync ON website_patreon_links(synced_at);
