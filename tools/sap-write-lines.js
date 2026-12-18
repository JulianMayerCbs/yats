// Eingabe fürs Übertragen (tools/sap.js transfer): lokale Buchungen zu SAP-Zeilen
// zusammengefasst + vorgemerkte Löschungen und Änderungen.
// Aufruf (Server läuft): node tools/sap-write-lines.js [bis-JJJJ-MM-TT]
// Als Modul: require('./sap-write-lines').buildLines(entries, until) – wirft, wenn ein Rechnungstext fehlt.
// Ausgabe: { lines: [{ ids, date, target, location, billable, kind, hours, descInvoice, descInternal }, ...],
//            deletes: [{ id, sapNo, date, hours, label }, ...],
//            updates: [{ id, sapNo, date, hours (neu), sapHours (alt), descInvoice?, descInternal? (nur bei Textänderung), label }, ...] }
'use strict';

function buildLines(all, until = '9999-12-31') {
  const label = e => [e.project, e.assignment].filter(Boolean).join(' › ') + ' · ' + (e.descInvoice || '').split('\n')[0];
  const local = all.filter(e => e.status === 'lokal' && e.date <= until);
  const updates = all.filter(e => e.status === 'ändern' && e.sapNo).map(e => ({ id: e.id, sapNo: e.sapNo, date: e.date,
    hours: e.hours, sapHours: e.sapHours,
    ...(e.sapTexts ? { descInvoice: e.descInvoice, descInternal: e.descInternal || '', sapTexts: e.sapTexts } : {}),
    label: label(e) }));
  const deletes = all.filter(e => e.status === 'löschen' && e.sapNo).map(e => ({ id: e.id, sapNo: e.sapNo, date: e.date,
    hours: e.hours, label: label(e) }));
  const missing = local.filter(e => !String(e.descInvoice || '').trim());
  if (missing.length) {
    const err = new Error('Rechnungstext fehlt: ' + missing.map(e => `${e.date} ${e.project || e.target}`).join(', '));
    err.code = 'NO_TEXT';
    throw err;
  }
  const lines = new Map();
  for (const e of local) {
    const key = [e.date, e.target, e.location, e.kind, e.descInvoice.trim(), (e.descInternal || '').trim()].join('\u0001');
    const l = lines.get(key) || { ids: [], date: e.date, target: e.target, location: e.location || 'Remote',
      billable: !!e.billable, kind: e.kind, hours: 0, descInvoice: e.descInvoice.trim(), descInternal: (e.descInternal || '').trim() };
    l.ids.push(e.id);
    l.hours = Math.round((l.hours + Number(e.hours)) * 100) / 100;
    lines.set(key, l);
  }
  const out = [...lines.values()].sort((a, b) => a.date.localeCompare(b.date) || a.target.localeCompare(b.target));
  return { lines: out, deletes, updates };
}

module.exports = { buildLines };

if (require.main === module) {
  fetch('http://127.0.0.1:4711/api/entries').then(r => r.json())
    .then(({ entries }) => process.stdout.write(JSON.stringify(buildLines(entries, process.argv[2]), null, 1) + '\n'))
    .catch(err => { console.error(err.code === 'NO_TEXT' ? err.message : 'Server nicht erreichbar: ' + err.message); process.exit(1); });
}
