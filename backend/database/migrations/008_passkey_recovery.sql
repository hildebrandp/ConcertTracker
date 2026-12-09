ALTER TABLE Users
    ADD COLUMN IF NOT EXISTS must_enroll_passkey BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE AdminMfaChallenges
    MODIFY COLUMN purpose ENUM('register', 'authenticate', 'recover') NOT NULL;

CREATE TABLE IF NOT EXISTS PasskeyRecoveryCodes (
    user_id INT UNSIGNED NOT NULL,
    code_hash BINARY(32) NOT NULL,
    PRIMARY KEY (user_id, code_hash),
    CONSTRAINT fk_recovery_codes_user FOREIGN KEY (user_id) REFERENCES Users (id) ON DELETE CASCADE
) ENGINE=InnoDB;
