CREATE TABLE IF NOT EXISTS AuthAttemptLimits (
    bucket_key BINARY(32) NOT NULL,
    window_minute BIGINT UNSIGNED NOT NULL,
    attempts SMALLINT UNSIGNED NOT NULL,
    PRIMARY KEY (bucket_key),
    KEY ix_auth_attempt_window (window_minute)
) ENGINE=InnoDB;
