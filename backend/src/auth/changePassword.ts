import { verify } from 'argon2';
import { getConnection } from '../config/db';
import { hashPassword } from './passwords';
import { sessionTokenHash } from './sessions';

type Account = { id: number; password_hash: string };

type PasswordChange =
    | { loginName: string }
    | { accountId: number; sessionToken: string };

export async function changePassword(
    target: PasswordChange,
    currentPassword: string,
    newPassword: string,
): Promise<'changed' | 'invalid_credentials'> {
    const initial = 'loginName' in target;
    const connection = await getConnection();

    try {
        const [account] = await connection.query<Account[]>(
            `SELECT id, password_hash FROM Users
             WHERE ${initial ? 'login_name' : 'id'} = ? AND status = 'active' AND must_change_password = ?`,
            [initial ? target.loginName : target.accountId, initial],
        );

        if (!account) {
            // Spend comparable time on a login with no eligible account.
            await hashPassword(currentPassword);
            return 'invalid_credentials';
        }

        if (!(await verify(account.password_hash, currentPassword))) {
            return 'invalid_credentials';
        }

        const newHash = await hashPassword(newPassword);
        await connection.beginTransaction();

        try {
            // Recheck the state after hashing to prevent concurrent changes or replay.
            const sessionRequirement = initial ? '' : `
                AND EXISTS (SELECT 1 FROM UserSessions WHERE token_hash = ? AND user_id = Users.id
                    AND authenticated_role = Users.role AND revoked_at IS NULL
                    AND idle_expires_at > UTC_TIMESTAMP(6) AND expires_at > UTC_TIMESTAMP(6))`;
            const result = await connection.query<{ affectedRows: number }>(
                `UPDATE Users SET password_hash = ?, must_change_password = FALSE
                 WHERE id = ? AND password_hash = ? AND status = 'active'
                   AND must_change_password = ? ${sessionRequirement}`,
                [newHash, account.id, account.password_hash, initial,
                    ...(initial ? [] : [sessionTokenHash(target.sessionToken)])],
            );

            if (result.affectedRows !== 1) {
                await connection.rollback();
                return 'invalid_credentials';
            }

            await connection.query(
                'UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND revoked_at IS NULL',
                [account.id],
            );
            await connection.query('DELETE FROM TrustedDevices WHERE user_id = ?', [account.id]);
            await connection.query('DELETE FROM TotpCredentials WHERE user_id = ? AND last_counter IS NULL', [account.id]);
            await connection.commit();
            return 'changed';
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.release();
    }
}
