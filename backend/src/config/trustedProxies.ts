import { isIP } from 'node:net';

export function trustedProxyAddresses(value: string | undefined): string[] {
    if (!value?.trim()) return [];

    return value.split(',').map(entry => {
        const source = entry.trim();
        const [address, prefix, extra] = source.split('/');
        const family = isIP(address);
        const maxPrefix = family === 4 ? 32 : 128;
        if (!family || address.includes('%') || extra !== undefined
            || (prefix !== undefined && (!/^[1-9][0-9]{0,2}$/.test(prefix) || Number(prefix) > maxPrefix))) {
            throw new Error('TRUSTED_PROXY_ADDRESSES must contain explicit IP addresses or nonzero CIDR prefixes.');
        }
        // Reject mapped CIDRs so an IPv4-wide range cannot be disguised as an IPv6 prefix.
        const normalized = family === 6 ? new URL(`http://[${address}]/`).hostname : '';
        if (normalized.startsWith('[::ffff:')) {
            throw new Error('Use an IPv4 address or CIDR instead of an IPv4-mapped IPv6 address.');
        }
        return source;
    });
}
