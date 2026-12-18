---
name: zeit-erfassen
description: Lokale Zeitbuchungen in YATS ohne SAP vorbereiten und erfassen.
---

Ziel über `store.loadProjects()` und lokale Historie abgleichen. Bei Unklarheit nachfragen.
`lib/data.js` und `lib/store.js` aus der stabilen Installation verwenden: vor dem Lesen `data.revision()`
merken, lokale Einträge vollständig erhalten und `store.saveLocal` nur in `data.change(revision, ...)`
aufrufen. Danach IDs prüfen. Bei Konflikt abbrechen. Keine Kundendaten ins Repository, kein SAP,
keine Sicherung oder Git-Aktion.
