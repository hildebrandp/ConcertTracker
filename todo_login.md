# ConcertTracker · Login und sicherer Internetbetrieb

Diese Checkliste konkretisiert [Punkt 5 „Zugriff absichern“](Todo.md#5-zugriff-absichern) für eine selbst gehostete, öffentlich erreichbare Installation. Die Freigabe erfolgt nach den Abnahmetests mit der tatsächlichen Produktionskonfiguration.

## 1. Berechtigungen und Datenmodell festlegen

- [x] Private Konzertdaten pro Konto als Zielmodell festlegen. Konzerte, Bands, Begleitungen, Auftritte, Setlists und deren Verknüpfungen gehören jeweils einem Konto. Veranstaltungsorte sind ein gemeinsamer Katalog der Instanz. Statistiken werden aus den Daten dieses Kontos berechnet.
- [x] Rollen `user` und `admin` definieren. Beide verwalten ihre eigenen Konzertdaten. Admins dürfen zusätzlich Konten anlegen, deaktivieren und reaktivieren, Rollen verwalten und einen Passwort-Reset einleiten. Die Admin-Rolle allein gewährt keinen Zugriff auf fremde Konzertdaten.
- [x] Für den gemeinsamen Ortskatalog festlegen, dass angemeldete Konten Orte sehen, auswählen und beim Erfassen eines Konzerts neue Orte anlegen dürfen. Änderungen an bestehenden Orten und das Löschen sind Admins vorbehalten.
- [x] Konten durch Admins anlegen lassen. Öffentliche Selbstregistrierung bleibt deaktiviert. Deaktivierte Konten und ihre Daten bleiben für eine spätere Reaktivierung erhalten. Eine endgültige Kontolöschung bei Bedarf eigens spezifizieren.
- [x] Die öffentliche API auf die Einstiegsschritte für Anmeldung, MFA, Aktivierung und Passwort-Reset begrenzen. MFA-Abschluss, Aktivierung und Reset benötigen jeweils eine gültige kurzlebige Anmeldeanfrage beziehungsweise ein Einmaltoken. Alle übrigen API-Routen verlangen eine gültige Sitzung. Betriebsprüfungen bleiben intern.

Die vorhandenen Routen zum [Backup-Export und -Import](backend/src/routes/routes.ts) sind Teil dieser Zugriffskontrolle. Export, Import und das Löschen eigener Konzertdaten folgen derselben Kontogrenze wie die übrige Fach-API. Ein Backup enthält die für eigene Konzerte benötigten Ortsdaten. Der instanzweite Löschendpunkt entfällt bei der Absicherung der API.

## 2. MariaDB-Schema und Datenmigration

- [x] Tabellen für Benutzer und serverseitige Sitzungen anlegen. Benutzer erhalten eine stabile ID, einen normalisierten und eindeutigen Login-Namen, Passwort-Hash, Rolle, Kontostatus und Zeitstempel. Ablauf und Widerruf von Sitzungen abbilden und indizieren.
- [x] Private Fachdaten einem Konto zuordnen. Indizes für kontobezogene Abfragen und Datenbank-Constraints gegen kontenübergreifende Verknüpfungen ergänzen. EventBands und EventParticipants einschließlich aller privaten Referenzen berücksichtigen. Konzertreferenzen auf den gemeinsamen Ortskatalog über einen Fremdschlüssel ohne kaskadierendes Löschen absichern.
- [x] Versionierte Migrationen für leere und bestehende Datenbanken bereitstellen. Das vorhandene [Initialisierungsskript](backend/database/concert_tracker.sql) wird beim Containerstart nur für ein neues Datenverzeichnis eingelesen. Bestehende Volumes brauchen einen eigenen Upgrade-Schritt.
- [ ] Vor dem Upgrade ein Backup erstellen und Schreibzugriffe während der Umstellung stoppen. Das Zielkonto für vorhandene private Fachdaten explizit festlegen. Bestehende Veranstaltungsorte mit ihren IDs in den gemeinsamen Katalog übernehmen. Anzahl und Verknüpfungen prüfen, bevor die neuen Constraints verbindlich werden.
- [ ] Migrationsfehler und Wiederanlauf testen. MariaDB-Schemaänderungen können implizit committen. Für unvollständige Migrationen einen überprüfbaren Wiederanlauf oder eine Wiederherstellung aus dem Backup bereitstellen. Die API erst nach validierter Migration freigeben.

Die [Migrationsanleitung](backend/README.md#login-schema-vorbereiten) beschreibt die Reihenfolge und die Wiederherstellung. Die Migrationen wurden auf einer frischen und einer befüllten isolierten Datenbank geprüft. Das Upgrade der tatsächlichen Datenbank folgt zusammen mit dem Admin-Bootstrap und der kontobewussten API.

## 3. Ersten Admin und Kontoverwaltung umsetzen

- [x] Einen expliziten, einmaligen Bootstrap-Schritt bereitstellen. Ein initiales Admin-Passwort über eine Umgebungsvariable aus einem Deployment-Secret beziehen. Kein Standardpasswort und kein öffentlicher Setup-Endpunkt. Wiederholung, parallele Starts und Neustarts dürfen weder weitere Erstadmins erzeugen noch bestehende Zugangsdaten ersetzen.
- [x] Einen einmaligen [Compose-Setup-Dienst](backend/README.md#erstes-admin-konto-mit-docker-compose) bereitstellen. Login und Startpasswort kommen aus der Compose-Umgebung und werden nur an den Setup-Container übergeben.
- [ ] Bootstrap-Secret nach erfolgreicher Einrichtung aus der Laufzeitkonfiguration entfernen. Keine echten Zugangsdaten in Git, Beispielkonfigurationen, Container-Images, Shell-Historie oder Logs hinterlegen.
- [x] Das Bootstrap-Passwort mit Argon2id und individuellem Salt hashen. Der Bootstrap erwartet ein generiertes Passwort und kürzt die Eingabe nicht.
- [x] Bei Passwortwechsel, Aktivierung und Reset Mindestlänge, maximale Bytegröße und eine lokale Sperrliste sehr häufiger Passwörter prüfen. Passphrasen und Passwortmanager unterstützen und Eingaben unverändert hashen.
- [ ] Passwortregeln und die zusätzliche SHA-256-Sperrliste auf dem Zielserver konfigurieren und prüfen.
- [x] Konten über kurzlebige, einmal verwendbare Einrichtungstokens aktivieren. Admins leiten den Link über einen geeigneten privaten Kanal weiter. Tokens gehasht speichern, Versuche begrenzen und Tokenwerte aus Logs und Referrern fernhalten.
- [x] Neue Bootstrap-Konten mit einem Pflichtwechsel für das Startpasswort markieren.
- [x] Einen API-Endpunkt für den Wechsel des Startpassworts bereitstellen. Er prüft das bisherige Passwort, setzt das Pflichtwechsel-Merkmal zusammen mit dem neuen Hash zurück, widerruft bestehende Sitzungen und stellt selbst keine Sitzung aus.
- [ ] Bei Pflichtwechsel nach erfolgreicher Passwortprüfung nur einen kurzlebigen Zugriff auf den Passwortwechsel erlauben. Vor Abschluss des Wechsels jede reguläre Sitzung und alle Fach- und Admin-Routen verweigern. Das Merkmal erst mit der erfolgreichen Passwortänderung zurücksetzen und für die öffentliche Freigabe erst nach MFA-Einrichtung eine reguläre Admin-Sitzung ausstellen.
- [x] Passwortänderung mit gültiger Sitzung und Prüfung des aktuellen Passworts anbieten. Sitzungen nach erfolgreicher Änderung widerrufen.
- [x] Für vergessene Passwörter Admin-Reset über Einmallinks bereitstellen. Die UI erinnert vor dem Erstellen an die Identitätsprüfung. Ein erfolgreicher Reset widerruft Sitzungen und lässt Passkeys unverändert.
- [x] Den letzten aktiven Admin gegen Deaktivierung und Herabstufung schützen, auch bei parallelen Änderungen.
- [x] Einen dokumentierten Wiederherstellungsweg für aktive Admins mit Zugriff auf den Host vorsehen und testen. Er erzwingt anschließend einen Passwortwechsel und die Einrichtung eines neuen Passkeys.
- [x] Admin-WebAuthn im Backend umsetzen. Private Installationen erlauben die freiwillige Einrichtung. `REQUIRE_ADMIN_MFA=true` erzwingt sie für Admins. Nach Passwortprüfung und Pflichtwechsel eine kurzlebige Einmal-Challenge erstellen, Registrierung oder Anmeldung verifizieren und bei erforderlicher MFA eine Admin-Sitzung erst danach ausstellen.
- [x] Gehashte Einmalcodes für die Passkey-Wiederherstellung bereitstellen. Nach Passwort und gültigem Code den Ersatz-Passkey registrieren lassen, bevor eine reguläre Sitzung ausgestellt wird. Ein Passwort-Reset lässt MFA bestehen.
- [x] Im öffentlichen Compose-Stack `REQUIRE_ADMIN_MFA=true` setzen.
- [ ] Die MFA-Einrichtung auf dem Zielserver privat abschließen.

## 4. Anmeldung, Sitzungen und Browserschutz

- [x] Login, Logout und eine Abfrage des aktuellen Kontos als Backend-Endpunkte für reguläre Konten implementieren. Login verweigert eine reguläre Sitzung bei offenem Pflichtwechsel sowie bei aktiviertem oder vorgeschriebenem Admin-Passkey bis zur MFA-Prüfung. Eingaben validieren. Unbekannte, deaktivierte und falsch authentifizierte Konten mit einer einheitlichen Fehlermeldung und vergleichbarem Prüfverhalten behandeln.
- [x] Gemeinsame, zeitlich begrenzte Anmeldelimits in MariaDB verwenden. Login und Passwortprüfungen nach Konto und Client-IP begrenzen. MFA, Kontoeinrichtung und Reset zusätzlich pro Challenge beziehungsweise Link begrenzen. Gleichzeitige Argon2-Arbeit pro Backend begrenzen.
- [x] Eine zufällige Sitzungs-ID nach erfolgreicher Anmeldung einschließlich MFA ausstellen. Sitzungsdaten in MariaDB und die ID im Browser ausschließlich als Cookie speichern. In Produktion `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/` und einen Host-only-Cookie verwenden. Eine `__Host-`-Benennung bietet zusätzliche Browserprüfungen.
- [x] Für reguläre Konten zufällige Sitzungen mit 30 Minuten Inaktivitätslimit und acht Stunden maximaler Laufzeit oder optional sieben Tagen fester Laufzeit ausstellen. Sitzungs-IDs gehasht in MariaDB speichern, bei erneuter Anmeldung ersetzen und bei Logout widerrufen.
- [x] Sitzungs-ID bei erneuter Authentifizierung und nach erfolgreichem MFA-Schritt rotieren. Sitzungen bei Logout, Passwortänderung, Reset, Rollenwechsel und Deaktivierung widerrufen.
- [x] Widerrufene und abgelaufene Sitzungen sowie abgelaufene Einmallinks und Passkey-Anfragen beim Backend-Start und danach stündlich aus MariaDB bereinigen.
- [x] CSRF-Token für zustandsändernde authentifizierte Anfragen serverseitig prüfen, einschließlich Logout. Die erwartete Origin bei Browser-Schreibanfragen prüfen, auch bei Login, Aktivierung und Reset ohne reguläre Sitzung.
- [x] CORS in [Express](backend/src/app.ts) auf die konfigurierte Client-Origin beschränken. Der Compose-Build verwendet den relativen API-Pfad `/api`.
- [ ] Frontend und API unter derselben HTTPS-Origin auf dem Zielserver prüfen.
- [x] Login, Logout, den initialen Passwortwechsel und Admin-WebAuthn in Vue anbinden. Sitzung vor dem ersten Fachabruf prüfen und die Konzertübersicht nach dem Logout aus dem Frontend entfernen.
- [x] Benutzermenü mit Dark Mode, persönlichen Einstellungen, allgemeinen Einstellungen und Abmelden anbinden. Passwortänderung und freiwilliges Einrichten eines Passkeys in den persönlichen Einstellungen anbieten.
- [x] Admin-Kontoverwaltung in Vue anbinden und Einrichtung sowie Passwort-Reset über Einmallinks ermöglichen.
- [x] Fachrouten für angemeldete Nutzer freigeben. Die API beschränkt Konzertdaten, Statistiken und Backups auf das Konto aus der Sitzung. Veranstaltungsorte bleiben gemeinsam.

## 5. Fach-API und Löschfunktionen absichern

- [x] Zentrale Middleware für gültige Sitzungen und explizite Admin-Berechtigungen einsetzen. Rollen und Kontostatus serverseitig prüfen. `401` für fehlende oder ungültige Sitzung, `403` für fehlende Funktionsberechtigung und eine einheitliche `404` für nicht zugängliche Datensätze verwenden.
- [ ] Jede SQL-Abfrage mit privaten Fachdaten auf das aktuelle Konto beschränken, einschließlich Listen, Details, Änderungen, Löschungen, Joins, Statistiken und Summaries. Besitzer-ID aus der geprüften Sitzung ableiten. IDs, Rollen und Besitzerangaben aus Nutzereingaben dürfen keine Berechtigungen verleihen.
- [x] Den Ortskatalog für angemeldete Konten freigeben. Änderungen und Löschungen bestehender Orte serverseitig auf Admins beschränken. Referenzierte Orte vor dem Löschen schützen und bei einem Konflikt `409` liefern. Ortsdetails und ortsbezogene Statistiken dürfen nur Konzerte des aktuellen Kontos einbeziehen.
- [ ] Bei kombinierten Schreiboperationen private Referenzen im selben Kontokontext und Ortsreferenzen gegen den gemeinsamen Katalog prüfen. Zusammengehörige Änderungen transaktional ausführen. Parametrisierte SQL-Abfragen und explizite Eingabeschemata verwenden.
- [x] Das Löschen auf die Konzertdaten des angemeldeten Kontos begrenzen. Löschen und ersetzende Importe erfordern eine frische, aktionsgebundene Einmalbestätigung mit Passwort und gegebenenfalls Passkey. Beim Löschen bleiben Konten und gemeinsame Veranstaltungsorte erhalten.
- [x] Die Datentrennung als Vorgabe für spätere Exporte und Importe aus Punkt 4 festhalten. Exporte enthalten eigene Fachdaten und die dafür referenzierten Orte. Beim Import Ortsreferenzen anhand der Ortsdaten auf eindeutige Treffer im Katalog abbilden. Für fehlende Orte neue Einträge nach den Regeln des Katalogs anlegen und mehrdeutige Zuordnungen zur Klärung zurückweisen. Ein Import darf bestehende Orte weder überschreiben noch entfernen und keine fremden privaten Datensätze, Besitzer-IDs, Rollen oder Sitzungseinstellungen übernehmen.
- [x] Swagger UI in Produktion deaktivieren.
- [x] Sitzungsanforderungen, Rollen, TOTP-Endpunkte und Backup-Fehler in OpenAPI ergänzen.

## 6. Öffentliches Self-Hosting absichern

- [x] Einen [Produktions-Stack](deploy/server/compose.production.yaml) mit Caddy, automatischem HTTPS, HTTP-Weiterleitung und HSTS bereitstellen und dokumentieren.
- [x] Im Produktions-Stack nur die Caddy-Ports 80 und 443 veröffentlichen. Frontend, Express und MariaDB bleiben in privaten Docker-Netzen. Der Stack enthält keinen phpMyAdmin-Dienst.
- [x] Express und den Frontend-Proxy auf explizit vertrauenswürdige Proxy-Adressen beschränken. Aktivierungs- und Reset-Links aus der festen Client-Origin erzeugen.
- [ ] Proxy-Adressen auf dem Zielserver konfigurieren und die tatsächliche Weiterleitung über IPv4 und IPv6 prüfen. Router-Portfreigaben und Firewall auf den vorgesehenen öffentlichen Zugriff begrenzen.
- [x] Neue Server-Volumes mit einem auf DML beschränkten Laufzeitkonto provisionieren. Migrationen mit separaten Administrationsrechten ausführen. Das Backend ohne Root und ohne Linux-Capabilities betreiben.
- [ ] Datenbankrechte auf dem Bestandsvolume prüfen und einschränken. Auf dem Zielserver die eingesetzten Image-Digests dokumentieren und Host, Container und Abhängigkeiten regelmäßig aktualisieren.
- [x] Vue-kompatible Content Security Policy, HSTS, Frame-Schutz, `X-Content-Type-Options`, Referrer- und Berechtigungsregeln am Produktions-Proxy konfigurieren.
- [ ] Größenlimits, die Darstellung von Benutzereingaben und öffentliche Fehlerantworten für die Freigabe systematisch prüfen.
- [x] Anmeldeversuche, MFA, Rollen- und Statusänderungen, passwortbezogene Vorgänge und Löschung eigener Konzertdaten strukturiert protokollieren. Ereignislogs enthalten Zeit, Ereignistyp und Antwortstatus.
- [ ] Logzugriff, Aufbewahrung und Überwachung auf dem Zielserver konfigurieren.
- [x] Backup und Wiederherstellung dokumentieren, einschließlich Invalidierung alter Sitzungen, Gerätefreigaben, Recovery-Codes und Einmallinks. Die Maßnahmen bei Sicherheitsvorfällen dokumentieren.
- [ ] Verschlüsselte Backups mit separater Kopie auf dem Zielserver einrichten und aus einer tatsächlichen Sicherung wiederherstellen.

## 7. Abnahme vor der Internetfreigabe

- [x] MariaDB-Tests in CI für zwei Konten, gemeinsame Orte, fremde IDs und Referenzen, Backup-Import und -Export, Löschbestätigung, CSRF, TOTP, Browser-Vertrauen, Deaktivierung und ausgefallene Sitzungsdatenbank ergänzen.
- [x] Upgrade eines vorhandenen Konzertdatensatzes und Dump-Wiederherstellung mit Invalidierung alter Authentifizierungsdaten in CI prüfen.

- [ ] CI-Integrationstests mit Express und MariaDB ausführen. Alle privaten Endpunkte fordern eine gültige Sitzung. Admin-Funktionen erfordern die Admin-Rolle und die vorgesehene MFA. Eine ausgefallene Sitzungsdatenbank gewährt keinen Zugriff.
- [ ] Zwei Konten mit getrennten Testdaten verwenden. Listen, direkte IDs, Details, Statistiken, Änderungen, Verknüpfungen und Löschvorgänge respektieren die Kontogrenzen. Beide Konten können denselben Ort verwenden. Ortsdetails zeigen jedem Konto ausschließlich dessen eigene Konzerte. Normale Konten können vorhandene Orte weder ändern noch löschen, und Admins können referenzierte Orte nicht löschen. Import und Löschung eigener Fachdaten erhalten bestehende Katalogeinträge, fremde Daten und das eigene Konto.
- [ ] Sitzungsrotation, Inaktivität, absolute Laufzeit, Logout, Passwort-Reset und Widerruf nach Rollenwechsel oder Deaktivierung prüfen. Fehlende oder ungültige CSRF-Nachweise und fremde Origins dürfen keine Änderungen auslösen.
- [ ] Erstinstallation und Upgrade mit einem bestehenden Datenbestand testen. Neustart verändert das Admin-Konto nicht. Parallele Änderungen können den letzten Admin nicht entfernen. Wiederherstellung erhält die Daten und Verknüpfungen.
- [ ] Login, Logout, MFA, Reset und erneute Authentifizierung im Browser über den tatsächlichen HTTPS-Proxy prüfen. Von einem externen Netz bestätigen, dass nur die vorgesehenen öffentlichen Ports erreichbar sind und Weiterleitungen, Cookie-Attribute und Zertifikatsprüfung funktionieren.
- [ ] Sicherheitsrelevante Befunde in den Freigabetests beheben und betroffene Prüfungen wiederholen. Einen Upgrade- und Wiederherstellungstest mit der freizugebenden Version dokumentieren.

## Referenzen

- [OWASP Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) · [Password Storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [Multifactor Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Multifactor_Authentication_Cheat_Sheet.html)
- [OWASP Session Management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) · [Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) · [CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
