import { Request, Response } from 'express';
import { getConnection } from '../config/db';
import { deleteAllConcertData } from './admin';

const tables = {
    ConcertBands: 'id name genre origin_country rating notes link website',
    ConcertVenues: 'id name address city state country postal_code type indoor_outdoor capacity website notes latitude longitude rating',
    ConcertParticipants: 'id name notes',
    ConcertEvents: 'id name datetime venue_id rating ticketPrice notes',
    EventBands: 'id event_id band_id setlist rating mainAct runningOrder notes',
    EventParticipants: 'id participant_id event_id',
};

type Table = keyof typeof tables;
type BackupRow = Record<string, string | number | null>;
type BackupData = Record<Table, BackupRow[]>;
const tableNames = Object.keys(tables) as Table[];
const format = 'ConcertTracker';
const version = 1;

const references: Partial<Record<string, Table>> = {
    venue_id: 'ConcertVenues',
    event_id: 'ConcertEvents',
    band_id: 'ConcertBands',
    participant_id: 'ConcertParticipants',
};

const required = new Set(['id', 'name', 'datetime', 'mainAct', 'runningOrder', ...Object.keys(references)]);
const integers = new Set(['id', 'rating', 'postal_code', 'capacity', 'mainAct', 'runningOrder', ...Object.keys(references)]);

function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidValue(column: string, value: unknown): boolean {
    if (value === null) return !required.has(column);
    if (integers.has(column)) {
        return typeof value === 'number' && Number.isInteger(value) &&
            value >= -2147483648 && value <= 2147483647 && (column !== 'id' || value > 0) &&
            (column !== 'mainAct' || (value >= -128 && value <= 127));
    }
    if (typeof value !== 'string') return false;
    if (column === 'datetime') return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value);
    if (column === 'ticketPrice') return /^-?\d{1,8}\.\d{2}$/.test(value);
    return true;
}

function readBackup(backup: unknown): BackupData {
    if (!isObject(backup) || backup.format !== format || backup.version !== version || !isObject(backup.data)) {
        throw new Error('Unsupported ConcertTracker backup format or version.');
    }

    const data = {} as BackupData;
    const ids = new Map<Table, Set<number>>();
    for (const table of tableNames) {
        const rows = backup.data[table];
        if (!Array.isArray(rows)) throw new Error(`Missing table ${table}.`);
        const columns = tables[table].split(' ');
        const tableIds = new Set<number>();
        data[table] = rows.map((row, index) => {
            if (!isObject(row) || columns.some((column) => !isValidValue(column, row[column]))) {
                throw new Error(`Invalid data in ${table}, row ${index + 1}.`);
            }
            const id = row.id as number;
            if (tableIds.has(id)) throw new Error(`Duplicate ID ${id} in ${table}.`);
            tableIds.add(id);
            return row as BackupRow;
        });
        ids.set(table, tableIds);
    }

    for (const table of tableNames) {
        for (const row of data[table]) {
            for (const column of tables[table].split(' ')) {
                const target = references[column];
                if (target && !ids.get(target)?.has(row[column] as number)) {
                    throw new Error(`Missing ${target} reference in ${table}, ID ${row.id}.`);
                }
            }
        }
    }
    return data;
}

export async function exportDatabase(_req: Request, res: Response) {
    let connection;
    try {
        connection = await getConnection();
        await connection.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        await connection.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
        const data = {} as BackupData;
        for (const table of tableNames) {
            // Keep SQL timestamps, decimals and setlist text as stored in MariaDB.
            const columns = tables[table].split(' ').map((column) =>
                ['datetime', 'ticketPrice', 'setlist'].includes(column)
                    ? `CAST(${column} AS CHAR CHARACTER SET utf8mb4) AS ${column}`
                    : column,
            );
            data[table] = await connection.query(`SELECT ${columns.join(', ')} FROM ${table} ORDER BY id`);
        }
        await connection.commit();
        res.set('Cache-Control', 'no-store');
        res.attachment(`concerttracker-backup-${new Date().toISOString().slice(0, 10)}.json`);
        res.json({ format, version, data });
    } catch (error) {
        console.error('Error exporting database:', error);
        res.status(500).json({ message: 'Database export failed.' });
    } finally {
        if (connection) await connection.release();
    }
}

export async function importDatabase(req: Request, res: Response) {
    const { mode, backup } = req.body ?? {};
    if (mode !== 'replace' && mode !== 'append') {
        res.status(400).json({ message: 'Choose whether to replace or append data.' });
        return;
    }

    let data: BackupData;
    try {
        data = readBackup(backup);
    } catch (error) {
        res.status(400).json({ message: (error as Error).message });
        return;
    }

    let connection;
    try {
        connection = await getConnection();
        await connection.beginTransaction();
        if (mode === 'replace') await deleteAllConcertData(connection);

        const importedIds = new Map<Table, Map<number, number>>();
        for (const table of tableNames) {
            const columns = tables[table].split(' ').slice(mode === 'append' ? 1 : 0);
            const placeholders = columns.map(() => '?').join(', ');
            const sql = `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`;
            const tableIds = new Map<number, number>();
            for (const row of data[table]) {
                const values = columns.map((column) => {
                    const target = references[column];
                    return mode === 'append' && target
                        ? importedIds.get(target)!.get(row[column] as number)
                        : row[column];
                });
                const result = await connection.query(sql, values);
                if (mode === 'append') tableIds.set(row.id as number, Number(result.insertId));
            }
            importedIds.set(table, tableIds);
        }

        await connection.commit();
        res.json({ message: 'Database imported successfully.' });
    } catch (error) {
        console.error('Error importing database:', error);
        res.status(500).json({ message: 'Database import failed. No changes were saved.' });
    } finally {
        // Releasing a pooled connection rolls back any uncommitted transaction.
        if (connection) await connection.release();
    }
}
