import * as fs from 'fs';
import * as path from 'path';
import YAML from 'yaml';
import express, { Application, type ErrorRequestHandler } from 'express';
import swaggerUi from 'swagger-ui-express';

import routes from './routes/routes';
import initialPasswordRoutes from './routes/initialPassword';
import sessionRoutes from './routes/sessions';
import totpRoutes from './routes/totp';
import accountAdministrationRoutes from './routes/accountAdministration';
import { requireConcertSession } from './auth/concertAccess';
import { auditSecurityEvent } from './auth/audit';
import { trustedProxyAddresses } from './config/trustedProxies';

const app: Application = express();
app.disable('x-powered-by');
const proxyAddresses = trustedProxyAddresses(process.env.TRUSTED_PROXY_ADDRESSES);
if (proxyAddresses.length) app.set('trust proxy', proxyAddresses);

const clientOrigin = process.env.CLIENT_ORIGIN;
app.use((req, res, next) => {
    res.vary('Origin');
    if (clientOrigin && clientOrigin !== '*' && req.get('Origin') === clientOrigin) {
        res.header('Access-Control-Allow-Origin', clientOrigin);
        res.header('Access-Control-Allow-Credentials', 'true');
        res.header('Access-Control-Expose-Headers', 'X-CSRF-Token');
        res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.header('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
        if (req.method === 'OPTIONS') {
            res.sendStatus(204);
            return;
        }
    }
    next();
});

if (process.env.NODE_ENV !== 'production') {
    const swaggerFile = path.resolve(__dirname, './routes/openapi/openapi.json');
    const swaggerDocument = YAML.parse(fs.readFileSync(swaggerFile, 'utf8'));
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}
app.use('/api', auditSecurityEvent);
app.use('/api/auth', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
}, initialPasswordRoutes, sessionRoutes, totpRoutes, accountAdministrationRoutes);
app.use('/api', requireConcertSession, routes);

const apiError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
        next(error);
        return;
    }
    res.set('Cache-Control', 'no-store');
    if (error.type === 'entity.too.large') {
        res.status(413).json({ code: 'PAYLOAD_TOO_LARGE' });
    } else if (error.status === 400 || error.status === 415) {
        res.status(error.status).json({ code: 'INVALID_REQUEST_BODY' });
    } else {
        res.status(500).json({ code: 'INTERNAL_ERROR' });
    }
};
app.use('/api', apiError);

export default app;
