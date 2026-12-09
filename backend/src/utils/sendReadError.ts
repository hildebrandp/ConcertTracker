import type { Response } from 'express';

export function sendReadError(
    res: Response,
    error: unknown,
    message: string,
    hasConnection: boolean,
) {
    console.error(message, error);
    if (!hasConnection || (error instanceof Error && 'fatal' in error && error.fatal === true)) {
        return res.status(503).json({
            code: 'DATABASE_UNAVAILABLE',
            message: 'The database is unavailable.',
        });
    }

    return res.status(500).send(message);
}
