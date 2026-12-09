DELIMITER //
BEGIN NOT ATOMIC
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'UserSessions'
          AND COLUMN_NAME = 'authenticated_role'
    ) THEN
        ALTER TABLE UserSessions
            ADD COLUMN authenticated_role ENUM('user', 'admin') NOT NULL DEFAULT 'user';
        UPDATE UserSessions SET authenticated_role = 'admin' WHERE admin_mfa_verified = TRUE;
    END IF;
END//
DELIMITER ;
