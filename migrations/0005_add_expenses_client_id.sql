-- ============================================================================
-- Migration 0005: Add client_id to expenses for offline sync idempotency
-- Safe additive migration for existing Cloudflare D1 databases.
-- Run with:
--   npx wrangler d1 execute hamhesab-db --remote --file=./migrations/0005_add_expenses_client_id.sql
-- ============================================================================

ALTER TABLE expenses ADD COLUMN client_id TEXT;

CREATE INDEX IF NOT EXISTS idx_expenses_group_client_id
  ON expenses(group_id, client_id);
