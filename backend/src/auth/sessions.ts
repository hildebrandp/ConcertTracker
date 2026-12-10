import { createHash, randomBytes } from 'node:crypto';
import type { PoolConnection } from 'mariadb';
import { getConnection } from '../config/db';

export type Account = { id: number; loginName: string; role: 'user' | 'admin' };
export type SessionAccount = Account & { passkeyEnabled: boolean; totpEnabled: boolean; trustedDevice: boolean; rememberMe: boolean };
export type SensitiveAction = 'clear_concerts' | 'replace_backup';

export const requireAdminMfa = process.env.REQUIRE_ADMIN_MFA === 'true';
const sessionDurationDays = 7;
const shortSessionHours = 8;
export const sessionDurationMs = (rememberMe: boolean) => (rememberMe ? sessionDurationDays * 24 : shortSessionHours) * 60 * 60 * 1000;

export const sessionTokenHash = (token: string) => createHash('sha256').update(token).digest();
const activeSession = `
    s.token_hash = ? AND s.revoked_at IS NULL
    AND s.idle_expires_at > UTC_TIMESTAMP(6) AND s.expires_at > UTC_TIMESTAMP(6)
    AND u.status = 'active' AND u.must_change_password = FALSE
    AND u.role = s.authenticated_role
    AND (s.trusted_device_hash IS NULL OR EXISTS (SELECT 1 FROM TrustedDevices d
        WHERE d.token_hash = s.trusted_device_hash AND d.user_id = u.id AND d.expires_at > UTC_TIMESTAMP(6)))
    AND (s.admin_mfa_verified = TRUE
         OR (u.must_enroll_passkey = FALSE AND (u.role = 'user' OR ? = FALSE) AND NOT EXISTS (SELECT 1 FROM AdminCredentials WHERE user_id = u.id)
             AND NOT EXISTS (SELECT 1 FROM TotpCredentials WHERE user_id = u.id AND last_counter IS NOT NULL)))
`;

export async function createSession(
    connection: PoolConnection,
    account: Account,
    passwordHash: string,
    adminMfaVerified = false,
    rememberMe = false,
    trustedDeviceHash?: Buffer,
): Promise<string | undefined> {
    if (!adminMfaVerified && account.role === 'admin' && requireAdminMfa) {
        return undefined;
    }

    const token = randomBytes(32).toString('base64url');
    const expiryMinutes = sessionDurationMs(rememberMe) / 60000;
    const result = await connection.query<{ affectedRows: number }>(
        `INSERT INTO UserSessions (
             token_hash, user_id, created_at, idle_expires_at, expires_at, admin_mfa_verified, authenticated_role, trusted_device_hash
         )
         SELECT ?, id, UTC_TIMESTAMP(6), UTC_TIMESTAMP(6) + INTERVAL ? MINUTE,
                UTC_TIMESTAMP(6) + INTERVAL ? MINUTE, ?, role, ?
         FROM Users
         WHERE id = ? AND password_hash = ? AND status = 'active'
           AND role = ? AND must_change_password = FALSE
           AND (? = TRUE OR (must_enroll_passkey = FALSE
                AND NOT EXISTS (SELECT 1 FROM AdminCredentials WHERE user_id = Users.id)
                AND NOT EXISTS (SELECT 1 FROM TotpCredentials WHERE user_id = Users.id AND last_counter IS NOT NULL)))`,
        [sessionTokenHash(token), rememberMe ? expiryMinutes : 30, expiryMinutes, adminMfaVerified,
            trustedDeviceHash ?? null, account.id, passwordHash, account.role, adminMfaVerified],
    );

    return result.affectedRows === 1 ? token : undefined;
}

export async function getSessionAccount(token: string): Promise<SessionAccount | undefined> {
    const connection = await getConnection();

    try {
        const hash = sessionTokenHash(token);
        // Only short sessions have an inactivity deadline to extend.
        await connection.query(
            `UPDATE UserSessions AS s JOIN Users AS u ON u.id = s.user_id
             SET s.idle_expires_at = LEAST(s.expires_at, UTC_TIMESTAMP(6) + INTERVAL 30 MINUTE)
             WHERE ${activeSession} AND s.idle_expires_at < s.expires_at`,
            [hash, requireAdminMfa],
        );
        return await readSessionAccount(connection, token);
    } finally {
        await connection.release();
    }
}

export async function readSessionAccount(connection: PoolConnection, token: string, lock = false) {
    const [account] = await connection.query<(Account & { hasPasskey: number; hasTotp: number; trusted: number; persistent: number })[]>(
        `SELECT u.id, u.login_name AS loginName, u.role,
                EXISTS (SELECT 1 FROM AdminCredentials WHERE user_id = u.id) AS hasPasskey,
                EXISTS (SELECT 1 FROM TotpCredentials WHERE user_id = u.id AND last_counter IS NOT NULL) AS hasTotp,
                s.trusted_device_hash IS NOT NULL AS trusted,
                s.expires_at > s.created_at + INTERVAL ${shortSessionHours} HOUR AS persistent
         FROM UserSessions AS s JOIN Users AS u ON u.id = s.user_id
         WHERE ${activeSession}${lock ? ' FOR UPDATE' : ''}`,
        [sessionTokenHash(token), requireAdminMfa],
    );
    return account && {
        id: account.id, loginName: account.loginName, role: account.role, passkeyEnabled: Boolean(account.hasPasskey),
        totpEnabled: Boolean(account.hasTotp), trustedDevice: Boolean(account.trusted), rememberMe: Boolean(account.persistent),
    };
}

export async function confirmSession(connection: PoolConnection, token: string, action: SensitiveAction) {
    await connection.query(
        'UPDATE UserSessions SET reauthenticated_at = UTC_TIMESTAMP(6), confirmation_action = ? WHERE token_hash = ?',
        [action, sessionTokenHash(token)],
    );
}

export async function consumeSessionConfirmation(connection: PoolConnection, token: string, action: SensitiveAction) {
    const result = await connection.query<{ affectedRows: number }>(
        `UPDATE UserSessions AS s JOIN Users AS u ON u.id = s.user_id
         SET s.reauthenticated_at = NULL, s.confirmation_action = NULL
         WHERE ${activeSession} AND s.confirmation_action = ?
           AND s.reauthenticated_at >= UTC_TIMESTAMP(6) - INTERVAL 5 MINUTE
           AND u.id = @concert_owner`,
        [sessionTokenHash(token), requireAdminMfa, action],
    );
    return result.affectedRows === 1;
}

export async function revokeSession(token: string): Promise<void> {
    const connection = await getConnection();

    try {
        await connection.query(
            'UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE token_hash = ? AND revoked_at IS NULL',
            [sessionTokenHash(token)],
        );
    } finally {
        await connection.release();
    }
}
