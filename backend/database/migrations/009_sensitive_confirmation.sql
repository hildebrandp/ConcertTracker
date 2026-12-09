ALTER TABLE UserSessions
    ADD COLUMN IF NOT EXISTS confirmation_action ENUM('clear_concerts', 'replace_backup') DEFAULT NULL;

ALTER TABLE AdminMfaChallenges
    ADD COLUMN IF NOT EXISTS confirmation_action ENUM('clear_concerts', 'replace_backup') DEFAULT NULL;
