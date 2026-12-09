import { Router, type Request, type Response } from 'express';
import { isAllowedNewPassword } from '../auth/passwordPolicy';
import {
    AccountAdministrationError, createAccount, createAccountLink, listAccounts, redeemAccountLink, updateAccount,
} from '../auth/accountAdministration';
import { parseAuthJson, requireClientOrigin } from '../auth/authRequests';
import { reserveAuthAttempt } from '../auth/authLimits';
import { sessionToken } from '../auth/sessionCookie';
import { getSessionAccount } from '../auth/sessions';
import { requireSessionCsrf } from '../auth/csrf';

const router = Router();
const adminRouter = Router();

async function withAdmin(req: Request, res: Response, run: (token: string) => Promise<void>) {
    try {
        const token = sessionToken(req);
        const account = token ? await getSessionAccount(token) : undefined;
        if (!account || !token) {
            res.status(401).json({ code: 'SESSION_REQUIRED' });
            return;
        }
        if (account.role !== 'admin') {
            res.status(403).json({ code: 'ADMIN_REQUIRED' });
            return;
        }
        await run(token);
    } catch (error) {
        if (error instanceof AccountAdministrationError) {
            res.status(error.status).json({ code: error.code });
        } else {
            res.status(503).json({ code: 'ACCOUNT_ADMINISTRATION_UNAVAILABLE' });
        }
    }
}

adminRouter.get('/', (req, res) => withAdmin(req, res, async () => {
    res.json(await listAccounts());
}));

adminRouter.post('/', requireClientOrigin, requireSessionCsrf, parseAuthJson, (req, res) => withAdmin(req, res, async token => {
    const { loginName, role } = req.body ?? {};
    const normalized = typeof loginName === 'string' ? loginName.trim().toLowerCase() : '';
    if (!/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(normalized) || (role !== 'admin' && role !== 'user')) {
        res.status(400).json({ code: 'INVALID_ACCOUNT' });
        return;
    }
    res.status(201).json(await createAccount(token, normalized, role));
}));

adminRouter.patch('/:id', requireClientOrigin, requireSessionCsrf, parseAuthJson, (req, res) => withAdmin(req, res, async token => {
    const id = Number(req.params.id);
    const { role, enabled } = req.body ?? {};
    if (!Number.isSafeInteger(id) || id < 1) {
        res.status(400).json({ code: 'INVALID_ACCOUNT' });
        return;
    }
    if ((role === 'admin' || role === 'user') && enabled === undefined) {
        await updateAccount(token, id, { role });
    } else if (typeof enabled === 'boolean' && role === undefined) {
        await updateAccount(token, id, { enabled });
    } else {
        res.status(400).json({ code: 'INVALID_ACCOUNT_CHANGE' });
        return;
    }
    res.sendStatus(204);
}));

adminRouter.post('/:id/link', requireClientOrigin, requireSessionCsrf, (req, res) => withAdmin(req, res, async token => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
        res.status(400).json({ code: 'INVALID_ACCOUNT' });
        return;
    }
    res.status(201).json(await createAccountLink(token, id));
}));

router.use('/admin/accounts', adminRouter);

router.post('/account/redeem-link', requireClientOrigin, parseAuthJson, async (req, res) => {
    const { token, password } = req.body ?? {};
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        res.status(400).json({ code: 'INVALID_ACCOUNT_LINK_REQUEST' });
        return;
    }

    if (!isAllowedNewPassword(password)) {
        res.status(400).json({ code: 'INVALID_NEW_PASSWORD' });
        return;
    }

    const release = await reserveAuthAttempt(req, res, 'account_link', token);
    if (!release) return;
    try {
        const changed = await redeemAccountLink(token, password);
        if (!changed) {
            res.status(400).json({ code: 'INVALID_OR_EXPIRED_ACCOUNT_LINK' });
            return;
        }
        res.sendStatus(204);
    } catch {
        res.status(503).json({ code: 'ACCOUNT_ADMINISTRATION_UNAVAILABLE' });
    } finally {
        release();
    }
});

export default router;
