import { Router } from 'express';
import { isAllowedNewPassword } from '../auth/passwordPolicy';
import { parseAuthJson, requireClientOrigin } from '../auth/authRequests';
import { reserveAuthAttempt } from '../auth/authLimits';
import { changePassword } from '../auth/changePassword';

const router = Router();

router.post('/initial-password', requireClientOrigin, parseAuthJson, async (req, res) => {
    const { loginName, currentPassword, newPassword } = req.body ?? {};
    const login = typeof loginName === 'string' ? loginName.trim().toLowerCase() : '';

    if (!/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(login)
        || typeof currentPassword !== 'string'
        || currentPassword.length === 0
        || Buffer.byteLength(currentPassword) > 1024
        || !isAllowedNewPassword(newPassword)
        || currentPassword === newPassword) {
        res.status(400).json({ code: 'INVALID_PASSWORD_CHANGE' });
        return;
    }

    const release = await reserveAuthAttempt(req, res, 'password', login);
    if (!release) return;

    try {
        const result = await changePassword({ loginName: login }, currentPassword, newPassword);
        if (result === 'invalid_credentials') {
            res.status(401).json({ code: 'INVALID_CREDENTIALS' });
            return;
        }
        res.sendStatus(204);
    } catch {
        res.status(503).json({ code: 'PASSWORD_CHANGE_UNAVAILABLE' });
    } finally {
        release();
    }
});

export default router;
