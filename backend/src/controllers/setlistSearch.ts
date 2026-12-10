import type { Request, Response } from 'express';
import { getConcertConnection } from '../auth/concertAccess';

interface Performance {
    artist: string;
    eventDate: string;
    venue: string;
    city: string | null;
}

interface SetlistArtist {
    name: string;
    url?: string;
}

interface SetlistSong {
    name: string;
    info?: string;
    tape?: boolean;
    cover?: SetlistArtist;
    with?: SetlistArtist;
}

interface SetlistResult {
    id: string;
    eventDate: string;
    url: string;
    artist: SetlistArtist;
    venue: { name: string; url?: string; city?: { name?: string } };
    sets?: { set?: Array<{ name?: string; encore?: number; song?: SetlistSong[] }> };
    info?: string;
}

function sourceUrl(value: string | undefined) {
    if (!value) return undefined;
    try {
        const url = new URL(value);
        if (url.protocol === 'https:' && ['www.setlist.fm', 'setlist.fm'].includes(url.hostname) &&
            !url.username && !url.password) return url.href;
    } catch {
        // Ignore invalid links from the provider.
    }
}

function artistData(artist: SetlistArtist | undefined) {
    if (!artist?.name) return undefined;
    return { name: artist.name, url: sourceUrl(artist.url) };
}

function resultData(result: SetlistResult) {
    return {
        id: result.id,
        eventDate: result.eventDate,
        sourceUrl: sourceUrl(result.url) ?? 'https://www.setlist.fm/',
        artist: artistData(result.artist),
        venue: { name: result.venue.name, url: sourceUrl(result.venue.url), city: result.venue.city?.name },
        info: result.info,
        sets: (result.sets?.set ?? []).map((set) => ({
            name: set.name,
            encore: set.encore,
            songs: (set.song ?? []).filter((song) => song.name).map((song) => ({
                name: song.name,
                info: song.info,
                tape: song.tape,
                cover: artistData(song.cover),
                guest: artistData(song.with),
            })),
        })),
    };
}

function sameName(a?: string | null, b?: string | null) {
    const normalize = (name: string) => name.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    return Boolean(a && b && normalize(a) === normalize(b));
}

async function getPerformance(id: number, res: Response) {
    const connection = await getConcertConnection(res);
    try {
        const [performance] = await connection.query<Performance[]>(
            `SELECT b.name AS artist, DATE_FORMAT(e.datetime, '%d-%m-%Y') AS eventDate,
                    v.name AS venue, v.city AS city
             FROM EventBands eb
             JOIN ConcertBands b ON b.id = eb.band_id AND b.user_id = eb.user_id
             JOIN ConcertEvents e ON e.id = eb.event_id AND e.user_id = eb.user_id
             JOIN ConcertVenues v ON v.id = e.venue_id
             WHERE eb.user_id = @concert_owner AND eb.id = ?`,
            [id],
        );
        return performance;
    } finally {
        await connection.release();
    }
}

export async function searchSetlists(req: Request, res: Response) {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
        res.status(400).json({ code: 'INVALID_PERFORMANCE' });
        return;
    }

    let performance;
    try {
        performance = await getPerformance(id, res);
    } catch {
        res.status(503).json({ code: 'DATABASE_UNAVAILABLE' });
        return;
    }
    if (!performance) {
        res.status(404).json({ code: 'PERFORMANCE_NOT_FOUND' });
        return;
    }

    const key = process.env.SETLIST_FM_API_KEY?.trim();
    if (!key) {
        res.status(503).json({ code: 'SETLIST_FM_NOT_CONFIGURED' });
        return;
    }

    try {
        // Rank venue and city locally so a venue alias does not hide a matching show.
        const url = new URL('https://api.setlist.fm/rest/1.0/search/setlists');
        url.search = new URLSearchParams({ artistName: performance.artist, date: performance.eventDate }).toString();
        const response = await fetch(url, {
            headers: { Accept: 'application/json', 'x-api-key': key },
            redirect: 'error',
            signal: AbortSignal.timeout(6_000),
        });
        if (response.status === 404) {
            res.json({ results: [] });
            return;
        }
        if (response.status === 429) {
            res.status(429).json({ code: 'SETLIST_FM_RATE_LIMITED' });
            return;
        }
        if (!response.ok) throw new Error('Setlist search failed.');
        const data = await response.json() as { setlist?: SetlistResult[] };
        if (!Array.isArray(data.setlist)) throw new Error('Unexpected search response.');

        const relevance = (result: SetlistResult) =>
            Number(sameName(result.artist.name, performance.artist)) * 4 +
            Number(sameName(result.venue.name, performance.venue)) * 2 +
            Number(sameName(result.venue.city?.name, performance.city));
        const results = data.setlist.filter((result) =>
            result?.id && result.artist?.name && result.venue?.name && result.eventDate === performance.eventDate,
        ).sort((a, b) => relevance(b) - relevance(a)).map(resultData);

        res.json({ results });
    } catch {
        res.status(502).json({ code: 'SETLIST_FM_UNAVAILABLE' });
    }
}
