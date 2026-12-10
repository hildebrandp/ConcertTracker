import { Router } from 'express';
import { isAllowedNewPassword } from '../auth/passwordPolicy';
import { requireSessionCsrf, sendCsrfToken, sessionWithCsrf } from '../auth/csrf';
import { reauthenticate } from '../auth/reauthentication';
import { parseAuthJson, requireClientOrigin } from '../auth/authRequests';
import { reserveAuthAttempt } from '../auth/authLimits';
import { verify } from 'argon2';
import { beginPasskeyChallenge, finishPasskeyChallenge, generateRecoveryCodes, recoverPasskey } from '../auth/passkeys';
import { changePassword } from '../auth/changePassword';
import { getConnection } from '../config/db';
import { login } from '../auth/login';
import { getSessionAccount, revokeSession, sessionDurationMs } from '../auth/sessions';

import { cookieName, cookieOptions, sessionToken, trustedDeviceToken } from '../auth/sessionCookie';

const router = Router();

router.post('/login', requireClientOrigin, parseAuthJson, async (req, res) => {
    const { loginName, password, rememberMe = false } = req.body ?? {};
    const normalized = typeof loginName === 'string' ? loginName.trim().toLowerCase() : '';

    if (typeof rememberMe !== 'boolean' || !/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(normalized)
        || typeof password !== 'string' || password.length === 0 || Buffer.byteLength(password) > 1024) {
        res.status(400).json({ code: 'INVALID_LOGIN_REQUEST' });
        return;
    }

    const release = await reserveAuthAttempt(req, res, 'password', normalized);
    if (!release) return;

    try {
        const result = await login(normalized, password, rememberMe, trustedDeviceToken(req));
        switch (result.outcome) {
            case 'authenticated': {
                const previousToken = sessionToken(req);
                if (previousToken) {
                    await revokeSession(previousToken);
                }
                res.cookie(cookieName, result.token, { ...cookieOptions, maxAge: sessionDurationMs(rememberMe) });
                sendCsrfToken(res, result.token);
                res.json(result.account);
                return;
            }
            case 'password_change_required':
                res.status(403).json({ code: 'PASSWORD_CHANGE_REQUIRED' });
                return;
            case 'mfa_required':
                res.status(403).json({ code: 'MFA_REQUIRED', ...result.challenge });
                return;
            default:
                res.status(401).json({ code: 'INVALID_CREDENTIALS' });
        }
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    } finally {
        release();
    }
});

router.post('/mfa/verify', requireClientOrigin, parseAuthJson, async (req, res) => {
    const { token, response, rememberMe = false } = req.body ?? {};
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)
        || typeof rememberMe !== 'boolean' || !response || typeof response !== 'object' || typeof response.id !== 'string') {
        res.status(400).json({ code: 'INVALID_MFA_REQUEST' });
        return;
    }

    const release = await reserveAuthAttempt(req, res, 'mfa', token);
    if (!release) return;
    try {
        const result = await finishPasskeyChallenge(token, response, sessionWithCsrf(req), rememberMe);
        if (!result) {
            res.status(401).json({ code: 'INVALID_MFA_RESPONSE' });
            return;
        }

        const previousToken = sessionToken(req);
        if (previousToken) {
            await revokeSession(previousToken);
        }
        res.cookie(cookieName, result.token, { ...cookieOptions, maxAge: sessionDurationMs(result.rememberMe) });
        sendCsrfToken(res, result.token);
        res.json(result.account);
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    } finally {
        release();
    }
});

router.post('/mfa/recover', requireClientOrigin, parseAuthJson, async (req, res) => {
    const { token, code } = req.body ?? {};
    const normalized = typeof code === 'string' ? code.replace(/[\s-]/g, '').toLowerCase() : '';
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || !/^[a-f0-9]{32}$/.test(normalized)) {
        res.status(400).json({ code: 'INVALID_RECOVERY_REQUEST' });
        return;
    }

    const release = await reserveAuthAttempt(req, res, 'mfa', token);
    if (!release) return;

    try {
        const challenge = await recoverPasskey(token, normalized);
        if (!challenge) {
            res.status(401).json({ code: 'INVALID_RECOVERY_CODE' });
            return;
        }
        res.json(challenge);
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    } finally {
        release();
    }
});

router.post('/account/recovery-codes', requireClientOrigin, requireSessionCsrf, parseAuthJson, async (req, res) => {
    const { password } = req.body ?? {};
    if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 1024) {
        res.status(400).json({ code: 'INVALID_PASSWORD' });
        return;
    }

    try {
        const token = sessionToken(req);
        const account = token ? await getSessionAccount(token) : undefined;
        if (!token || !account) {
            res.status(401).json({ code: 'SESSION_REQUIRED' });
            return;
        }
        if (!account.passkeyEnabled && !account.totpEnabled) {
            res.status(409).json({ code: 'PASSKEY_REQUIRED' });
            return;
        }

        if (account.trustedDevice) {
            res.status(403).json({ code: 'FRESH_MFA_REQUIRED' });
            return;
        }

        const release = await reserveAuthAttempt(req, res, 'password', account.loginName);
        if (!release) return;

        try {
            const codes = await generateRecoveryCodes(token, account.id, password);
            if (!codes) {
                res.status(401).json({ code: 'INVALID_CREDENTIALS' });
                return;
            }
            res.json({ codes });
        } finally {
            release();
        }
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    }
});

router.post('/account/password', requireClientOrigin, requireSessionCsrf, parseAuthJson, async (req, res) => {
    const { currentPassword, newPassword } = req.body ?? {};
    if (typeof currentPassword !== 'string' || !currentPassword || Buffer.byteLength(currentPassword) > 1024
        || !isAllowedNewPassword(newPassword) || currentPassword === newPassword) {
        res.status(400).json({ code: 'INVALID_PASSWORD_CHANGE' });
        return;
    }

    try {
        const token = sessionToken(req);
        const account = token ? await getSessionAccount(token) : undefined;
        if (!account || !token) {
            res.status(401).json({ code: 'SESSION_REQUIRED' });
            return;
        }

        if (account.trustedDevice) {
            res.status(403).json({ code: 'FRESH_MFA_REQUIRED' });
            return;
        }

        const release = await reserveAuthAttempt(req, res, 'password', account.loginName);
        if (!release) return;
        try {
            const result = await changePassword({ accountId: account.id, sessionToken: token }, currentPassword, newPassword);
            if (result !== 'changed') {
                res.status(401).json({ code: 'INVALID_CREDENTIALS' });
                return;
            }

            res.clearCookie(cookieName, cookieOptions).sendStatus(204);
        } finally {
            release();
        }
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    }
});

router.post('/account/passkey', requireClientOrigin, requireSessionCsrf, parseAuthJson, async (req, res) => {
    const { password } = req.body ?? {};
    if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 1024) {
        res.status(400).json({ code: 'INVALID_PASSWORD' });
        return;
    }

    try {
        const token = sessionToken(req);
        const account = token ? await getSessionAccount(token) : undefined;
        if (!account || !token) {
            res.status(401).json({ code: 'SESSION_REQUIRED' });
            return;
        }

        if (account.trustedDevice) {
            res.status(403).json({ code: 'FRESH_MFA_REQUIRED' });
            return;
        }

        const release = await reserveAuthAttempt(req, res, 'password', account.loginName);
        if (!release) return;
        try {
            const connection = await getConnection();
            try {
                const [user] = await connection.query<{ password_hash: string }[]>(
                    "SELECT password_hash FROM Users WHERE id = ? AND status = 'active'", [account.id],
                );
                if (!user || !(await verify(user.password_hash, password))) {
                    res.status(401).json({ code: 'INVALID_CREDENTIALS' });
                    return;
                }
                const result = await beginPasskeyChallenge(connection, account, user.password_hash, true, token);
                if (result?.kind === 'already_configured') {
                    res.status(409).json({ code: 'PASSKEY_ALREADY_CONFIGURED' });
                    return;
                }
                if (result?.kind !== 'challenge' || result.purpose !== 'register') {
                    res.status(401).json({ code: 'SESSION_REQUIRED' });
                    return;
                }
                res.json({ token: result.token, purpose: result.purpose, options: result.options });
            } finally {
                await connection.release();
            }
        } finally {
            release();
        }
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    }
});

router.post('/reauthenticate', requireClientOrigin, requireSessionCsrf, parseAuthJson, async (req, res) => {
    const { password, action } = req.body ?? {};
    if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 1024
        || (action !== 'clear_concerts' && action !== 'replace_backup')) {
        res.status(400).json({ code: 'INVALID_CONFIRMATION_REQUEST' });
        return;
    }

    try {
        const token = sessionToken(req);
        const account = token ? await getSessionAccount(token) : undefined;
        if (!token || !account) {
            res.status(401).json({ code: 'SESSION_REQUIRED' });
            return;
        }

        const release = await reserveAuthAttempt(req, res, 'password', account.loginName);
        if (!release) return;
        try {
            const result = await reauthenticate(token, account, password, action);
            if (!result) {
                res.status(401).json({ code: 'INVALID_CREDENTIALS' });
                return;
            }
            if (result.kind === 'challenge') {
                res.status(403).json({
                    code: 'MFA_REQUIRED', token: result.token, purpose: result.purpose, options: result.options, totpAvailable: result.totpAvailable,
                });
                return;
            }
            res.cookie(cookieName, result.token, { ...cookieOptions, maxAge: sessionDurationMs(result.rememberMe) });
            sendCsrfToken(res, result.token);
            res.sendStatus(204);
        } finally {
            release();
        }
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    }
});

router.get('/me', async (req, res) => {
    const token = sessionToken(req);
    try {
        const account = token ? await getSessionAccount(token) : undefined;
        if (!account || !token) {
            res.clearCookie(cookieName, cookieOptions).sendStatus(401);
            return;
        }
        sendCsrfToken(res, token);
        res.json(account);
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    }
});

router.post('/logout', requireClientOrigin, requireSessionCsrf, async (req, res) => {
    const token = sessionToken(req);
    try {
        if (token) {
            await revokeSession(token);
        }
        res.clearCookie(cookieName, cookieOptions).sendStatus(204);
    } catch {
        res.status(503).json({ code: 'AUTH_UNAVAILABLE' });
    }
});

export default router;
