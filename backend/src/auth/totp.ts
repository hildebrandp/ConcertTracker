import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { PoolConnection } from 'mariadb';
import { Secret, TOTP } from 'otpauth';
import QRCode from 'qrcode';
import { verify } from 'argon2';
import { getConnection } from '../config/db';
import { lockAccount, passkeyDigest, pendingChallengeSql } from './passkeys';
import { confirmSession, createSession, readSessionAccount, sessionTokenHash, type Account, type SensitiveAction } from './sessions';

type Credential = { encrypted_secret: Buffer; last_counter: bigint | null };
type Challenge = {
    user_id: number; purpose: string; password_fingerprint: Buffer;
    setup_session_hash: Buffer | null; confirmation_action: SensitiveAction | null;
};
export const trustedDeviceDurationMs = 30 * 24 * 60 * 60 * 1000;

function encryptionKey() {
    const key = Buffer.from(process.env.TOTP_ENCRYPTION_KEY ?? '', 'base64url');
    if (key.length !== 32) throw new Error('TOTP_ENCRYPTION_KEY must encode 32 random bytes.');
    return key;
}

function encryptSecret(secret: string, accountId: number) {
    const nonce = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce);
    cipher.setAAD(Buffer.from(String(accountId)));
    const encrypted = Buffer.concat([cipher.update(secret, 'ascii'), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
}

function authenticator(account: Account, stored: Buffer) {
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), stored.subarray(0, 12));
    decipher.setAAD(Buffer.from(String(account.id)));
    decipher.setAuthTag(stored.subarray(12, 28));
    const secret = Buffer.concat([decipher.update(stored.subarray(28)), decipher.final()]).toString('ascii');
    return makeAuthenticator(account, Secret.fromBase32(secret));
}

function makeAuthenticator(account: Account, secret: Secret) {
    return new TOTP({ issuer: 'ConcertTracker', label: account.loginName, digits: 6, period: 30, algorithm: 'SHA1', secret });
}

function acceptedCounter(account: Account, credential: Credential, code: string): bigint | undefined {
    const now = Date.now();
    const delta = authenticator(account, credential.encrypted_secret).validate({ token: code, window: 1, timestamp: now });
    if (delta === null) return undefined;
    const counter = BigInt(Math.floor(now / 30_000) + delta);
    if (credential.last_counter !== null && counter <= BigInt(credential.last_counter)) return undefined;
    return counter;
}

async function transaction<T>(connection: PoolConnection, action: () => Promise<T>): Promise<T> {
    await connection.beginTransaction();
    try {
        const result = await action();
        await connection.commit();
        return result;
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

export async function beginTotpSetup(session: string, account: Account, password: string) {
    const connection = await getConnection();
    try {
        const [candidate] = await connection.query<{ password_hash: string }[]>(
            "SELECT password_hash FROM Users WHERE id = ? AND status = 'active'", [account.id],
        );
        if (!candidate || !(await verify(candidate.password_hash, password))) return undefined;

        return await transaction(connection, async () => {
            const current = await lockAccount(connection, account.id);
            const active = await readSessionAccount(connection, session, true);
            if (!current || active?.id !== account.id || active.trustedDevice || current.passwordHash !== candidate.password_hash) {
                return undefined;
            }
            if (active.totpEnabled) return { alreadyEnabled: true } as const;

            const secret = new Secret({ size: 20 });
            const qr = await QRCode.toDataURL(makeAuthenticator(account, secret).toString());
            await connection.query('DELETE FROM TotpCredentials WHERE user_id = ? AND last_counter IS NULL', [account.id]);
            await connection.query(
                `INSERT INTO TotpCredentials (user_id, encrypted_secret, setup_session_hash, setup_expires_at)
                 VALUES (?, ?, ?, UTC_TIMESTAMP(6) + INTERVAL 10 MINUTE)`,
                [account.id, encryptSecret(secret.base32, account.id), sessionTokenHash(session)],
            );
            return { secret: secret.base32, qr } as const;
        });
    } finally { await connection.release(); }
}

export async function finishTotpSetup(session: string, account: Account, code: string) {
    const connection = await getConnection();
    try {
        return await transaction(connection, async () => {
            const current = await lockAccount(connection, account.id);
            const active = await readSessionAccount(connection, session, true);
            if (!current || active?.id !== account.id || active.trustedDevice) return undefined;
            const [pending] = await connection.query<Credential[]>(
                `SELECT encrypted_secret, last_counter FROM TotpCredentials
                 WHERE user_id = ? AND last_counter IS NULL AND setup_session_hash = ?
                   AND setup_expires_at > UTC_TIMESTAMP(6) FOR UPDATE`,
                [account.id, sessionTokenHash(session)],
            );
            const counter = pending && acceptedCounter(account, pending, code);
            if (counter === undefined) return undefined;
            await connection.query(
                'UPDATE TotpCredentials SET last_counter = ?, setup_session_hash = NULL, setup_expires_at = NULL WHERE user_id = ?',
                [counter, account.id],
            );
            await connection.query('DELETE FROM AdminMfaChallenges WHERE user_id = ?', [account.id]);
            await connection.query(
                'UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND revoked_at IS NULL', [account.id],
            );
            const token = await createSession(connection, current, current.passwordHash, true, active.rememberMe);
            if (!token) throw new Error('Unable to create the TOTP-backed session.');
            return { token, rememberMe: active.rememberMe };
        });
    } finally { await connection.release(); }
}

export async function verifyTotpChallenge(token: string, code: string, boundSession?: string, trustDevice = false, rememberMe = false) {
    const connection = await getConnection();
    try {
        const tokenHash = passkeyDigest(token);
        const [pending] = await connection.query<Challenge[]>(pendingChallengeSql, [tokenHash]);
        if (!pending) return undefined;

        return await transaction(connection, async () => {
            const account = await lockAccount(connection, pending.user_id);
            const [challenge] = await connection.query<Challenge[]>(`${pendingChallengeSql} FOR UPDATE`, [tokenHash]);
            if (!account || !challenge || (challenge.purpose !== 'totp' && challenge.purpose !== 'authenticate')
                || !challenge.password_fingerprint.equals(passkeyDigest(account.role + account.passwordHash))) return undefined;

            if (challenge.setup_session_hash) {
                if (!boundSession || !challenge.setup_session_hash.equals(sessionTokenHash(boundSession))) return undefined;
                const current = await readSessionAccount(connection, boundSession, true);
                if (current?.id !== account.id) return undefined;
                rememberMe = current.rememberMe;
            } else if (challenge.confirmation_action) return undefined;

            const [credential] = await connection.query<Credential[]>(
                'SELECT encrypted_secret, last_counter FROM TotpCredentials WHERE user_id = ? AND last_counter IS NOT NULL FOR UPDATE',
                [account.id],
            );
            const counter = credential && acceptedCounter(account, credential, code);
            if (counter === undefined) return undefined;

            await connection.query('UPDATE TotpCredentials SET last_counter = ? WHERE user_id = ?', [counter, account.id]);
            await connection.query('DELETE FROM AdminMfaChallenges WHERE token_hash = ?', [tokenHash]);
            const session = await createSession(connection, account, account.passwordHash, true, rememberMe);
            if (!session) throw new Error('Unable to create the TOTP-backed session.');

            if (challenge.confirmation_action && challenge.setup_session_hash) {
                await confirmSession(connection, session, challenge.confirmation_action);
                await connection.query('UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE token_hash = ?', [challenge.setup_session_hash]);
            }

            let deviceToken: string | undefined;
            if (trustDevice && !challenge.confirmation_action) {
                deviceToken = randomBytes(32).toString('base64url');
                await connection.query(
                    'INSERT INTO TrustedDevices (token_hash, user_id, expires_at) VALUES (?, ?, UTC_TIMESTAMP(6) + INTERVAL 30 DAY)',
                    [sessionTokenHash(deviceToken), account.id],
                );
            }
            return { token: session, deviceToken, rememberMe, account: { id: account.id, loginName: account.loginName, role: account.role } };
        });
    } finally { await connection.release(); }
}

export async function loginTrustedDevice(connection: PoolConnection, account: Account, passwordHash: string, deviceToken: string, rememberMe: boolean) {
    return transaction(connection, async () => {
        const current = await lockAccount(connection, account.id);
        if (!current || current.passwordHash !== passwordHash || current.role !== account.role) return undefined;
        const hash = sessionTokenHash(deviceToken);
        const [device] = await connection.query<{ user_id: number }[]>(
            `SELECT d.user_id FROM TrustedDevices d JOIN TotpCredentials t ON t.user_id = d.user_id
             WHERE d.token_hash = ? AND d.user_id = ? AND d.expires_at > UTC_TIMESTAMP(6) AND t.last_counter IS NOT NULL FOR UPDATE`,
            [hash, account.id],
        );
        if (!device) return undefined;
        return createSession(connection, current, passwordHash, true, rememberMe, hash);
    });
}

export async function forgetTrustedDevices(session: string, account: Account) {
    const connection = await getConnection();
    try {
        return await transaction(connection, async () => {
            const current = await lockAccount(connection, account.id);
            const active = await readSessionAccount(connection, session, true);
            if (!current || active?.id !== account.id) return undefined;
            await connection.query('DELETE FROM TrustedDevices WHERE user_id = ?', [account.id]);
            return { requiresLogin: active.trustedDevice };
        });
    } finally { await connection.release(); }
}
