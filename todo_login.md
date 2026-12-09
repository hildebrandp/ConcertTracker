# ConcertTracker · Login und sicherer Internetbetrieb

Diese Checkliste konkretisiert [Punkt 5 „Zugriff absichern“](Todo.md#5-zugriff-absichern) für eine selbst gehostete, öffentlich erreichbare Installation. Die Freigabe erfolgt nach den Abnahmetests mit der tatsächlichen Produktionskonfiguration.

## 1. Berechtigungen und Datenmodell festlegen

- [ ] Private Konzertdaten pro Konto als Zielmodell bestätigen. Konzerte, Bands, Orte, Begleitungen, Auftritte, Setlists, Verknüpfungen und daraus berechnete Statistiken gehören jeweils einem Konto.
- [ ] Rollen `user` und `admin` definieren. Beide verwalten ihre eigenen Konzertdaten. Admins dürfen zusätzlich Konten anlegen, deaktivieren und Rollen verwalten. Die Admin-Rolle allein gewährt keinen Zugriff auf fremde Konzertdaten.
- [ ] Konten durch Admins anlegen lassen. Öffentliche Selbstregistrierung bleibt deaktiviert. Deaktivierte Konten und ihre Daten bleiben für eine spätere Reaktivierung erhalten. Eine endgültige Kontolöschung bei Bedarf eigens spezifizieren.
- [ ] Öffentliche API-Routen ausdrücklich festlegen. Dazu gehören die für die Anmeldung notwendigen Routen und gegebenenfalls ein minimaler Statusendpunkt. Alle übrigen Routen standardmäßig schützen.

## 2. MariaDB-Schema und Datenmigration

- [ ] Tabellen für Benutzer und serverseitige Sitzungen anlegen. Benutzer erhalten eine stabile ID, einen normalisierten und eindeutigen Login-Namen, Passwort-Hash, Rolle, Kontostatus und Zeitstempel. Ablauf und Widerruf von Sitzungen abbilden und indizieren.
- [ ] Alle Fachdaten einem Konto zuordnen. Indizes für kontobezogene Abfragen und Datenbank-Constraints gegen kontenübergreifende Verknüpfungen ergänzen. EventBands und EventParticipants einschließlich aller referenzierten Datensätze berücksichtigen.
- [ ] Versionierte Migrationen für leere und bestehende Datenbanken bereitstellen. Das vorhandene [Initialisierungsskript](backend/database/concert_tracker.sql) wird beim Containerstart nur für ein neues Datenverzeichnis eingelesen. Bestehende Volumes brauchen einen eigenen Upgrade-Schritt.
- [ ] Vor dem Upgrade ein Backup erstellen und Schreibzugriffe während der Umstellung stoppen. Das Zielkonto für vorhandene Fachdaten explizit festlegen. Anzahl und Verknüpfungen prüfen, bevor die neuen Constraints verbindlich werden.
- [ ] Migrationsfehler und Wiederanlauf testen. MariaDB-Schemaänderungen können implizit committen. Für unvollständige Migrationen einen überprüfbaren Wiederanlauf oder eine Wiederherstellung aus dem Backup bereitstellen. Die API erst nach validierter Migration freigeben.

## 3. Ersten Admin und Kontoverwaltung umsetzen

- [ ] Einen expliziten, einmaligen Bootstrap-Schritt bereitstellen. Ein initiales Admin-Passwort über eine Umgebungsvariable aus einem Deployment-Secret beziehen. Kein Standardpasswort und kein öffentlicher Setup-Endpunkt. Wiederholung, parallele Starts und Neustarts dürfen weder weitere Erstadmins erzeugen noch bestehende Zugangsdaten ersetzen.
- [ ] Bootstrap-Secret nach erfolgreicher Einrichtung aus der Laufzeitkonfiguration entfernen. Keine echten Zugangsdaten in Git, Beispielkonfigurationen, Container-Images, Shell-Historie oder Logs hinterlegen.
- [ ] Passwörter mit Argon2id und individuellem Salt hashen. Parameter anhand der OWASP-Empfehlungen und der Leistung des Zielservers wählen. Verbreitete und kompromittierte Passwörter ablehnen, lange Passphrasen und Passwortmanager unterstützen und Eingaben niemals still kürzen.
- [ ] Konten über kurzlebige, einmal verwendbare Einrichtungstokens aktivieren. Admins leiten den Link über einen geeigneten privaten Kanal weiter. Tokens gehasht speichern, Versuche begrenzen und Tokenwerte aus Logs und Referrern fernhalten.
- [ ] Passwortänderung mit aktueller Authentifizierung anbieten. Für vergessene Passwörter einen kontrollierten Admin-Reset nach Identitätsprüfung mit demselben Einmaltoken-Prinzip bereitstellen. Reset und Passwortänderung widerrufen bestehende Sitzungen.
- [ ] Den letzten aktiven Admin gegen Deaktivierung und Herabstufung schützen, auch bei parallelen Änderungen. Einen dokumentierten Wiederherstellungsweg für den Betreiber mit Zugriff auf den Host vorsehen und testen.
- [ ] Für die öffentliche Freigabe MFA für Admins verbindlich machen und für reguläre Konten anbieten. WebAuthn bevorzugen. Einrichtung, Faktorwechsel und Wiederherstellung absichern. Einmalcodes für die Wiederherstellung gehasht speichern. Der Passwort-Reset darf MFA nicht umgehen. Die Ersteinrichtung vor der öffentlichen Freigabe abschließen.

## 4. Anmeldung, Sitzungen und Browserschutz

- [ ] Login, Logout und eine Abfrage des aktuellen Kontos implementieren. Eingaben validieren. Unbekannte, deaktivierte und falsch authentifizierte Konten mit einer einheitlichen Fehlermeldung und vergleichbarem Prüfverhalten behandeln.
- [ ] Anmelde-, MFA-, Aktivierungs- und Resetversuche begrenzen. Limits nach Konto und vertrauenswürdig ermittelter IP kombinieren, bei mehreren Instanzen gemeinsam durchsetzen und dauerhafte Sperren durch absichtlich ausgelöste Fehlversuche vermeiden.
- [ ] Eine zufällige Sitzungs-ID nach erfolgreicher Anmeldung einschließlich MFA ausstellen. Sitzungsdaten in MariaDB und die ID im Browser ausschließlich als Cookie speichern. In Produktion `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` und einen Host-only-Cookie verwenden. Eine `__Host-`-Benennung bietet zusätzliche Browserprüfungen.
- [ ] Sitzungs-ID bei Anmeldung und erneuter Authentifizierung rotieren. Inaktivitätslimit und absolute Laufzeit serverseitig durchsetzen, abgelaufene Einträge bereinigen und Sitzung nach Logout widerrufen. Passwortänderung, Reset, Rollenwechsel und Deaktivierung müssen bestehende Sitzungen zuverlässig ungültig machen. Bei Fehlern im Sitzungsspeicher den Zugriff verweigern.
- [ ] CSRF-Token für zustandsändernde authentifizierte Anfragen serverseitig prüfen, einschließlich Logout. Die erwartete Origin bei Browser-Schreibanfragen prüfen und Login sowie Aktivierungs- und Reset-Formulare auch vor einer regulären Sitzung gegen CSRF schützen. GET-Anfragen ändern keine Fachdaten.
- [ ] Frontend und API unter derselben HTTPS-Origin betreiben. Axios standardmäßig auf den relativen Pfad `/api` setzen und die freizügige CORS-Vorgabe in [Express](backend/src/app.ts) entfernen. Eine gegebenenfalls nötige Dev-Ausnahme auf konkrete lokale Origins begrenzen.
- [ ] Login, Logout, Passwortänderung, MFA und Kontoverwaltung in Vue anbinden. Sitzung vor dem ersten Fachabruf prüfen, `401`, `403` und Verbindungsfehler sinnvoll behandeln und private Daten bei Logout, Konto- oder Sitzungswechsel aus dem Frontend entfernen. Private Antworten mit `Cache-Control: no-store` vor Browser- und Proxy-Caches schützen.

## 5. Fach-API und Löschfunktionen absichern

- [ ] Zentrale Middleware für gültige Sitzungen und explizite Admin-Berechtigungen einsetzen. Rollen und Kontostatus serverseitig prüfen. `401` für fehlende oder ungültige Sitzung, `403` für fehlende Funktionsberechtigung und eine einheitliche `404` für nicht zugängliche Datensätze verwenden.
- [ ] Jede SQL-Abfrage mit Fachdaten auf das aktuelle Konto beschränken, einschließlich Listen, Details, Änderungen, Löschungen, Joins, Statistiken und Summaries. Besitzer-ID aus der geprüften Sitzung ableiten. IDs, Rollen und Besitzerangaben aus Nutzereingaben dürfen keine Berechtigungen verleihen.
- [ ] Bei kombinierten Schreiboperationen alle referenzierten Datensätze im selben Kontokontext prüfen. Zusammengehörige Änderungen transaktional ausführen. Parametrisierte SQL-Abfragen und explizite Eingabeschemata verwenden.
- [ ] Den derzeit instanzweiten [`DELETE /api/admin/clearAll`](backend/src/routes/routes.ts) aus der Web-API entfernen und den Frontend-Aufruf ersetzen. Die neue Funktion löscht ausschließlich die eigenen Fachdaten samt Verknüpfungen in einer Transaktion. Bestätigung im UI und kürzlich erfolgte erneute Authentifizierung serverseitig voraussetzen. Konten und Sicherheitsprotokolle bleiben erhalten.
- [ ] Die Datentrennung als Vorgabe für spätere Exporte und Importe aus Punkt 4 festhalten. Exporte enthalten nur eigene Fachdaten. Importe dürfen keine fremden Datensätze, Besitzer-IDs, Rollen oder Sitzungseinstellungen übernehmen.
- [ ] OpenAPI mit Sitzungsanforderungen, Rollen und Fehlerantworten aktualisieren. Swagger UI in Produktion deaktivieren oder gezielt schützen.

## 6. Öffentliches Self-Hosting absichern

- [ ] Eine Produktionskonfiguration mit öffentlicher Domain, Reverse Proxy, gültigem TLS-Zertifikat und automatischer Erneuerung dokumentieren. HTTP auf HTTPS umleiten. HSTS aktivieren, sobald HTTPS zuverlässig funktioniert.
- [ ] Die aktuelle [Docker-Compose-Datei](frontend/docker-compose.yml) für Produktion absichern. Sie veröffentlicht derzeit MariaDB auf `3306`, Express auf `4242`, das Frontend auf `8080` und phpMyAdmin auf `8081`. Öffentlich erreichbar sind nur die benötigten Ports des Reverse Proxys. App und Datenbank laufen im privaten Container-Netz. phpMyAdmin bleibt deaktiviert oder ist ausschließlich privat erreichbar.
- [ ] Router-Portfreigaben und Firewall für IPv4 und IPv6 auf den vorgesehenen öffentlichen Zugriff begrenzen. Express `trust proxy` auf die tatsächliche Proxy-Kette beschränken. Weitergeleitete Client-IP und HTTPS-Informationen nur vom vertrauenswürdigen Proxy übernehmen. Die öffentliche Host-Angabe für Aktivierungs- und Reset-Links aus der festen Konfiguration beziehen.
- [ ] DB-Laufzeitkonto auf die benötigten Datenrechte beschränken und Schemaänderungen mit separaten Berechtigungen ausführen. Container mit minimalen Rechten betreiben, Produktions-Images nachvollziehbar versionieren und Host, Container und Abhängigkeiten regelmäßig aktualisieren.
- [ ] Sicherheitsheader konfigurieren, insbesondere eine zum Vue-Build passende Content Security Policy, `frame-ancestors`, `X-Content-Type-Options` und eine Referrer-Policy. Setlists und andere Benutzereingaben als Text rendern. Request-Größe begrenzen und interne Fehlerdetails aus öffentlichen Antworten fernhalten.
- [ ] Authentifizierungsfehler, Rollenänderungen, Resets und Löschvorgänge strukturiert protokollieren. Passwörter, Cookie-Werte, Tokens und private Fachdaten aus Logs ausschließen. Zugriff und Aufbewahrung begrenzen. Auffällige Anmeldefehler und Betriebsstörungen sichtbar machen.
- [ ] Regelmäßige, zugriffsgeschützte und verschlüsselte Backups mit separater Kopie einrichten. Eine Wiederherstellung testen, bei der alte Sitzungen und Einrichtungstokens nicht wieder gültig werden. Das Vorgehen bei Sicherheitsvorfällen dokumentieren, einschließlich Sperren, Sitzungswiderruf und Rotation betroffener Secrets.

## 7. Abnahme vor der Internetfreigabe

- [ ] CI-Integrationstests mit Express und MariaDB ausführen. Alle privaten Endpunkte fordern eine gültige Sitzung. Admin-Funktionen erfordern die Admin-Rolle und die vorgesehene MFA. Eine ausgefallene Sitzungsdatenbank gewährt keinen Zugriff.
- [ ] Zwei Konten mit getrennten Testdaten verwenden. Listen, direkte IDs, Details, Statistiken, Änderungen, Verknüpfungen und Löschvorgänge respektieren die Kontogrenzen. Das Löschen eigener Fachdaten lässt fremde Daten und das eigene Konto bestehen.
- [ ] Sitzungsrotation, Inaktivität, absolute Laufzeit, Logout, Passwort-Reset und Widerruf nach Rollenwechsel oder Deaktivierung prüfen. Fehlende oder ungültige CSRF-Nachweise und fremde Origins dürfen keine Änderungen auslösen.
- [ ] Erstinstallation und Upgrade mit einem bestehenden Datenbestand testen. Neustart verändert das Admin-Konto nicht. Parallele Änderungen können den letzten Admin nicht entfernen. Wiederherstellung erhält die Daten und Verknüpfungen.
- [ ] Login, Logout, MFA, Reset und erneute Authentifizierung im Browser über den tatsächlichen HTTPS-Proxy prüfen. Von einem externen Netz bestätigen, dass nur die vorgesehenen öffentlichen Ports erreichbar sind und Weiterleitungen, Cookie-Attribute und Zertifikatsprüfung funktionieren.
- [ ] Sicherheitsrelevante Befunde in den Freigabetests beheben und betroffene Prüfungen wiederholen. Einen Upgrade- und Wiederherstellungstest mit der freizugebenden Version dokumentieren.

## Referenzen

- [OWASP Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [Multifactor Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)
- [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) · [Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
