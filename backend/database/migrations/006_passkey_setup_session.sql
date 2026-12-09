ALTER TABLE AdminMfaChallenges
    ADD COLUMN IF NOT EXISTS setup_session_hash BINARY(32) DEFAULT NULL;
