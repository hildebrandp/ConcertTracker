import { verify } from 'argon2';
import { getConnection } from '../config/db';
import { beginPasskeyChallenge } from './passkeys';
import { confirmSession, createSession, readSessionAccount, sessionTokenHash, type Account, type SensitiveAction } from './sessions';

export async function reauthenticate(token: string, account: Account, password: string, action: SensitiveAction) {
    const connection = await getConnection();
    try {
        const [user] = await connection.query<{ password_hash: string; hasPasskey: number; hasTotp: number }[]>(
            `SELECT password_hash, EXISTS (SELECT 1 FROM AdminCredentials WHERE user_id = Users.id) AS hasPasskey,
                    EXISTS (SELECT 1 FROM TotpCredentials WHERE user_id = Users.id AND last_counter IS NOT NULL) AS hasTotp
             FROM Users WHERE id = ? AND status = 'active'`,
            [account.id],
        );
        if (!user || !(await verify(user.password_hash, password))) return undefined;

        if (user.hasPasskey || user.hasTotp) {
            const challenge = await beginPasskeyChallenge(connection, account, user.password_hash, false, token, action);
            return challenge?.kind === 'challenge' && challenge.purpose !== 'register' ? challenge : undefined;
        }

        await connection.beginTransaction();
        try {
            const current = await readSessionAccount(connection, token, true);
            if (!current || current.id !== account.id || current.role !== account.role || current.passkeyEnabled || current.totpEnabled) {
                await connection.rollback();
                return undefined;
            }
            const renewed = await createSession(connection, current, user.password_hash, false, current.rememberMe);
            if (!renewed) {
                await connection.rollback();
                return undefined;
            }
            await confirmSession(connection, renewed, action);
            await connection.query(
                'UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE token_hash = ? AND revoked_at IS NULL',
                [sessionTokenHash(token)],
            );
            await connection.commit();
            return { kind: 'confirmed', token: renewed, rememberMe: current.rememberMe } as const;
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.release();
    }
}
