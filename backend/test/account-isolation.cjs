const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createHash, randomBytes } = require('node:crypto');
const { TOTP } = require('otpauth');

process.env.NODE_ENV = 'production';
process.env.REQUIRE_ADMIN_MFA = 'false';
const blockedPassword = 'ci fixture for configured blocklist';
process.env.PASSWORD_BLOCKLIST_SHA256 = createHash('sha256').update(blockedPassword).digest('hex');
process.env.TOTP_ENCRYPTION_KEY = randomBytes(32).toString('base64');

const origin = process.env.CLIENT_ORIGIN;
const { closeDatabasePool, getConnection } = require('../dist/config/db');
const { hashPassword } = require('../dist/auth/passwords');
const app = require('../dist/app').default;

let poolClosed = false;

async function main() {
    const password = randomBytes(24).toString('hex');
    const passwordHash = await hashPassword(password);
    const db = await getConnection();
    let aliceId, bobId, adminId, aliceEvent, bobEvent, bobBand, venue;
    try {
        for (const [login, role] of [['ci_alice', 'user'], ['ci_bob', 'user'], ['ci_admin', 'admin']]) {
            const row = await db.query(
                "INSERT INTO Users (login_name, password_hash, role, status) VALUES (?, ?, ?, 'active')",
                [login, passwordHash, role],
            );
            if (login === 'ci_alice') aliceId = Number(row.insertId);
            else if (login === 'ci_bob') bobId = Number(row.insertId);
            else adminId = Number(row.insertId);
        }
        venue = Number((await db.query("INSERT INTO ConcertVenues (name) VALUES ('Account isolation hall')")).insertId);
        aliceEvent = Number((await db.query(
            "INSERT INTO ConcertEvents (user_id, name, datetime, venue_id) VALUES (?, 'Alice concert', '2020-01-01', ?)",
            [aliceId, venue],
        )).insertId);
        bobEvent = Number((await db.query(
            "INSERT INTO ConcertEvents (user_id, name, datetime, venue_id) VALUES (?, 'Bob concert', '2020-01-02', ?)",
            [bobId, venue],
        )).insertId);
        bobBand = Number((await db.query("INSERT INTO ConcertBands (user_id, name) VALUES (?, 'Bob band')", [bobId])).insertId);
    } finally {
        await db.release();
    }

    const server = app.listen(0, '127.0.0.1');
    try {
        await once(server, 'listening');
        const base = `http://127.0.0.1:${server.address().port}`;
        async function request(client, path, status, { method = 'GET', body, csrf = true, requestOrigin = origin } = {}) {
            const headers = { Origin: requestOrigin };
            if (client?.cookie) headers.Cookie = client.cookie;
            if (csrf && client?.csrf) headers['X-CSRF-Token'] = client.csrf;
            if (body !== undefined) headers['Content-Type'] = 'application/json';
            const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
            const payload = await response.text();
            assert.equal(response.status, status, `${method} ${path}`);
            if (client && status < 300) {
                const session = response.headers.getSetCookie().find(value => value.startsWith('__Host-'));
                if (session) client.cookie = session.split(';')[0];
                const token = response.headers.get('x-csrf-token');
                if (token) client.csrf = token;
            }
            return { response, payload: payload && response.headers.get('content-type')?.includes('json') ? JSON.parse(payload) : payload };
        }
        const alice = {}, bob = {}, admin = {};
        for (const [client, loginName] of [[alice, 'ci_alice'], [bob, 'ci_bob'], [admin, 'ci_admin']]) {
            const rememberMe = client === bob;
            const body = rememberMe ? { loginName, password, rememberMe } : { loginName, password };
            const { response } = await request(client, '/api/auth/login', 200, { method: 'POST', body });
            const cookie = response.headers.getSetCookie()[0];
            assert.match(cookie, /^__Host-/);
            assert.match(cookie, rememberMe ? /; Max-Age=604800(?:;|$)/i : /; Max-Age=28800(?:;|$)/i);
            for (const attribute of [/; HttpOnly/i, /; Secure/i, /; SameSite=Lax/i, /; Path=\//i]) {
                assert.match(cookie, attribute);
            }
            assert.doesNotMatch(cookie, /; Domain=/i);
        }
        await request(null, '/docs/', 404);
        for (const path of ['concertEvents', 'statsOverview', 'concertVenues', 'admin/backup', 'auth/admin/accounts']) {
            await request(null, '/api/' + path, 401);
        }
        await request(alice, '/api/auth/admin/accounts', 403);
        await request(admin, '/api/auth/admin/accounts', 200);
        assert.equal((await request(admin, '/api/auth/me', 200)).payload.id, adminId);

        for (const [client, ownEvent, otherEvent] of [[alice, aliceEvent, bobEvent], [bob, bobEvent, aliceEvent]]) {
            const list = await request(client, '/api/concertEvents', 200);
            assert.deepEqual(list.payload.map(event => event.id), [ownEvent]);
            assert.equal((await request(client, '/api/statsOverview', 200)).payload.concertsAttended, 1);
            await request(client, `/api/concertEvents/${ownEvent}/details`, 200);
            await request(client, `/api/concertEvents/${otherEvent}`, 404);
            await request(client, `/api/concertEvents/${otherEvent}/details`, 404);
            await request(client, `/api/concertEvents/${otherEvent}`, 404, { method: 'DELETE' });
            await request(client, `/api/concertEvents/${ownEvent}`, 403, { method: 'DELETE', csrf: false });
            await request(client, `/api/concertEvents/${ownEvent}`, 403, { method: 'DELETE', requestOrigin: 'https://other.invalid' });
            await request(client, `/api/concertVenues/${venue}`, 200);
            await request(client, `/api/concertVenues/${venue}`, 403, { method: 'DELETE' });
        }
        await request(alice, '/api/eventBands', 404, {
            method: 'POST', body: { event_id: aliceEvent, band_id: bobBand, mainAct: true, runningOrder: 1 },
        });
        await request(admin, `/api/concertVenues/${venue}`, 409, { method: 'DELETE' });
        for (const newPassword of ['passwordpassword', blockedPassword]) {
            await request(alice, '/api/auth/account/password', 400, {
                method: 'POST', body: { currentPassword: password, newPassword },
            });
        }
        await request(alice, `/api/concertBands/${bobBand}`, 404);
        const { payload: backup } = await request(alice, '/api/admin/backup', 200);
        assert.deepEqual(backup.data.ConcertEvents.map(event => event.id), [aliceEvent]);
        assert.deepEqual(backup.data.ConcertVenues.map(row => row.id), [venue]);
        assert.deepEqual(backup.data.ConcertBands, []);
        const fixture = await getConnection();
        let duplicateVenue;
        try {
            duplicateVenue = Number((await fixture.query("INSERT INTO ConcertVenues (name) VALUES ('Account isolation hall')")).insertId);
        } finally {
            await fixture.release();
        }
        await request(alice, '/api/admin/backup', 409, { method: 'POST', body: { mode: 'append', backup } });
        assert.deepEqual((await request(alice, '/api/concertEvents', 200)).payload.map(event => event.id), [aliceEvent]);
        const cleanup = await getConnection();
        try {
            await cleanup.query('DELETE FROM ConcertVenues WHERE id = ?', [duplicateVenue]);
        } finally {
            await cleanup.release();
        }
        await request(alice, '/api/concertEvents', 413, { method: 'POST', body: { notes: 'x'.repeat(105000) } });
        backup.data.ConcertVenues[0].notes = 'Older notes from a backup';
        const replace = { method: 'POST', body: { mode: 'replace', backup } };
        await request(alice, '/api/admin/backup', 403, replace);
        await request(alice, '/api/auth/reauthenticate', 204, { method: 'POST', body: { password, action: 'replace_backup' } });
        await request(alice, '/api/admin/backup', 200, replace);
        await request(alice, '/api/admin/backup', 403, replace);
        const venuesAfterImport = (await request(alice, '/api/admin/backup', 200)).payload.data.ConcertVenues;
        assert.deepEqual(venuesAfterImport.map(row => row.id), [venue]);
        assert.equal(venuesAfterImport[0].notes, null);

        await request(alice, '/api/auth/reauthenticate', 204, { method: 'POST', body: { password, action: 'clear_concerts' } });
        await request(alice, '/api/admin/clearAll', 200, { method: 'DELETE' });
        assert.deepEqual((await request(alice, '/api/concertEvents', 200)).payload, []);
        await request(bob, `/api/concertEvents/${bobEvent}`, 200);
        await request(alice, `/api/concertVenues/${venue}`, 200);
        await request(admin, `/api/auth/admin/accounts/${bobId}`, 204, { method: 'PATCH', body: { enabled: false } });
        await request(bob, '/api/concertEvents', 401);
        const oldAliceSession = { ...alice };
        await request(alice, '/api/auth/logout', 204, { method: 'POST' });
        await request(oldAliceSession, '/api/concertEvents', 401);
        await request(admin, '/api/auth/admin/accounts', 201, {
            method: 'POST', body: { loginName: 'ci_pending', role: 'user' },
        });
        const loginAlice = { method: 'POST', body: { loginName: 'ci_alice', password } };
        await request(alice, '/api/auth/login', 200, loginAlice);
        const shortSessionDatabase = await getConnection();
        try {
            const hash = createHash('sha256').update(alice.cookie.split('=')[1]).digest();
            const [session] = await shortSessionDatabase.query(
                'SELECT TIMESTAMPDIFF(MINUTE, created_at, idle_expires_at) AS idle, TIMESTAMPDIFF(HOUR, created_at, expires_at) AS hours FROM UserSessions WHERE token_hash = ?',
                [hash],
            );
            assert.equal(Number(session.idle), 30);
            assert.equal(Number(session.hours), 8);
        } finally {
            await shortSessionDatabase.release();
        }
        const { payload: enrollment } = await request(alice, '/api/auth/account/totp', 200, { method: 'POST', body: { password } });
        const authenticator = new TOTP({ secret: enrollment.secret, digits: 6, period: 30, algorithm: 'SHA1' });
        await request(alice, '/api/auth/account/totp/confirm', 204, {
            method: 'POST', body: { code: authenticator.generate() },
        });
        await request(alice, '/api/auth/account/recovery-codes', 200, { method: 'POST', body: { password } });
        const { payload: challenge } = await request(null, '/api/auth/login', 403, loginAlice);
        assert.equal(challenge.purpose, 'totp');
        const { response: verified } = await request(null, '/api/auth/mfa/totp', 200, {
            method: 'POST', body: {
                token: challenge.token, code: authenticator.generate({ timestamp: Date.now() + 30000 }), trustDevice: true, rememberMe: true,
            },
        });
        const trustedCookie = verified.headers.getSetCookie().find(value => value.startsWith('__Host-ct_trusted_device='));
        assert.match(trustedCookie, /; Max-Age=2592000/i);
        const mfaCookie = verified.headers.getSetCookie().find(value => value.startsWith('__Host-ct_session='));
        assert.match(mfaCookie, /; Max-Age=604800(?:;|$)/i);
        const sessionDatabase = await getConnection();
        try {
            const hash = createHash('sha256').update(mfaCookie.split(';')[0].split('=')[1]).digest();
            const [session] = await sessionDatabase.query(
                'SELECT TIMESTAMPDIFF(DAY, created_at, expires_at) AS days, idle_expires_at = expires_at AS persistent FROM UserSessions WHERE token_hash = ?',
                [hash],
            );
            assert.equal(Number(session.days), 7);
            assert.equal(Number(session.persistent), 1);
            await request({ cookie: mfaCookie.split(';')[0] }, '/api/auth/me', 200);
        } finally {
            await sessionDatabase.release();
        }
        await request({ cookie: trustedCookie.split(';')[0] }, '/api/auth/login', 200, loginAlice);
        await request(null, '/api/auth/login', 403, loginAlice);
        await closeDatabasePool();
        poolClosed = true;
        await request(admin, '/api/concertEvents', 503);
    } finally {
        await new Promise(resolve => server.close(resolve));
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
}).finally(async () => {
    if (!poolClosed) await closeDatabasePool();
});
