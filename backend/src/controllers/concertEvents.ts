import path from 'path';
import { Request, Response } from 'express';

import { concertAccount, getConcertConnection, isMissingConcertReference } from '../auth/concertAccess';
import { sendReadError } from '../utils/sendReadError';
import JSONSchemaValidator from '../utils/JSONSchemaValidator';


const table_name_ConcertEvents = "ConcertEvents";
const table_name_ConcertBands = "ConcertBands";
const table_name_ConcertVenues = "ConcertVenues";
const table_name_EventBands = "EventBands";
const table_name_EventParticipants = "EventParticipants";
const schema_ConcertEvent_FilePath = path.resolve(__dirname, "../types/schemas/ConcertEvent.json");
const schema_ConcertEventBundle_FilePath = path.resolve(__dirname, "../types/schemas/ConcertEventBundle.json");

const validator = new JSONSchemaValidator();

type EventBundle = {
    event: {
        name: string;
        datetime: string;
        rating?: number | null;
        notes?: string | null;
        ticketPrice?: number | null;
    };
    venueId?: number;
    venue?: any;
    bands: Array<any>;
};

type BandEntry = {
    bandId?: number;
    band?: {
        name: string;
        genre?: string;
        origin_country?: string;
        rating?: number | null;
        notes?: string | null;
        link?: string | null;
        website?: string | null;
    };
    runningOrder?: number;
    running_order?: number;
    mainAct?: boolean;
    main_act?: boolean;
    setlist?: string | null;
    rating?: number | null;
    notes?: string | null;
};

const insertConcertVenue = async (connection: any, venue: any) => {
    const venueQuery = `INSERT INTO ConcertVenues (name, address, city, state, country, postal_code, type, 
        indoor_outdoor, capacity, website, notes, latitude, longitude, rating) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

    const venueValues = [
        venue.name,
        venue.address ?? null,
        venue.city ?? null,
        venue.state ?? null,
        venue.country ?? null,
        venue.postal_code ?? null,
        venue.type ?? null,
        venue.indoor_outdoor ?? null,
        venue.capacity ?? null,
        venue.website ?? null,
        venue.notes ?? null,
        venue.latitude ?? null,
        venue.longitude ?? null,
        venue.rating ?? null,
    ];

    const venueResult = await connection.query(venueQuery, venueValues);
    return Number(venueResult.insertId);
};

const insertConcertBand = async (connection: any, band: any) => {
    const bandQuery = `INSERT INTO ${table_name_ConcertBands} (user_id, name, genre, origin_country, rating, notes, link, website)
        VALUES (@concert_owner, ?, ?, ?, ?, ?, ?, ?)`;
    const bandValues = [
        band.name,
        band.genre ?? null,
        band.origin_country ?? null,
        band.rating ?? null,
        band.notes ?? null,
        band.link ?? null,
        band.website ?? null,
    ];

    const bandResult = await connection.query(bandQuery, bandValues);
    return Number(bandResult.insertId);
};

const resolveVenueIdForCreate = async (
    connection: any,
    venueId?: number,
    venue?: any
) => {
    if (venueId) {
        return venueId;
    }

    if (!venue || !venue.name) {
        throw new Error('Missing venue data.');
    }

    return insertConcertVenue(connection, venue);
};

const resolveVenueIdForUpdate = async (
    connection: any,
    venueId: number | undefined,
    venue: any | undefined,
    existingVenueId: number,
    canEditVenues: boolean
) => {
    if (!venue) {
        return venueId ?? existingVenueId;
    }

    if (venueId) {
        if (!canEditVenues) return venueId;

        const venueUpdateQuery = `UPDATE ${table_name_ConcertVenues} SET name = ?, address = ?, city = ?, state = ?, country = ?,
            postal_code = ?, type = ?, indoor_outdoor = ?, capacity = ?, website = ?, notes = ?, latitude = ?, longitude = ?, rating = ?
            WHERE id = ?`;

        const venueUpdateValues = [
            venue.name,
            venue.address ?? null,
            venue.city ?? null,
            venue.state ?? null,
            venue.country ?? null,
            venue.postal_code ?? null,
            venue.type ?? null,
            venue.indoor_outdoor ?? null,
            venue.capacity ?? null,
            venue.website ?? null,
            venue.notes ?? null,
            venue.latitude ?? null,
            venue.longitude ?? null,
            venue.rating ?? null,
            venueId,
        ];

        await connection.query(venueUpdateQuery, venueUpdateValues);
        return venueId;
    }

    return insertConcertVenue(connection, venue);
};

const insertEventBands = async (
    connection: any,
    eventId: number,
    bands: BandEntry[],
    existingSetlistByBand?: Map<string, any>
) => {
    const bandIds: number[] = [];
    const eventBandIds: number[] = [];

    for (let index = 0; index < bands.length; index += 1) {
        const entry = bands[index] ?? {};
        let bandId = entry.bandId;

        if (!bandId) {
            const band = entry.band;
            if (!band || !band.name) {
                throw new Error('Missing band data.');
            }
            bandId = await insertConcertBand(connection, band);
        }

        if (!bandId) {
            throw new Error('Failed to create Concert-Band.');
        }

        bandIds.push(bandId);

        const eventBandQuery = `INSERT INTO ${table_name_EventBands} (user_id, event_id, band_id, setlist, rating, mainAct, runningOrder, notes)
            VALUES (@concert_owner, ?, ?, ?, ?, ?, ?, ?)`;

        const runningOrder = entry.runningOrder ?? entry.running_order ?? index + 1;
        const mainAct = entry.mainAct ?? entry.main_act ?? false;

        const setlistKey = `${bandId}:${runningOrder ?? ""}`;
        const preservedSetlist = existingSetlistByBand?.get(setlistKey) ?? null;

        const eventBandValues = [
            eventId,
            bandId,
            entry.setlist ?? preservedSetlist,
            entry.rating ?? null,
            mainAct,
            runningOrder,
            entry.notes ?? null,
        ];

        const eventBandResult = await connection.query(eventBandQuery, eventBandValues);
        eventBandIds.push(Number(eventBandResult.insertId));
    }

    return { bandIds, eventBandIds };
};

export const get_ConcertOverview = async (req: Request, res: Response) => {
    console.debug('Call: get_ConcertOverview');
    let connection;
    try {
        connection = await getConcertConnection(res);
        const limitRaw = req.query.limit;
        let limit = Number(limitRaw);
        if (!Number.isFinite(limit) || limit <= 0) {
            limit = 10;
        }

        const rows = await connection.query(
            `SELECT * FROM ${table_name_ConcertEvents} WHERE user_id = @concert_owner ORDER BY datetime DESC LIMIT ?`,
            [limit]
        );
        console.debug(`-> Return elements [ ${rows.length} ]`);
        res.json(rows);
    } catch (error) {
        sendReadError(res, error, 'Error fetching Concert-Events', Boolean(connection));
    } finally {
        if (connection) connection.end();
    }
};

export const get_AllConcertEvents = async (req: Request, res: Response) => {
    console.debug('Call: get_AllConcertEvents');
    let connection;
    try {
        connection = await getConcertConnection(res);
        const rows = await connection.query(
            `SELECT *, CAST(datetime AS CHAR) AS datetime_local
             FROM ${table_name_ConcertEvents} WHERE user_id = @concert_owner`,
        );
        console.debug(`-> Return elements [ ${rows.length} ]`);
        res.json(rows);
    } catch (error) {
        sendReadError(res, error, 'Error fetching Concert-Events', Boolean(connection));
    } finally {
        if (connection) connection.end();
    }
};

export const get_ConcertEvent_ById = async (req: Request, res: Response) => {
    console.debug('Call: get_ConcertEvent_ById');

    const { id } = req.params; // Get the 'id' parameter from the request
    let connection;

    if (isNaN(Number(id))) {
        res.status(400).send({ message: 'Invalid ID format' });
        return;
    }

    try {
        connection = await getConcertConnection(res);
        const query = `SELECT * FROM ${table_name_ConcertEvents} WHERE user_id = @concert_owner AND id = ?`;
        const rows = await connection.query(query, [id]); // Use parameterized query to prevent SQL injection

        if (rows.length === 0) {
            res.status(404).send({ message: 'Concert-Event not found' });
            return;
        }

        res.json(rows[0]); // Send the first result
    } catch (error) {
        console.error('Error fetching Concert-Events.');
        res.status(500).send('Error fetching Concert-Events');
    } finally {
        if (connection) connection.end();
    }
};

export const get_ConcertDetails = async (req: Request, res: Response) => {
    console.debug('Call: get_ConcertDetails');

    const { id } = req.params;
    let connection;

    if (isNaN(Number(id))) {
        res.status(400).send({ message: 'Invalid ID format' });
        return;
    }

    try {
        connection = await getConcertConnection(res);

        const eventRows = await connection.query(
            `SELECT id, name, datetime, venue_id, rating FROM ${table_name_ConcertEvents} WHERE user_id = @concert_owner AND id = ?`,
            [id]
        );

        if (eventRows.length === 0) {
            res.status(404).send({ message: 'Concert-Event not found' });
            return;
        }

        const event = eventRows[0];

        const venueRows = await connection.query(
            `SELECT name FROM ConcertVenues WHERE id = ?`,
            [event.venue_id]
        );
        const venueName = venueRows?.[0]?.name ?? null;

        const bands = await connection.query(
            `SELECT b.id, b.name, eb.id AS event_band_id, eb.setlist, eb.mainAct, eb.runningOrder, eb.rating
             FROM EventBands eb
             JOIN ConcertBands b ON b.id = eb.band_id AND b.user_id = eb.user_id
             WHERE eb.user_id = @concert_owner AND eb.event_id = ?
             ORDER BY eb.runningOrder DESC, b.name`,
            [id]
        );

        const participants = await connection.query<{
            id: number; name: string; profileMatch: 'self' | 'profile' | null;
        }[]>(
            `SELECT p.id, p.name,
                    CASE
                      WHEN own.full_name = p.match_name THEN 'self'
                      WHEN (
                          SELECT COUNT(*) FROM Users profile
                          WHERE profile.full_name = p.match_name AND profile.id <> @concert_owner
                            AND profile.status = 'active' AND profile.match_participant_name = TRUE
                      ) = 1 THEN 'profile'
                      ELSE NULL
                    END AS profileMatch
             FROM (
                 SELECT participant.id, participant.name,
                        TRIM(REGEXP_REPLACE(CONVERT(participant.name USING utf8mb4), '[[:space:]]+', ' '))
                            COLLATE utf8mb4_unicode_ci AS match_name
                 FROM EventParticipants ep
                 JOIN ConcertParticipants participant ON participant.id = ep.participant_id
                     AND participant.user_id = ep.user_id
                 WHERE ep.user_id = @concert_owner AND ep.event_id = ?
             ) p
             JOIN Users own ON own.id = @concert_owner
             ORDER BY p.name`,
            [id]
        );

        res.json({
            id: event.id,
            date: event.datetime,
            name: event.name,
            rating: event.rating ?? 0,
            venueName,
            bands: bands.map((band: any) => ({
                id: band.id,
                name: band.name,
                eventBandId: band.event_band_id,
                setlist: band.setlist ?? null,
                mainAct: band.mainAct === null ? false : Boolean(band.mainAct),
                runningOrder: band.runningOrder ?? null,
                rating: band.rating ?? null,
            })),
            participatedWith: participants.map((participant) => ({
                id: participant.id,
                displayName: participant.name,
                profileMatch: participant.profileMatch
            }))
        });
    } catch (error) {
        console.error('Error fetching Concert-Event details.');
        res.status(500).send('Error fetching Concert-Event details');
    } finally {
        if (connection) connection.end();
    }
};

export const create_ConcertEvent = async (req: Request, res: Response) => {
    console.debug('Call: create_ConcertEvent');

    const eventData = req.body;

    // Validate the incoming request body
    const isValid = validator.validateObject(eventData, schema_ConcertEvent_FilePath);

    if (!isValid) {
        res.status(400).json({ message: 'Invalid data. See server logs for details.' });
        return;
    }

    const {
        name,
        datetime,
        venue_id,
        rating,
        notes = null,
        ticketPrice = null,
    } = eventData;

    let connection;

    try {
        connection = await getConcertConnection(res);

        // Insert the new venue into the database
        const query = `INSERT INTO ${table_name_ConcertEvents} (user_id, name, datetime, venue_id, rating, notes, ticketPrice)
            VALUES (@concert_owner, ?, ?, ?, ?, ?, ?)`;

        const result = await connection.query(query, [
            name,
            datetime,
            venue_id,
            rating,
            notes,
            ticketPrice,
        ]);

        // Check if the insert was successful
        if (result.affectedRows === 1) {
            console.log(`Concert-Event created successfully`);
            res.status(201).json({
                message: 'Concert-Event created successfully',
                eventId: result.insertId.toString(), // Return the ID of the newly created record
            });
        } else {
            console.log(`Error: Failed to create Concert-Event`);
            res.status(400).json({ message: 'Failed to create Concert-Event in database' });
        }
    } catch (error) {
        if (isMissingConcertReference(error)) {
            res.status(404).json({ message: 'A referenced record is not available.' });
            return;
        }
        console.error('Error creating Concert-Event.');
        res.status(500).json({ message: 'Error creating Concert-Event' });
    } finally {
        if (connection) connection.end();
    }
};

export const create_ConcertEvent_WithBands = async (req: Request, res: Response) => {
    console.debug('Call: create_ConcertEvent_WithBands');

    const bundleData = req.body;
    const isValid = validator.validateObject(bundleData, schema_ConcertEventBundle_FilePath);

    if (!isValid) {
        res.status(400).json({ message: 'Invalid data. See server logs for details.' });
        return;
    }

    const { event, venueId, venue, bands } = bundleData as EventBundle;

    let connection;

    try {
        connection = await getConcertConnection(res);
        await connection.beginTransaction();

        const resolvedVenueId = await resolveVenueIdForCreate(connection, venueId, venue);

        if (!resolvedVenueId) {
            throw new Error('Missing venue selection.');
        }

        const eventQuery = `INSERT INTO ${table_name_ConcertEvents} (user_id, name, datetime, venue_id, rating, notes, ticketPrice) VALUES (@concert_owner, ?, ?, ?, ?, ?, ?)`;
        const eventValues = [
            event.name,
            event.datetime,
            resolvedVenueId,
            event.rating ?? null,
            event.notes ?? null,
            event.ticketPrice ?? null,
        ];
        const eventResult = await connection.query(eventQuery, eventValues);
        const eventId = Number(eventResult.insertId);

        if (!eventId) {
            throw new Error('Failed to create Concert-Event.');
        }

        const { bandIds, eventBandIds } = await insertEventBands(
            connection,
            eventId,
            bands as BandEntry[]
        );

        await connection.commit();

        res.status(201).json({
            message: 'Concert-Event bundle created successfully',
            eventId,
            venueId: resolvedVenueId,
            bandIds,
            eventBandIds,
        });
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Rollback failed.');
            }
        }
        if (isMissingConcertReference(error)) {
            res.status(404).json({ message: 'A referenced record is not available.' });
            return;
        }
        console.error('Error creating Concert-Event bundle.');
        res.status(500).json({ message: 'Error creating Concert-Event bundle' });
    } finally {
        if (connection) connection.end();
    }
};

export const update_ConcertEvent_ById = async (req: Request, res: Response) => {
    console.debug('Call: update_ConcertEvent_ById');

    const { id } = req.params; // Get the ID from the URL
    const eventData = req.body;

    // Validate the incoming request body
    const isValid = validator.validateObject(eventData, schema_ConcertEvent_FilePath);

    if (!isValid) {
        res.status(400).json({ message: 'Invalid data. See server logs for details.' });
        return;
    }

    let connection;

    try {
        connection = await getConcertConnection(res);

        // Check if the concert venue exists
        const [existingVenue] = await connection.query(
            `SELECT * FROM ${table_name_ConcertEvents} WHERE user_id = @concert_owner AND id = ?`,
            [id]
        );

        if (!existingVenue) {
            res.status(404).json({ message: `Concert-Event with ID [ ${id} ] not found` });
            return;
        }

        // Update the concert event
        const {
            name,
            datetime,
            venue_id,
            rating,
            notes = null,
            ticketPrice = null,
        } = eventData;

        const query = `UPDATE ${table_name_ConcertEvents} SET name = ?, datetime = ?, venue_id = ?, 
            rating = ?, notes = ?, ticketPrice = ? WHERE user_id = @concert_owner AND id = ?`;

        const result = await connection.query(query, [
            name,
            datetime,
            venue_id,
            rating,
            notes,
            ticketPrice,
            id,
        ]);

        if (result.affectedRows === 1) {
            res.status(200).json({ message: 'Concert-Event updated successfully' });
        } else {
            res.status(400).json({ message: 'Failed to update Concert-Event' });
        }
    } catch (error) {
        if (isMissingConcertReference(error)) {
            res.status(404).json({ message: 'A referenced record is not available.' });
            return;
        }
        console.error('Error updating Concert-Event.');
        res.status(500).json({ message: 'Database error' });
    } finally {
        if (connection) connection.end();
    }
};

export const update_ConcertEvent_WithBands = async (req: Request, res: Response) => {
    console.debug('Call: update_ConcertEvent_WithBands');

    const { id } = req.params;
    const bundleData = req.body;

    if (isNaN(Number(id))) {
        res.status(400).send({ message: 'Invalid ID format' });
        return;
    }

    const isValid = validator.validateObject(bundleData, schema_ConcertEventBundle_FilePath);
    if (!isValid) {
        res.status(400).json({ message: 'Invalid data. See server logs for details.' });
        return;
    }

    const { event, venueId, venue, bands } = bundleData as EventBundle;

    let connection;

    try {
        connection = await getConcertConnection(res);
        await connection.beginTransaction();

        const [existingEvent] = await connection.query(
            `SELECT * FROM ${table_name_ConcertEvents} WHERE user_id = @concert_owner AND id = ?`,
            [id]
        );

        if (!existingEvent) {
            await connection.rollback();
            res.status(404).json({ message: `Concert-Event with ID [ ${id} ] not found` });
            return;
        }

        const resolvedVenueId = await resolveVenueIdForUpdate(
            connection,
            venueId,
            venue,
            existingEvent.venue_id,
            concertAccount(res).role === 'admin'
        );

        if (!resolvedVenueId) {
            throw new Error('Missing venue selection.');
        }

        const eventUpdateQuery = `UPDATE ${table_name_ConcertEvents} SET name = ?, datetime = ?, venue_id = ?, rating = ?, notes = ?, ticketPrice = ? WHERE user_id = @concert_owner AND id = ?`;
        const eventUpdateValues = [
            event.name,
            event.datetime,
            resolvedVenueId,
            event.rating ?? null,
            event.notes ?? null,
            event.ticketPrice ?? null,
            id,
        ];
        await connection.query(eventUpdateQuery, eventUpdateValues);

        const existingEventBands = await connection.query(
            `SELECT band_id, runningOrder, setlist FROM ${table_name_EventBands} WHERE user_id = @concert_owner AND event_id = ?`,
            [id]
        );
        const existingSetlistByBand = new Map<string, any>();
        for (const entry of existingEventBands) {
            const key = `${entry.band_id}:${entry.runningOrder ?? ""}`;
            existingSetlistByBand.set(key, entry.setlist ?? null);
        }

        await connection.query(`DELETE FROM ${table_name_EventBands} WHERE user_id = @concert_owner AND event_id = ?`, [id]);

        const { bandIds, eventBandIds } = await insertEventBands(
            connection,
            Number(id),
            bands as BandEntry[],
            existingSetlistByBand
        );

        await connection.commit();

        res.status(200).json({
            message: 'Concert-Event bundle updated successfully',
            eventId: Number(id),
            venueId: resolvedVenueId,
            bandIds,
            eventBandIds,
        });
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Rollback failed.');
            }
        }
        if (isMissingConcertReference(error)) {
            res.status(404).json({ message: 'A referenced record is not available.' });
            return;
        }
        console.error('Error updating Concert-Event bundle.');
        res.status(500).json({ message: 'Error updating Concert-Event bundle' });
    } finally {
        if (connection) connection.end();
    }
};

export const delete_ConcertEvent_ById = async (req: Request, res: Response) => {
    console.debug('Call: delete_ConcertEvent_ById');

    const { id } = req.params;
    let connection;

    if (isNaN(Number(id))) {
        res.status(400).send({ message: 'Invalid ID format' });
        return;
    }

    try {
        connection = await getConcertConnection(res);
        await connection.beginTransaction();

        await connection.query(`DELETE FROM ${table_name_EventBands} WHERE user_id = @concert_owner AND event_id = ?`, [id]);
        await connection.query(`DELETE FROM ${table_name_EventParticipants} WHERE user_id = @concert_owner AND event_id = ?`, [id]);

        const result = await connection.query(`DELETE FROM ${table_name_ConcertEvents} WHERE user_id = @concert_owner AND id = ?`, [id]);

        if (result.affectedRows === 0) {
            await connection.rollback();
            res.status(404).json({ message: `Concert-Event with ID [ ${id} ] not found` });
            return;
        }

        await connection.commit();
        res.status(200).json({ message: 'Concert-Event deleted successfully' });
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Rollback failed.');
            }
        }
        console.error('Error deleting Concert-Event.');
        res.status(500).json({ message: 'Database error' });
    } finally {
        if (connection) connection.end();
    }
};
