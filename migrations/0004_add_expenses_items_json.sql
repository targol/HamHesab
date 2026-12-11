-- ============================================================================
-- Migration 0004: Add nullable `items_json` column to `expenses` table
-- Purpose: Store itemized restaurant/receipt split line items and tax/discount
--          adjustments while keeping all existing expenses 100% compatible.
-- Note:    `payers_json` (JSON array of { memberId, amount }) is already present
--          on `expenses` from the initial schema.
-- Run with:
--   npx wrangler d1 execute hamhesab-db --remote --file=./migrations/0004_add_expenses_items_json.sql
-- ============================================================================

ALTER TABLE expenses ADD COLUMN items_json TEXT;
