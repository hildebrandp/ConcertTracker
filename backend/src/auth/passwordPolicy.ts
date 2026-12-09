import { createHash } from 'node:crypto';

const commonPasswords = new Set([
    '123456789012345', '1234567890123456', '12345678901234567890', '0123456789012345',
    '111111111111111', 'passwordpassword', 'passwortpasswort', 'password123456789',
    'adminadminadmin', 'admin1234567890', 'letmeinletmeinletmein', 'qwertyuiopasdfgh',
    'qwertzuiopasdfgh', 'correct horse battery staple', 'this is my password',
]);

const compromisedPasswords = new Set(
    (process.env.PASSWORD_BLOCKLIST_SHA256 ?? '').toLowerCase().split(/[\s,]+/).filter(Boolean),
);
if ([...compromisedPasswords].some(entry => !/^[0-9a-f]{64}$/.test(entry))) {
    throw new Error('PASSWORD_BLOCKLIST_SHA256 must contain only SHA-256 digests.');
}

export function isAllowedNewPassword(value: unknown): value is string {
    if (typeof value !== 'string' || Buffer.byteLength(value) > 1024) return false;
    const candidate = value.trim().toLowerCase();
    if ([...candidate].length < 15 || commonPasswords.has(candidate) || /^([\s\S])\1+$/u.test(candidate)) return false;
    return compromisedPasswords.size === 0 || !compromisedPasswords.has(createHash('sha256').update(value).digest('hex'));
}
