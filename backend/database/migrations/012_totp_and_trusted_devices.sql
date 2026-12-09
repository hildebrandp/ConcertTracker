ALTER TABLE AdminMfaChallenges
    MODIFY COLUMN purpose ENUM('register', 'authenticate', 'recover', 'totp') NOT NULL;

CREATE TABLE IF NOT EXISTS TotpCredentials (
    user_id INT UNSIGNED PRIMARY KEY,
    encrypted_secret VARBINARY(128) NOT NULL,
    last_counter BIGINT UNSIGNED DEFAULT NULL,
    setup_session_hash BINARY(32) DEFAULT NULL,
    setup_expires_at DATETIME(6) DEFAULT NULL,
    KEY ix_totp_setup_expiry (setup_expires_at),
    FOREIGN KEY (user_id) REFERENCES Users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS TrustedDevices (
    token_hash BINARY(32) PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    KEY ix_trusted_device_user (user_id),
    KEY ix_trusted_device_expiry (expires_at),
    FOREIGN KEY (user_id) REFERENCES Users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

ALTER TABLE UserSessions
    ADD COLUMN IF NOT EXISTS trusted_device_hash BINARY(32) DEFAULT NULL;
