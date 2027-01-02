-- Private inventory of partner-issued discount codes. Never commit live codes.
-- Each account may claim one code for each offer; allocated codes are never recycled.
CREATE TABLE IF NOT EXISTS website_patron_benefit_codes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 offer_id TEXT NOT NULL,
 code TEXT NOT NULL CHECK(length(code) BETWEEN 1 AND 200),
 account_id INTEGER REFERENCES website_accounts(id) ON DELETE SET NULL,
 claimed_at TEXT,
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 UNIQUE(offer_id,code),
 UNIQUE(offer_id,account_id)
);
CREATE INDEX IF NOT EXISTS idx_patron_benefit_available ON website_patron_benefit_codes(offer_id,enabled,claimed_at);
