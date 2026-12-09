CREATE TABLE IF NOT EXISTS AccountAdministrationLock (
    id TINYINT UNSIGNED NOT NULL PRIMARY KEY
) ENGINE=InnoDB;

INSERT IGNORE INTO AccountAdministrationLock (id) VALUES (1);

CREATE TABLE IF NOT EXISTS AccountActionTokens (
    user_id INT UNSIGNED NOT NULL,
    token_hash BINARY(32) NOT NULL,
    purpose ENUM('activate', 'reset') NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (user_id),
    UNIQUE KEY uq_account_action_token (token_hash),
    CONSTRAINT fk_account_action_user FOREIGN KEY (user_id) REFERENCES Users (id) ON DELETE CASCADE
) ENGINE=InnoDB;
