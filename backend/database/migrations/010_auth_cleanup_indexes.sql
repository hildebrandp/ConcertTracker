ALTER TABLE UserSessions
    ADD INDEX IF NOT EXISTS ix_sessions_revoked_at (revoked_at);

ALTER TABLE AdminMfaChallenges
    ADD INDEX IF NOT EXISTS ix_mfa_challenges_expires_at (expires_at);

ALTER TABLE AccountActionTokens
    ADD INDEX IF NOT EXISTS ix_account_action_expires_at (expires_at);
