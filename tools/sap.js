// YATS ⇄ SAP „My Timesheet“ direkt aus Node – ohne JavaScript in der SAP-Seite.
// Sitzung: eigenes Edge-Fenster (tools/sap-edge.js), Anmeldung dort selbst am Launchpad.
// Der Server nutzt dieselben Funktionen für den Knopf „SAP-Sync“ (POST /api/sap/sync, /api/sap/transfer).
// Der Knopf liest die zwei Wochen der Kalenderansicht; der CLI-Standard bleibt unverändert.
//
//   node tools/sap.js session [--wait SEK]      Edge starten/prüfen (bei 'login' im Edge-Fenster anmelden)
//   node tools/sap.js sync [FROM TO] [--check]  SAP lesen und monatsweise abgleichen.
//                                               Standard: Montag der Vorwoche bis Sonntag der nächsten Woche.
//                                               --check: nur abgleichen (Abweichungen je Buchung), nichts posten.
//   node tools/sap.js transfer                  Probelauf: Vorgemerktes (lokal, ändern, löschen) bauen und prüfen
//   node tools/sap.js transfer --submit         abschicken (nur wenn der Probelauf ohne Probleme ist), danach
//                                               Nachsync der betroffenen Tage
// Ausgabe: JSON auf stdout. Exit-Code 1 bei Fehlern, 3 bei Problemen im Probelauf/Submit.
'use strict';
const fs = require('fs');
const path = require('path');
const data = require('../lib/data');
const store = require('../lib/store');
const edge = require('./sap-edge');
const api = require('./sap-api');
const { buildLines } = require('./sap-write-lines');

function setState(file, sent) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(sent), { flag: 'wx', flush: true });
  fs.renameSync(tmp, file);
}


function defaultRange() {
  const now = new Date();
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const monday = new Date(today - ((today.getUTCDay() + 6) % 7) * 864e5);
  const iso = d => d.toISOString().slice(0, 10);
  return [iso(new Date(monday - 7 * 864e5)), iso(new Date(+monday + 13 * 864e5))];
}

function parseDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? +date : NaN;
}

function syncRequestRange(from, to) {
  if (from === undefined && to === undefined) return defaultRange();
  const start = parseDay(from);
  const end = parseDay(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || end - start >= 21 * 864e5)
    throw Object.assign(Error('SAP-Lesezeitraum: Von- und Bis-Datum im Format JJJJ-MM-TT, maximal 21 Tage.'), { status: 400 });
  return [from, to];
}

const hs = s => { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };

function activeMonths() {
  const now = new Date();
  const first = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1)).toISOString().slice(0, 10);
  return [first, api.addDays(first, 40)];
}

async function refreshProjects() {
  const rows = await api.projectRows(activeMonths());
  const old = data.read('projekte.csv');
  const csv = api.projectCsv(rows, old);
  if (!rows.length || old === csv) return { count: rows.length, changed: false };
  data.write('projekte.csv', csv);
  return { count: rows.length, changed: true };
}

async function* initializeRange(from) {
  const to = `${new Date().getFullYear()}-12-31`;
  if (!Number.isFinite(parseDay(from)) || from < '1000-01-01' || from > to)
    throw Object.assign(Error('Gültiges Startdatum bis Ende des aktuellen Jahres angeben.'), { status: 400 });
  const months = api.months(from, to);
  const dates = activeMonths();
  const rows = [], calendar = [], historical = [];
  // Anmelde- und Servicefehler unverändert melden („Nicht am SAP-Launchpad angemeldet …“ bzw. „… nicht gefunden
  // oder keine Berechtigung“), nicht als unvollständige SAP-Daten
  try { await edge.connect(); } catch (err) { throw Object.assign(err, { status: err.status || 503 }); }
  api.begin();
  const active = await api.projectRows(dates);
  for (const [index, [a, b]] of months.entries()) {
    const part = await api.read(a, b);
    const days = new Set(part.calendar.map(([date]) => date));
    for (let date = a; date <= b; date = api.addDays(date, 1))
      if (!days.has(date)) throw Error('SAP-Kalender unvollständig. Kein Abgleich.');
    if (!dates.some(d => d.slice(0, 7) === a.slice(0, 7))) historical.push(...await api.projectRows([a]));
    rows.push(...part.rows);
    calendar.push(...part.calendar);
    // Auch nach dem letzten Monat erst beim nächsten Aufruf speichern: Abbruch bleibt bis dahin möglich.
    yield { completed: index + 1, total: months.length, next: months[index + 1]?.[0] };
  }
  const cal = require('../lib/calendar');
  try {
    return data.applyImport(() => {
      data.write('projekte.csv', api.projectCsv(active, data.read('projekte.csv'), historical));
      const result = store.syncSap(from, to, rows, { protectOpen: true });
      return { ...result, calendar: cal.merge(calendar) };
    });
  } finally { cal.refresh(); }
}

async function sync(from, to, { check = false } = {}) {
  api.begin();
  if (!from) [from, to] = defaultRange();
  const results = [];
  const projects = check ? undefined : await refreshProjects();
  for (const [a, b] of api.months(from, to)) {
    const response = await api.read(a, b);
    if (check) {
      const local = store.load().filter(e => e.date >= a && e.date <= b);
      const loc = new Map(local.filter(e => e.sapNo).map(e => [String(e.sapNo).replace(/^0+/, ''),
        [e.date, e.hours, e.sapStatus, hs((e.location || '') + '|' + (e.descInvoice || '') + '|' + (e.descInternal || ''))].join(':')]));
      const sapMap = new Map(response.rows.map(r => [r[0].replace(/^0+/, ''), [r[1], r[2], r[4], hs(r[11] + '|' + r[12] + '|' + r[13])].join(':')]));
      results.push({ from: a, to: b, sap: sapMap.size, local: loc.size,
        diff: [...sapMap].filter(([n, v]) => loc.has(n) && loc.get(n) !== v).map(([n, v]) => `${n} SAP ${v} · lokal ${loc.get(n)}`),
        onlySap: [...sapMap.keys()].filter(n => !loc.has(n)), onlyLocal: [...loc.keys()].filter(n => !sapMap.has(n)),
        open: local.filter(e => ['lokal', 'ändern', 'löschen', 'übertragen'].includes(e.status)).length });
    } else {
      const res = store.syncSap(a, b, response.rows);
      res.calendar = require('../lib/calendar').merge(response.calendar);
      results.push({ from: a, to: b, rows: response.rows.length, ...res });
    }
  }
  return { from, to, projects, results };
}

async function transfer(submit) {
  api.begin();
  const revision = data.revision();
  const input = buildLines(store.load());
  const { results, records } = await api.prepare(input);
  const problems = results.filter(r => r.problems.length);
  const view = results.map(({ recRowNo, ...r }) => r);
  if (!records.length && !problems.length) return { submitted: false, nothing: true, reason: 'Nichts zu übertragen' };
  if (!submit || problems.length)
    return { submitted: false, problems: problems.length, reason: problems.length ? 'Probleme – nichts abgeschickt' : 'Probelauf', results: view };

  // Schutz vor Doppelsenden: dieselbe Auswahl wird nur einmal geschickt, bis ein Nachsync gelaufen ist.
  data.assertCurrent(revision);
  const STATE = path.join(process.env.LOCALAPPDATA, 'yats', 'sap-sent.json');
  const key = String(hs(JSON.stringify(input)));
  const sent = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
  if (sent[key]) throw new Error(`Diese Auswahl wurde schon gesendet (${sent[key]}) – erst nachsynchronisieren.`);
  fs.mkdirSync(path.dirname(STATE), { recursive: true });
  setState(STATE, { ...sent, [key]: new Date().toISOString() });

  const res = await api.submit(records);
  if (!res.submitted) return { ...res, results: view };
  const ok = results.filter(r => r.ok);
  const transferLines = ok.filter(r => !r.delete && !r.update).map(r => ({ ids: r.ids, sapNo: r.counter, sapStatus: r.status || '20' }));
  const updates = ok.filter(r => r.update).map(r => ({ id: r.id, sapNo: r.counter || r.sapNo, sapStatus: r.status || '20' }));
  if (results.some(r => r.ok !== true || (!r.delete && !r.update && !r.counter)))
    throw Error('Unvollständige SAP-Bestätigung. Vor erneutem Senden abgleichen.');
  const marked = store.markTransferred([], transferLines, updates);
  // Nachsync der betroffenen Tage
  const days = [...new Set(results.map(r => r.date))].sort();
  const resync = await sync(days[0], days.at(-1));
  delete sent[key];
  setState(STATE, sent);
  return { submitted: true, results: results.map(({ recRowNo, ...r }) => r), transferLines, updates,
    deleted: ok.filter(r => r.delete).map(r => r.id), failed: results.filter(r => r.ok === false).length, marked, resync };
}

module.exports = { connect: edge.connect, sync, initializeRange, transfer, refreshProjects, defaultRange, syncRequestRange, SessionError: edge.SessionError };

if (require.main === module) {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const out = o => process.stdout.write(JSON.stringify(o, null, 1) + '\n');
  if (cmd === 'session') {
    require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'sap-edge.js'), ...args.slice(1)], { stdio: 'inherit' });
    return;
  }
  if (!['sync', 'transfer'].includes(cmd)) { console.error('Unbekannter Befehl: ' + cmd); process.exit(2); }
  edge.connect().then(() => data.change(data.revision(), async () => {
    if (cmd === 'sync') {
      const [from, to] = args[1] && /^\d{4}-\d\d-\d\d$/.test(args[1]) ? [args[1], args[2]] : [];
      out(await sync(from, to, { check: args.includes('--check') }));
    } else if (cmd === 'transfer') {
      const r = await transfer(args.includes('--submit'));
      out(r);
      if (r.reason && /Probleme|abgelehnt|APPBLOCKED/.test(r.reason)) process.exitCode = 3;
    } else {
      console.error('Unbekannter Befehl: ' + cmd); process.exitCode = 2;
    }
  })).catch(e => { console.error(e.message); process.exitCode = 1; });
}
