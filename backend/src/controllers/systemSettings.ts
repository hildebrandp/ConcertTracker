import type { Request, Response } from 'express';
import { concertAccount } from '../auth/concertAccess';
import { getConnection } from '../config/db';

const backendVersion: string = require('../../package.json').version;
const releases = {
    frontend: 'concerttracker_frontend',
    backend: 'concerttracker_backend',
} as const;

type Repository = typeof releases[keyof typeof releases];
type Release =
    | { status: 'published'; version: string }
    | { status: 'unversioned' | 'unavailable' };

const releaseCache = new Map<Repository, { expiresAt: number; result: Promise<Release> }>();
const numericOrder = new Intl.Collator('en', { numeric: true });

async function readDockerHubRelease(repository: Repository): Promise<Release> {
    const signal = AbortSignal.timeout(5_000);
    let latest: string | undefined;
    let more = true;
    for (let page = 1; more; page++) {
        const response = await fetch(
            `https://hub.docker.com/v2/namespaces/schisskiss/repositories/${repository}/tags?page_size=100&page=${page}`,
            { signal },
        );
        if (!response.ok) throw new Error('Docker Hub tag listing is unavailable.');
        const listing = await response.json() as { results?: Array<{ name?: string }>; next?: string | null };
        if (!Array.isArray(listing.results)) throw new Error('Docker Hub returned an invalid tag listing.');
        for (const tag of listing.results) {
            const version = /^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(tag.name ?? '')?.[1];
            if (version && (!latest || numericOrder.compare(version, latest) > 0)) latest = version;
        }
        more = Boolean(listing.next);
    }

    return latest ? { status: 'published', version: latest } : { status: 'unversioned' };
}

function getDockerHubRelease(repository: Repository): Promise<Release> {
    const now = Date.now();
    const cached = releaseCache.get(repository);
    if (cached && cached.expiresAt > now) return cached.result;

    const entry = {
        expiresAt: now + 15 * 60_000,
        result: readDockerHubRelease(repository).catch((): Release => {
            entry.expiresAt = Date.now() + 60_000;
            return { status: 'unavailable' };
        }),
    };
    releaseCache.set(repository, entry);
    return entry.result;
}

export async function getSystemInfo(_req: Request, res: Response) {
    if (concertAccount(res).role !== 'admin') {
        res.json({ backendVersion });
        return;
    }

    let connection;
    let databaseSizeBytes: number | null = null;
    try {
        connection = await getConnection();
        const [size] = await connection.query<{ bytes: string | bigint | number }[]>(
            `SELECT COALESCE(SUM(COALESCE(DATA_LENGTH, 0) + COALESCE(INDEX_LENGTH, 0)), 0) AS bytes
             FROM information_schema.TABLES
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE'`,
        );
        databaseSizeBytes = Number(size.bytes);
    } catch {
        console.error('Could not read the database size.');
    } finally {
        if (connection) await connection.release();
    }

    res.json({ backendVersion, databaseSizeBytes });
}

export async function getSystemUpdates(_req: Request, res: Response) {
    const [frontend, backend] = await Promise.all([
        getDockerHubRelease(releases.frontend),
        getDockerHubRelease(releases.backend),
    ]);
    res.json({ frontend, backend });
}
