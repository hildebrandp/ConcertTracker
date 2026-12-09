import { createHash, randomBytes } from 'node:crypto';
import { verify } from 'argon2';
import type { PoolConnection } from 'mariadb';
import {
    generateAuthenticationOptions, generateRegistrationOptions,
    verifyAuthenticationResponse, verifyRegistrationResponse,
    type AuthenticationResponseJSON, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { getConnection } from '../config/db';
import { confirmSession, createSession, readSessionAccount, sessionTokenHash, type Account, type SensitiveAction } from './sessions';

type Credential = { credential_id: string; public_key: Buffer; signature_counter: number };
type Challenge = {
    user_id: number;
    password_fingerprint: Buffer;
    challenge: string;
    purpose: 'register' | 'authenticate' | 'recover' | 'totp';
    setup_session_hash: Buffer | null;
    confirmation_action: SensitiveAction | null;
};
type PasswordAccount = Account & { passwordHash: string };
export const passkeyDigest = (value: string) => createHash('sha256').update(value).digest();

function relyingParty() {
    const origin = process.env.CLIENT_ORIGIN;
    const url = new URL(origin ?? '');
    if (url.origin !== origin
        || (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost'))) {
        throw new Error('Configure CLIENT_ORIGIN with HTTPS or a localhost origin.');
    }
    return { origin, rpID: url.hostname };
}

export async function lockAccount(connection: PoolConnection, id: number): Promise<PasswordAccount | undefined> {
    const [account] = await connection.query<PasswordAccount[]>(
        `SELECT id, login_name AS loginName, role, password_hash AS passwordHash FROM Users
         WHERE id = ? AND status = 'active' AND must_change_password = FALSE FOR UPDATE`,
        [id],
    );
    return account;
}

async function getCredential(connection: PoolConnection, id: number): Promise<Credential | undefined> {
    const [credential] = await connection.query<Credential[]>(
        'SELECT credential_id, public_key, signature_counter FROM AdminCredentials WHERE user_id = ?',
        [id],
    );
    return credential;
}

export const pendingChallengeSql = `SELECT user_id, password_fingerprint, challenge, purpose, setup_session_hash, confirmation_action
    FROM AdminMfaChallenges WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP(6)`;

function registrationOptions(account: Account, rpID: string, previousId?: string) {
    return generateRegistrationOptions({
        rpID, rpName: 'ConcertTracker', userName: account.loginName,
        userID: Buffer.from(String(account.id)), attestationType: 'none', timeout: 120_000,
        authenticatorSelection: { userVerification: 'required' },
        excludeCredentials: previousId ? [{ id: previousId }] : [],
    });
}

async function storeChallenge(
    connection: PoolConnection, account: PasswordAccount, challenge: string,
    purpose: Challenge['purpose'], setupSession?: string, action?: SensitiveAction,
) {
    const token = randomBytes(32).toString('base64url');
    await connection.query('DELETE FROM AdminMfaChallenges WHERE user_id = ?', [account.id]);
    await connection.query(
        `INSERT INTO AdminMfaChallenges (user_id, token_hash, password_fingerprint, challenge, purpose, expires_at, setup_session_hash, confirmation_action)
         VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP(6) + INTERVAL 2 MINUTE, ?, ?)`,
        [account.id, passkeyDigest(token), passkeyDigest(account.role + account.passwordHash), challenge, purpose,
            setupSession ? sessionTokenHash(setupSession) : null, action ?? null],
    );
    return token;
}

export async function beginPasskeyChallenge(
    connection: PoolConnection, account: Account, passwordHash: string, registerIfMissing: boolean, setupSession?: string, action?: SensitiveAction,
) {

    await connection.beginTransaction();
    try {
        const currentAccount = await lockAccount(connection, account.id);
        if (!currentAccount || currentAccount.passwordHash !== passwordHash || currentAccount.role !== account.role) {
            await connection.rollback();
            return undefined;
        }

        const credential = await getCredential(connection, currentAccount.id);
        const [totp] = await connection.query<{ user_id: number }[]>(
            'SELECT user_id FROM TotpCredentials WHERE user_id = ? AND last_counter IS NOT NULL', [currentAccount.id],
        );
        const enrollment = Boolean(setupSession && !action);
        if (enrollment && credential) {
            await connection.commit();
            return { kind: 'already_configured' } as const;
        }
        if (enrollment && setupSession && !(await readSessionAccount(connection, setupSession, true))) {
            await connection.rollback();
            return undefined;
        }
        if (!credential && !totp && (!registerIfMissing || action)) {
            await connection.commit();
            return { kind: 'not_configured' } as const;
        }

        const purpose = credential ? 'authenticate' : totp && !enrollment ? 'totp' : 'register';
        const options = purpose === 'authenticate' && credential
            ? await generateAuthenticationOptions({
                rpID: relyingParty().rpID, allowCredentials: [{ id: credential.credential_id }],
                userVerification: 'required', timeout: 120_000,
            })
            : purpose === 'register' ? await registrationOptions(currentAccount, relyingParty().rpID) : undefined;
        const token = await storeChallenge(connection, currentAccount, options?.challenge ?? '', purpose, setupSession, action);
        await connection.commit();
        return { kind: 'challenge', token, purpose, options, totpAvailable: Boolean(totp) } as const;
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

async function verifyCredential(
    challenge: Challenge, response: RegistrationResponseJSON | AuthenticationResponseJSON, credential?: Credential,
): Promise<Credential | undefined> {
    const { origin, rpID } = relyingParty();
    const expected = {
        expectedChallenge: challenge.challenge, expectedOrigin: origin,
        expectedRPID: rpID, requireUserVerification: true,
    };

    try {
        if ((challenge.purpose === 'register' && !credential) || challenge.purpose === 'recover') {
            const { verified, registrationInfo } = await verifyRegistrationResponse({
                ...expected, response: response as RegistrationResponseJSON,
            });
            if (verified && registrationInfo) {
                const { id, publicKey, counter } = registrationInfo.credential;
                if (id === credential?.credential_id) return undefined;
                return { credential_id: id, public_key: Buffer.from(publicKey), signature_counter: counter };
            }
        }

        if (challenge.purpose === 'authenticate' && credential && response.id === credential.credential_id) {
            const result = await verifyAuthenticationResponse({
                ...expected, response: response as AuthenticationResponseJSON,
                credential: {
                    id: credential.credential_id, publicKey: new Uint8Array(credential.public_key),
                    counter: credential.signature_counter,
                },
            });
            if (result.verified) {
                return { ...credential, signature_counter: result.authenticationInfo.newCounter };
            }
        }
    } catch {
        // Invalid authenticator responses are treated as failed verification.
        return undefined;
    }
    return undefined;
}

export async function finishPasskeyChallenge(
    token: string, response: RegistrationResponseJSON | AuthenticationResponseJSON, setupSession?: string,
) {
    const connection = await getConnection();
    const tokenHash = passkeyDigest(token);

    try {
        const [pending] = await connection.query<Challenge[]>(pendingChallengeSql, [tokenHash]);
        if (!pending) {
            return undefined;
        }

        await connection.beginTransaction();
        try {
            const currentAccount = await lockAccount(connection, pending.user_id);
            const [challenge] = await connection.query<Challenge[]>(`${pendingChallengeSql} FOR UPDATE`, [tokenHash]);
            if (!challenge) {
                await connection.rollback();
                return undefined;
            }

            await connection.query('DELETE FROM AdminMfaChallenges WHERE token_hash = ?', [tokenHash]);
            if (!currentAccount || !challenge.password_fingerprint.equals(passkeyDigest(currentAccount.role + currentAccount.passwordHash))) {
                await connection.commit();
                return undefined;
            }

            if (challenge.setup_session_hash) {
                const presentedHash = setupSession ? sessionTokenHash(setupSession) : undefined;
                const isSameSession = presentedHash?.equals(challenge.setup_session_hash);
                const [active] = isSameSession ? await connection.query<{ user_id: number }[]>(
                    `SELECT user_id FROM UserSessions WHERE token_hash = ? AND user_id = ? AND authenticated_role = ?
                     AND revoked_at IS NULL AND expires_at > UTC_TIMESTAMP(6) AND idle_expires_at > UTC_TIMESTAMP(6)
                     FOR UPDATE`,
                    [presentedHash, currentAccount.id, currentAccount.role],
                ) : [];
                if (!active) {
                    await connection.commit();
                    return undefined;
                }
            }

            const existing = await getCredential(connection, currentAccount.id);
            const credential = await verifyCredential(challenge, response, existing);
            if (!credential) {
                await connection.commit();
                return undefined;
            }

            if (challenge.purpose === 'recover') {
                if (existing) {
                    await connection.query(
                        'UPDATE AdminCredentials SET credential_id = ?, public_key = ?, signature_counter = ? WHERE user_id = ?',
                        [credential.credential_id, credential.public_key, credential.signature_counter, currentAccount.id],
                    );
                } else {
                    await connection.query(
                        'INSERT INTO AdminCredentials (user_id, credential_id, public_key, signature_counter) VALUES (?, ?, ?, ?)',
                        [currentAccount.id, credential.credential_id, credential.public_key, credential.signature_counter],
                    );
                }
                await connection.query('DELETE FROM TotpCredentials WHERE user_id = ?', [currentAccount.id]);
                await connection.query('DELETE FROM TrustedDevices WHERE user_id = ?', [currentAccount.id]);
                await connection.query('DELETE FROM PasskeyRecoveryCodes WHERE user_id = ?', [currentAccount.id]);
                await connection.query(
                    'UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND revoked_at IS NULL',
                    [currentAccount.id],
                );
            } else if (existing) {
                await connection.query('UPDATE AdminCredentials SET signature_counter = ? WHERE user_id = ?',
                    [credential.signature_counter, currentAccount.id]);
            } else {
                await connection.query(
                    'INSERT INTO AdminCredentials (user_id, credential_id, public_key, signature_counter) VALUES (?, ?, ?, ?)',
                    [currentAccount.id, credential.credential_id, credential.public_key, credential.signature_counter],
                );
            }

            if (challenge.purpose !== 'authenticate') {
                await connection.query('UPDATE Users SET must_enroll_passkey = FALSE WHERE id = ?', [currentAccount.id]);
            }

            const session = await createSession(connection, currentAccount, currentAccount.passwordHash, true);
            if (!session) {
                throw new Error('Session could not be created after passkey verification.');
            }
            if (challenge.confirmation_action && challenge.setup_session_hash) {
                await confirmSession(connection, session, challenge.confirmation_action);
                await connection.query(
                    'UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE token_hash = ? AND revoked_at IS NULL',
                    [challenge.setup_session_hash],
                );
            }
            await connection.commit();
            return { token: session, account: { id: currentAccount.id, loginName: currentAccount.loginName, role: currentAccount.role } };
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.release();
    }
}

export async function generateRecoveryCodes(session: string, accountId: number, password: string) {
    const connection = await getConnection();
    try {
        const [candidate] = await connection.query<{ password_hash: string }[]>(
            "SELECT password_hash FROM Users WHERE id = ? AND status = 'active'", [accountId],
        );
        if (!candidate || !(await verify(candidate.password_hash, password))) return undefined;

        await connection.beginTransaction();
        try {
            const account = await lockAccount(connection, accountId);
            const active = await readSessionAccount(connection, session, true);
            if (!account || account.passwordHash !== candidate.password_hash || active?.id !== accountId || active.trustedDevice || (!active.passkeyEnabled && !active.totpEnabled)) {
                await connection.rollback();
                return undefined;
            }

            const rawCodes = Array.from({ length: 10 }, () => randomBytes(16).toString('hex'));
            await connection.query('DELETE FROM PasskeyRecoveryCodes WHERE user_id = ?', [account.id]);
            await connection.query("DELETE FROM AdminMfaChallenges WHERE user_id = ? AND purpose = 'recover'", [account.id]);
            await connection.batch('INSERT INTO PasskeyRecoveryCodes (user_id, code_hash) VALUES (?, ?)',
                rawCodes.map(code => [account.id, passkeyDigest(code)]));
            await connection.commit();
            return rawCodes.map(code => code.match(/.{8}/g)!.join('-'));
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.release();
    }
}

export async function recoverPasskey(token: string, code: string) {
    const connection = await getConnection();
    const tokenHash = passkeyDigest(token);
    try {
        const [pending] = await connection.query<Challenge[]>(pendingChallengeSql, [tokenHash]);
        if (!pending || (pending.purpose !== 'authenticate' && pending.purpose !== 'totp') || pending.confirmation_action) return undefined;

        await connection.beginTransaction();
        try {
            const account = await lockAccount(connection, pending.user_id);
            const [challenge] = await connection.query<Challenge[]>(`${pendingChallengeSql} FOR UPDATE`, [tokenHash]);
            const oldCredential = account && await getCredential(connection, account.id);
            if (!account || !challenge || (challenge.purpose !== 'authenticate' && challenge.purpose !== 'totp') || challenge.confirmation_action
                || !challenge.password_fingerprint.equals(passkeyDigest(account.role + account.passwordHash))) {
                await connection.rollback();
                return undefined;
            }

            const consumed = await connection.query<{ affectedRows: number }>(
                'DELETE FROM PasskeyRecoveryCodes WHERE user_id = ? AND code_hash = ?',
                [account.id, passkeyDigest(code)],
            );
            if (consumed.affectedRows !== 1) {
                await connection.rollback();
                return undefined;
            }

            const options = await registrationOptions(account, relyingParty().rpID, oldCredential?.credential_id);
            const replacementToken = await storeChallenge(connection, account, options.challenge, 'recover');
            await connection.commit();
            return { token: replacementToken, purpose: 'register', options } as const;
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.release();
    }
}
