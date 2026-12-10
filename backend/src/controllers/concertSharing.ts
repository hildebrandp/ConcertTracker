import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { concertAccount } from '../auth/concertAccess';
import { getConnection } from '../config/db';

const shareTokenPattern = /^[A-Za-z0-9_-]{43}$/;

export async function getConcertShare(_req: Request, res: Response) {
    let connection;
    try {
        connection = await getConnection();
        const [account] = await connection.query<{ token: string | null }[]>(
            'SELECT concert_share_token AS token FROM Users WHERE id = ?',
            [concertAccount(res).id],
        );
        res.json({ token: account?.token ?? null });
    } catch {
        res.status(503).json({ code: 'CONCERT_SHARING_UNAVAILABLE' });
    } finally {
        if (connection) await connection.release();
    }
}

export async function enableConcertShare(_req: Request, res: Response) {
    let connection;
    try {
        connection = await getConnection();
        const id = concertAccount(res).id;
        await connection.query(
            'UPDATE Users SET concert_share_token = COALESCE(concert_share_token, ?) WHERE id = ?',
            [randomBytes(32).toString('base64url'), id],
        );
        const [account] = await connection.query<{ token: string | null }[]>(
            'SELECT concert_share_token AS token FROM Users WHERE id = ?',
            [id],
        );
        res.json({ token: account?.token ?? null });
    } catch {
        res.status(503).json({ code: 'CONCERT_SHARING_UNAVAILABLE' });
    } finally {
        if (connection) await connection.release();
    }
}

export async function disableConcertShare(_req: Request, res: Response) {
    let connection;
    try {
        connection = await getConnection();
        await connection.query('UPDATE Users SET concert_share_token = NULL WHERE id = ?', [concertAccount(res).id]);
        res.sendStatus(204);
    } catch {
        res.status(503).json({ code: 'CONCERT_SHARING_UNAVAILABLE' });
    } finally {
        if (connection) await connection.release();
    }
}

interface SharedConcertRow {
    profileName: string;
    eventId: number | null;
    name: string | null;
    date: string | null;
    venueName: string | null;
    city: string | null;
    bandName: string | null;
    mainAct: number | boolean | null;
}

type SharedConcert = Omit<SharedConcertRow, 'profileName' | 'eventId' | 'bandName' | 'mainAct'> & {
    lineup: Array<{ name: string; mainAct: boolean }>;
};

export async function getSharedConcerts(req: Request, res: Response) {
    const { token } = req.body ?? {};
    if (typeof token !== 'string' || !shareTokenPattern.test(token)) {
        res.status(404).json({ code: 'CONCERT_SHARE_NOT_FOUND' });
        return;
    }

    let connection;
    try {
        connection = await getConnection();
        const rows = await connection.query<SharedConcertRow[]>(
            `SELECT COALESCE(u.full_name, u.login_name) AS profileName, e.id AS eventId, e.name,
                    CAST(e.datetime AS CHAR) AS date, v.name AS venueName, v.city, b.name AS bandName, eb.mainAct
             FROM Users u
             LEFT JOIN ConcertEvents e ON e.user_id = u.id
             LEFT JOIN ConcertVenues v ON v.id = e.venue_id
             LEFT JOIN EventBands eb ON eb.event_id = e.id AND eb.user_id = e.user_id
             LEFT JOIN ConcertBands b ON b.id = eb.band_id AND b.user_id = eb.user_id
             WHERE u.concert_share_token = ? AND u.status = 'active'
             ORDER BY e.datetime DESC, e.id DESC, eb.runningOrder ASC, eb.id ASC`,
            [token],
        );
        const first = rows[0];
        if (!first) {
            res.status(404).json({ code: 'CONCERT_SHARE_NOT_FOUND' });
            return;
        }
        const concerts = new Map<number, SharedConcert>();
        for (const { eventId, name, date, venueName, city, bandName, mainAct } of rows) {
            if (eventId === null) continue;
            const concert = concerts.get(eventId) ?? { name, date, venueName, city, lineup: [] };
            if (bandName !== null) concert.lineup.push({ name: bandName, mainAct: Boolean(mainAct) });
            concerts.set(eventId, concert);
        }
        res.json({
            profileName: first.profileName,
            concerts: [...concerts.values()].map((concert) => ({
                ...concert, bands: concert.lineup.map(({ name }) => name),
            })),
        });
    } catch {
        res.status(503).json({ code: 'CONCERT_SHARING_UNAVAILABLE' });
    } finally {
        if (connection) await connection.release();
    }
}
