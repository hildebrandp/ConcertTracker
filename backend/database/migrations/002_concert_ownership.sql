-- Stop application writes and back up the database before applying this file.
-- Set @concert_owner_login to an active account in this client connection if
-- private concert data already exists. The venue catalog has no owner.
SET @concert_owner_id = (
    SELECT id FROM Users WHERE login_name = @concert_owner_login AND status = 'active'
);

DELIMITER //
BEGIN NOT ATOMIC
    IF EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME IN ('ConcertBands', 'ConcertEvents', 'ConcertParticipants', 'EventBands', 'EventParticipants')
          AND COLUMN_NAME = 'user_id'
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT =
            'Ownership migration already applied or interrupted. Inspect the schema before retrying.';
    END IF;

    IF @concert_owner_id IS NULL AND (
        EXISTS (SELECT 1 FROM ConcertBands)
        OR EXISTS (SELECT 1 FROM ConcertEvents)
        OR EXISTS (SELECT 1 FROM ConcertParticipants)
        OR EXISTS (SELECT 1 FROM EventBands)
        OR EXISTS (SELECT 1 FROM EventParticipants)
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT =
            'Set @concert_owner_login to an active account before migrating existing concert data.';
    END IF;

    IF EXISTS (
        SELECT 1 FROM ConcertEvents AS event
        LEFT JOIN ConcertVenues AS venue ON venue.id = event.venue_id
        WHERE venue.id IS NULL
    ) OR EXISTS (
        SELECT 1 FROM EventBands AS link
        LEFT JOIN ConcertEvents AS event ON event.id = link.event_id
        LEFT JOIN ConcertBands AS band ON band.id = link.band_id
        WHERE event.id IS NULL OR band.id IS NULL
    ) OR EXISTS (
        SELECT 1 FROM EventParticipants AS link
        LEFT JOIN ConcertEvents AS event ON event.id = link.event_id
        LEFT JOIN ConcertParticipants AS participant ON participant.id = link.participant_id
        WHERE event.id IS NULL OR participant.id IS NULL
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT =
            'Repair missing venue, event, band or participant references before migrating.';
    END IF;
END//
DELIMITER ;

ALTER TABLE ConcertBands ADD COLUMN user_id INT UNSIGNED;
ALTER TABLE ConcertEvents ADD COLUMN user_id INT UNSIGNED;
ALTER TABLE ConcertParticipants ADD COLUMN user_id INT UNSIGNED;
ALTER TABLE EventBands ADD COLUMN user_id INT UNSIGNED;
ALTER TABLE EventParticipants ADD COLUMN user_id INT UNSIGNED;

START TRANSACTION;
UPDATE ConcertBands SET user_id = @concert_owner_id;
UPDATE ConcertEvents SET user_id = @concert_owner_id;
UPDATE ConcertParticipants SET user_id = @concert_owner_id;
UPDATE EventBands SET user_id = @concert_owner_id;
UPDATE EventParticipants SET user_id = @concert_owner_id;
COMMIT;

ALTER TABLE ConcertBands
    MODIFY user_id INT UNSIGNED NOT NULL,
    ADD UNIQUE KEY uq_concert_bands_user_id (user_id, id),
    ADD CONSTRAINT fk_concert_bands_user FOREIGN KEY (user_id) REFERENCES Users (id);

ALTER TABLE ConcertEvents
    MODIFY user_id INT UNSIGNED NOT NULL,
    ADD UNIQUE KEY uq_concert_events_user_id (user_id, id),
    ADD CONSTRAINT fk_concert_events_user FOREIGN KEY (user_id) REFERENCES Users (id),
    ADD CONSTRAINT fk_concert_events_venue FOREIGN KEY (venue_id) REFERENCES ConcertVenues (id)
        ON DELETE RESTRICT;

ALTER TABLE ConcertParticipants
    MODIFY user_id INT UNSIGNED NOT NULL,
    ADD UNIQUE KEY uq_concert_participants_user_id (user_id, id),
    ADD CONSTRAINT fk_concert_participants_user FOREIGN KEY (user_id) REFERENCES Users (id);

ALTER TABLE EventBands
    MODIFY user_id INT UNSIGNED NOT NULL,
    ADD CONSTRAINT fk_event_bands_event FOREIGN KEY (user_id, event_id) REFERENCES ConcertEvents (user_id, id),
    ADD CONSTRAINT fk_event_bands_band FOREIGN KEY (user_id, band_id) REFERENCES ConcertBands (user_id, id);

ALTER TABLE EventParticipants
    MODIFY user_id INT UNSIGNED NOT NULL,
    ADD CONSTRAINT fk_event_participants_event FOREIGN KEY (user_id, event_id) REFERENCES ConcertEvents (user_id, id),
    ADD CONSTRAINT fk_event_participants_participant FOREIGN KEY (user_id, participant_id)
        REFERENCES ConcertParticipants (user_id, id);
