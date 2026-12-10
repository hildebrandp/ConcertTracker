# ConcertTracker

ConcertTracker is a personal concert journal you can use in your browser. Log shows you attended and add upcoming dates. Each concert can include the venue, performing bands, people you went with, ticket costs, and ratings. Setlists are stored per performance.

The dashboard shows your most recent and upcoming concerts. Searchable lists help you find past entries, bands, performances, venues, and companions. The dashboard also tracks concert attendance, performances, and ticket spending for the current year and across all years.

Choose English or German from the account menu under **General settings → Language**. The language changes immediately and is saved in the current browser.

**General settings → System information** shows the installed frontend and backend versions and checks Docker Hub for newer stable version tags. Administrators also see the estimated size of the MariaDB tables and indexes. The check runs on the backend and requires access to the public Docker Hub tag API.

## Profile names and concert companions

Under **User settings → Profile**, you can save an optional full name. The username remains your sign-in name. If a companion in your own concert details matches your profile name, a label indicates the match. You can also allow other signed-in users to see a match beside companions they have recorded under that name. They see a name-match label when exactly one participating profile matches, with no account details or concert sharing.

Existing databases need [migration 013](backend/database/migrations/013_user_profiles.sql) before updating. Fresh Compose volumes and the local start script apply the migration automatically.

## Share your concert profile

Open **User settings → Share concerts**, enable sharing, and copy the profile link. Friends with an account on the same ConcertTracker instance can open the link after signing in. The profile shows your full name if set, otherwise your username, and the names, dates, times, venues and bands of your past and upcoming concerts. Personal notes, ticket prices, companions and setlists stay in your account.

Use **Disable sharing** to revoke the link. Turning sharing on again generates a new link. Existing databases need [migration 014](backend/database/migrations/014_concert_sharing.sql) before updating. Fresh Compose volumes and the local start script apply it automatically.

## Import concerts from a calendar

Open **General settings → Import calendar (.ics)**, choose an iCalendar file, and select the events to add. Check the dates and start times in the preview and match each location to an existing venue or create a new venue. Calendar descriptions can be included as notes. The file is read in the browser, and only the selected concerts and venue information are sent to the backend.

Calendar times specified with a local timezone keep their wall time. UTC times are shown in the browser's local timezone. All-day events need a start time before importing. Recurring and cancelled events are skipped.

## Look up live setlists

Choose **Search setlist.fm** beside a performance in the concert details. ConcertTracker searches with the band name and concert date and prioritizes matching venues and cities. Choose the correct show if several results are returned. The live song list includes a source link. Setlists you enter in ConcertTracker remain visible under each performance and are saved with your data. Live results stay in the search dialog and are fetched again when reopened.

### Configure the setlist.fm API key

Sign in to setlist.fm or create a free account, then fill out the application in your API settings. For a private ConcertTracker installation, describe how it looks up concert setlists and displays them live with a source link. [API key application](https://www.setlist.fm/settings/api) · [API documentation](https://api.setlist.fm/docs/1.0/index.html) · [Terms of use](https://www.setlist.fm/help/terms)

Add the key to the private environment file used by your existing Compose stack. Keep that file and the key out of Git.

```dotenv
SETLIST_FM_API_KEY=your_api_key
```

With [configuration.yml](configuration.yml), the environment file is usually `.env` in the project directory. Make sure the running frontend and backend images include the setlist.fm feature, then recreate the backend container so it receives the key.

```bash
docker compose -f configuration.yml up -d --no-deps --force-recreate backend
```

For a server stack started from the CLI, run `up -d --no-deps --force-recreate backend` with the same Compose files, `--env-file`, and project name options used to start the stack. For **Dockhand**, add `SETLIST_FM_API_KEY` to the existing stack's environment variables and redeploy it.

Open a concert and select **Search setlist.fm** beside one of its performances to verify the setup.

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

The local startup script seeds the development account `admin` / `admin` if its account table is empty. Existing accounts keep their credentials. Open the sign-in page and use the development credentials. Newly seeded accounts must change the password on first sign-in. Admins can optionally enroll a passkey. For Compose installations, use the [one-time admin bootstrap](backend/README.md#erstes-admin-konto-mit-docker-compose) with a generated password.

For an older local database with existing concerts, run `CONCERT_OWNER_LOGIN=admin ./start-local.sh` to keep those records with `admin`. Use a different active login only if that account should own the existing records. The script creates a local database backup before the migration. Each account then sees and manages its own concerts. Venue records are shared.

To start the services individually:

1. Set up MariaDB and start the API following the [backend instructions](backend/README.md).
2. Start the Vite development server following the [frontend instructions](frontend/README.md).
3. Open [ConcertTracker](http://localhost:5173). By default, the frontend connects to the API on port 4242. The [Swagger documentation](http://localhost:4242/docs) is available on the same port.

The [CI workflow](.github/workflows/ci.yml) installs dependencies from both lockfiles, builds both apps, and checks that the backend can read a test record from MariaDB.

## Security

See [Security](SECURITY.md) for how sign-in, password hashing, MFA, and browser sessions work.

## Host on a server

The current version is suitable for **private access through an SSH tunnel**. Each signed-in account manages its own concert data, and all accounts share the same venue catalog. Complete the [remaining security work and deployment checks](todo_login.md) before making ConcertTracker publicly accessible.

### Prepare and start the server

Check out the repository on a server with Docker and Docker Compose. The [example server stack](deploy/server/compose.yaml) builds the frontend and backend from this checkout. MariaDB and the backend stay on the Docker network, the frontend binds to `127.0.0.1:1337` by default, and the database uses a persistent volume.

Run these commands from the repository root.

```bash
umask 077
cp -n deploy/server/.env deploy/server/.env.server
chmod 600 deploy/server/.env.server
```

- In `.env.server`, set two different generated passwords for `MARIADB_PASSWORD` and `MARIADB_ROOT_PASSWORD`.
- Set `BOOTSTRAP_ADMIN_PASSWORD` to a separate generated initial password of at least 20 characters. The default username is `admin`. Compose reads both values from the environment and passes the initial password only to `admin-bootstrap`. The completed `.env.server` file is excluded from Git. [Environment variable template](deploy/server/.env)

```bash
docker compose --env-file deploy/server/.env.server -f deploy/server/compose.yaml up -d --build
docker compose --env-file deploy/server/.env.server -f deploy/server/compose.yaml run --build --rm admin-bootstrap
```

For a new database, MariaDB initializes the base schema and account tables automatically. For an existing volume, create a backup first and apply the [relevant account migration](backend/README.md#erstes-admin-konto-anlegen). The setup service creates an account only when the account table is empty and requires a password change at first sign-in. Changing the environment variable later has no effect on existing passwords. After setup, remove the initial password from the Compose environment and keep it in your password manager until first sign-in. Docker administrators can inspect the environment of a running container. The setup command uses `--rm` to remove the container after it runs.

Open the SSH tunnel from your computer, then visit [http://localhost:1337](http://localhost:1337). Replace `benutzer@dein-server` with your SSH username and server address.

```bash
ssh -N -L 1337:127.0.0.1:1337 benutzer@dein-server
```

### Use the same stack in Dockhand

Create a Git stack for the Docker server. Select the branch containing these files, set the Compose path to `deploy/server/compose.yaml`, and set the context directory to `.`. This makes the build contexts and SQL files outside `deploy/server` available. Enter the values from the `.env` template as stack variables and store the two database passwords as Dockhand secrets. Keep the `setup` profile disabled during normal deployments. If Dockhand and Docker run on different hosts, the SQL bind mounts must be available on the target host. [Dockhand manual](https://dockhand.pro/manual/)

Run the one-time admin setup on the Docker host with the same Compose project name and database settings as the Dockhand stack so the setup container can reach the existing database volume. Provide `BOOTSTRAP_ADMIN_PASSWORD` for this command through the local `.env.server` file or the shell environment. Replace `DEIN_DOCKHAND_PROJEKT` with the actual project name.

```bash
docker compose -p DEIN_DOCKHAND_PROJEKT --env-file deploy/server/.env.server \
  -f deploy/server/compose.yaml run --build --rm --no-deps admin-bootstrap
```

The setup container uses the running stack's network. Sign in with `admin` and the initial password, then change the password. Open the account menu and choose **User settings** to change your password or optionally set up a passkey. **General settings** contains the database export, import, and deletion options. Under **User management**, administrators can create accounts, change roles, disable accounts, and generate one-time setup or password reset links. Passkeys require the browser's origin to match `CLIENT_ORIGIN` and use HTTPS or `http://localhost`.

The [reverse proxy configuration for HTTPS](backend/README.md#reverse-proxy-und-anmeldelimits) explains which Docker addresses and forwarding headers to set.

### Production stack with a domain and HTTPS

The production stack sits behind an existing HTTPS reverse proxy, such as Caddy on OPNsense. Only the frontend publishes a host port, bound to the Docker host's designated LAN address. The Express API and MariaDB stay on the internal Docker network. [Production Compose stack](compose.production.yaml)

1. Point public DNS at the reverse proxy. Configure the proxy to serve HTTPS for your domain and forward requests to `http://<docker-host-lan-ip>:9123`. Restrict access to port 9123 on the Docker host to the proxy. Use the [Caddyfile](deploy/server/Caddyfile) as a reference for the security headers and the Swagger block.
2. Copy `deploy/server/.env.production.example` to `deploy/server/.env.production`, set its permissions to `600`, and fill in the values. Set `CONCERTTRACKER_DOMAIN` to your hostname without a scheme, `CONCERTTRACKER_BIND_IP` to the Docker host's LAN IPv4 address, and `CONCERTTRACKER_PROXY_IP` to the LAN IPv4 address the reverse proxy uses to reach the frontend. The default upstream port is `9123`. Keep your existing database credentials and Compose project name when upgrading.
3. In Dockhand, select `compose.production.yaml` from the repository root. Enter the template values in the stack and keep the `setup` profile disabled during normal deployments. When migrating from the bundled Caddy setup, stop the old Caddy container and retain its volumes. To deploy from the CLI, run this command from the project directory.

   ```bash
   docker compose --env-file deploy/server/.env.production \
     -f compose.production.yaml up -d --build
   ```

The backend trusts the frontend's fixed address on the internal Docker network. If that subnet overlaps an existing network, adjust the subnet, dynamic allocation range, and frontend address together. The stack uses prebuilt ConcertTracker images and builds its database image from the repository.

#### First-time setup in Dockhand

1. Deploy the Git stack with `compose.production.yaml` and builds enabled. Dockhand builds the MariaDB image from the repository. The image includes the schema, migrations, and database permission setup. MariaDB initializes these automatically on a fresh `db_data` volume.
2. Once the database is healthy and the backend is running, open the **backend container's console** in Dockhand. Run this command to create the first administrator. Enter a generated initial password of at least 20 characters when prompted.

   ```sh
   (
     set -e
     cd /app
     export BOOTSTRAP_ADMIN_LOGIN=admin
     printf 'Generated initial password (at least 20 characters): '
     read -rs BOOTSTRAP_ADMIN_PASSWORD
     printf '\n'
     export BOOTSTRAP_ADMIN_PASSWORD
     npm run bootstrap:admin
   )
   ```

3. Sign in as `admin` with that initial password during a private maintenance window. Change the password when prompted and complete the required MFA setup. To use authenticator codes, set the [TOTP encryption key](backend/README.md#authenticator-codes-und-vertrauenswürdige-browser) in the stack. If you supplied the initial password as a stack variable, remove that variable after setup.
4. Configure the OPNsense Caddy upstream to use `http://<docker-host-lan-ip>:9123`, or the port you set in `CONCERTTRACKER_PORT`. Verify HTTPS and sign-in on your domain before opening access to the internet.

For a CLI deployment, you can run the one-time setup service instead. Set `BOOTSTRAP_ADMIN_PASSWORD` in the private environment file for this command and use the same Compose project name as your deployment.

```bash
docker compose --env-file deploy/server/.env.production \
  -f compose.production.yaml run --rm admin-bootstrap
```

#### Redeploy or move an existing installation

Keep the same Compose project name and `db_data` volume for a restart or redeploy. Accounts and concerts remain in MariaDB, so the admin bootstrap is only needed for a fresh installation. When moving the app and its data to another host, restore the database backup and retain the same `TOTP_ENCRYPTION_KEY`. If using an existing volume, apply any missing [migrations](backend/README.md#login-schema-vorbereiten) before upgrading. An already initialized but empty volume requires a separate schema import.

The [operations, backup, and recovery guide](backend/README.md#betrieb-backup-und-wiederherstellung) covers database permissions and recovery testing.

#### Verify the deployment on your domain

Run the check from an external network, such as a mobile connection. It checks the public certificate, the HTTPS redirect, security headers, API access controls, and whether Swagger is disabled.

```bash
./deploy/server/check-https.sh konzerte.example.org
```

Then use Dockhand or `docker compose ps` to confirm that only the frontend publishes a port on the Docker host. Check the firewall and port forwarding for IPv4 and, if applicable, IPv6. In a browser on the actual domain, test admin sign-in with a passkey, sign-out, and a password reset for a test account. Use two test accounts to verify that each sees only its own concerts and that both can use the same venue. Verify that deleting data or replacing it with an import requires fresh confirmation.

## Docker Compose with prebuilt images

[configuration.yml](configuration.yml) uses prebuilt frontend and backend images and also starts MariaDB and phpMyAdmin. The web interface is configured for port 1337, the backend for port 4242, and phpMyAdmin for port 8081.

In a Compose `.env` file, set `MARIADB_DATABASE`, `MARIADB_USER`, `MARIADB_PASSWORD`, and `MARIADB_ROOT_PASSWORD`. Set `DB_HOST` to the service name `db` and use the same database name, user, and password for `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. Set `CLIENT_ORIGIN` to your frontend origin, for example `http://localhost:1337`.

```bash
docker compose -f configuration.yml up -d
```

MariaDB imports the schema when it initializes an empty database volume.

### Publish images to Docker Hub

Create the `concerttracker_backend` and `concerttracker_frontend` repositories on Docker Hub. The commands below use the `schisskiss` namespace from [configuration.yml](configuration.yml). If you publish under a different account, update the namespace in the image tags and in the Compose file.

Run the following from the project root to build and publish images for Linux on x86-64 and ARM64. The database and its volume are separate from these images. [Docker Hub publishing guide](https://docs.docker.com/docker-hub/repos/manage/hub-images/push/)

```bash
docker login

backend_version=$(node -p "require('./backend/package.json').version")
frontend_version=$(node -p "require('./frontend/package.json').version")

docker buildx build --platform linux/amd64,linux/arm64 \
  -t schisskiss/concerttracker_backend:latest \
  -t "schisskiss/concerttracker_backend:$backend_version" --push ./backend

docker buildx build --platform linux/amd64,linux/arm64 \
  -t schisskiss/concerttracker_frontend:latest \
  -t "schisskiss/concerttracker_frontend:$frontend_version" --push ./frontend
```

Bump the corresponding package version for each new release. The version tags let installations detect updates, while Compose continues to pull `latest` by default.

On an existing Compose installation, pull the updated images and restart the services. Compose reuses the existing database volume.

```bash
docker compose -f configuration.yml pull frontend backend
docker compose -f configuration.yml up -d
```

### Make an instance publicly accessible

Keep the instance private until [TODO item 5](Todo.md#5-zugriff-absichern) is complete. The public deployment checks and remaining security tasks still need to be completed.

Use the [production HTTPS stack](#production-stack-with-a-domain-and-https) for the public deployment. The prebuilt-image configuration above publishes additional service ports and is intended for private use.
