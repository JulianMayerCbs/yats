# YATS – Yet Another Time Sheet

Lokaler Wochenkalender mit Projektbaum, Zwei-Wochen-FZA, Utilization, Analytics, Pre-Booked und optionalem SAP-Abgleich.
Node.js 24, keine Paketinstallation. Die öffentliche Demo läuft ausschließlich mit erfundenen Daten.
Die Beispiel-CSV-Dateien in `examples/data` zeigen den Zeitraum 14.09.–18.12.2026 mit
Kundenarbeit, Reisen, Vorausbuchungen, Mehrarbeit und Freizeitausgleich. Die letzte Woche
ist nur bis Mittwoch bebucht. Alle Buchungen sind lokal und enthalten keine SAP-Kennungen.

## Erster Start / SAP initialisieren

1. Unter Windows mit Node.js 24 `start.cmd` öffnen. Findet YATS noch keinen Datenordner,
   schlägt der Assistent den Ordner aus `yats.json` im passenden OneDrive vor, sonst
   `Zeiterfassung` im Benutzerverzeichnis. Einen privaten, leeren Ordner außerhalb des
   Checkouts auswählen oder den absoluten Pfad eingeben. Der letzte Unterordner darf
   fehlen. Einen vollständigen YATS-Ordner ohne neue SAP-Einstellungen verknüpfen.
   Bei einem fehlerhaften expliziten Pfad diesen zuerst korrigieren.
2. Unter **Verknüpfung** sind „Verknüpfung im Startmenü“ und „Verknüpfung auf dem Desktop“
   vorausgewählt. YATS legt danach den Eintrag „YATS“ mit derselben Logik wie
   `install-shortcut.ps1` an; ein Fehler dabei ist nur ein Hinweis. Die Taskleiste lässt sich
   unter Windows nicht automatisch anheften: Startmenü → YATS → Rechtsklick → An Taskleiste anheften.
3. Speichern legt fünf leere CSV-Dateien und `config.json` aus den Vorgaben von
   `config.example.json` nur im leeren Ordner an; SAP bleibt dabei aus, Systemwerte fragt
   die Einrichtung nicht ab. Die ignorierte `yats.local.json` enthält nur den Pfad, sofern
   nicht bereits vorgegeben. „YATS öffnen“ zeigt den Kalender. Solange **weder Buchungen noch Projekte**
   vorhanden sind, zeigt YATS nur **SAP initialisieren …**. Im Lesemodus ist die Aktion deaktiviert.
4. **SAP initialisieren …** wählen. Fehlen noch die SAP-Systemwerte, verlangt der Dialog die
   **SAP-Launchpad-Adresse**: im YATS-Edge am Launchpad anmelden und die Adresse aus der
   Adresszeile kopieren (nur `https`, mit `sap-client`, z. B.
   `https://<SAP-Host>/sap/bc/ui2/flp?sap-client=…&sap-language=DE`). Ist dort schon ein
   Launchpad-Tab offen, ist das Feld vorbelegt. Ursprung, Mandant und Sprache (Vorgabe aus
   `config.example.json`) speichert YATS beim Start des Laufs in die `config.json` des
   Datenordners und aktiviert SAP; die übrigen Werte bleiben die Vorgaben. Keine Zugangsdaten eingeben.
   Den vorgeschlagenen Datenordner prüfen und das
   Startdatum festlegen (Vorgabe: 1. Januar des aktuellen Jahres). „Zeitraum einlesen“
   liest ab diesem Tag bis einschließlich 31. Dezember des aktuellen Jahres, auch über
   mehrere Jahre. Die angezeigte Kalenderwoche spielt keine Rolle.
   Bei Bedarf im SAP-Launchpad anmelden. Anders als **SAP-Sync** liest der Lauf nur aus SAP
   und überträgt nichts. Sobald Buchungen oder Projekte vorliegen, erscheint nach dem Lauf
   ohne Neustart nur **SAP-Sync**. Das gilt auch beim Öffnen eines befüllten Ordners.

Zum Ordnerwechsel im Dialog einen neuen oder leeren Ordner angeben. Erst nach vollständigem
Einlesen übernimmt YATS die lokalen Einstellungen und Tabellen dorthin und aktualisiert
`yats.local.json`. Der alte Ordner bleibt erhalten. Ein per `YATS_DATA_DIR` erzwungener
Pfad ist fest; zum Wechsel die Variable ändern oder entfernen und YATS neu starten.

YATS liest Buchungen, Sollzeiten, Feiertage und Projekte monatsweise. Ziele aus dem aktuellen
oder folgenden Monat sind buchbar; frühere Ziele bleiben grau sichtbar. SAP entscheidet
endgültig. Offene Vormerkungen bleiben erhalten. Fehlende SAP-Gegenstücke vor dem nächsten
normalen Sync prüfen. „Nach diesem Monat abbrechen“ verwirft den gesamten Leselauf.
Bei Abbruch oder Lesefehlern ggf. erneut anmelden und „Zeitraum erneut einlesen“ wählen.
Erst nach dem letzten Monat speichert YATS die Tabellen; bei einem Schreibfehler versucht
es, schon ersetzte Dateien zurückzusetzen. Das schützt nicht vor einem Systemabsturz.

## Windows manuell einrichten

1. Stabilen Checkout verwenden. Im eigenen OneDrive einen **privaten, nicht freigegebenen** Ordner
   `Zeiterfassung` anlegen und im Explorer „Immer auf diesem Gerät behalten“ wählen.
2. `yats.json` enthält nur `cbs Group` und `Zeiterfassung`. Wer ein anderes Konto oder einen anderen Ordner
   verwendet, **muss den Pfad anpassen**. Vorrang hat `YATS_DATA_DIR` (absoluter Pfad), danach die ignorierte
   Datei `yats.local.json` im Checkout, z. B. `{"dataDir":"D:\\MeinOneDrive\\Zeiterfassung"}`.
   Sonst wird unter `HKCU\Software\Microsoft\OneDrive\Accounts\Business*` exakt ein Konto nach
   `DisplayName` gesucht und dessen `UserFolder` verwendet. `%OneDriveCommercial%` ist bei mehreren
   Konten nicht eindeutig. Bei einem Fehler gibt es keinen Ersatzordner im Repository.
3. Nur für **leere** Ordner `node tools\init-data.js` ausführen. Das erzeugt fünf leere Tabellen und
   `config.json` aus `config.example.json`. Für eine separate Testinstallation mit Fantasiedaten
   stattdessen `node tools\init-data.js --demo` verwenden. Bestehende Daten nicht initialisieren.
   Kontospezifische Einstellungen intern beziehen. `adminProject`, `travelKeywords` und `brands`
   (Suchtext und vier Hex-Farben) lokal pflegen, danach neu starten.
4. `start.cmd` öffnet Edge immer mit einem separaten lokalen YATS-Profil, auch schon für die Einrichtung; bei aktivem SAP zusätzlich das Launchpad zur eigenen Anmeldung.
   Alternativ `node server.js` und <http://localhost:4711/> öffnen. Verknüpfungen nachträglich mit
   `.\install-shortcut.ps1` (ohne Schalter Startmenü und Desktop, sonst `-StartMenu` bzw. `-Desktop`)
   anlegen und den Startmenü-Eintrag per Rechtsklick an die Taskleiste anheften.

## Arbeiten

Projekt auswählen, im Kalender einen Block ziehen und Rechnungstext eintragen. Lokale Einträge sind
editierbar. Der Kalender aktualisiert sich bei Fokus und regelmäßig im Leerlauf. Die Uhr zeigt den
Sync-Verlauf, der Ausknopf beendet den lokalen Server. **SAP ist standardmäßig aus.** Einrichtung und
Wirkung des Sync-Knopfs einschließlich Löschen: [SAP-Anleitung](docs/sap-sync.md).

`buchungen.csv`, `projekte.csv`, `kalender.csv`, `rollstunden.csv`, `budget.csv`, `config.json`
und der optionale Verlauf `sap-log.json` gehören ausschließlich in den externen Ordner. Für den
HR-Import die Quelldatei dort ablegen und `node tools\import-rollstunden.js export.csv` ausführen;
direkter liest der Knopf **Rollstunden-Sync** die genehmigten Rollstunden aus SuccessFactors ([Anleitung](docs/sap-sync.md#rollstunden-sync-successfactors)).
`node tools\import-sap-export.js` normalisiert dort `sap-export.csv` zu `sap-zeiten.csv`.
Keine automatischen Backups oder Git-Aktionen; bei Bedarf die OneDrive-Versionierung nutzen.

**Nur auf einem Gerät zurzeit schreiben.** OneDrive ist keine verteilte Datenbank. Vor dem Gerätewechsel
Synchronisation abwarten. YATS sperrt während der Änderung über `.yats.lock`, schreibt über eine temporäre
Datei im selben Ordner und ersetzt die Zieldatei atomar. Es gibt keine Transaktion über mehrere Dateien.
Bei fremder Sperre nur lesen, bei Konfliktkopien beide Stände prüfen, nie blind überschreiben. Nach einem
Absturz eine verwaiste Sperre erst manuell entfernen, wenn auf dem angegebenen Gerät kein Schreiber mehr
läuft und der Abgleich abgeschlossen ist. Bei HTTP 409 neu laden und die Änderung erneut prüfen.
Bei Dateisperren Excel schließen. Fehlende Dateien nicht durch leere Tabellen ersetzen.

## Entwickeln und veröffentlichen

- `node --test` und `node tools\check-ui.js` arbeiten mit fiktiven Daten ohne SAP.
- `node tools\build-pages.js` erzeugt `dist` aus der gemeinsamen UI, Kernlogik und Beispieldaten. Die
  Demo schreibt nur in den Arbeitsspeicher der jeweiligen Seite. Der Sync-Verlauf zeigt einen
  erfundenen Beispiellauf ohne SAP-Verbindung. Kein automatisches Veröffentlichen.
- `node tools\update-ui.js prepare name`, anschließend `check name` und bei gestoppter App
  `install name PRÜFSUMME` wechseln ausschließlich die geprüfte Oberfläche. Rückweg: `undo name`.
- Vor jedem Push die Remote-Referenzen einschließlich `origin/gh-pages` aktualisieren, dann
  `node tools\check-public.js --metadata PFAD` aufrufen (externe Textdatei mit PR-Titel und Beschreibung).
  Der lokale Check benötigt die echten, vollständigen Referenzdaten. Weitere Schreibweisen und Kürzel
  bei Bedarf unter `privateTerms` im externen `config.json` ergänzen. Er prüft Git-Historie, Referenzen,
  Index, Arbeitsdateien und Demo. Bei Treffern nicht pushen. Den Diff zusätzlich manuell prüfen:
  Mustererkennung erkennt nicht jeden Freitext oder unbekannte Geheimnisse.
  Den mitgelieferten Hook pro Push mit `git -c core.hooksPath=.githooks push origin HEAD` aktivieren,
  sofern keine anderen lokalen Hooks eingerichtet sind. Bestehende Hooks nicht umgehen.
