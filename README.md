# YATS – Yet Another Time Sheet

Lokaler Wochenkalender mit Projektbaum, Zwei-Wochen-FZA, Utilization, Analytics, Pre-Booked und optionalem SAP-Abgleich.
Node.js 24, keine Paketinstallation. Die öffentliche Demo läuft ausschließlich mit erfundenen Daten.
Die Beispiel-CSV-Dateien in `examples/data` zeigen den Zeitraum 14.09.–18.12.2026 mit
Kundenarbeit, Reisen, Vorausbuchungen, Mehrarbeit und Freizeitausgleich. Die letzte Woche
ist nur bis Mittwoch bebucht. Alle Buchungen sind lokal und enthalten keine SAP-Kennungen.

## Erster Start / SAP initialisieren

Der Startscreen von `start.cmd` erfasst alles in einem Durchgang; in der App selbst gibt es
danach weder Initialisierung noch Ordnerwechsel, nur noch **SAP-Sync** für das sichtbare Zwei-Wochen-Fenster.

1. Unter Windows mit Node.js 24 `start.cmd` öffnen. Findet YATS noch keinen Datenordner,
   schlägt der Startscreen den Ordner aus `yats.json` im passenden OneDrive vor, sonst
   `Zeiterfassung` im Benutzerverzeichnis. Einen privaten, leeren Ordner außerhalb des
   Checkouts auswählen oder den absoluten Pfad eingeben. Der letzte Unterordner darf
   fehlen. Einen vollständigen YATS-Ordner nur verknüpfen (ohne Launchpad-Adresse).
   Bei einem fehlerhaften expliziten Pfad diesen zuerst korrigieren.
2. **SAP-Launchpad-Adresse** (optional): Vorbelegt ist die Launchpad-Adresse von CBS; Kollegen
   anderer Firmen ersetzen sie durch ihre eigene. **In neuem Tab öffnen** öffnet die Adresse aus dem
   Feld (nur nach bestandener Prüfung) als neuen Tab im YATS-Edge; dort anmelden, denn YATS liest die
   Sitzung später genau dort. Ist im YATS-Edge ein Launchpad-Tab offen, übernimmt YATS dessen Adresse; sonst die Adresse aus der Adresszeile kopieren
   (nur `https`, mit `sap-client`, z. B. `https://<SAP-Host>/sap/bc/ui2/flp?sap-client=…&sap-language=DE`).
   Keine Zugangsdaten eingeben. Mit Adresse erscheint das **Startdatum** (Vorgabe: 1. Januar des
   aktuellen Jahres); gelesen wird ab diesem Tag bis einschließlich 31. Dezember des aktuellen Jahres.
   Alle übrigen SAP-Werte (Dienste, Zeiterfassungs-App, Stundenarten, Teilzeit) ermittelt YATS selbst
   aus dem angemeldeten Launchpad, nur lesend; passen mehrere Einträge, wählt man aus einer kurzen Liste.
3. **SuccessFactors-Adresse** (optional, für den Rollstunden-Sync): die SuccessFactors-Anmeldeadresse
   der Firma, z. B. `https://<host>/login?company=<id>` (nur `https`, mit `company`, ohne Zugangsdaten).
   Vorbelegt ist die CBS-Adresse; Kollegen anderer Firmen ersetzen sie. **In neuem Tab öffnen** öffnet
   sie ebenfalls im YATS-Edge zum Anmelden. Ist im YATS-Edge eine
   SuccessFactors-Seite mit `company=…` offen, übernimmt YATS deren Adresse. Leer bleibt der Rollstunden-Sync aus.
   Erst wenn beide Anmeldungen erledigt sind, **Einrichten und initialisieren** klicken.
4. Unter **Verknüpfung** sind „Verknüpfung im Startmenü“ und „Verknüpfung auf dem Desktop“
   vorausgewählt. YATS legt am Ende den Eintrag „YATS“ mit derselben Logik wie
   `install-shortcut.ps1` an; ein Fehler dabei ist nur ein Hinweis. Die Taskleiste lässt sich
   unter Windows nicht automatisch anheften: Startmenü → YATS → Rechtsklick → An Taskleiste anheften.
5. **Einrichten** prüft mit Launchpad-Adresse zuerst die SAP-Werte: Erst wenn die `$metadata` des
   Zeiterfassungs- und des Mitarbeiter-Service erreichbar sind und die benötigten Entitäten und Felder
   enthalten, legt YATS fünf leere CSV-Dateien und `config.json` aus den Vorgaben von
   `config.example.json` nur im leeren Ordner an. Ursprung, Mandant und Sprache (Vorgabe aus
   `config.example.json`) kommen aus der Launchpad-Adresse, die übrigen Werte aus der Ermittlung;
   SAP ist damit aktiv. „Nicht am SAP-Launchpad angemeldet“ und „… nicht gefunden oder keine
   Berechtigung“ sind getrennte Meldungen. Die ignorierte
   `yats.local.json` enthält nur den Pfad, sofern nicht bereits vorgegeben. Mit Adresse startet
   direkt danach die Initialisierung mit Fortschrittsanzeige: sie liest Buchungen, Sollzeiten,
   Feiertage und Projekte monatsweise, überträgt nichts an SAP und speichert erst nach dem letzten
   Monat. Danach folgen die Verknüpfungen und „YATS öffnen“. Ohne Adresse richtet YATS ohne SAP ein.

Schlägt die Initialisierung fehl (z. B. ohne SAP-Anmeldung) oder wird sie abgebrochen, zeigt der
Startscreen die Meldung; es bleiben keine Teildaten. Ordner und `config.json` bestehen schon,
„Initialisierung erneut starten“ wiederholt nur den Leselauf, nachdem YATS die SAP-Werte erneut
geprüft hat; fehlende oder noch fiktive Werte aus `config.example.json` ermittelt und schreibt es
vorher nach. Wird YATS vorher geschlossen, zeigt
`start.cmd` den Startscreen mit festem Ordner und fester Adresse erneut, solange SAP eingerichtet,
aber noch keine Buchungen und Projekte vorhanden sind. Nach erfolgreicher Initialisierung läuft
sie nie wieder. Ein per `YATS_DATA_DIR` erzwungener Pfad ist fest; für einen anderen Ordner die
Variable bzw. `yats.local.json` ändern und YATS neu starten.

Ziele aus dem aktuellen oder folgenden Monat sind buchbar; frühere Ziele bleiben grau sichtbar.
SAP entscheidet endgültig. Offene Vormerkungen bleiben erhalten. Fehlende SAP-Gegenstücke vor
dem nächsten normalen Sync prüfen. „Nach diesem Monat abbrechen“ verwirft den gesamten Leselauf.
Bei einem Schreibfehler versucht YATS, schon ersetzte Dateien zurückzusetzen. Das schützt nicht
vor einem Systemabsturz.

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
   Kontospezifische Einstellungen intern beziehen. `adminProject`, `travelKeywords` und optional `brands`
   (Suchtext und vier Hex-Farben, siehe [Kundenfarben](#kundenfarben)) lokal pflegen, danach neu starten.
4. `start.cmd` öffnet Edge immer mit einem separaten lokalen YATS-Profil, auch schon für die Einrichtung; bei aktivem SAP zusätzlich das Launchpad zur eigenen Anmeldung.
   Alternativ `node server.js` und <http://localhost:4711/> öffnen. Verknüpfungen nachträglich mit
   `.\install-shortcut.ps1` (ohne Schalter Startmenü und Desktop, sonst `-StartMenu` bzw. `-Desktop`)
   anlegen und den Startmenü-Eintrag per Rechtsklick an die Taskleiste anheften.

## Arbeiten

Projekt auswählen, im Kalender einen Block ziehen und Rechnungstext eintragen. Lokale Einträge sind
editierbar. Der Kalender aktualisiert sich bei Fokus und regelmäßig im Leerlauf. Die Uhr zeigt den
Sync-Verlauf, der Ausknopf beendet den lokalen Server. **SAP ist standardmäßig aus.** Einrichtung und
Wirkung des Sync-Knopfs einschließlich Löschen: [SAP-Anleitung](docs/sap-sync.md). `start.cmd` öffnet im
YATS-Edge nur YATS und gegebenenfalls das Launchpad; fehlt beim Sync die Anmeldung, öffnet YATS den passenden Tab,
wartet auf die Anmeldung (höchstens 5 Minuten, abbrechbar) und startet den Sync dann von selbst
([Anmeldung bei Bedarf](docs/sap-sync.md#anmeldung-bei-bedarf)). DevTools-Port des YATS-Edge: `4712` (nur `127.0.0.1`).

`buchungen.csv`, `projekte.csv`, `kalender.csv`, `rollstunden.csv`, `budget.csv`, `config.json`,
der optionale Verlauf `sap-log.json` und die Kundenfarben `kundenfarben.json` gehören ausschließlich in den externen Ordner. Für den
HR-Import die Quelldatei dort ablegen und `node tools\import-rollstunden.js export.csv` ausführen;
direkter liest der Knopf **Rollstunden-Sync** die genehmigten Rollstunden aus SuccessFactors ([Anleitung](docs/sap-sync.md#rollstunden-sync-successfactors)).
`node tools\import-sap-export.js` normalisiert dort `sap-export.csv` zu `sap-zeiten.csv`.
Keine automatischen Backups oder Git-Aktionen; bei Bedarf die OneDrive-Versionierung nutzen.

### Kundenfarben

Jeder Kunde bekommt automatisch eine eigene Farbe für Kalender, Projektbaum, Utilization, Analytics und
Pre-Booked. Ein neuer Kunde (aus `projekte.csv`, sonst aus `buchungen.csv`) erhält beim ersten Laden die
nächste freie Farbe einer festen, kräftigen Palette (Blau, Rot, Grün, Orange, Lila, Türkis, Gelb, Pink, Blaugrün,
Indigo, Limette, Koralle, Rosa); ist sie erschöpft, verteilt YATS weitere Töne im Goldenen Winkel. Fläche und Schrift
der Blöcke werden daraus so abgeleitet, dass der Text lesbar bleibt.
Die Zuordnung steht in `kundenfarben.json` im Datenordner und bleibt stabil, auch wenn weitere Kunden
hinzukommen. Die Datei entsteht von selbst; bestehende Ordner brauchen keine Migration. Automatisch vergebene
Farben der früheren, gedeckten Palette stellt YATS beim Laden auf die neue Farbe an gleicher Stelle um; manuell
gewählte bleiben. Im Projektbaum
unter **Kunden** öffnet der Farbpunkt vor dem Kundennamen einen Farbwähler mit der Palette als Vorschlag. Die gewählte Farbe wird
gespeichert und gilt auf allen Seiten; **↺** vergibt wieder automatisch. Vorrang: manuell gewählte Farbe,
dann ein passender Eintrag in `brands` der `config.json`, dann die automatische Farbe. Eine beschädigte
`kundenfarben.json` überschreibt YATS nicht; es zeigt dann die automatischen Farben und meldet manuelle
Änderungen als Fehler, bis die Datei korrigiert oder gelöscht ist.

Buchungen mit FZA (nicht fakturiert, Rechnungstext beginnt mit „FZA“), Teilzeit und Abwesenheiten (Urlaub,
Krankheit usw.) erscheinen im Kalender, in der Detailkarte und in der Buchungsliste von Analytics immer neutral
grau, unabhängig vom Kunden.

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
