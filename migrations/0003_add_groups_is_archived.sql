-- ============================================================================
-- Migration 0003: Ensure `is_archived` and `archived_at` columns exist on `groups`
-- ============================================================================
-- Adds read-only archive / lock support (`is_archived INTEGER NOT NULL DEFAULT 0`)
-- to existing Cloudflare D1 databases that predate archive locking.
--
-- Note: If your database was already created with the latest `schema.sql` or
-- migrated with `0002_drop_groups_type.sql`, these columns already exist.
-- The server API (`ensureD1Schema`) also checks `PRAGMA table_info(groups)` and
-- safely adds missing columns on demand without failing.
--
-- Run remotely on Cloudflare D1 (only if columns do not exist yet):
--   npx wrangler d1 execute hamhesab-db --remote --file=./migrations/0003_add_groups_is_archived.sql
-- ============================================================================

ALTER TABLE groups ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;
ALTER TABLE groups ADD COLUMN archived_at TEXT;
