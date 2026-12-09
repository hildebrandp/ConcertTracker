import { hashPassword } from '../auth/passwords';
import { closeDatabasePool, getConnection } from '../config/db';

async function recoverAdmin(login: string, password: string): Promise<boolean> {
    const hash = await hashPassword(password);
    const connection = await getConnection();
    try {
        await connection.beginTransaction();
        try {
            const [account] = await connection.query<{ id: number }[]>(
                "SELECT id FROM Users WHERE login_name = ? AND role = 'admin' AND status = 'active' FOR UPDATE",
                [login],
            );
            if (!account) {
                await connection.rollback();
                return false;
            }

            await connection.query(
                'UPDATE Users SET password_hash = ?, must_change_password = TRUE, must_enroll_passkey = TRUE WHERE id = ?',
                [hash, account.id],
            );
            await connection.query('DELETE FROM AdminCredentials WHERE user_id = ?', [account.id]);
            await connection.query('DELETE FROM TotpCredentials WHERE user_id = ?', [account.id]);
            await connection.query('DELETE FROM TrustedDevices WHERE user_id = ?', [account.id]);
            await connection.query('DELETE FROM AdminMfaChallenges WHERE user_id = ?', [account.id]);
            await connection.query('DELETE FROM PasskeyRecoveryCodes WHERE user_id = ?', [account.id]);
            await connection.query('DELETE FROM AccountActionTokens WHERE user_id = ?', [account.id]);
            await connection.query(
                'UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND revoked_at IS NULL',
                [account.id],
            );
            await connection.commit();
            return true;
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.release();
    }
}

async function main() {
    const login = process.env.RECOVERY_ADMIN_LOGIN?.trim().toLowerCase();
    const password = process.env.RECOVERY_ADMIN_PASSWORD;
    delete process.env.RECOVERY_ADMIN_PASSWORD;

    if (!login || !/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(login)
        || !password || password.trim().length < 20 || Buffer.byteLength(password) > 1024) {
        console.error('Set RECOVERY_ADMIN_LOGIN and RECOVERY_ADMIN_PASSWORD with a generated password of at least 20 characters.');
        process.exitCode = 1;
        return;
    }

    if (!(await recoverAdmin(login, password))) {
        console.error('No active admin matches RECOVERY_ADMIN_LOGIN.');
        process.exitCode = 1;
        return;
    }
    console.log('Admin recovery prepared. Sign in, change the temporary password and enroll a new passkey.');
}

main()
    .finally(closeDatabasePool)
    .catch(() => {
        console.error('Admin recovery failed. Verify the database connection, migrations and permissions.');
        process.exitCode = 1;
    });
