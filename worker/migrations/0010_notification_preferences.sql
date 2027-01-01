-- Additive notification preferences and transactional outbox.
CREATE TABLE IF NOT EXISTS website_notification_preferences (
 account_id INTEGER PRIMARY KEY REFERENCES website_accounts(id) ON DELETE CASCADE,
 return_invites INTEGER NOT NULL DEFAULT 0 CHECK(return_invites IN (0,1)),
 weekly_reports INTEGER NOT NULL DEFAULT 0 CHECK(weekly_reports IN (0,1)),
 major_announcements INTEGER NOT NULL DEFAULT 0 CHECK(major_announcements IN (0,1)),
 faction_updates INTEGER NOT NULL DEFAULT 0 CHECK(faction_updates IN (0,1)),
 emporium_patronage INTEGER NOT NULL DEFAULT 0 CHECK(emporium_patronage IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS website_notification_outbox (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 account_id INTEGER NOT NULL REFERENCES website_accounts(id) ON DELETE CASCADE,
 request_id INTEGER NOT NULL,
 event TEXT NOT NULL CHECK(event IN ('application_under_review','whitelisted','application_denied','application_closed')),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sending','sent','skipped','failed')),
 attempts INTEGER NOT NULL DEFAULT 0,
 claimed_at TEXT,
 sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notification_outbox_state ON website_notification_outbox(state,id);
-- A new submission is the first player-facing under-review state.
CREATE TRIGGER IF NOT EXISTS notify_whitelist_submission AFTER INSERT ON staff_requests
WHEN NEW.request_type='whitelist' AND NEW.website_account_id IS NOT NULL AND NEW.status IN ('pending','in_review')
BEGIN
 INSERT INTO website_notification_outbox(account_id,request_id,event)
 SELECT id,NEW.id,'application_under_review' FROM website_accounts WHERE id=NEW.website_account_id AND email IS NOT NULL;
END;
-- Pending and in_review are one player-facing state, not two emails.
CREATE TRIGGER IF NOT EXISTS notify_whitelist_status AFTER UPDATE OF status ON staff_requests
WHEN NEW.request_type='whitelist' AND NEW.status<>OLD.status
 AND NOT (OLD.status IN ('pending','in_review') AND NEW.status IN ('pending','in_review'))
 AND NEW.status IN ('pending','in_review','approved','denied','closed')
BEGIN
 INSERT INTO website_notification_outbox(account_id,request_id,event)
 SELECT id,NEW.id,CASE NEW.status WHEN 'approved' THEN 'whitelisted' WHEN 'denied' THEN 'application_denied' WHEN 'closed' THEN 'application_closed' ELSE 'application_under_review' END
 FROM website_accounts WHERE email IS NOT NULL AND (id=NEW.website_account_id OR (NEW.website_account_id IS NULL AND discord_user_id=NEW.discord_user_id));
END;
