-- Core tables for a fresh copy of the portal (TVCLMS). Run on BOTH databases (DB and TRAINING_DB):
--   wrangler d1 execute tvclms-logins --file schema.sql --remote
--   wrangler d1 execute tvclms-activities --file schema.sql --remote
-- then topics_seed.sql on both. Every other table (simulators, calendar, referrals, AI usage...) is created
-- by the Pages Functions the first time they need it.
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE, first_name TEXT, mi TEXT, last_name TEXT, suffix TEXT, email TEXT, status TEXT, user_type TEXT, batch_id TEXT, training_start_date TEXT, password TEXT, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS heartbeats (username TEXT PRIMARY KEY, full_name TEXT, batch_id TEXT, user_type TEXT, current_case TEXT, last_seen TEXT);
CREATE TABLE IF NOT EXISTS site_state (id INTEGER PRIMARY KEY, locked INTEGER DEFAULT 0, locked_by_batch TEXT, paused INTEGER DEFAULT 0, updated_at TEXT);
CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT, updated_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS activity_log (id INTEGER PRIMARY KEY AUTOINCREMENT, actor_username TEXT, actor_batch TEXT, action TEXT, details TEXT, timestamp TEXT DEFAULT (datetime('now')), created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS deleted_users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, user_type TEXT, batch_id TEXT, email TEXT, full_name TEXT, deleted_by TEXT, deleted_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS topics (key TEXT PRIMARY KEY, name TEXT, sort_order INTEGER DEFAULT 0, payment_url TEXT);
CREATE TABLE IF NOT EXISTS trainee_topic_access (trainee_username TEXT, topic_key TEXT, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT, PRIMARY KEY (trainee_username, topic_key));
CREATE TABLE IF NOT EXISTS activities (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, day_label TEXT, type TEXT, file_url TEXT, questions TEXT, instructions TEXT, deadline TEXT, open_deadline INTEGER DEFAULT 0, status TEXT DEFAULT 'Draft', created_by TEXT, created_at TEXT DEFAULT (datetime('now')), published_at TEXT, closed_at TEXT);
CREATE TABLE IF NOT EXISTS activities_archive (id INTEGER PRIMARY KEY AUTOINCREMENT, original_id INTEGER, title TEXT, day_label TEXT, type TEXT, file_url TEXT, questions TEXT, instructions TEXT, deadline TEXT, open_deadline INTEGER, status TEXT, created_by TEXT, created_at TEXT, published_at TEXT, closed_at TEXT, archived_by TEXT, archived_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, activity_id INTEGER, activity_title TEXT, trainee_username TEXT, trainee_name TEXT, notes TEXT, answers TEXT, auto_score INTEGER, status TEXT, score INTEGER, feedback TEXT, ai_review TEXT, submitted_at TEXT DEFAULT (datetime('now')), graded_at TEXT);
CREATE TABLE IF NOT EXISTS lectures (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT, embed_url TEXT, summary TEXT, created_by TEXT, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, bg_color TEXT, image TEXT, duration_seconds INTEGER, start_at TEXT, stopped INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS pings (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT, target TEXT NOT NULL, fired_at TEXT, by TEXT);
INSERT OR IGNORE INTO site_state (id, locked, paused) VALUES (1, 0, 0);
CREATE TABLE IF NOT EXISTS suite_access (trainee_username TEXT PRIMARY KEY, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT);
CREATE TABLE IF NOT EXISTS trainee_lesson_access (trainee_username TEXT, lesson_slug TEXT, status TEXT, requested_at TEXT, decided_at TEXT, decided_by TEXT, PRIMARY KEY (trainee_username, lesson_slug));
CREATE TABLE IF NOT EXISTS paywall_links (item TEXT PRIMARY KEY, payment_url TEXT, updated_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL, item TEXT NOT NULL, item_label TEXT, currency TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT, reference TEXT, payer_name TEXT, status TEXT NOT NULL DEFAULT 'Submitted', note TEXT, submitted_at TEXT DEFAULT (datetime('now')), decided_at TEXT, decided_by TEXT);
CREATE INDEX IF NOT EXISTS payments_ref ON payments (reference);
CREATE TABLE IF NOT EXISTS certificates (code TEXT PRIMARY KEY, username TEXT, full_name TEXT, topic_key TEXT, suite_name TEXT, issued_at TEXT, UNIQUE (username, topic_key));
CREATE TABLE IF NOT EXISTS prices (item TEXT PRIMARY KEY, php INTEGER, usd INTEGER, php_was INTEGER, usd_was INTEGER, updated_by TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS payment_settings (key TEXT PRIMARY KEY, value TEXT, updated_by TEXT, updated_at TEXT);
