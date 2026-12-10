import { verify } from 'argon2';
import { getConnection } from '../config/db';
import { beginPasskeyChallenge } from './passkeys';
import { loginTrustedDevice } from './totp';
import { hashPassword } from './passwords';
import { createSession, requireAdminMfa, type Account } from './sessions';

type LoginAccount = Account & { passwordHash: string; mustChangePassword: number; mustEnrollPasskey: number };

export async function login(loginName: string, password: string, rememberMe: boolean, deviceToken?: string) {
    const connection = await getConnection();

    try {
        const [account] = await connection.query<LoginAccount[]>(
            `SELECT id, login_name AS loginName, role, password_hash AS passwordHash,
                    must_change_password AS mustChangePassword, must_enroll_passkey AS mustEnrollPasskey
             FROM Users WHERE login_name = ? AND status = 'active'`,
            [loginName],
        );

        if (!account) {
            await hashPassword(password);
            return { outcome: 'invalid_credentials' } as const;
        }
        if (!(await verify(account.passwordHash, password))) {
            return { outcome: 'invalid_credentials' } as const;
        }
        if (account.mustChangePassword) {
            return { outcome: 'password_change_required' } as const;
        }

        if (deviceToken && !account.mustEnrollPasskey) {
            const token = await loginTrustedDevice(connection, account, account.passwordHash, deviceToken, rememberMe);
            if (token) {
                return { outcome: 'authenticated', account: { id: account.id, loginName: account.loginName, role: account.role }, token } as const;
            }
        }

        const result = await beginPasskeyChallenge(
            connection, account, account.passwordHash, Boolean(account.mustEnrollPasskey) || (account.role === 'admin' && requireAdminMfa),
        );
        if (!result) {
            return { outcome: 'invalid_credentials' } as const;
        }
        if (result.kind === 'challenge') {
            const { token, purpose, options, totpAvailable } = result;
            return { outcome: 'mfa_required', challenge: { token, purpose, options, totpAvailable } } as const;
        }

        const token = await createSession(connection, account, account.passwordHash, false, rememberMe);
        if (!token) {
            return { outcome: 'invalid_credentials' } as const;
        }

        return {
            outcome: 'authenticated',
            account: { id: account.id, loginName: account.loginName, role: account.role },
            token,
        } as const;
    } finally {
        await connection.release();
    }
}
