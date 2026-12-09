import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { Request, Response } from 'express';
import type { PoolConnection } from 'mariadb';
import { getConnection } from '../config/db';

const limits = {
    password: { ip: 20, subject: 10 },
    mfa: { ip: 30, subject: 5 },
    account_link: { ip: 20, subject: 5 },
};
type AttemptType = keyof typeof limits;

const maxConcurrentPasswordJobs = 2;
let passwordJobs = 0;

export function authIpBucket(ip: string | undefined): string {
    const address = ip?.toLowerCase().split('%')[0] ?? '';
    if (isIP(address) === 4) return address;
    if (isIP(address) !== 6) return 'unknown';
    const normalized = new URL(`http://[${address}]/`).hostname.slice(1, -1);

    // IPv4-mapped addresses must share the same limit as native IPv4 addresses.
    if (normalized.startsWith('::ffff:')) {
        const [high, low] = normalized.slice(7).split(':').map(word => parseInt(word, 16));
        return [high >> 8, high & 255, low >> 8, low & 255].join('.');
    }

    // Use the IPv6 /64 network so rotating interface identifiers does not reset a limit.
    const [left, right] = normalized.split('::');
    const start = left ? left.split(':') : [];
    const end = right ? right.split(':') : [];
    const words = right === undefined ? start : [...start, ...Array(8 - start.length - end.length).fill('0'), ...end];
    return words.slice(0, 4).join(':') + '::/64';
}

const keyHash = (type: AttemptType, scope: 'ip' | 'subject', value: string) =>
    createHash('sha256').update(type + '\0' + scope + '\0' + value).digest();

async function increment(
    connection: PoolConnection, key: Buffer, minute: bigint, limit: number,
): Promise<boolean> {
    await connection.query(
        `INSERT INTO AuthAttemptLimits (bucket_key, window_minute, attempts)
         VALUES (?, ?, 1)
         ON DUPLICATE KEY UPDATE
            attempts = IF(window_minute < VALUES(window_minute), 1, LEAST(attempts + 1, ?)),
            window_minute = GREATEST(window_minute, VALUES(window_minute))`,
        [key, minute, limit + 1],
    );

    const [row] = await connection.query<{ attempts: number }[]>(
        'SELECT attempts FROM AuthAttemptLimits WHERE bucket_key = ?', [key],
    );
    return row.attempts <= limit;
}

async function allowAttempt(type: AttemptType, ip: string, subject: string) {
    const connection = await getConnection();
    try {
        await connection.beginTransaction();
        try {
            const [{ minute }] = await connection.query<{ minute: bigint }[]>(
                'SELECT UNIX_TIMESTAMP() DIV 60 AS minute',
            );
            const limit = limits[type];
            // All requests lock their IP bucket before their subject bucket.
            const allowed = await increment(connection, keyHash(type, 'ip', ip), minute, limit.ip)
                && await increment(connection, keyHash(type, 'subject', subject), minute, limit.subject);
            await connection.commit();
            return allowed;
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.release();
    }
}

export async function reserveAuthAttempt(req: Request, res: Response, type: AttemptType, subject: string) {
    const usesPasswordJob = type !== 'mfa';
    if (usesPasswordJob && passwordJobs >= maxConcurrentPasswordJobs) {
        res.set('Retry-After', '1').sendStatus(429);
        return undefined;
    }
    if (usesPasswordJob) passwordJobs++;

    const release = () => {
        if (usesPasswordJob) passwordJobs--;
    };
    try {
        if (await allowAttempt(type, authIpBucket(req.ip), subject)) return release;
        res.set('Retry-After', '60').sendStatus(429);
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    }
    release();
    return undefined;
}
