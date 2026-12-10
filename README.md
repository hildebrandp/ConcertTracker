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

## Auf einem Server hosten

Die aktuelle Version eignet sich für **privaten Zugriff per SSH-Tunnel**. Jedes angemeldete Konto verwaltet seine eigenen Konzertdaten, und alle Konten verwenden denselben Ortskatalog. Gib ConcertTracker erst öffentlich frei, wenn [die verbleibenden Sicherheitsmaßnahmen und Freigabetests](todo_login.md) umgesetzt sind.

### Server vorbereiten und starten

Checke das Repository auf einem Server mit Docker und Docker Compose aus. Das [Server-Beispiel](deploy/server/compose.yaml) baut Frontend und Backend aus diesem Checkout. MariaDB und Backend bleiben im Docker-Netz, das Frontend bindet standardmäßig an `127.0.0.1:1337`, und die Datenbank verwendet ein dauerhaftes Volume.

Führe die folgenden Befehle im Hauptverzeichnis des Repositorys aus:

```bash
umask 077
cp -n deploy/server/.env deploy/server/.env.server
chmod 600 deploy/server/.env.server
```

- Setze in `.env.server` zwei verschiedene generierte Passwörter für `MARIADB_PASSWORD` und `MARIADB_ROOT_PASSWORD`.
- Setze `BOOTSTRAP_ADMIN_PASSWORD` auf ein separates, generiertes Startpasswort mit mindestens 20 Zeichen. Der Benutzername ist standardmäßig `admin`. Compose liest beide Werte aus der Umgebung und reicht das Startpasswort nur an `admin-bootstrap` weiter. Die ausgefüllte `.env.server` ist von Git ausgeschlossen. [Vorlage für die Umgebungsvariablen](deploy/server/.env)

```bash
docker compose --env-file deploy/server/.env.server -f deploy/server/compose.yaml up -d --build
docker compose --env-file deploy/server/.env.server -f deploy/server/compose.yaml run --build --rm admin-bootstrap
```

Bei einer neuen Datenbank legt MariaDB das Basisschema und die Kontotabellen automatisch an. Bei einem vorhandenen Volume zuerst ein Backup erstellen und die [passende Kontomigration](backend/README.md#erstes-admin-konto-anlegen) anwenden. Der Setup-Dienst legt das Konto nur bei leerer Kontotabelle an und markiert es für einen Pflichtwechsel. Eine spätere Änderung der Umgebungsvariable setzt kein bestehendes Passwort zurück. Nach der Einrichtung den Startwert aus der Compose-Umgebung entfernen und bis zum ersten Login im Passwortmanager aufbewahren. Docker-Administratoren können die Umgebung eines laufenden Containers einsehen. Der Setup-Aufruf mit `--rm` entfernt den Container nach dem Anlegen.

Öffne den SSH-Tunnel von deinem Rechner aus und rufe anschließend [http://localhost:1337](http://localhost:1337) auf.

```bash
ssh -N -L 1337:127.0.0.1:1337 benutzer@dein-server
```

### Dasselbe Beispiel in Dockhand verwenden

Lege einen Git-Stack für den Docker-Server an. Wähle den Branch mit diesen Dateien, setze den Compose-Pfad auf `deploy/server/compose.yaml` und das Kontextverzeichnis auf `.`. Dadurch sind die Build-Kontexte und SQL-Dateien außerhalb von `deploy/server` verfügbar. Hinterlege die Werte aus der `.env`-Vorlage in den Stack-Variablen und die beiden Datenbankpasswörter als Dockhand-Secrets. Lass das Profil `setup` beim regulären Deploy deaktiviert. Wenn Dockhand und Docker auf unterschiedlichen Hosts laufen, müssen die SQL-Bind-Mounts auf dem Zielhost verfügbar sein. [Dockhand-Handbuch](https://dockhand.pro/manual/)

Für den einmaligen Admin-Setup-Aufruf verwende auf dem Docker-Host das Compose-Projekt des in Dockhand laufenden Stacks. Übernimm dessen tatsächlichen Projektnamen und Datenbankvariablen, damit der Setup-Container das vorhandene Datenbank-Volume erreicht. Übergebe `BOOTSTRAP_ADMIN_PASSWORD` für diesen Aufruf über die lokale `.env.server` oder die Shell-Umgebung.

```bash
docker compose -p DEIN_DOCKHAND_PROJEKT --env-file deploy/server/.env.server \
  -f deploy/server/compose.yaml run --build --rm --no-deps admin-bootstrap
```

Der Setup-Container verwendet das Netzwerk des laufenden Stacks. Melde dich anschließend mit `admin` und dem Startpasswort an und ändere das Passwort. Das Menü am Benutzernamen öffnet **User settings** für Passwortänderungen und optionalen Passkey. **General settings** enthält Datenbankexport, Import und Löschen. Unter **User management** können Admins Konten anlegen, Rollen ändern, Konten deaktivieren und Einmallinks zur Einrichtung oder zum Passwort-Reset erstellen. Für einen Passkey muss die Browser-Adresse mit `CLIENT_ORIGIN` übereinstimmen und HTTPS oder `http://localhost` verwenden.

Die [Proxy-Konfiguration für den späteren HTTPS-Betrieb](backend/README.md#reverse-proxy-und-anmeldelimits) beschreibt, welche Docker-Adressen und Weiterleitungsheader du dafür setzen musst.

### Produktions-Stack mit Domain und HTTPS

Der Produktions-Stack verwendet Caddy für TLS und veröffentlicht nur TCP 80
und 443. Caddy beschafft und erneuert das Zertifikat, sobald die Domain und
beide Ports erreichbar sind. Frontend, Express und MariaDB veröffentlichen
keine eigenen Ports. Swagger ist in Produktion deaktiviert.
[Compose-Stack](deploy/server/compose.production.yaml) · [Caddy HTTPS](https://caddyserver.com/docs/automatic-https)

1. Einen DNS-Eintrag für deine Domain auf den Server setzen. Einen AAAA-Eintrag
   nur dann setzen, wenn der IPv6-Zugriff ebenfalls eingerichtet ist. Firewall
   und gegebenenfalls Router für TCP 80 und 443 konfigurieren. Dockhand und
   andere Verwaltungsdienste über das private Netz oder VPN erreichbar halten.
   Falls 80 oder 443 bereits von einem anderen Proxy belegt sind, zuerst
   festlegen, welcher Dienst diese Ports übernehmen soll.
2. `deploy/server/.env.production.example` nach `deploy/server/.env.production`
   kopieren, die Dateirechte auf `600` setzen und die Werte ausfüllen.
   `CONCERTTRACKER_DOMAIN` ist der Hostname ohne Schema, etwa
   `konzerte.example.org`. Bei einem Upgrade die bisherigen
   Datenbankzugänge und den bestehenden Compose-Projektnamen beibehalten.
   Beim Wechsel vom privaten Compose-Stack dessen Container und Netzwerke zuerst
   mit `docker compose down` stoppen. Dabei die Volumes behalten.
3. In Dockhand für den Produktions-Stack `deploy/server/compose.production.yaml`
   und Kontext `.` wählen. Die Werte aus der Vorlage im Stack setzen und
   das Profil `setup` beim regulären Deploy deaktiviert lassen. Für einen
   CLI-Deploy aus dem Projektverzeichnis:

   ```bash
   docker compose --env-file deploy/server/.env.production \
     -f deploy/server/compose.production.yaml up -d --build
   ```

Der Stack nutzt feste interne Adressen für die zwei vertrauenswürdigen
Proxy-Hops. Falls die voreingestellten Subnetze mit bestehenden Docker- oder
VPN-Netzen kollidieren, die Subnetze, dynamischen Adressbereiche und festen
Adressen gemeinsam anpassen. Die festen Adressen liegen außerhalb der
dynamischen Bereiche. Die Variablen stehen in [compose.https.yaml](deploy/server/compose.https.yaml).
Die Volumes `caddy_data` und `caddy_config` bei Updates behalten.

Bei einer Neuinstallation den einmaligen Admin-Bootstrap aus der Anleitung
oben mit der Produktions-Compose-Datei und demselben Projektnamen ausführen.
Bei einem vorhandenen Volume fehlende
[Migrationen](backend/README.md#login-schema-vorbereiten) vor dem Upgrade
anwenden. Die Produktionsvorlage aktiviert verpflichtende Admin-MFA.
Für Authenticator-Codes den [TOTP-Schlüssel](backend/README.md#authenticator-codes-und-vertrauenswürdige-browser) im Stack setzen. Einrichtung und erste Prüfung des Admin-Kontos im privaten Wartungsfenster
abschließen. Danach das Startpasswort aus der Deployment-Konfiguration
entfernen.

Die Anleitung zu [Betrieb, Backup und Wiederherstellung](backend/README.md#betrieb-backup-und-wiederherstellung) beschreibt die Datenbankrechte und den Wiederherstellungstest.

#### Freigabe über die echte Domain prüfen

Den Test aus einem externen Netz ausführen, zum Beispiel über Mobilfunk.
Er prüft das öffentliche Zertifikat, die HTTPS-Weiterleitung, die
Sicherheitsheader, die Zugangssperren der API und das Fehlen von Swagger.

```bash
./deploy/server/check-https.sh konzerte.example.org
```

Anschließend in Dockhand oder mit `docker compose ps` prüfen, dass nur
Caddy Ports veröffentlicht. Die Firewall und Portfreigaben für IPv4 und
gegebenenfalls IPv6 prüfen. In einem Browser über die echte Domain Admin-Login
mit Passkey, Logout und einen Passwort-Reset für ein Testkonto durchspielen.
Mit zwei Testkonten bestätigen, dass jedes nur seine Konzerte sieht und
derselbe Veranstaltungsort verwendet werden kann. Beim Löschen oder
ersetzenden Import die erneute Bestätigung prüfen.

## Docker Compose mit vorgefertigten Images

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

Use the [production HTTPS stack](#produktions-stack-mit-domain-und-https) for the public deployment. The prebuilt-image configuration above publishes additional service ports and is intended for private use.
