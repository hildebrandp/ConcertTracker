import type { RequestHandler, Response } from 'express';
import { getConnection } from '../config/db';
import { requireClientOrigin } from './authRequests';
import { requireSessionCsrf } from './csrf';
import { sessionToken } from './sessionCookie';
import { getSessionAccount, type Account } from './sessions';

const ownershipConstraints = [
    'fk_concert_bands_user', 'fk_concert_events_user', 'fk_concert_events_venue',
    'fk_concert_participants_user', 'fk_event_bands_event', 'fk_event_bands_band',
    'fk_event_participants_event', 'fk_event_participants_participant',
];
let ownershipSchemaReady = false;

export const requireConcertSession: RequestHandler = async (req, res, next) => {
    res.set('Cache-Control', 'no-store');

    try {
        const token = sessionToken(req);
        const account = token ? await getSessionAccount(token) : undefined;
        if (!account) {
            res.status(401).json({ code: 'SESSION_REQUIRED' });
            return;
        }
        res.locals.concertAccount = account;

        if (req.method === 'GET' || req.method === 'HEAD') next();
        else requireClientOrigin(req, res, () => requireSessionCsrf(req, res, next));
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    }
};

export function concertAccount(res: Response): Account {
    const account = res.locals.concertAccount as Account | undefined;
    if (!account) throw new Error('Concert account is missing.');
    return account;
}

export const requireSharedVenueAdmin: RequestHandler = (_req, res, next) => {
    if (concertAccount(res).role === 'admin') next();
    else res.status(403).json({ code: 'ADMIN_REQUIRED' });
};

export async function getConcertConnection(res: Response) {
    const ownerId = concertAccount(res).id;
    const connection = await getConnection();
    try {
        if (!ownershipSchemaReady) {
            const [schema] = await connection.query<{ total: bigint }[]>(
                `SELECT COUNT(*) AS total FROM information_schema.REFERENTIAL_CONSTRAINTS
                 WHERE CONSTRAINT_SCHEMA = DATABASE()
                   AND CONSTRAINT_NAME IN (${ownershipConstraints.map(() => '?').join(', ')})`,
                ownershipConstraints,
            );
            if (Number(schema.total) !== ownershipConstraints.length) {
                throw new Error('Apply the concert ownership migration before using concert data.');
            }
            ownershipSchemaReady = true;
        }
        // Set the owner for every checkout, including connections reused by another account.
        await connection.query('SET @concert_owner = ?', [ownerId]);
        return connection;
    } catch (error) {
        await connection.release();
        throw error;
    }
}

export function isMissingConcertReference(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_NO_REFERENCED_ROW_2';
}
