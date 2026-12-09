import { json, type RequestHandler } from 'express';

const parseJson = json({ limit: '8kb' });

export const requireClientOrigin: RequestHandler = (req, res, next) => {
    const origin = process.env.CLIENT_ORIGIN;
    if (!origin || origin === '*' || req.get('Origin') !== origin) {
        res.sendStatus(403);
        return;
    }
    next();
};

export const parseAuthJson: RequestHandler = (req, res, next) => {
    if (!req.is('application/json')) {
        res.sendStatus(415);
        return;
    }

    parseJson(req, res, (error?: { status?: number }) => {
        if (error) {
            res.sendStatus(error.status === 413 ? 413 : 400);
            return;
        }
        next();
    });
};
