ALTER TABLE UserSessions
    ADD COLUMN IF NOT EXISTS admin_mfa_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS AdminCredentials (
    user_id INT UNSIGNED NOT NULL,
    credential_id VARCHAR(1400) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    public_key BLOB NOT NULL,
    signature_counter INT UNSIGNED NOT NULL,
    PRIMARY KEY (user_id),
    UNIQUE KEY uq_admin_credential_id (credential_id),
    CONSTRAINT fk_admin_credentials_user FOREIGN KEY (user_id) REFERENCES Users (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS AdminMfaChallenges (
    user_id INT UNSIGNED NOT NULL,
    token_hash BINARY(32) NOT NULL,
    password_fingerprint BINARY(32) NOT NULL,
    challenge VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    purpose ENUM('register', 'authenticate') NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (user_id),
    UNIQUE KEY uq_admin_mfa_token (token_hash),
    CONSTRAINT fk_admin_mfa_challenge_user FOREIGN KEY (user_id) REFERENCES Users (id) ON DELETE CASCADE
) ENGINE=InnoDB;
