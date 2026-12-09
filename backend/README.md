# ConcertTracker Backend

The backend provides the REST API for [ConcertTracker](../README.md). It uses Express and TypeScript and stores data in MariaDB.

## Features

- Retrieve and manage concerts, bands, venues, and companions.
- Create or update concerts together with their performances and associate companions with each concert.
- Store running order, headliner status, ratings, and setlists for individual performances.
- Serve concert details, summary lists, and dashboard statistics.
- Validate JSON requests against JSON schemas and document the API with Swagger UI.

## Run locally

You need MariaDB and the Node.js version pinned in the project's [.nvmrc](../.nvmrc). Create an empty database, set up a user with access to it, and import the [database schema](database/concert_tracker.sql). The following command assumes you are in the `backend` directory and uses `concert_tracker` as the database name and `concerttracker` as the username.

```bash
mariadb -h 127.0.0.1 -u concerttracker -p concert_tracker < database/concert_tracker.sql
```

Create a `.env` file in the `backend` directory with your database settings.

```dotenv
DB_HOST=127.0.0.1
DB_USER=concerttracker
DB_PASSWORD=your-local-password
DB_NAME=concert_tracker
CLIENT_ORIGIN=http://localhost:5173
```

`CLIENT_ORIGIN` is optional and controls the CORS header. It defaults to `*`.

```bash
npm ci
npm run bundle:openapi
npm run dev
```

The bundle command generates the OpenAPI bundle from the [OpenAPI specification](src/types/openapi.json). The server loads it at startup. The [REST API](http://localhost:4242/api) uses the `/api` prefix, and [Swagger UI](http://localhost:4242/docs) is available at `/docs`.

## Build the Docker image

Run the following command from the `backend` directory. Docker installs dependencies from `package-lock.json` and generates the OpenAPI bundle during the build.

```bash
docker build -t schisskiss/concerttracker_backend .
```
