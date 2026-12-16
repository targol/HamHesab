-- ============================================================================
-- HamHesab (هم‌حساب) — Cloudflare D1 Database Schema (SQLite)
-- Strictly Additive Schema (Zero Data Loss on App Updates)
-- Run with: npx wrangler d1 execute hamhesab-db --file=./schema.sql
-- ============================================================================

PRAGMA foreign_keys = ON;

-- 1. Users table (Immutable userId + 4-digit Discriminator Tag + Profile Sync Key + Membership Date)
CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  tag TEXT NOT NULL,
  avatar_color TEXT NOT NULL DEFAULT '#0d9488',
  muted_group_ids TEXT NOT NULL DEFAULT '[]', -- JSON array of groupIds
  browser_notifications_enabled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 2. Groups table (Strict Group Isolation + Invite Code + Archive / Read-Only mode + Creation Date)
CREATE TABLE IF NOT EXISTS groups (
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

CREATE INDEX IF NOT EXISTS idx_groups_invite_code ON groups(invite_code);

-- 3. Participants table (Member slots inside each group: Unclaimed/Offline vs Linked/Joined + joined_at)
CREATE TABLE IF NOT EXISTS participants (
  id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  name TEXT NOT NULL,
  linked_user_id TEXT,
  linked_user_tag TEXT,
  avatar_color TEXT,
  is_admin INTEGER NOT NULL DEFAULT 0,
  is_archived INTEGER NOT NULL DEFAULT 0,
  default_percentage REAL NOT NULL DEFAULT 0,
  default_shares REAL NOT NULL DEFAULT 1,
  joined_at TEXT,
  PRIMARY KEY (id, group_id),
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_participants_group_id ON participants(group_id);
CREATE INDEX IF NOT EXISTS idx_participants_linked_user_id ON participants(linked_user_id);

-- 4. Customizable Expense Categories table (Per-group custom and edited categories)
CREATE TABLE IF NOT EXISTS categories (
  id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  name_fa TEXT NOT NULL,
  color_hex TEXT NOT NULL DEFAULT '#0d9488',
  icon_name TEXT NOT NULL DEFAULT 'receipt',
  is_default INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  PRIMARY KEY (id, group_id),
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_categories_group_id ON categories(group_id);

-- 5. Expenses / Transactions table (Expenses, Settlements/Transfers, Soft Delete Trash)
CREATE TABLE IF NOT EXISTS expenses (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('expense', 'transfer')),
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  exchange_rate REAL NOT NULL DEFAULT 1,
  base_amount REAL NOT NULL,
  date TEXT NOT NULL,
  persian_month_key TEXT,
  payers_json TEXT NOT NULL, -- JSON array of { memberId, amount }
  split_method TEXT NOT NULL,
  items_json TEXT, -- Optional JSON for itemized receipt split ({ items, adjustmentType, adjustmentMode, adjustmentValue })
  note TEXT,
  created_by_member_id TEXT NOT NULL,
  created_by_user_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  deleted_by_member_id TEXT,
  recurring_template_id TEXT,
  client_id TEXT, -- Optional client-generated UUID for offline sync idempotency
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_expenses_group_id ON expenses(group_id);
CREATE INDEX IF NOT EXISTS idx_expenses_group_client_id ON expenses(group_id, client_id);

-- 6. Expense Splits table (Normalized participant shares per expense)
CREATE TABLE IF NOT EXISTS expense_splits (
  expense_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  amount REAL NOT NULL,
  percentage REAL,
  shares REAL,
  PRIMARY KEY (expense_id, member_id),
  FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_expense_splits_group_id ON expense_splits(group_id);

-- 7. Recurring Monthly Expenses table
CREATE TABLE IF NOT EXISTS recurring_expenses (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  amount REAL NOT NULL,
  currency TEXT NOT NULL,
  payer_member_id TEXT NOT NULL,
  split_method TEXT NOT NULL,
  day_of_month INTEGER NOT NULL DEFAULT 1,
  last_generated_month_key TEXT,
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_recurring_group_id ON recurring_expenses(group_id);

-- 8. Activity Logs table (Audit trail with old vs new amount diffs)
CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL,
  actor_member_id TEXT NOT NULL,
  actor_user_id TEXT,
  actor_name TEXT NOT NULL,
  actor_tag TEXT,
  action_type TEXT NOT NULL,
  target_title TEXT NOT NULL,
  old_amount_base REAL,
  new_amount_base REAL,
  currency TEXT,
  description TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_group_id ON activity_logs(group_id);

-- 9. Event Notifications table (Targeted per recipient_user_id)
CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  recipient_user_id TEXT NOT NULL,
  group_id TEXT NOT NULL,
  group_name TEXT NOT NULL,
  transaction_id TEXT,
  actor_user_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_tag TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient ON notifications(recipient_user_id, is_read);

-- 10. Anonymous Active Devices Analytics table (Privacy-preserving device & platform metrics)
CREATE TABLE IF NOT EXISTS analytics_devices (
  device_id TEXT PRIMARY KEY,
  platform TEXT NOT NULL CHECK (platform IN ('twa_apk', 'pwa', 'web')),
  first_seen_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  visits INTEGER NOT NULL DEFAULT 1
);

CREATE INDEX IF NOT EXISTS idx_analytics_devices_last_seen ON analytics_devices(last_seen_at);
CREATE INDEX IF NOT EXISTS idx_analytics_devices_platform ON analytics_devices(platform);

-- 11. Generic Download / Event Counters table (e.g., direct, bazaar, google_play)
CREATE TABLE IF NOT EXISTS analytics_counters (
  key TEXT PRIMARY KEY,
  value INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- 12. Cross-Device User Login Credentials (PBKDF2-SHA256 hashed password + recovery code + forced reset flag)
CREATE TABLE IF NOT EXISTS user_credentials (
  user_id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  recovery_code_hash TEXT,
  recovery_code_salt TEXT,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_credentials_identifier ON user_credentials(identifier);

-- 13. Short-Lived Single-Use Device Linking Codes (SHA-256 hashed code, 10-minute TTL)
CREATE TABLE IF NOT EXISTS device_link_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_device_link_codes_expires_at ON device_link_codes(expires_at);

-- 14. App Metadata table (e.g., db_reset_epoch to invalidate stale browser caches after a full reset)
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
