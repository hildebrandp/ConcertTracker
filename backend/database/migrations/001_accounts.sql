CREATE TABLE Users (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    login_name VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    password_hash VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
    role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
    status ENUM('pending', 'active', 'disabled') NOT NULL DEFAULT 'pending',
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    updated_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uq_users_login_name (login_name),
    CONSTRAINT ck_users_login_name CHECK (login_name REGEXP '^[a-z0-9][a-z0-9_.-]{0,63}$'),
    CONSTRAINT ck_users_active_password CHECK (status <> 'active' OR password_hash IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE UserSessions (
    token_hash BINARY(32) NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    idle_expires_at DATETIME(6) NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    revoked_at DATETIME(6) DEFAULT NULL,
    reauthenticated_at DATETIME(6) DEFAULT NULL,
    PRIMARY KEY (token_hash),
    KEY ix_sessions_user (user_id),
    KEY ix_sessions_idle_expiry (idle_expires_at),
    KEY ix_sessions_expiry (expires_at),
    CONSTRAINT ck_sessions_expiry CHECK (
        idle_expires_at >= created_at AND expires_at >= idle_expires_at
    ),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES Users (id) ON DELETE CASCADE
) ENGINE=InnoDB;
