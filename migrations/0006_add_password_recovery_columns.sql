-- Migration 0006: Add salted recovery code hash/salt and must_change_password flag to user_credentials
-- Strictly additive migration (zero data loss)

ALTER TABLE user_credentials ADD COLUMN recovery_code_hash TEXT;
ALTER TABLE user_credentials ADD COLUMN recovery_code_salt TEXT;
ALTER TABLE user_credentials ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;
