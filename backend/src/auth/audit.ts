import type { RequestHandler } from 'express';

const auditedRoutes: ReadonlyArray<[string, RegExp, string]> = [
    ['POST', /^\/auth\/initial-password\/?$/, 'initial_password'],
    ['POST', /^\/auth\/login\/?$/, 'login'],
    ['POST', /^\/auth\/mfa\/(verify|totp|recover)\/?$/, 'mfa'],
    ['POST', /^\/auth\/account\/(password|redeem-link)\/?$/, 'account_password'],
    ['PATCH', /^\/auth\/admin\/accounts\/\d+\/?$/, 'account_change'],
    ['POST', /^\/auth\/admin\/accounts\/\d+\/link\/?$/, 'account_link_created'],
    ['DELETE', /^\/admin\/clearAll\/?$/, 'concert_data_deleted'],
    ['POST', /^\/admin\/backup\/?$/, 'concert_data_imported'],
];

export const auditSecurityEvent: RequestHandler = (req, res, next) => {
    const route = auditedRoutes.find(([method, path]) => method === req.method && path.test(req.path));
    if (route) {
        res.on('finish', () => {
            const message = JSON.stringify({
                timestamp: new Date().toISOString(),
                event: route[2],
                status: res.statusCode,
            });
            if (res.statusCode >= 400) console.warn(message);
            else console.info(message);
        });
    }
    next();
};
