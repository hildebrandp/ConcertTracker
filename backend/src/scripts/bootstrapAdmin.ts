import { hashPassword } from '../auth/passwords';
import { closeDatabasePool, getConnection } from '../config/db';

const bootstrapAdmin = async (loginName: string, password: string): Promise<boolean> => {
    const connection = await getConnection();

    try {
        // MariaDB advisory locks are server-wide, so scope the lock to this database.
        const [{ acquired }] = await connection.query<{ acquired: number | null }[]>(
            "SELECT GET_LOCK(SHA2(CONCAT(DATABASE(), ':concerttracker:admin-bootstrap'), 256), 15) AS acquired",
        );

        if (acquired !== 1) {
            throw new Error('Could not acquire the admin bootstrap lock.');
        }

        try {
            const users = await connection.query<{ id: number }[]>('SELECT id FROM Users LIMIT 1');

            if (users.length > 0) {
                return false;
            }

            const passwordHash = await hashPassword(password);
            await connection.query(
                `INSERT INTO Users (login_name, password_hash, role, status, must_change_password)
                 VALUES (?, ?, 'admin', 'active', TRUE)`,
                [loginName, passwordHash],
            );
            return true;
        } finally {
            await connection.query(
                "SELECT RELEASE_LOCK(SHA2(CONCAT(DATABASE(), ':concerttracker:admin-bootstrap'), 256))",
            );
        }
    } finally {
        await connection.release();
    }
};

const main = async (): Promise<void> => {
    const loginName = process.env.BOOTSTRAP_ADMIN_LOGIN?.trim().toLowerCase();
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
    delete process.env.BOOTSTRAP_ADMIN_PASSWORD;

    if (!loginName || !/^[a-z0-9][a-z0-9_.-]{0,63}$/.test(loginName)) {
        console.error('Set BOOTSTRAP_ADMIN_LOGIN to 1–64 letters, digits, dots, underscores or hyphens, starting with a letter or digit.');
        process.exitCode = 1;
        return;
    }

    if (!password || password.trim().length < 20 || Buffer.byteLength(password, 'utf8') > 1024) {
        console.error('Provide a generated bootstrap password of at least 20 characters and at most 1024 UTF-8 bytes.');
        process.exitCode = 1;
        return;
    }

    const created = await bootstrapAdmin(loginName, password);
    console.log(created ? 'Initial admin account created.' : 'Bootstrap skipped because the database already contains an account.');
};

main()
    .finally(closeDatabasePool)
    .catch(() => {
        console.error('Admin bootstrap failed. Verify the database connection, migration 001 and database permissions.');
        process.exitCode = 1;
    });
