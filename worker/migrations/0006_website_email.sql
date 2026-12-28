-- Add email credentials without changing existing account IDs or Discord links.
ALTER TABLE website_accounts ADD COLUMN email TEXT COLLATE NOCASE;
CREATE UNIQUE INDEX IF NOT EXISTS idx_website_accounts_email ON website_accounts(email COLLATE NOCASE) WHERE email IS NOT NULL;
