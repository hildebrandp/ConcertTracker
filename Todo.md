# ConcertTracker TODO

## Fehler beheben

- [x] Zukünftige Konzerte aus der Ansicht „Concerts attended“ ausblenden.

## 1. Lokalen Start und Builds stabilisieren

- [x] Eine Node.js-Version für das Projekt festlegen und dokumentieren.
- [x] Die Backend-Lockdatei zur Versionierung hinterlegen, damit Installationen reproduzierbar bleiben.
- [x] In CI beide Builds und mindestens einen API-Aufruf mit MariaDB prüfen.

## 2. Ladefehler verständlich machen

- [x] In der Konzertübersicht zwischen einem unerreichbaren Backend und einer nicht verfügbaren Datenbank unterscheiden.
- [x] Nach einem Ladefehler eine Schaltfläche zum erneuten Laden anbieten.

## 3. Konzerte mobil schneller erfassen

- [ ] Datum, Ort und Bands im Formular in den Vordergrund stellen.
- [ ] Das Bandnamenfeld rot markieren, wenn der eingegebene Name keiner vorhandenen Band entspricht. Den Nutzer darauf hinweisen, dass er die Schreibweise prüfen oder die Band neu anlegen kann.
- [ ] Preis, Bewertung und Setlist später ergänzen können.
- [ ] Die mobile Setlist-Ansicht verbessern.
- [ ] Das Scrollen im Hintergrund verhindern, solange ein Dialog geöffnet ist.
- [ ] Prüfen, ob Tabellen auf großen Bildschirmen nebeneinander angezeigt werden können.

## 4. Daten sichern und wiederherstellen

- [x] In den Einstellungen lädt „Export Database“ ein vollständiges JSON-Backup mit Konzerten, Bands, Auftritten, Veranstaltungsorten, Setlists und Begleitungen herunter. Der Export umfasst derzeit die gesamte Instanz. Benutzerkonten und Zugriffsschutz folgen in Punkt 5.
- [x] „Import Database“ stellt Daten und Verknüpfungen aus dem JSON-Backup wieder her. Beim Import kann der vorhandene Datenbestand ersetzt oder um eine Kopie der Sicherung erweitert werden.

## 5. Zugriff absichern

Bei einer öffentlich erreichbaren Installation hat dieser Punkt Vorrang.

- [ ] Benutzerkonten anlegen können und die Anmeldung mit diesen Konten ermöglichen.
- [ ] Bei der Ersteinrichtung ein initiales Admin-Konto anlegen und dessen Passwort über eine Umgebungsvariable konfigurieren.
- [ ] Anmeldesitzungen per Cookie verwalten und serverseitig prüfen.
- [ ] Den Zugriff auf die API absichern, insbesondere das Löschen aller Daten.

## 6. Einstellungen erweitern

- [ ] Datenbankgröße und Softwareversion in den Einstellungen anzeigen.
- [ ] In den Einstellungen auf verfügbare Updates hinweisen.

## Später

- [ ] Konzerte aus Kalenderdateien im iCalendar-Format (`.ics`) importieren können.
- [ ] Eine eigene Statistikseite ergänzen.
- [ ] Einen Jahresrückblick mit den meistgesehenen Bands, häufigsten Veranstaltungsorten, Konzerten pro Monat und jährlichen Ticketausgaben ergänzen.
