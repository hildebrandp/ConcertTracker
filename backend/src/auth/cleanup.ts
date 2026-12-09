import { getConnection } from '../config/db';

const cleanupIntervalMs = 60 * 60 * 1000;
const batchSize = 500;
const maxBatchesPerCategory = 10;
const cleanupStatements = [
    'DELETE FROM TrustedDevices WHERE expires_at <= UTC_TIMESTAMP(6) ORDER BY expires_at',
    'DELETE FROM TotpCredentials WHERE setup_expires_at <= UTC_TIMESTAMP(6) ORDER BY setup_expires_at',
    'DELETE FROM UserSessions WHERE revoked_at IS NOT NULL ORDER BY revoked_at',
    // idle_expires_at is always at or before expires_at, so this also removes sessions past their absolute deadline.
    'DELETE FROM UserSessions WHERE idle_expires_at <= UTC_TIMESTAMP(6) ORDER BY idle_expires_at',
    'DELETE FROM AdminMfaChallenges WHERE expires_at <= UTC_TIMESTAMP(6) ORDER BY expires_at',
    'DELETE FROM AccountActionTokens WHERE expires_at <= UTC_TIMESTAMP(6) ORDER BY expires_at',
    'DELETE FROM AuthAttemptLimits WHERE window_minute < UNIX_TIMESTAMP() DIV 60 - 1 ORDER BY window_minute',
];
const lockName = "SHA2(CONCAT(DATABASE(), ':concerttracker:auth-cleanup'), 256)";

export async function purgeExpiredAuthState(): Promise<number> {
    const connection = await getConnection();
    try {
        const [lock] = await connection.query<{ acquired: number | null }[]>(
            `SELECT GET_LOCK(${lockName}, 0) AS acquired`,
        );
        if (lock.acquired !== 1) return 0;

        try {
            let removed = 0;
            for (const statement of cleanupStatements) {
                for (let batch = 0; batch < maxBatchesPerCategory; batch++) {
                    const result = await connection.query<{ affectedRows: number }>(`${statement} LIMIT ${batchSize}`);
                    removed += result.affectedRows;
                    if (result.affectedRows < batchSize) break;
                }
            }
            return removed;
        } finally {
            await connection.query(`SELECT RELEASE_LOCK(${lockName})`);
        }
    } finally {
        await connection.release();
    }
}

export function startAuthCleanup(): () => void {
    let running = false;
    const run = async () => {
        if (running) return;
        running = true;
        try {
            const removed = await purgeExpiredAuthState();
            if (removed > 0) console.info(`Removed ${removed} expired or revoked authentication records.`);
        } catch {
            console.error('Authentication cleanup failed. It will be retried at the next interval.');
        } finally {
            running = false;
        }
    };

    void run();
    const timer = setInterval(run, cleanupIntervalMs);
    timer.unref();
    return () => clearInterval(timer);
}
