-- RomeCraft II whitelist applications belong to the authenticated website account.
-- No changes to existing application decisions or user credentials.
ALTER TABLE staff_requests ADD COLUMN website_account_id INTEGER;
-- Preserve one active (submitted, in review, approved, closed) application per account.
-- When denied, that account may submit a new application; history is kept.
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_whitelist_active_website_account
 ON staff_requests(website_account_id)
 WHERE request_type='whitelist' AND website_account_id IS NOT NULL AND status <> 'denied';
-- Older entries without an account ID remain discoverable using the verified
-- Discord identity, which is unique per website account.
