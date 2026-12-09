# ConcertTracker

ConcertTracker is a personal concert journal you can use in your browser. Log shows you attended and add upcoming dates. Each concert can include the venue, performing bands, people you went with, ticket costs, and ratings. Setlists are stored per performance.

The dashboard shows your most recent and upcoming concerts. Searchable lists help you find past entries, bands, performances, venues, and companions. The dashboard also tracks concert attendance, performances, and ticket spending for the current year and across all years.

## Back up and restore your data

In **Settings**, select **Export Database** to download a JSON backup of the instance. It includes concerts, bands, performances, venues, setlists, companions, and their relationships.

Select **Import Database**, choose the backup, and select how to restore it.

- **Append** keeps the current data and adds a copy of the backup with new IDs. Importing the same file again adds another copy.
- **Replace** replaces the current data with the backup and restores the original IDs.

Both modes preserve the relationships in the backup. The settings use the database connected to the backend for this instance.

## Project structure

| Component | Purpose |
| --- | --- |
| [Frontend](frontend/README.md) | Vue interface for adding, editing, and browsing entries |
| [Backend](backend/README.md) | Express REST API for storing data, handling queries, and calculating statistics |
| [MariaDB](backend/database/concert_tracker.sql) | Database schema for concerts, bands, venues, companions, and their relationships |

## Run locally

Local development and GitHub Actions use Node.js 22.24.0, pinned in [.nvmrc](.nvmrc). The local start script also needs MariaDB. On macOS, install it with `brew install mariadb`.

```bash
nvm install
nvm use
./start-local.sh
```

Open [ConcertTracker](http://localhost:5173) or [Swagger](http://localhost:4242/docs). Press Ctrl+C to stop the services. The script initializes a separate MariaDB instance on the first run and keeps its data in `.local-dev/mariadb`.

To start the services individually:

1. Set up MariaDB and start the API following the [backend instructions](backend/README.md).
2. Start the Vite development server following the [frontend instructions](frontend/README.md).
3. Open [ConcertTracker](http://localhost:5173). By default, the frontend connects to the API on port 4242. The [Swagger documentation](http://localhost:4242/docs) is available on the same port.

The [CI workflow](.github/workflows/ci.yml) installs dependencies from both lockfiles, builds both apps, and checks that the backend can read a test record from MariaDB.

## Docker Compose

[configuration.yml](configuration.yml) uses prebuilt frontend and backend images and also starts MariaDB and phpMyAdmin. The web interface is configured for port 1337, the backend for port 4242, and phpMyAdmin for port 8081.

To run Compose from the project root, change the SQL bind mount in that file to point to `./backend/database/concert_tracker.sql`. In a Compose `.env` file, set `MARIADB_DATABASE`, `MARIADB_USER`, `MARIADB_PASSWORD`, and `MARIADB_ROOT_PASSWORD`. Set `DB_HOST` to the service name `db` and use the same database name, user, and password for `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. Set `CLIENT_ORIGIN` to your frontend origin, for example `http://localhost:1337`.

```bash
docker compose -f configuration.yml up -d
```

MariaDB imports the schema when it initializes an empty database volume.

### Publish images to Docker Hub

Create the `concerttracker_backend` and `concerttracker_frontend` repositories on Docker Hub. The commands below use the `schisskiss` namespace from [configuration.yml](configuration.yml). If you publish under a different account, update the namespace in the image tags and in the Compose file.

Run the following from the project root to build and publish images for Linux on x86-64 and ARM64. The database and its volume are separate from these images. [Docker Hub publishing guide](https://docs.docker.com/docker-hub/repos/manage/hub-images/push/)

```bash
docker login

docker buildx build --platform linux/amd64,linux/arm64 -t schisskiss/concerttracker_backend:latest --push ./backend

docker buildx build --platform linux/amd64,linux/arm64 -t schisskiss/concerttracker_frontend:latest --push ./frontend
```

On an existing Compose installation, pull the updated images and restart the services. Compose reuses the existing database volume.

```bash
docker compose -f configuration.yml pull frontend backend
docker compose -f configuration.yml up -d
```

### Make an instance publicly accessible

Keep the instance private until login and server-side authorization from [TODO item 5](Todo.md#5-zugriff-absichern) are implemented. The current API allows unauthenticated callers to export, replace, and delete concert data.

For a public deployment, expose the frontend through an HTTPS reverse proxy. The frontend already proxies `/api` to the backend over the Compose network. Remove public port mappings for the backend, MariaDB, and phpMyAdmin. [Docker port publishing](https://docs.docker.com/engine/network/port-publishing/)
