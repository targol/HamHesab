-- ============================================================================
-- HamHesab (هم‌حساب) — Complete Cloudflare D1 Database Reset (Fresh Start)
-- WARNING: Permanently deletes ALL users, groups, transactions, logs, and stats!
--
-- Step 1 (Wipe all tables):
--   npx wrangler d1 execute hamhesab-db --remote --file=./migrations/reset_all_tables.sql
--
-- Step 2 (Recreate clean schema):
--   npx wrangler d1 execute hamhesab-db --remote --file=./schema.sql
-- ============================================================================

PRAGMA foreign_keys = OFF;

DROP TABLE IF EXISTS expense_splits;
DROP TABLE IF EXISTS expenses;
DROP TABLE IF EXISTS recurring_expenses;
DROP TABLE IF EXISTS categories;
DROP TABLE IF EXISTS activity_logs;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS participants;
DROP TABLE IF EXISTS groups_new;
DROP TABLE IF EXISTS groups;
DROP TABLE IF EXISTS user_credentials;
DROP TABLE IF EXISTS device_link_codes;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS analytics_devices;
DROP TABLE IF EXISTS analytics_counters;
DROP TABLE IF EXISTS app_meta;

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR REPLACE INTO app_meta (key, value, updated_at)
VALUES ('db_reset_epoch', CAST(strftime('%s', 'now') AS TEXT), datetime('now'));

PRAGMA foreign_keys = ON;
