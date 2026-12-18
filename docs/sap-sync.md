# SAP-Sync

Gleicht YATS mit den eigenen Zeiteintr?gen in SAP ab (OData v2). Nur f?r das eigene SAP-Konto auf dem
eigenen Rechner verwenden.

## Anmeldung ?ber das eigene Edge-Profil

`start.cmd` öffnet YATS immer im separaten Edge-Profil unter `%LOCALAPPDATA%\yats\sap-edge`, nie im
normalen Edge-Profil. Schon die Einrichtung startet es mit dem Standard-DevTools-Port aus
`config.example.json` (`4712`, direkt neben YATS auf `4711`; nur `127.0.0.1`), derselbe Port, den die
Einrichtung in `config.json` schreibt. Ein bereits eingetragener Port bleibt gültig.
So läuft die Initialisierung vom Startscreen im selben Fenster ohne Neustart.
Bei aktivem SAP öffnet `start.cmd` zusätzlich nur das SAP-Launchpad. Tabs der letzten Sitzung (z. B.
SuccessFactors) verwirft YATS beim Start des YATS-Edge, auch die verschlüsselt gespeicherten
(`Sessions_Encrypted`); SuccessFactors öffnet erst der Rollstunden-Sync bei Bedarf. Läuft das YATS-Edge ohne den
konfigurierten Port (z. B. aus einer älteren Version), meldet YATS das: alle YATS-Edge-Fenster schließen,
YATS mit `start.cmd` erneut öffnen und es noch einmal versuchen. Antwortet auf dem Port ein anderer Prozess
als Edge, spricht YATS nicht mit ihm und meldet das: diesen Prozess beenden oder einen anderen
`edgeDebugPort` eintragen. Am Launchpad meldet man sich
selbst regul?r per SSO an. `tools/sap-edge.js` liest die Sitzung dieses Profils zur Laufzeit ?ber den
lokalen DevTools-Port aus und h?lt sie **nur im Speicher**. Sitzungswerte werden nie geloggt, ausgegeben
oder in Dateien, Tests oder den Datenordner geschrieben; `tools/check-public.js` blockiert sie zus?tzlich.
Fehlt die Sitzung, öffnet der Sync-Knopf das Launchpad und wartet auf die Anmeldung ([Anmeldung bei Bedarf](#anmeldung-bei-bedarf)).
`node tools/sap.js session [--wait SEK]` startet bzw. pr?ft die Sitzung von der Kommandozeile.
Der Ausknopf schlie?t bei aktivem SAP auch dieses Edge.

## Konfiguration

Im **externen** `config.json` unter `sap`. `origin`, `client` und `language` übernimmt der
Startscreen aus der eingegebenen SAP-Launchpad-Adresse (nur `https`, mit `sap-client`)
und setzt dabei `enabled` auf `true`. Die Dienstwerte ermittelt `tools/sap-discover.js` aus dem
angemeldeten Launchpad im YATS-Edge, ausschließlich mit lesenden `GET`s:

1. Launchpad-Startup (Target-Mappings) → SAPUI5-Apps und ihre `manifest.json` (`sap.app/dataSources`).
2. Zeiterfassungs-App = App, deren OData-Dienst (`$metadata`) die benötigten Entitätsmengen und
   Felder hat und deren JSON-Modell die Stundenarten (fakturiert, nicht fakturiert, Reise) beschreibt
   → `appHash`, `timesheetService`, `entityType`, `kinds`.
3. Mitarbeiter-Service = Dienst der App oder ihrer eigenen Bibliotheken mit `ConcurrentEmploymentSet`.
4. Teilzeit (Stundenart und Leistungsart) nur bei eindeutigem Treffer im App-Code, sonst `partTimeRole: null`.

Mehrdeutige Treffer zeigt der Startscreen als Auswahl; YATS rät nicht. Beispielwerte aus
`config.example.json` gelten nie als gültig. Geschrieben wird erst, wenn beide `$metadata` erreichbar
sind und passen. Fehler sind getrennt: „Nicht am SAP-Launchpad angemeldet“ (Umleitung zur Anmeldung,
HTTP 401) bzw. „… nicht gefunden oder keine Berechtigung (HTTP 403/404)“.
`setup-defaults.json` enthält nur die vorbelegten öffentlichen CBS-Einstiegsadressen (Launchpad und
SuccessFactors-Anmeldung), keine Dienstwerte.

| Schl?ssel | Bedeutung |
|---|---|
| `enabled` | `true` aktiviert die angezeigte SAP-Aktion |
| `origin` | HTTPS-Ursprung des SAP-Systems |
| `client`, `language` | Mandant (dreistellig, als Text) und Anmeldesprache |
| `timesheetService`, `employeeService` | relative Dienstpfade mit f?hrendem und abschlie?endem `/` |
| `entityType` | Entit?tstyp der Zeiteintr?ge |
| `appHash` | Launchpad-Ziel der Zeiterfassungs-App |
| `edgeDebugPort` | lokaler DevTools-Port des eigenen Edge-Profils (1024?65535) |
| `partTimeRole`, `kinds` | Teilzeit-Leistungsart und Code ? Stundenart |

Beispielwerte ohne echtes System: `config.example.json`. Nach ?nderungen am `config.json` YATS neu starten.

## Ablauf

Die Erstinitialisierung läuft nur auf dem Startscreen von `start.cmd`, direkt nach der Einrichtung
und nur solange weder Buchungen noch Projekte vorhanden sind (`/api/sap/initialize` lehnt sonst ab).
In der App gibt es danach nur **SAP-Sync**. Die Initialisierung liest ab dem gewählten Startdatum
(Standard: 1. Januar des aktuellen Jahres) bis zum
31. Dezember des aktuellen Jahres in einzelnen Monatsabschnitten, ohne Übertragung.
Der Fortschritt zählt gelesene Monate. Bis zum abschließenden Speichern liegen die
Ergebnisse nur im Arbeitsspeicher. Bei Abbruch, fehlender Anmeldung oder unvollständigem
SAP-Kalender bleibt der bisherige Stand erhalten. „Initialisierung erneut starten“ beginnt von vorn.
Die letzte Spalte `Buchbar` in `projekte.csv` zeigt, ob das Ziel im aktuellen oder folgenden
Monat vorkommt. Ältere Dateien ohne diese Spalte bleiben lesbar. Details zum
[ersten Start](../README.md#erster-start--sap-initialisieren).

Der SAP-Sync-Knopf liest Buchungen von Montag der oberen Kalenderwoche bis Sonntag der unteren.
Auch bei eingeklappter Vorwoche werden beide Wochen gelesen. Zum Nachziehen älterer Buchungen
im Kalender zum gewünschten Wochenpaar wechseln und dort den SAP-Sync starten.

### Anmeldung bei Bedarf

SAP-Sync und Rollstunden-Sync prüfen vor dem Start die Sitzung im YATS-Edge (nur `GET`). Fehlt sie, holt YATS
einen passenden Tab (Launchpad bzw. SuccessFactors oder die offene Anmeldeseite) nach vorne, sonst öffnet es
einen neuen Tab, und zeigt „Bitte im YATS-Edge … anmelden“. Danach prüft YATS alle 3 Sekunden, ob die
Sitzung da ist, und startet den Sync von selbst. Nach 5 Minuten oder mit **Abbrechen** (bzw. Esc) endet das
Warten ohne Sync; gesendet wird dann nichts. Während des Wartens bleiben die Sync-Knöpfe gesperrt.

`node tools/sap.js sync --check` liest SAP zum Vergleich. `sync` aktualisiert auch die lokalen Projekte,
Kalender und Buchungen f?r Vorwoche bis Folgewoche. `transfer` pr?ft nur, `transfer --submit` schreibt
die vorgemerkten ?nderungen nach erneuter Pr?fung und gleicht die betroffenen Tage ab.
Der **SAP-Sync-Knopf f?hrt alle Schritte einschlie?lich Anlegen, ?ndern und L?schen aus**.
Bei unklarer Antwort zuerst den tats?chlichen Stand pr?fen, nie blind erneut senden.
Die lokale Sendesperre in `%LOCALAPPDATA%\yats\sap-sent.json` nicht manuell zur?cksetzen.
Der Verlauf neuer UI-L?ufe liegt im externen `sap-log.json`, nicht im Browser.

## Rollstunden-Sync (SuccessFactors)

Optional liest der Knopf **⟳ Rollstunden-Sync** das Zeitkonto der genehmigten Rollstunden
(Wochenend- und Feiertagsarbeit, im HR-Tool als Urlaubsanspruch eingetragen) mit allen Kontobuchungen
und dem aktuellen Saldo direkt aus SAP SuccessFactors – dieselben Daten wie
„Time Information“ → Reiter **Time Accounts**. In SuccessFactors wird nichts geändert (nur `GET`).
Der Knopf ist unabhängig von SAP-Sync und Initialisierung und erscheint nur bei
`successFactors.enabled: true` im **externen** `config.json`. `origin` und `companyId` übernimmt der
Startscreen aus der optionalen **SuccessFactors-Adresse** (Anmeldeadresse der Firma, z. B.
`https://<host>/login?company=<id>`; nur `https`, ohne Zugangsdaten, `company` Pflicht) und setzt
`enabled` auf `true`; ohne Adresse bleibt der Rollstunden-Sync aus:

| Schlüssel | Bedeutung |
|---|---|
| `enabled` | `true` zeigt den Knopf |
| `origin` | HTTPS-Ursprung des SuccessFactors-Systems |
| `companyId` | Company ID der Anmeldung |
| `accountType` | Kontotyp des Rollstunden-Kontos, Code oder Name wie in „Time Accounts“ (z. B. `Rolling Days`) |
| `edgeDebugPort` | nur ohne `sap`-Abschnitt nötig; sonst gilt der Port aus `sap` (ein gemeinsames Edge-Profil) |

Die Anmeldung läuft wie beim SAP-Sync über das eigene Edge-Profil per SSO; Cookies und Sicherheits-Token
bleiben nur im Speicher. Fehlt die Sitzung, öffnet der Knopf die SuccessFactors-Seite im YATS-Edge (ein
vorhandener SuccessFactors-Tab wird nach vorne geholt) und startet nach der Anmeldung von selbst, siehe
[Anmeldung bei Bedarf](#anmeldung-bei-bedarf).

Der Abgleich prüft vor dem Schreiben die vollständige Anzahl, Datum und Beträge jeder Buchung, die Kette
Saldo vorher + Betrag = Saldo nachher und den letzten Saldo gegen den Kontostand. Erst dann ersetzt er
`rollstunden.csv` atomar: alle Zeilen aus SuccessFactors (mit `SaldoNach`) werden durch den aktuellen Stand
ersetzt, Altzeilen ohne `SaldoNach` (früheres Roll-Stunden-Tool) bleiben erhalten. Bei jedem Fehler bleibt
die Datei unverändert. Das Format entspricht dem Dateiimport `node tools\import-rollstunden.js export.csv`,
der als Rückfallweg bleibt. Damit lässt sich prüfen, ob der Antrag für gearbeitete Rollstunden genehmigt ist:
Kalender und Auswertung markieren „Roll +“ mit ✓, sobald die Buchung im Konto steht; die Erfolgsmeldung nennt
die Anzahl der Tage mit Rollstunden, die noch nicht genehmigt sind. Mit der FZA-Balance (Freizeitausgleich aus
den Buchungen) hat das Konto nichts zu tun. Kommandozeile: `node tools\sf-rollstunden.js --check` (nur lesen und prüfen) bzw.
`node tools\sf-rollstunden.js` (Abgleich).
