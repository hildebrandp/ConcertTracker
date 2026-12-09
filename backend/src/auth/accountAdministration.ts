import { randomBytes } from 'node:crypto';
import type { PoolConnection } from 'mariadb';
import { getConnection } from '../config/db';
import { hashPassword } from './passwords';
import { readSessionAccount, sessionTokenHash, type Account } from './sessions';

type Status = 'pending' | 'active' | 'disabled';
type Purpose = 'activate' | 'reset';
export type ManagedAccount = Account & { status: Status };
type LockedAccount = ManagedAccount & { hasPassword: number };
type ActionLink = { purpose: Purpose; url: string; expiresInMinutes: number };
type AccountChange = { role: Account['role'] } | { enabled: boolean };

export class AccountAdministrationError extends Error {
    constructor(readonly status: number, readonly code: string) {
        super(code);
    }
}

async function transaction<T>(work: (connection: PoolConnection) => Promise<T>): Promise<T> {
    const connection = await getConnection();
    try {
        await connection.beginTransaction();
        try {
            const result = await work(connection);
            await connection.commit();
            return result;
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    } finally {
        await connection.release();
    }
}

async function adminMutation<T>(session: string, work: (connection: PoolConnection) => Promise<T>) {
    return transaction(async connection => {
        // Serialize administration changes before checking the actor and the last-admin invariant.
        await connection.query('SELECT id FROM AccountAdministrationLock WHERE id = 1 FOR UPDATE');
        const admin = await readSessionAccount(connection, session, true);
        if (!admin) throw new AccountAdministrationError(401, 'SESSION_REQUIRED');
        if (admin.role !== 'admin') throw new AccountAdministrationError(403, 'ADMIN_REQUIRED');
        return work(connection);
    });
}

async function lockAccount(connection: PoolConnection, id: number): Promise<LockedAccount> {
    const [account] = await connection.query<LockedAccount[]>(
        'SELECT id, login_name AS loginName, role, status, password_hash IS NOT NULL AS hasPassword FROM Users WHERE id = ? FOR UPDATE',
        [id],
    );
    if (!account) throw new AccountAdministrationError(404, 'ACCOUNT_NOT_FOUND');
    return account;
}

async function invalidateSessions(connection: PoolConnection, id: number) {
    await connection.query('UPDATE UserSessions SET revoked_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND revoked_at IS NULL', [id]);
    await connection.query('DELETE FROM AdminMfaChallenges WHERE user_id = ?', [id]);
    await connection.query('DELETE FROM TrustedDevices WHERE user_id = ?', [id]);
    await connection.query('DELETE FROM TotpCredentials WHERE user_id = ? AND last_counter IS NULL', [id]);
}

async function issueLink(connection: PoolConnection, id: number, purpose: Purpose): Promise<ActionLink> {
    const origin = process.env.CLIENT_ORIGIN;
    const url = new URL(origin ?? '');
    if (url.origin !== origin || (url.protocol !== 'https:' && !(url.protocol === 'http:' && url.hostname === 'localhost'))) {
        throw new AccountAdministrationError(503, 'CLIENT_ORIGIN_REQUIRED');
    }

    const token = randomBytes(32).toString('base64url');
    const expiresInMinutes = purpose === 'activate' ? 60 : 30;
    await connection.query('DELETE FROM AccountActionTokens WHERE user_id = ?', [id]);
    await connection.query(
        `INSERT INTO AccountActionTokens (user_id, token_hash, purpose, expires_at)
         VALUES (?, ?, ?, TIMESTAMPADD(MINUTE, ?, UTC_TIMESTAMP(6)))`,
        [id, sessionTokenHash(token), purpose, expiresInMinutes],
    );
    url.hash = `account-token=${token}`;
    return { purpose, url: url.toString(), expiresInMinutes };
}

export async function listAccounts(): Promise<ManagedAccount[]> {
    const connection = await getConnection();
    try {
        return await connection.query<ManagedAccount[]>('SELECT id, login_name AS loginName, role, status FROM Users ORDER BY login_name');
    } finally {
        await connection.release();
    }
}

export function createAccount(session: string, loginName: string, role: Account['role']) {
    return adminMutation(session, async connection => {
        const [existing] = await connection.query<{ id: number }[]>('SELECT id FROM Users WHERE login_name = ?', [loginName]);
        if (existing) throw new AccountAdministrationError(409, 'LOGIN_NAME_TAKEN');

        const result = await connection.query<{ insertId: bigint | number }>(
            "INSERT INTO Users (login_name, role, status) VALUES (?, ?, 'pending')", [loginName, role],
        );
        const account: ManagedAccount = { id: Number(result.insertId), loginName, role, status: 'pending' };
        const link = await issueLink(connection, account.id, 'activate');
        return { account, link };
    });
}

export function createAccountLink(session: string, id: number) {
    return adminMutation(session, async connection => {
        const account = await lockAccount(connection, id);
        if (account.status === 'disabled') throw new AccountAdministrationError(409, 'ACCOUNT_DISABLED');
        return issueLink(connection, id, account.status === 'pending' ? 'activate' : 'reset');
    });
}

export function updateAccount(session: string, id: number, change: AccountChange) {
    return adminMutation(session, async connection => {
        const account = await lockAccount(connection, id);
        const role = 'role' in change ? change.role : account.role;
        let status = account.status;
        if ('enabled' in change) {
            if (!change.enabled) status = 'disabled';
            else if (status === 'disabled') status = account.hasPassword ? 'active' : 'pending';
        }
        if (status === account.status && role === account.role) return;

        if (account.role === 'admin' && account.status === 'active' && (role !== 'admin' || status !== 'active')) {
            const [other] = await connection.query<{ id: number }[]>(
                "SELECT id FROM Users WHERE role = 'admin' AND status = 'active' AND id <> ? LIMIT 1 FOR UPDATE", [id],
            );
            if (!other) throw new AccountAdministrationError(409, 'LAST_ACTIVE_ADMIN');
        }

        await connection.query('UPDATE Users SET role = ?, status = ? WHERE id = ?', [role, status, id]);
        await invalidateSessions(connection, id);
        await connection.query('DELETE FROM AccountActionTokens WHERE user_id = ?', [id]);
    });
}

type PendingAction = { user_id: number; purpose: Purpose };
const validAction = 'SELECT user_id, purpose FROM AccountActionTokens WHERE token_hash = ? AND expires_at > UTC_TIMESTAMP(6)';

export async function redeemAccountLink(token: string, password: string): Promise<boolean> {
    const tokenHash = sessionTokenHash(token);
    const connection = await getConnection();
    let pending: PendingAction | undefined;
    try {
        [pending] = await connection.query<PendingAction[]>(validAction, [tokenHash]);
    } finally {
        await connection.release();
    }
    if (!pending) return false;

    const passwordHash = await hashPassword(password);
    return transaction(async connection => {
        const account = await lockAccount(connection, pending.user_id);
        const [action] = await connection.query<PendingAction[]>(`${validAction} FOR UPDATE`, [tokenHash]);
        if (!action || account.status !== (action.purpose === 'activate' ? 'pending' : 'active')) return false;

        await connection.query(
            "UPDATE Users SET password_hash = ?, status = 'active', must_change_password = FALSE WHERE id = ?",
            [passwordHash, account.id],
        );
        await connection.query('DELETE FROM AccountActionTokens WHERE user_id = ?', [account.id]);
        await invalidateSessions(connection, account.id);
        return true;
    });
}
