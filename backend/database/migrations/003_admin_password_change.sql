-- Upgrade for databases that already ran the original migration 001.
ALTER TABLE Users
    ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE AFTER status;
