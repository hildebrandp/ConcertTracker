import type { CookieOptions, Request } from 'express';

const secure = process.env.NODE_ENV === 'production';
export const cookieName = secure ? '__Host-ct_session' : 'ct_session';
export const cookieOptions: CookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/' };

export function sessionToken(req: Request): string | undefined {
    return readToken(req, cookieName);
}

function readToken(req: Request, name: string): string | undefined {
    const prefix = `${name}=`;
    const matches = (req.get('Cookie') ?? '').split(';').map(part => part.trim())
        .filter(part => part.startsWith(prefix));
    const token = matches.length === 1 ? matches[0].slice(prefix.length) : '';
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

export const trustedDeviceCookieName = secure ? '__Host-ct_trusted_device' : 'ct_trusted_device';

export function trustedDeviceToken(req: Request): string | undefined {
    return readToken(req, trustedDeviceCookieName);
}
