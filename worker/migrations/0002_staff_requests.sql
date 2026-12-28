-- Apply once in Cloudflare D1 Console after reviewing; additive only.
CREATE TABLE IF NOT EXISTS staff_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_type TEXT NOT NULL CHECK (request_type IN ('whitelist','ban_appeal','support','report')),
  username TEXT NOT NULL,
  playstyle TEXT,
  subject TEXT,
  message TEXT NOT NULL,
  contribution TEXT,
  extra TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_review','approved','denied','closed')),
  staff_note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  reviewed_at TEXT,
  reviewed_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_staff_requests_type_status_created ON staff_requests(request_type,status,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_requests_username ON staff_requests(username COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS public_request_limits (
  ip_hash TEXT PRIMARY KEY,
  window_start TEXT NOT NULL,
  submission_count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_public_request_limits_window ON public_request_limits(window_start);
CREATE TABLE IF NOT EXISTS staff_request_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  old_status TEXT,
  new_status TEXT,
  staff_note TEXT,
  actor TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY(request_id) REFERENCES staff_requests(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_staff_request_history_request ON staff_request_history(request_id,id DESC);
