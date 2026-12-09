import app from './app';
import { startAuthCleanup } from './auth/cleanup';

const PORT = 4242;

const server = app.listen({ port: PORT, host: process.env.BACKEND_HOST }, (error?: Error) => {
    if (error) {
        console.error(error);
        process.exitCode = 1;
        return;
    }

    server.once('close', startAuthCleanup());
    console.log(`Server is running on http://localhost:${PORT}`);
    if (process.env.NODE_ENV !== 'production') {
        console.log(`Swagger docs available at http://localhost:${PORT}/docs`);
    }
});
