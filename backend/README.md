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

`CLIENT_ORIGIN` must match the browser origin for authenticated writes. Only that origin receives CORS headers.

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
docker buildx build --platform linux/amd64,linux/arm64 -t schisskiss/concerttracker_backend:latest --push ./backend 
docker buildx build --platform linux/amd64,linux/arm64 -t schisskiss/concerttracker_frontend:latest --push ./frontend
```

## Login-Schema vorbereiten

Die SQL-Dateien unter [database/migrations](database/migrations) sind die
Schema-Grundlage für Punkt 5. Die API filtert private Fachdaten nach dem
angemeldeten Konto. Bei einem bestehenden Datenbestand erst die Zuordnung an
einem wiederhergestellten Test-Backup prüfen und dann Migration 002 bei
gestoppten Schreibzugriffen anwenden.

1. Vor dem Upgrade die API und andere Schreibzugriffe stoppen. Ein vollständiges
   Datenbank-Backup erstellen und die Wiederherstellung in einer separaten
   Datenbank prüfen. Bei einer neuen Datenbank zuerst `database/concert_tracker.sql`
   importieren. Migrationen mit einem Konto mit Schemaänderungsrechten ausführen.
2. Im MariaDB-Client zuerst `SOURCE database/migrations/001_accounts.sql` ausführen.
   Dadurch entstehen Konten und Sitzungen. Für bestehende Fachdaten muss
   anschließend der [Admin-Bootstrap](#erstes-admin-konto-anlegen) ein aktives Zielkonto bereitstellen.
3. Im MariaDB-Client auf derselben Verbindung vor der nächsten Migration
   `SET @concert_owner_login = 'mein-login';` ausführen. Den Login durch das
   ausdrücklich gewählte Zielkonto ersetzen. Bei einer Datenbank ohne private
   Fachdaten ist diese Einstellung optional. Danach
   `SOURCE database/migrations/002_concert_ownership.sql` ausführen.
   Den Client mit `--abort-source-on-error` starten und `--force` weglassen.
4. Zeilenzahlen und Verknüpfungen mit dem Backup vergleichen. Die fünf privaten
   Tabellen müssen vollständig dem Zielkonto zugeordnet sein. Die gemeinsamen
   Veranstaltungsorte behalten ihre IDs. Vor der gemeinsamen Nutzung bestehende
   Ortsnotizen und Bewertungen auf Inhalte prüfen, die privat bleiben sollen.
5. Scheitert die Vorprüfung, die gemeldete Ursache beheben und erst dann erneut
   starten. Scheitert eine Migration nach Beginn der Schemaänderung, die isolierte
   Datenbank aus dem Backup wiederherstellen und die Migrationen nach Behebung der
   Ursache erneut ausführen. MariaDB führt für Schemaänderungen implizite Commits
   aus. Eine gewöhnliche Transaktionsrücknahme stellt das alte Schema nicht her.

Sitzungszeitpunkte werden in UTC gespeichert. Die spätere Sitzungslogik muss
ihre Datenbankverbindung dafür auf UTC setzen.

## Erstes Admin-Konto anlegen

Nach Migration `001_accounts.sql` im Backend-Verzeichnis `npm ci` und
`npm run tsc` ausführen. Für den einmaligen Aufruf die vorhandene
Datenbankkonfiguration sowie diese Umgebungsvariablen bereitstellen:

- `BOOTSTRAP_ADMIN_LOGIN` enthält den gewünschten Login-Namen.
- `BOOTSTRAP_ADMIN_PASSWORD` enthält ein aus einem Passwortmanager generiertes
  Passwort mit mindestens 20 Zeichen. Das Deployment-Secret nur dem einmaligen
  Bootstrap-Prozess mitgeben und anschließend aus dessen Konfiguration entfernen.

Dann `npm run bootstrap:admin` ausführen. Im Backend-Container ist derselbe
Befehl mit dem kompilierten Code verfügbar. Der Bootstrap legt nur bei einer
leeren Kontotabelle ein Konto an. Parallele Aufrufe werden durch eine
Datenbanksperre koordiniert. Bei vorhandenen Konten bleiben die Zugangsdaten
erhalten. Für eine spätere Wiederherstellung ist ein eigener Ablauf vorgesehen.
Die Website führt beim ersten Login durch den Pflicht-Passwortwechsel.

Für Datenbanken mit der ursprünglichen Migration 001 vor dem Bootstrap
`SOURCE database/migrations/003_admin_password_change.sql` ausführen. Die
Migration kann vor Migration 002 angewendet werden und lässt vorhandene Accounts
unverändert. Neue Bootstrap-Konten erhalten `must_change_password = TRUE`. Die
spätere Login-Implementierung muss vor einer regulären Sitzung den Wechsel
erzwingen und das Merkmal erst nach erfolgreicher Änderung zurücksetzen.

### Erstes Admin-Konto mit Docker Compose

Die [Compose-Konfiguration](../configuration.yml) stellt dafür den einmaligen
Dienst `admin-bootstrap` bereit. Bei einem neuen MariaDB-Volume werden das
Basisschema und Migration 001 automatisch eingelesen. Bei einem bestehenden
Volume zuerst Migration 001 nach der Anleitung oben anwenden. Bei neuen Volumes wird auch die Konzertzuordnung automatisch vorbereitet.
Für bestehende Volumes bleibt Migration 002 ein separater Upgrade-Schritt.

1. `BOOTSTRAP_ADMIN_LOGIN` in der Compose-Umgebung setzen oder den Standardnamen
   `admin` verwenden. `BOOTSTRAP_ADMIN_PASSWORD` auf ein generiertes Passwort
   mit mindestens 20 Zeichen setzen. Compose reicht den Wert ausschließlich
   an den Setup-Dienst weiter.
2. Im Projektverzeichnis `docker compose -f configuration.yml run --rm --build admin-bootstrap`
   ausführen. Compose wartet auf MariaDB und entfernt den Setup-Container nach
   dem Aufruf.
3. Das Startpasswort bis zum ersten Login im Passwortmanager aufbewahren und
   aus der Compose-Umgebung entfernen. Beim regulären Compose-Start bleibt der
   Setup-Dienst deaktiviert.

### Zwei-Faktor-Anmeldung mit WebAuthn

Neue Compose-Datenbanken und das lokale Startskript installieren die
[WebAuthn-Migration](database/migrations/004_admin_webauthn.sql) und die
[Sitzungsrollen](database/migrations/005_session_role.sql) sowie die
[Bindung der Passkey-Einrichtung an die Sitzung](database/migrations/006_passkey_setup_session.sql)
automatisch. Auf einem vorhandenen Server-Volume nach den Kontomigrationen
001 und 003 auch 004 bis 007 anwenden. Migration 002 für die Konzertdaten ist dafür unabhängig.

`CLIENT_ORIGIN` muss exakt dem Browser-Ursprung entsprechen, einschließlich
eines abweichenden Ports. WebAuthn benötigt HTTPS oder `http://localhost`
für lokale Entwicklung und den SSH-Tunnel. Als WebAuthn-RP-ID dient der
Hostname dieses Ursprungs. Beim Wechsel der Domain ist eine erneute Einrichtung
über einen separaten Wiederherstellungsweg nötig.

Nach dem Pflichtwechsel kann ein Konto sich mit Passwort anmelden und unter
**User settings → Two-factor authentication** einen Passkey einrichten. Ein
eingerichteter Passkey ist bei weiteren Anmeldungen als zweiter Faktor
erforderlich. Die Einrichtung prüft das aktuelle Passwort und bindet die
Challenge für zwei Minuten an die bestehende Sitzung. `REQUIRE_ADMIN_MFA=true`
verlangt für Admins die Einrichtung bereits bei der Anmeldung. Für eine
spätere öffentliche Freigabe den Wert aktivieren und die MFA-Einrichtung
privat abschließen. [Wiederherstellungscodes und Notfallzugang](#passkey-wiederherstellen)
stehen für verlorene Passkeys bereit.

Die Passwortänderung unter **User settings** verlangt das aktuelle Passwort
und widerruft anschließend alle Sitzungen des Kontos.

### Konten verwalten

Neue lokale und Compose-Datenbanken installieren
[Migration 007](database/migrations/007_account_administration.sql) automatisch.
Bei bestehenden Server-Volumes die Migration nach 006 ausführen.

Im Admin-Kontomenü unter **User management** lässt sich ein Konto anlegen,
deaktivieren, reaktivieren oder in seiner Rolle ändern. Das Anlegen liefert
einen 60 Minuten gültigen Einrichtungslink. Für aktive Konten kann ein
30 Minuten gültiger Passwort-Reset-Link erstellt werden. Links nur privat
weitergeben und vor einem Reset die Identität des Empfängers prüfen. Ein neuer
Link ersetzt den vorherigen. Ein Passwort-Reset behält vorhandene Passkeys bei.

Alle Konten können eigene Konzerte, Bands und Begleitungen anlegen, bearbeiten
und exportieren. Die Konzert- und Backup-API filtert nach dem Konto in der
Sitzung. Veranstaltungsorte bleiben im gemeinsamen Katalog. Beim persönlichen
Import und Löschen bleiben bestehende Katalogeinträge erhalten. Nur Admins
können bestehende Orte bearbeiten oder löschen.

### Passkey wiederherstellen

Unter **User settings → Recovery codes** können angemeldete Konten mit
Passkey nach erneuter Passworteingabe zehn Einmalcodes erzeugen. Die Codes
werden nur bei der Ausgabe angezeigt. Sichere sie getrennt vom Passkey,
etwa in einem Passwortmanager. Ein neuer Satz ersetzt den alten.

Wenn der Passkey verloren ist, melde dich mit Benutzername und Passwort an
und wähle **Use a recovery code**. Ein gültiger Code startet eine begrenzte
Einrichtung für einen Ersatz-Passkey. Erst die erfolgreiche Registrierung
stellt eine Sitzung aus. Sie ersetzt den alten Passkey, widerruft andere
Sitzungen und macht die restlichen Codes ungültig. Erzeuge anschließend
einen neuen Satz. Wenn die Einrichtung abbricht, bleibt der alte Passkey
gültig. Der bereits verwendete Code bleibt verbraucht.

Für bestehende Datenbanken zuerst
[Migration 008](database/migrations/008_passkey_recovery.sql) einspielen.
Neue Compose-Datenbanken und das lokale Startskript wenden sie automatisch an.

#### Notfallzugang für den Serverbetreiber

Wenn für einen aktiven Admin weder Passkey noch Wiederherstellungscodes
verfügbar sind, kann der Betreiber mit Zugriff auf den Docker-Host das Konto
über den einmaligen CLI-Befehl wiederherstellen. Das Beispiel verwendet Bash
und den Server-Stack aus dieser Anleitung. Setze den tatsächlichen
Admin-Benutzernamen ein und gib bei der verdeckten Eingabe ein neues,
generiertes temporäres Passwort mit mindestens 20 Zeichen ein.

```bash
export RECOVERY_ADMIN_LOGIN=admin
read -r -s -p 'Temporäres Admin-Passwort: ' RECOVERY_ADMIN_PASSWORD
printf '\n'
export RECOVERY_ADMIN_PASSWORD
docker compose --env-file deploy/server/.env.server -f deploy/server/compose.yaml \
  exec -T -e RECOVERY_ADMIN_LOGIN -e RECOVERY_ADMIN_PASSWORD backend npm run recover:admin
unset RECOVERY_ADMIN_LOGIN RECOVERY_ADMIN_PASSWORD
```

Für Dockhand denselben Projektnamen wie beim Deployment mit `-p` übergeben.
Bei einer manuellen Backend-Installation `npm run recover:admin` im Backend
mit der Datenbankkonfiguration der Zielinstanz ausführen.

Der Befehl widerruft Sitzungen, Reset-Links und Codes des angegebenen Admins
und entfernt dessen alten Passkey. Danach im Browser mit dem temporären
Passwort anmelden. Das Konto muss bei der nächsten Anmeldung das Passwort
ändern und einen neuen Passkey registrieren. Die Konzertdaten bleiben dem
Konto zugeordnet. Diesen Ablauf bei privatem Zugriff abschließen.

### Schreibzugriffe und kritische Aktionen bestätigen

Die API liefert den zur Sitzung gehörenden `X-CSRF-Token` bei Anmeldung,
Passkey-Abschluss und `GET /api/auth/me`. API-Clients müssen ihn für
authentifizierte Schreibanfragen zurücksenden. Nach einer Sitzungsrotation
müssen Clients den neuen Wert verwenden. Die Vite-Oberfläche übernimmt das
automatisch. Schreibanfragen brauchen außerdem den konfigurierten
`CLIENT_ORIGIN`.

Das Löschen aller eigenen Konzertdaten und ein ersetzender Backup-Import
verlangen das aktuelle Passwort und bei eingerichtetem Passkey eine neue
WebAuthn-Prüfung. Die Bestätigung gilt für genau eine jeweilige Aktion und
höchstens fünf Minuten. Anhängende Importe brauchen den CSRF-Token.

Für bereits vorhandene Datenbanken
[Migration 009](database/migrations/009_sensitive_confirmation.sql)
vor dem Upgrade anwenden. Neue Compose-Datenbanken und das lokale Startskript
wenden sie automatisch an.

### Abgelaufene Anmeldedaten bereinigen

Das Backend entfernt direkt nach dem Start und danach stündlich widerrufene
oder abgelaufene Sitzungen sowie abgelaufene Einrichtungslinks, Reset-Links
und Passkey-Anfragen. Eine Sperre in MariaDB verhindert parallele Bereinigung
durch mehrere Backend-Instanzen. Der Job verarbeitet die Einträge in kleinen
Paketen und lässt gültige Einträge bestehen. Die API weist abgelaufene oder
widerrufene Einträge unabhängig von der Bereinigung sofort ab.

Für bestehende Datenbanken die
[Indizes aus Migration 010](database/migrations/010_auth_cleanup_indexes.sql)
anwenden. Neue Compose-Datenbanken und das lokale Startskript wenden die
Migration automatisch an.

### Reverse Proxy und Anmeldelimits

Das Backend begrenzt Versuche in MariaDB über alle Backend-Instanzen hinweg.
Die Zähler laufen in Minutenfenstern und werden vom Auth-Cleanup bereinigt.
Login, Passwortwechsel und erneute Passwortprüfungen teilen sich ein Limit
von 20 Versuchen pro IP und 10 pro Konto. Der Passkey-Abschluss und die
Passkey-Wiederherstellung teilen sich 30 Versuche pro IP und 5 pro Challenge.
Einrichtungs- und Reset-Links erlauben 20 Versuche pro IP und 5 pro Link.
IPv6-Adressen werden pro /64 zusammengefasst. Ein abgelehnter Versuch führt
zu `429` mit einem `Retry-After`-Header.

Für die Route **Browser → HTTPS-Reverse-Proxy → Frontend-Nginx → Express**
auf dem Docker-Host folgende Werte setzen:

- `CLIENT_ORIGIN` ist die vollständige Browser-Origin, etwa
  `https://konzerte.example.org`. Der Frontend-Build verwendet `/api`.
- `TRUSTED_EDGE_PROXY_CIDR` bezeichnet den unmittelbaren HTTPS-Proxy aus
  Sicht des Frontend-Containers. Verwende eine feste Einzeladresse mit
  `/32` für IPv4 oder `/128` für IPv6. Am öffentlichen Proxy
  `X-Forwarded-For` mit der Client-IP überschreiben und
  `X-Forwarded-Proto` mit dem tatsächlich verwendeten Schema setzen.
  Den ursprünglichen Host im `Host`-Header zum Frontend weitergeben.
- `TRUSTED_PROXY_ADDRESSES` bezeichnet die unmittelbaren Proxy-Adressen aus
  Sicht von Express. In diesem Aufbau ist das die feste interne IP des
  Frontend-Containers. Mehrere dedizierte Proxy-Adressen können durch Kommas
  getrennt werden. Express ignoriert Weiterleitungsheader standardmäßig.
  Gib hier ausschließlich Proxy-Adressen an, die der Betreiber kontrolliert.

Das Frontend gibt an Express jeweils genau eine Client-IP weiter. Es übernimmt
die weitergeleitete IP und das Schema ausschließlich vom konfigurierten
HTTPS-Proxy. Stelle sicher, dass der HTTPS-Proxy den Frontend-Container über
die angegebene Adresse erreicht und dass Express nur im privaten
Docker-Netz erreichbar ist. Prüfe beides über die reale Domain.

Bei einem bestehenden Volume vor dem Upgrade
[Migration 011](database/migrations/011_shared_auth_limits.sql) anwenden.
Neue Compose-Datenbanken und das lokale Startskript wenden sie automatisch an.

### Angemeldet bleiben

Mit „7 Tage angemeldet bleiben“ bleibt eine neue Sitzung sieben Tage
gültig, auch wenn der Browser geschlossen wird. Ohne Auswahl endet sie
nach 30 Minuten Inaktivität oder spätestens nach acht Stunden. Die Auswahl
gilt unabhängig davon, ob die Anmeldung einen Passkey oder TOTP erfordert.
Normale Nutzung verlängert die siebentägige Frist nicht. Auf gemeinsam genutzten Geräten
nach der Nutzung abmelden. Für das Löschen eigener Konzertdaten und einen
ersetzenden Import bleibt eine frische Bestätigung erforderlich.

### Authenticator-Codes und vertrauenswürdige Browser

Unter **User settings → Authenticator app** das aktuelle Passwort eingeben,
den QR-Code mit einer TOTP-App scannen und die Einrichtung mit einem
sechsstelligen Code bestätigen. Mit einem OATH-fähigen YubiKey lässt sich
derselbe QR-Code in Yubico Authenticator importieren. Ein Passkey kann als
weitere Anmeldemethode eingerichtet bleiben.

Nach der Passworteingabe verlangt die Anmeldung bei aktiviertem TOTP einen
Authenticator-Code oder einen bereits eingerichteten Passkey. Nach einem
erfolgreichen TOTP-Code kann **Trust this browser for 30 days** gesetzt werden.
Das betrifft nur diesen Browser und dieses Konto. Das Passwort bleibt
erforderlich. Die 30 Tage verlängern sich beim Anmelden nicht. Für kritische
Datenaktionen verlangt die App trotzdem eine frische MFA-Bestätigung.
**Revoke all trusted browsers** in den Benutzereinstellungen entzieht dieses
Vertrauen. Ein Passwortwechsel, Passwort-Reset oder eine Rollenänderung
widerruft die vertrauenswürdigen Browser ebenfalls.

Nach der Einrichtung Wiederherstellungscodes sichern. Wird ein
Wiederherstellungscode eingelöst und erfolgreich ein Ersatz-Passkey
registriert, werden die bisherigen zweiten Faktoren, Browser und Codes
widerrufen. Den Authenticator danach bei Bedarf erneut einrichten.

Der Server verschlüsselt TOTP-Geheimnisse mit `TOTP_ENCRYPTION_KEY`. Für
Compose oder Dockhand einmalig einen Schlüssel mit
`openssl rand -base64 32` erzeugen, als geschützte Umgebungsvariable
hinterlegen und separat vom Datenbank-Backup sichern. Alle Backend-Instanzen
derselben Installation brauchen denselben Wert. Bei Verlust des Schlüssels
müssen die betroffenen Authenticator-Einrichtungen wiederhergestellt werden.
Das lokale Startskript erstellt eine persistente Schlüsseldatei unter
`.local-dev/totp-key`. Auf bestehenden Datenbanken
[Migration 012](database/migrations/012_totp_and_trusted_devices.sql) vor dem
Upgrade anwenden.

### Profilnamen für Konzertbegleitungen

Bei einem bestehenden Volume vor dem Upgrade [Migration 013](database/migrations/013_user_profiles.sql) mit dem Datenbank-Administratorkonto auf die Anwendungsdatenbank anwenden. Die Migration ergänzt einen optionalen vollständigen Namen und eine standardmäßig deaktivierte Freigabe für Namensübereinstimmungen.

### Konzertprofil freigeben

Bei einem bestehenden Volume vor dem Upgrade [Migration 014](database/migrations/014_concert_sharing.sql) auf die Anwendungsdatenbank anwenden. Erst wenn ein Nutzer die Freigabe aktiviert, wird ein Link für eingeloggte Personen mit diesem Link erstellt.

### Betrieb, Backup und Wiederherstellung

Neue Server-Volumes richten dem in `MARIADB_USER` angegebenen Anwendungskonto
nur `SELECT`, `INSERT`, `UPDATE` und `DELETE` auf der Anwendungsdatenbank ein.
Der MariaDB-Initialisierer und spätere manuelle Migrationen verwenden ein
separates Administratorkonto. Bei Bestandsvolumes zuerst prüfen, dass das
Anwendungskonto ausschließlich diesem Stack dient. Danach im Wartungsfenster
auf dem Dienst `db` ausführen und einen Login samt Konzertänderung prüfen.

```bash
docker compose exec -T db sh /docker-entrypoint-initdb.d/099_limit_runtime.sh
```

Die Compose-Befehle in diesem Abschnitt im Kontext desselben Dockhand-Stacks
ausführen. Bei CLI-Nutzung dieselbe Compose-Datei, Env-Datei und denselben
Projektnamen verwenden. Der Backend-Container läuft als unprivilegierter
Benutzer. Image-Updates vor Veröffentlichung in einer Testinstallation
prüfen und den tatsächlich eingesetzten Image-Digest dokumentieren.

1. Einen regelmäßigen Vollbackup-Job auf dem Host einrichten. Zusätzlich vor
   jedem Upgrade ein Backup erstellen und Schreibzugriffe für die Migration
   stoppen. Im folgenden Beispiel verschlüsselt `age` den Dump direkt aus
   der Pipe. `AGE_RECIPIENT` ist der öffentliche Backup-Empfänger.
2. Die verschlüsselte Datei mit begrenzten Zugriffsrechten und einer
   getrennten Kopie aufbewahren. Den privaten Schlüssel sowie die zum
   Sicherungszeitpunkt gültige Einstellung `TOTP_ENCRYPTION_KEY` geschützt
   separat sichern und einen Wiederherstellungstermin einplanen.
3. Zuerst eine getrennte Testinstanz wiederherstellen und die Version der
   Sicherung verwenden. Nur die Datenbank starten. Danach Sitzungen,
   vertrauenswürdige Browser, aktive Challenges, Einmallinks, Recovery-Codes
   und offene TOTP-Einrichtungen per SQL ungültig machen. Nach dem Login
   neue Recovery-Codes erstellen. Anschließend Konten, Anzahl
   der Konzerte und ihre Verknüpfungen prüfen, bevor die API startet.
4. Eine teilweise ausgeführte Migration anhand der Schemaänderungen
   prüfen. Bei unklarem Zwischenstand die vollständige Sicherung in ein
   neues Volume restaurieren und die Migration im Wartungsfenster wiederholen.

```bash
set -o pipefail
umask 077
docker compose exec -T db sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" \
  mariadb-dump -u root --single-transaction "$MARIADB_DATABASE"' \
  | age -r "$AGE_RECIPIENT" -o concerttracker.sql.age
```

In der getrennten Wiederherstellungsinstanz mit frischer Datenbank:

```bash
set -o pipefail
age -d -i "$AGE_IDENTITY_FILE" concerttracker.sql.age \
  | docker compose exec -T db sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" \
      mariadb -u root "$MARIADB_DATABASE"'
docker compose exec -T db sh -c 'MYSQL_PWD="$MARIADB_ROOT_PASSWORD" \
  mariadb -u root "$MARIADB_DATABASE"' < backend/database/invalidate-restored-auth.sql
```

Nach dem Start prüfen, dass alte Cookies und Einmallinks abgelehnt werden.
Die Attribute der neuen Sitzungscookies und den Login mit MFA über die
tatsächliche HTTPS-Domain prüfen. Die serverseitige MariaDB-Sicherung erhält
Konten und MFA-Daten. Der persönliche Export über die UI sichert die
Konzertdaten des jeweiligen Kontos. Beim Import werden gemeinsame Orte anhand
von Name und Anschrift zugeordnet. Mehrdeutige Treffer brechen den Import ab.
Bestehende Katalogeinträge behalten ihre Metadaten.

Die Passwortwahl prüft Mindestlänge, maximale Bytegröße und eine kleine
lokale Sperrliste sehr häufiger Passwörter. Die Eingabe wird beim Hashen
unverändert verwendet. Über `PASSWORD_BLOCKLIST_SHA256` lassen sich SHA-256-Digests
bekannter kompromittierter Passwörter zusätzlich per Leerzeichen oder Komma
getrennt konfigurieren. Der Vergleich läuft lokal im Backend.

Sicherheitsereignisse erscheinen als JSON im Backend-Log. Der Eintrag enthält
Zeit, Ereignistyp und HTTP-Status. Zugriffe auf die Container-Logs beschränken,
Rotation konfigurieren und wiederholte fehlgeschlagene Anmeldungen,
Ratenlimits und 5xx-Antworten überwachen. Bei einem Vorfall den öffentlichen
Zugriff bei Bedarf pausieren, betroffene Konten sperren, Sitzungen und
Gerätevertrauen widerrufen, betroffene Geheimnisse rotieren und vor der
erneuten Freigabe den Login und die Datentrennung prüfen. Eine Rotation des
TOTP-Schlüssels erfordert die geplante Neueinrichtung der betroffenen
Authenticators.
