import app from './app';

const PORT = 4242;

app.listen({ port: PORT, host: process.env.BACKEND_HOST }, (error?: Error) => {
    if (error) {
        console.error(error);
        process.exitCode = 1;
        return;
    }

    console.log(`Server is running on http://localhost:${PORT}`);
    console.log(`Swagger docs available at http://localhost:${PORT}/docs`);
});
