import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import { sessionToken } from './sessionCookie';

const header = 'X-CSRF-Token';
const csrfToken = (session: string) => createHmac('sha256', session).update('ConcertTracker CSRF v1').digest('base64url');

export function sendCsrfToken(res: Response, session: string) {
    res.set(header, csrfToken(session));
}

export function sessionWithCsrf(req: Request): string | undefined {
    const session = sessionToken(req);
    const supplied = req.get(header);
    if (!session || !supplied || !/^[A-Za-z0-9_-]{43}$/.test(supplied)
        || !timingSafeEqual(Buffer.from(supplied), Buffer.from(csrfToken(session)))) {
        return undefined;
    }
    return session;
}

export const requireSessionCsrf: RequestHandler = (req, res, next) => {
    if (sessionToken(req) && !sessionWithCsrf(req)) {
        res.status(403).json({ code: 'INVALID_CSRF_TOKEN' });
        return;
    }
    next();
};
