-- ============================================================================
-- Migration 0002: Safely remove unused `type` column from `groups` table
-- ============================================================================
-- Because `groups.type` was created with a CHECK constraint
-- (`CHECK (type IN ('trip', 'household'))`), SQLite/D1 blocks direct
-- `ALTER TABLE groups DROP COLUMN type`.
--
-- We safely rebuild `groups` with `PRAGMA foreign_keys = OFF` so child tables
-- (`participants`, `categories`, `expenses`, `expense_splits`,
-- `recurring_expenses`, `activity_logs`, `notifications`) are never cascaded
-- or modified, preserving 100% of existing data.
--
-- Run remotely on Cloudflare D1:
--   npx wrangler d1 execute hamhesab-db --remote --file=./migrations/0002_drop_groups_type.sql
-- ============================================================================

PRAGMA foreign_keys = OFF;

CREATE TABLE groups_new (
  id TEXT PRIMARY KEY,
  invite_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  base_currency TEXT NOT NULL DEFAULT 'IRT',
  permission_mode TEXT NOT NULL DEFAULT 'open' CHECK (permission_mode IN ('open', 'restricted')),
  default_split_method TEXT NOT NULL DEFAULT 'equal',
  creator_user_id TEXT NOT NULL,
  is_archived INTEGER NOT NULL DEFAULT 0,
  archived_at TEXT,
  created_at TEXT NOT NULL
);

INSERT INTO groups_new (
  id,
  invite_code,
  name,
  description,
  base_currency,
  permission_mode,
  default_split_method,
  creator_user_id,
  is_archived,
  archived_at,
  created_at
)
SELECT
  id,
  invite_code,
  name,
  description,
  base_currency,
  permission_mode,
  default_split_method,
  creator_user_id,
  is_archived,
  archived_at,
  created_at
FROM groups;

DROP TABLE groups;

ALTER TABLE groups_new RENAME TO groups;

CREATE INDEX IF NOT EXISTS idx_groups_invite_code ON groups(invite_code);

PRAGMA foreign_keys = ON;
