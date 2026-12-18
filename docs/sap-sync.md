# SAP-Sync

Nur für dafür freigegebene OData-v2-Systeme. Ein Administrator muss API-Zugriff, Entitäten und
Text-/Stundenarten-Mapping bestätigen. Keine Browser-Sitzung übernehmen. Keine Anmeldung über Pages.

Im **externen** `config.json` unter `sap`: HTTPS-Ursprung `origin`, `client` als dreistelliger Text,
`language`, relative Dienstpfade `employeeService` und `timesheetService` (jeweils mit führendem und
abschließendem Schrägstrich), `entityType`, `partTimeRole`, `kinds` (Code → Stundenart) und `enabled`.
Nur mit `enabled: true`, passendem `YATS_SAP_ORIGIN` und einem vom Arbeitgeber für diesen Dienst
bereitgestellten, kurzlebigen `YATS_SAP_ACCESS_TOKEN` im Serverprozess ist der Knopf verfügbar.
Keine Zugangsdaten in Dateien, Shell-Historie oder Logs ablegen. Nach Wechsel des Benutzers neu starten.
Ein reiner Browser-SSO-Zugang reicht nicht; das Ziel muss OAuth und CSRF für diese API unterstützen.

`node tools/sap.js sync --check` liest SAP zum Vergleich. `sync` aktualisiert auch die lokalen Projekte,
Kalender und Buchungen für Vorwoche bis Folgewoche. `transfer` prüft nur, `transfer --submit` schreibt
die vorgemerkten Änderungen nach erneuter Prüfung und gleicht die betroffenen Tage ab.
Der **SAP-Sync-Knopf führt alle Schritte einschließlich Anlegen, Ändern und Löschen aus**.
Bei unklarer Antwort zuerst den tatsächlichen Stand prüfen, nie blind erneut senden.
Die lokale Sendesperre in `%LOCALAPPDATA%\yats\sap-sent.json` nicht manuell zurücksetzen.
Der Verlauf neuer UI-Läufe liegt im externen `sap-log.json`, nicht im Browser.
