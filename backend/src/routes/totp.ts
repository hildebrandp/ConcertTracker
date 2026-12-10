import { Router } from 'express';
import { reserveAuthAttempt } from '../auth/authLimits';
import { parseAuthJson, requireClientOrigin } from '../auth/authRequests';
import { requireSessionCsrf, sendCsrfToken, sessionWithCsrf } from '../auth/csrf';
import { cookieName, cookieOptions, sessionToken, trustedDeviceCookieName } from '../auth/sessionCookie';
import { getSessionAccount, revokeSession, sessionDurationMs } from '../auth/sessions';
import { beginTotpSetup, finishTotpSetup, forgetTrustedDevices, trustedDeviceDurationMs, verifyTotpChallenge } from '../auth/totp';

const router = Router();
const validCode = (code: unknown): code is string => typeof code === 'string' && /^[0-9]{6}$/.test(code);

router.post('/account/totp', requireClientOrigin, requireSessionCsrf, parseAuthJson, async (req, res) => {
    const { password } = req.body ?? {};
    if (typeof password !== 'string' || !password || Buffer.byteLength(password) > 1024) {
        res.status(400).json({ code: 'INVALID_PASSWORD' });
        return;
    }
    try {
        const session = sessionToken(req);
        const account = session ? await getSessionAccount(session) : undefined;
        if (!account || !session) { res.status(401).json({ code: 'SESSION_REQUIRED' }); return; }
        if (account.trustedDevice) { res.status(403).json({ code: 'FRESH_MFA_REQUIRED' }); return; }
        const release = await reserveAuthAttempt(req, res, 'password', account.loginName);
        if (!release) return;
        try {
            const result = await beginTotpSetup(session, account, password);
            if (!result) { res.status(401).json({ code: 'INVALID_CREDENTIALS' }); return; }
            if ('alreadyEnabled' in result) { res.status(409).json({ code: 'TOTP_ALREADY_ENABLED' }); return; }
            res.json(result);
        } finally { release(); }
    } catch { res.status(503).json({ code: 'AUTH_UNAVAILABLE' }); }
});

router.post('/account/totp/confirm', requireClientOrigin, requireSessionCsrf, parseAuthJson, async (req, res) => {
    const { code } = req.body ?? {};
    if (!validCode(code)) { res.status(400).json({ code: 'INVALID_TOTP' }); return; }
    try {
        const session = sessionToken(req);
        const account = session ? await getSessionAccount(session) : undefined;
        if (!account || !session) { res.status(401).json({ code: 'SESSION_REQUIRED' }); return; }
        const release = await reserveAuthAttempt(req, res, 'mfa', `totp-setup:${account.id}`);
        if (!release) return;
        try {
            const result = await finishTotpSetup(session, account, code);
            if (!result) { res.status(401).json({ code: 'INVALID_TOTP' }); return; }
            res.cookie(cookieName, result.token, { ...cookieOptions, maxAge: sessionDurationMs(result.rememberMe) });
            sendCsrfToken(res, result.token);
            res.sendStatus(204);
        } finally { release(); }
    } catch { res.status(503).json({ code: 'AUTH_UNAVAILABLE' }); }
});

router.post('/mfa/totp', requireClientOrigin, parseAuthJson, async (req, res) => {
    const { token, code, trustDevice = false, rememberMe = false } = req.body ?? {};
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token) || !validCode(code) || typeof trustDevice !== 'boolean' || typeof rememberMe !== 'boolean') {
        res.status(400).json({ code: 'INVALID_TOTP' });
        return;
    }
    const release = await reserveAuthAttempt(req, res, 'mfa', token);
    if (!release) return;
    try {
        const result = await verifyTotpChallenge(token, code, sessionWithCsrf(req), trustDevice, rememberMe);
        if (!result) { res.status(401).json({ code: 'INVALID_TOTP' }); return; }
        const previous = sessionToken(req);
        if (previous) await revokeSession(previous);
        res.cookie(cookieName, result.token, { ...cookieOptions, maxAge: sessionDurationMs(result.rememberMe) });
        if (result.deviceToken) {
            res.cookie(trustedDeviceCookieName, result.deviceToken, { ...cookieOptions, maxAge: trustedDeviceDurationMs });
        }
        sendCsrfToken(res, result.token);
        res.json(result.account);
    } catch { res.status(503).json({ code: 'AUTH_UNAVAILABLE' }); }
    finally { release(); }
});

router.post('/account/trusted-devices/revoke', requireClientOrigin, requireSessionCsrf, async (req, res) => {
    try {
        const session = sessionToken(req);
        const account = session ? await getSessionAccount(session) : undefined;
        if (!account || !session) { res.status(401).json({ code: 'SESSION_REQUIRED' }); return; }
        const result = await forgetTrustedDevices(session, account);
        if (!result) { res.status(401).json({ code: 'SESSION_REQUIRED' }); return; }
        res.clearCookie(trustedDeviceCookieName, cookieOptions);
        if (result.requiresLogin) res.clearCookie(cookieName, cookieOptions);
        res.json(result);
    } catch { res.status(503).json({ code: 'AUTH_UNAVAILABLE' }); }
});

export default router;
