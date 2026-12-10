ALTER TABLE Users
    ADD COLUMN IF NOT EXISTS concert_share_token CHAR(43) CHARACTER SET ascii COLLATE ascii_bin DEFAULT NULL,
    ADD UNIQUE INDEX IF NOT EXISTS uq_users_concert_share_token (concert_share_token);
