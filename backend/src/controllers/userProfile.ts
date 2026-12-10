import type { Request, Response } from 'express';
import { concertAccount } from '../auth/concertAccess';
import { getConnection } from '../config/db';

interface ProfileRow {
    full_name: string | null;
    match_participant_name: boolean | number;
}

export async function getUserProfile(_req: Request, res: Response) {
    let connection;
    try {
        connection = await getConnection();
        const [profile] = await connection.query<ProfileRow[]>(
            'SELECT full_name, match_participant_name FROM Users WHERE id = ?',
            [concertAccount(res).id],
        );
        res.json({
            fullName: profile?.full_name ?? null,
            matchParticipantName: Boolean(profile?.full_name && profile.match_participant_name),
        });
    } catch {
        res.status(503).json({ code: 'PROFILE_UNAVAILABLE' });
    } finally {
        if (connection) await connection.release();
    }
}

export async function updateUserProfile(req: Request, res: Response) {
    const { fullName, matchParticipantName } = req.body ?? {};
    if (typeof fullName !== 'string' || typeof matchParticipantName !== 'boolean') {
        res.status(400).json({ code: 'INVALID_PROFILE' });
        return;
    }

    const name = fullName.normalize('NFC').trim().replace(/\s+/gu, ' ');
    if ([...name].length > 150 || /\p{Cc}/u.test(name)) {
        res.status(400).json({ code: 'INVALID_PROFILE' });
        return;
    }
    const match = Boolean(name && matchParticipantName);

    let connection;
    try {
        connection = await getConnection();
        await connection.query(
            'UPDATE Users SET full_name = ?, match_participant_name = ? WHERE id = ?',
            [name || null, match, concertAccount(res).id],
        );
        res.json({ fullName: name || null, matchParticipantName: match });
    } catch {
        res.status(503).json({ code: 'PROFILE_UNAVAILABLE' });
    } finally {
        if (connection) await connection.release();
    }
}
