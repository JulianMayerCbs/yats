'use strict';
const require = (() => {
  const modules = {
  './data': (module, require) => {
const tables = new Map();
let version = Date.now();

module.exports = {
  own: false,
  readCalendar: () => ({}),
  initialize: () => !tables.size,
  read: name => tables.get(name) || '',
  write(name, content) {
    tables.set(name, content);
    version = Math.max(version + 1, Date.now());
  },
  updated: () => new Date(version).toISOString(),
  revisionOf: () => version,
};

  },
  './today': (module, require) => {
module.exports = function today() {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
};

  },
  './csv': (module, require) => {
function csvRows(text, sep = ';', strict = true) {
  text = text.replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', inQ = false, closed = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') { inQ = false; closed = true; }
      else field += c;
    } else if (c === '"') {
      if (strict && (field || closed)) throw new Error('Ungültiges Anführungszeichen.');
      inQ = true;
    } else if (c === sep) { row.push(field); field = ''; closed = false; }
    else if (c === '\n' || c === '\r') {
      closed = false;
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
    } else {
      if (strict && closed) throw new Error('Unerwartetes Zeichen nach Feldende.');
      field += c;
    }
  }
  row.push(field);
  if (row.some(v => v !== '')) rows.push(row);
  if (strict && inQ) throw new Error('Nicht geschlossenes CSV-Feld.');
  return rows;
}

function parseCsv(text, sep = ';', columns) {
  const [head = [], ...body] = csvRows(text, sep, Boolean(columns));
  if (columns && (head.length !== columns.length || columns.some((c, i) => head[i] !== c) ||
      body.some(r => r.length !== columns.length))) throw new Error('Ungültige CSV-Kopfzeile oder Zeilenstruktur.');
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

function cell(v) {
  v = v == null ? '' : String(v);
  return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

function writeCsv(COLUMNS, rows) {
  const lines = rows.map(r => COLUMNS.map(c => cell(r[c])).join(';'));
  return '﻿' + [COLUMNS.join(';'), ...lines].join('\r\n') + '\r\n';
}

module.exports = { parseCsv, writeCsv, csvRows };

  },
  './forecast': (module, require) => {
const FORECAST = /\bFORECAST\b/;
const isForecast = b => FORECAST.test(b.descInternal || '') || FORECAST.test(b.descInvoice || '');

module.exports = { isForecast, FORECAST };

  },
  './store': (module, require) => {
const { read, write } = require('./data');
const { parseCsv, writeCsv } = require('./csv');

const COLUMNS = ['Id', 'Status', 'Datum', 'Stunden', 'Stundenart', 'Ziel', 'Ort', 'TextRechnung', 'TextIntern',
  'Kunde', 'Projekt', 'Belegnr', 'Belegstatus', 'Erstellt', 'Belegstunden', 'Belegtexte'];
const STATUS = ['lokal', 'übertragen', 'gebucht', 'löschen', 'ändern'];

const WORK_KINDS = ['fakturiert', 'nicht fakturiert', 'Reise'];

// --- Projektliste ---------------------------------------------------------
function targetKey(p) { return [p.ProjektID, p.Arbeitspaket, p.Rollencode].join('|'); }

function loadProjects() {
  return parseCsv(read('projekte.csv')).map(r => ({
    key: targetKey(r),
    customer: r.Kunde,
    projectId: r.ProjektID,
    project: r.Projekt,
    assignment: r.Arbeitspaket,
    role: r.Rolle,
    roleCode: r.Rollencode,
    billable: r.Fakturierbar === 'X',
    unbillable: r.NichtFakturierbar === 'X',
    locations: r.Orte.split('|').map(s => s.trim()).filter(Boolean),
  }));
}
const projectMap = () => new Map(loadProjects().map(p => [p.key, p]));

// --- Zeile <-> Buchung ----------------------------------------------------
const parseTexts = v => { try { const t = v ? JSON.parse(v) : null; return Array.isArray(t) && t.length === 2 ? t.map(String) : null; } catch (e) { return null; } };

// Vorgemerkte Änderung einer Konto-Buchung: Dauer und/oder Texte weichen vom Stand im Zeitkonto ab
const textChanged = b => !!b.ledgerTexts && (b.ledgerTexts[0] !== (b.descInvoice || '') || b.ledgerTexts[1] !== (b.descInternal || ''));
const hoursChanged = b => b.ledgerHours != null && Math.abs(b.ledgerHours - b.hours) > 1e-9;
// Status nach einer Vormerkung neu bestimmen: noch etwas offen → ändern, sonst wieder ledger (Vormerkfelder leeren)
function settle(b) {
  if (!textChanged(b)) b.ledgerTexts = null;
  if (!hoursChanged(b)) b.ledgerHours = null;
  if (b.ledgerTexts || b.ledgerHours != null) { b.status = 'ändern'; if (b.ledgerHours == null) b.ledgerHours = b.hours; }
  else b.status = 'gebucht';
}
// Zurück auf den Stand im Zeitkonto (Dauer und Texte)
function revert(b) {
  if (b.ledgerHours != null) b.hours = b.ledgerHours;
  if (b.ledgerTexts) [b.descInvoice, b.descInternal] = b.ledgerTexts;
  b.ledgerHours = null; b.ledgerTexts = null; b.status = 'gebucht';
}
const num = s => {
  const v = parseFloat(String(s ?? '').replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};
const fmt = n => (n ? n.toFixed(2).replace('.', ',') : '');

// Buchung so, wie Oberfläche und Skripte sie sehen (inkl. abgeleiteter Felder)
function fromRow(r, projects) {
  const hours = num(r.Stunden);
  const kind = r.Stundenart || 'fakturiert';
  const p = projects.get(r.Ziel);
  return {
    id: r.Id,
    status: STATUS.includes(r.Status) ? r.Status : 'lokal',
    source: r.Erstellt ? 'lokal' : 'gebucht',
    date: r.Datum,
    start: 0,
    hours,
    kind,
    billable: kind === 'fakturiert',
    target: r.Ziel,
    location: r.Ort,
    descInvoice: r.TextRechnung,
    descInternal: r.TextIntern,
    customer: p ? p.customer : r.Kunde,
    projectId: p ? p.projectId : '',
    project: p ? p.project : r.Projekt,
    assignment: p ? p.assignment : '',
    role: p ? p.role : '',
    invoiced: kind === 'fakturiert' ? hours : 0,
    unbilled: kind === 'nicht fakturiert' ? hours : 0,
    travel: kind === 'Reise' ? hours : 0,
    absence: WORK_KINDS.includes(kind) ? 0 : hours,
    created: r.Erstellt,
    ledgerNo: r.Belegnr || '',
    ledgerStatus: r.Belegstatus || '',
    ledgerHours: r.Belegstunden === '' || r.Belegstunden == null ? null : num(r.Belegstunden), // nur bei Status „ändern“
    ledgerTexts: parseTexts(r.Belegtexte), // [Rechnung, Intern] im Zeitkonto – nur bei vorgemerkter Textänderung
  };
}

function toRow(b, projects) {
  const p = projects.get(b.target);
  return {
    Id: b.id, Status: b.status, Datum: b.date, Stunden: fmt(b.hours), Stundenart: b.kind,
    Ziel: b.target || '', Ort: b.location || '', TextRechnung: b.descInvoice || '', TextIntern: b.descInternal || '',
    Kunde: p ? p.customer : (b.customer || ''), Projekt: p ? p.project : (b.project || ''),
    Belegnr: b.ledgerNo || '', Belegstatus: b.ledgerStatus || '', Erstellt: b.created || '',
    Belegstunden: b.status === 'ändern' && b.ledgerHours != null ? fmt(b.ledgerHours) || '0' : '',
    Belegtexte: b.status === 'ändern' && b.ledgerTexts ? JSON.stringify(b.ledgerTexts) : '',
  };
}

// --- Laden / Speichern ------------------------------------------------------
// Reihenfolge im Tag ist egal: Konto-Buchungen nach Belegnr., danach eigene nach Anlage; lückenlos ab 0 h.
function order(a, b) {
  return a.date.localeCompare(b.date) || (a.ledgerNo ? 0 : 1) - (b.ledgerNo ? 0 : 1)
    || a.ledgerNo.localeCompare(b.ledgerNo) || String(a.created).localeCompare(String(b.created)) || a.id.localeCompare(b.id);
}
function stack(bookings) {
  const sorted = [...bookings].sort(order);
  let day = null, t = 0;
  for (const b of sorted) {
    if (b.date !== day) { day = b.date; t = 0; }
    b.start = t;
    t += b.hours;
  }
  return sorted;
}

function normalize(rows, projects) {
  if (rows.length && !('Stundenart' in rows[0])) throw new Error('Ungültiges Format in buchungen.csv');
  const entries = stack(rows.map(r => fromRow(r, projects)));
  require('./data').classify?.(entries);
  return entries;
}

function load(projects = projectMap()) {
  return normalize(parseCsv(read('buchungen.csv')), projects);
}

function save(bookings, projects = projectMap()) {
  const rows = stack(bookings).map(b => toRow(b, projects));
  // Auch neue und umgebuchte Reisen vor dem Schreiben nach denselben Regeln einstufen.
  const entries = require('./data').external ? normalize(rows, projects) : [];
  write('buchungen.csv', writeCsv(COLUMNS, rows));
  return entries;
}

// Lokale Buchungen aus der Oberfläche übernehmen; Buchungen mit anderem Status bleiben unangetastet.
function saveLocal(localList) {
  const projects = projectMap();
  const all = load(projects);
  const fixed = all.filter(b => b.status !== 'lokal');
  const fixedIds = new Set(fixed.map(b => b.id));
  const prev = new Map(all.map(b => [b.id, b]));
  for (const e of localList) {
    if (!e || typeof e.id !== 'string') throw new Error('Eintrag ohne id.');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) throw new Error(`Ungültiges Datum in ${e.id}.`);
    if (!(e.hours > 0)) throw new Error(`Stunden müssen > 0 sein (${e.id}).`);
    if (!projects.has(e.target)) throw new Error(`Unbekanntes Ziel in ${e.id}.`);
  }
  const local = localList.filter(e => !fixedIds.has(e.id)).map(e => ({
    id: e.id, status: 'lokal', date: e.date, hours: num(e.hours),
    // Teilzeit/Reise (z. B. aus einer verschobenen Konto-Buchung) bleiben, sonst entscheidet „fakturierbar“
    kind: ['Teilzeit', 'Reise'].includes(e.kind) ? e.kind : e.billable ? 'fakturiert' : 'nicht fakturiert',
    target: e.target, location: e.location || '', descInvoice: e.descInvoice || '', descInternal: e.descInternal || '',
    ledgerNo: '', ledgerStatus: '', created: e.created || (prev.get(e.id) || {}).created || new Date().toISOString(),
  }));
  const saved = save([...fixed, ...local], projects);
  const travel = saved.filter(e => e.customerTravel != null || e.intlTravel != null)
    .map(({ id, customerTravel, intlTravel }) => [id, { customerTravel, intlTravel }]);
  return travel.length ? { count: local.length, travel } : { count: local.length };
}

// Konto-Buchungen zum Löschen vormerken (mark = true) oder die Vormerkung aufheben (mark = false).
// Nur freigegebene, noch nicht genehmigte Buchungen lassen sich löschen.
function markDelete(ids, mark) {
  const set = new Set(ids);
  const all = load();
  let count = 0;
  const refused = [];
  for (const b of all) {
    if (!set.has(b.id)) continue;
    if (mark && b.status === 'ändern') revert(b);
    if (mark && b.status === 'gebucht' && b.ledgerNo) {
      if (!['offen', 'frei'].includes(String(b.ledgerStatus))) { refused.push(b.id); continue; }
      b.status = 'löschen'; count++;
    } else if (!mark && b.status === 'löschen') { b.status = 'gebucht'; count++; }
  }
  // Vormerkung aufgehoben → zugehörige Kopie einer Verschiebung (noch lokal) entfällt
  const undone = new Set(all.filter(b => set.has(b.id) && b.status === 'gebucht').map(b => 'move-' + b.ledgerNo));
  save(all.filter(b => !(undone.has(b.id) && b.status === 'lokal')));
  return { count, refused };
}

// Konto-Buchung ändern (vormerken): auf einen anderen Tag verschieben und/oder die Dauer ändern. Das Original wird zum
// Löschen vorgemerkt, eine lokale Kopie (Id move-<Belegnr>) mit neuem Tag/neuer Dauer angelegt. Beim Übertragen:
// Original löschen + Kopie anlegen. Zurück auf Tag und Dauer des Originals hebt beides auf.
// target (optional): auf ein anderes Projekt umbuchen – wie Verschieben: Konto-Zeile löschen + lokale Kopie mit neuem Ziel
function markMove(id, date, hours, target) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Datum fehlt.');
  if (hours != null && !(hours > 0 && Math.abs(hours * 4 - Math.round(hours * 4)) < 1e-9)) throw new Error('Dauer ungültig (Raster 0,25 h).');
  const projects = projectMap();
  const all = load(projects);
  const b = all.find(x => x.id === id);
  if (!b || !b.ledgerNo || !['gebucht', 'löschen', 'ändern'].includes(b.status)) throw new Error('Nur Konto-Buchungen lassen sich so ändern.');
  if (!['offen', 'frei'].includes(String(b.ledgerStatus))) throw new Error('Schon genehmigt – im Zeitkonto nicht mehr änderbar.');
  if (!projects.has(b.target)) throw new Error('Kein buchbares Ziel (Abwesenheit oder altes Projekt) – nicht verschiebbar.');
  const copyId = 'move-' + b.ledgerNo;
  let rest = all.filter(x => !(x.id === copyId && x.status === 'lokal'));
  // Ausgangslage = Stand im Zeitkonto (eine vorgemerkte Dauer-Änderung zählt nicht; vorgemerkte Texte bleiben)
  const texts = [b.descInvoice, b.descInternal];
  const ledgerHours = b.ledgerHours ?? b.hours;
  const newHours = hours == null ? (rest.find(x => x.id === copyId) || { hours: ledgerHours }).hours : hours;
  if (target && !projects.has(target)) throw new Error('Unbekanntes Zielprojekt.');
  if (target && target !== b.target) {
    const p = projects.get(target);
    // Abrechnung an die Rolle des neuen Ziels anpassen (Teilzeit/Reise bleiben)
    let kind = b.kind;
    if (kind === 'fakturiert' && !p.billable) kind = 'nicht fakturiert';
    if (kind === 'nicht fakturiert' && !p.unbillable && p.billable) kind = 'fakturiert';
    const pendingHours = b.hours;
    revert(b);
    b.status = 'löschen';
    rest.push({ id: copyId, status: 'lokal', date, hours: hours ?? pendingHours, kind, target,
      location: p.locations.includes(b.location) ? b.location : (p.locations.includes('Remote') ? 'Remote' : (p.locations[0] || '')),
      descInvoice: texts[0], descInternal: texts[1], ledgerNo: '', ledgerStatus: '', created: new Date().toISOString() });
    save(rest, projects);
    return { moved: true, copyId, retargeted: true };
  }
  // gleicher Tag → Update der Konto-Zeile (wie in der App), kein Löschen/Neuanlegen
  if (date === b.date) {
    Object.assign(b, { hours: newHours, ledgerHours });
    settle(b);
    save(rest, projects);
    return { moved: b.status === 'ändern', updated: b.status === 'ändern' };
  }
  revert(b);
  b.status = 'löschen';
  rest.push({ id: copyId, status: 'lokal', date, hours: newHours, kind: b.kind, target: b.target, location: b.location,
    descInvoice: texts[0], descInternal: texts[1], ledgerNo: '', ledgerStatus: '', created: new Date().toISOString() });
  save(rest, projects);
  return { moved: true, copyId };
}

// Texte einer Konto-Buchung ändern (vormerken): Rechnungs- und/oder interner Text. Der Stand im Zeitkonto wird in Belegtexte gemerkt;

function markText(id, descInvoice, descInternal) {
  const projects = projectMap();
  const all = load(projects);
  const b = all.find(x => x.id === id);
  if (!b || !b.ledgerNo || !['gebucht', 'ändern'].includes(b.status)) throw new Error('Nur Konto-Buchungen lassen sich so ändern.');
  if (!['offen', 'frei'].includes(String(b.ledgerStatus))) throw new Error('Schon genehmigt – im Zeitkonto nicht mehr änderbar.');
  if (descInvoice != null && !String(descInvoice).trim()) throw new Error('Rechnungstext darf nicht leer sein.');
  if (!b.ledgerTexts) b.ledgerTexts = [b.descInvoice || '', b.descInternal || ''];
  if (descInvoice != null) b.descInvoice = String(descInvoice);
  if (descInternal != null) b.descInternal = String(descInternal);
  settle(b);
  save(all, projects);
  return { status: b.status };
}

module.exports = { COLUMNS, STATUS, targetKey, loadProjects, load, save, saveLocal, markDelete, markMove, markText };

  },
  './analysis': (module, require) => {
const { read } = require('./data');
const today = require('./today');
const { parseCsv } = require('./csv');
const store = require('./store');
const { isForecast } = require('./forecast');
const holidayName = date => (holidays(+date.slice(0, 4)).get(date) || {}).name || '';

const DAY = 864e5;
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(Date.parse(s + 'T00:00:00Z') + n * DAY));
const weekday = s => (new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = Montag
const mondayOf = s => addDays(s, -weekday(s));
const isoWeek = s => { // ISO-Kalenderwoche: Woche gehört zum Jahr ihres Donnerstags
  const thu = new Date(Date.parse(s + 'T00:00:00Z') + (3 - weekday(s)) * DAY);
  const y = thu.getUTCFullYear();
  return { year: y, week: 1 + Math.floor((thu - Date.UTC(y, 0, 1)) / DAY / 7) };
};

function easter(y) { // Gauß/Anonymous Gregorian
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(new Date(Date.UTC(y, month - 1, day)));
}
const holidayCache = new Map();
function holidays(y) { // Datum → { name, soll }
  if (holidayCache.has(y)) return holidayCache.get(y);
  const e = easter(y);
  const list = [
    [`${y}-01-01`, 'Neujahr', 0], [`${y}-01-06`, 'Heilige Drei Könige', 0], [addDays(e, -2), 'Karfreitag', 0],
    [addDays(e, 1), 'Ostermontag', 0], [`${y}-05-01`, 'Tag der Arbeit', 0], [addDays(e, 39), 'Christi Himmelfahrt', 0],
    [addDays(e, 50), 'Pfingstmontag', 0], [addDays(e, 60), 'Fronleichnam', 0], [`${y}-10-03`, 'Tag der Deutschen Einheit', 0],
    [`${y}-11-01`, 'Allerheiligen', 0], [`${y}-12-24`, 'Heiligabend', 4], [`${y}-12-25`, '1. Weihnachtstag', 0],
    [`${y}-12-26`, '2. Weihnachtstag', 0], [`${y}-12-31`, 'Silvester', 4],
  ];
  const m = new Map(list.map(([d, name, soll]) => [d, { name, soll }]));
  holidayCache.set(y, m);
  return m;
}
function sollOf(date) {
  if (weekday(date) >= 5) return 0;
  const h = holidays(+date.slice(0, 4)).get(date);
  return h ? h.soll : 8;
}

function loadRoll() {
  const num = s => parseFloat(String(s || '').replace(',', '.')) || 0;
  return parseCsv(read('rollstunden.csv')).map(r => ({
    date: r.Datum, days: num(r.Tage), kind: r.Art, posted: r.Gebucht, balanceAfter: r.SaldoNach === '' ? null : num(r.SaldoNach),
    requestId: r.Beleg, comment: r.Kommentar,
  }));
}

const isCustomerTravel = b => {
  if (b.customerTravel != null) return b.customerTravel;
  const id = String(b.target || '').split('|')[0];
  return id ? !id.startsWith('BÜRO-') : !/^Kicherbüro\b/i.test(b.customer || '');
};
const isIntlTravel = b => b.kind === 'Reise' && (b.intlTravel ?? (/^Ausland$/i.test(b.location || '')
  || /\b(international|Flug|flight)\b/i.test(`${b.descInvoice} ${b.descInternal}`)));
const TRAVEL_CAP = 8; // internationale Reise an freien Tagen: höchstens 8 h je Tag

const isFza = b => b.kind === 'nicht fakturiert' && /^\s*FZA\b/i.test(b.descInvoice || '');

// Auswertung für alle Wochen mit Buchungen bis heute (bzw. bis `until`)
function analyse({ until = today(), calendar = require('./data').readCalendar() } = {}) {
  const bookings = store.load();

  const first = bookings.reduce((m, b) => (b.date < m ? b.date : m), bookings[0]?.date || until);
  // Die erste ISO-Woche kann im Vorjahr beginnen. Diese Fülltage gehören nur ins Raster.
  const firstYearStart = first.slice(0, 4) + '-01-01';
  const byDate = new Map();
  for (const b of bookings) {
    if (!byDate.has(b.date)) byDate.set(b.date, []);
    byDate.get(b.date).push(b);
  }

  // Tage: Soll-Tage (Billable-Quote) und freie Tage (Rollstunden-Kandidaten)
  const days = new Map();
  const lastBooking = bookings.reduce((m, b) => (b.date > m ? b.date : m), first);
  const endDate = lastBooking > until ? lastBooking : until;
  for (let date = mondayOf(first); date <= addDays(mondayOf(endDate), 6); date = addDays(date, 1)) {
    const soll = calendar[date]?.soll ?? sollOf(date);
    const list = date <= until ? byDate.get(date) || [] : []; // künftige Tage zählen noch nicht
    const day = { date, soll: date >= firstYearStart && date <= until ? soll : 0, holiday: calendar[date]?.holiday ?? holidayName(date),
      billable: 0, travel: 0, unbilled: 0, absence: 0, teilzeit: 0, forecast: 0, offBillable: 0, offTravel: 0, offTravelIntl: 0, offOther: 0, rollHours: 0, approved: 0 };
    for (const b of list) {
      const h = b.hours;
      if (soll > 0) {
        if (isFza(b)) day.absence += h; // genommener Freizeitausgleich
        else if (b.kind === 'fakturiert') { day.billable += h; if (isForecast(b)) day.forecast += h; }
        else if (b.kind === 'Reise') { if (isCustomerTravel(b)) day.travel += h; else day.unbilled += h; }
        else if (b.kind === 'nicht fakturiert') day.unbilled += h;
        else if (b.kind === 'Teilzeit') day.teilzeit += h; // verringert das Soll, keine Abwesenheit
        else day.absence += h;
      } else if (b.kind === 'fakturiert') { if (!isForecast(b)) day.offBillable += h; } // Vorausbuchung = keine Rollstunde
      else if (b.kind === 'Reise') { day.offTravel += h; if (isIntlTravel(b)) day.offTravelIntl += h; }
      else if (b.kind === 'nicht fakturiert') day.offOther += h;
    }
    day.soll = Math.max(0, day.soll - day.teilzeit);
    // Abwesenheit höchstens bis zum verbleibenden Soll (z. B. Urlaub + Teilzeit am selben Tag), sonst wird der Nenner zu klein
    day.absenceRaw = day.absence;
    day.absence = Math.min(day.absence, day.soll);
    day.rollHours = day.offBillable + Math.min(day.offTravelIntl, TRAVEL_CAP);
    days.set(date, day);
  }

  // Genehmigte Rollstunden den Tagen zuordnen; ohne Datum: jüngster noch offener freier Tag mit gleichen Stunden vor der Buchung
  const roll = loadRoll();
  const covered = new Map();
  for (const r of roll) if (r.days > 0 && r.date && days.has(r.date)) {
    days.get(r.date).approved += r.days;
    covered.set(r.date, (covered.get(r.date) || 0) + r.days * 8);
  }
  for (const r of roll) if (r.days > 0 && !r.date) {
    const cand = [...days.values()].reverse().find(d => d.date < r.posted && d.rollHours > 0 // jüngster passender Tag
      && Math.abs(d.rollHours - (covered.get(d.date) || 0) - r.days * 8) < 0.01);
    if (cand) { r.matchedDate = cand.date; cand.approved += r.days; covered.set(cand.date, (covered.get(cand.date) || 0) + r.days * 8); }
  }

  // Wochen
  const weeks = [];
  for (let mon = mondayOf(first); mon <= mondayOf(endDate); mon = addDays(mon, 7)) {
    const ds = [0, 1, 2, 3, 4, 5, 6].map(i => days.get(addDays(mon, i)));
    const w = { monday: mon, ...isoWeek(mon), future: mon > until, days: ds };
    for (const k of ['soll', 'billable', 'travel', 'unbilled', 'absence', 'teilzeit', 'offBillable', 'offTravel', 'offTravelIntl', 'offOther', 'rollHours'])
      w[k] = ds.reduce((t, d) => t + d[k], 0);
    w.rollWorkedDays = w.rollHours / 8;
    w.rollApprovedDays = ds.reduce((t, d) => t + d.approved, 0);
    w.rollCheck = Math.abs(w.rollWorkedDays - w.rollApprovedDays) < 0.01 ? 'ok' : w.rollWorkedDays > w.rollApprovedDays ? 'fehlt' : 'zu viel';
    w.ratio = ratio(w);
    weeks.push(w);
  }

  // Jahre und Monate (nach Kalendertag)
  const sumKeys = ['soll', 'billable', 'travel', 'unbilled', 'absence', 'teilzeit', 'offBillable', 'offTravelIntl', 'rollHours', 'approved'];
  const group = keyOf => {
    const m = {};
    for (const d of days.values()) {
      if ((d.date < firstYearStart || d.date > until) && !d.approved) continue;
      const g = (m[keyOf(d.date)] = m[keyOf(d.date)] || Object.fromEntries(sumKeys.map(k => [k, 0])));
      for (const k of sumKeys) g[k] += d[k];
    }
    for (const g of Object.values(m)) { g.ratio = ratio(g); g.rollWorkedDays = g.rollHours / 8; g.rollApprovedDays = g.approved; }
    return m;
  };
  const years = group(d => d.slice(0, 4));
  const months = group(d => d.slice(0, 7));

  // Kontostand: Saldo nach der letzten Buchung (gleicher Buchungstag → höchster Saldo, Buchungen kommen gesammelt)
  const lastWithBalance = roll.filter(r => r.balanceAfter != null)
    .sort((a, b) => String(a.posted).localeCompare(String(b.posted)) || a.balanceAfter - b.balanceAfter).pop();
  return {
    until, weeks, years, months,
    roll: { entries: roll, balance: lastWithBalance ? lastWithBalance.balanceAfter : null,
      balanceAsOf: lastWithBalance ? lastWithBalance.posted : null,
      approvedDays: roll.filter(r => r.days > 0).reduce((t, r) => t + r.days, 0),
      takenDays: -roll.filter(r => r.days < 0).reduce((t, r) => t + r.days, 0),
      unmatched: roll.filter(r => r.days > 0 && !r.date && !r.matchedDate) },
  };
}

// Billable-Quote: (fakturiert + Reise an Soll-Tagen) / (Soll − Abwesenheit)
function ratio(x) { return x.soll - x.absence > 0 ? (x.billable + x.travel) / (x.soll - x.absence) : 0; }

module.exports = { analyse, sollOf, holidays, isoWeek, mondayOf, isIntlTravel, isCustomerTravel, isFza, addDays };

  },
  './budget': (module, require) => {
const { read } = require('./data');
const { parseCsv } = require('./csv');
const store = require('./store');
const { isForecast: hasForecast } = require('./forecast');

const ADMIN = 'Zentrale für Unsinn – Admin';
const isBudgetWork = b => b.budgetWork ?? (b.project === ADMIN);
const isForecast = b => hasForecast(b) && !isBudgetWork(b);
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function loadConfig() {
  const list = v => String(v || '').split('|').map(s => s.trim()).filter(Boolean);
  return parseCsv(read('budget.csv')).map(r => ({ name: r.Budget, customers: list(r.Kunden),
    terms: list(r.Suchbegriffe), from: (r.Ab || '').trim() }));
}

function analyse() {
  const { budgetStart } = require('./data');
  const entries = store.load().filter(b => b.status !== 'löschen');
  const config = loadConfig();
  const groups = new Map();
  const groupOf = b => {
    const c = config.find(g => g.customers.some(k => (b.customer || '').includes(k)));
    const name = c ? c.name : b.customer;
    if (!groups.has(name)) groups.set(name, c || { name, customers: [b.customer], terms: [String(b.customer).split(/[\s-]/)[0]], from: '' });
    return groups.get(name);
  };
  for (const f of entries.filter(isForecast)) {
    if (!budgetStart || f.date >= budgetStart) (groupOf(f).forecasts ||= []).push(f);
  }
  const admin = entries.filter(isBudgetWork);
  const today = require('./today')();
  const sum = l => Math.round(l.reduce((t, b) => t + b.hours, 0) * 100) / 100;
  const row = b => ({ id: b.id, date: b.date, hours: b.hours, status: b.status, customer: b.customer, project: b.project,
    text: b.descInvoice, internal: b.descInternal, created: b.created || '' });
  const budgets = [...groups.values()].map(g => {
    const booked = b => (b.created ? String(b.created).slice(0, 10) : b.date);
    const first = g.from || g.forecasts.map(booked).sort()[0];
    const from = budgetStart && first < budgetStart ? budgetStart : first;
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${g.terms.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'u');
    const hits = admin.filter(b => re.test(b.descInternal || ''));
    const used = hits.filter(b => b.date >= from);
    const before = hits.filter(b => b.date < from);
    // Verlauf: Budget kommt mit dem Buchungsdatum der Vorausbuchung, Abarbeitung mit dem Datum der Admin-Buchung
    const events = [...g.forecasts.map(b => [b.date, b.hours, 0]), ...used.map(b => [b.date, 0, b.hours])]
      .sort((a, b) => a[0].localeCompare(b[0]));
    let budget = 0, done = 0;
    const timeline = events.map(([date, plus, minus]) => ({ date, budget: budget += plus, done: done += minus }));
    const total = sum(g.forecasts);
    return {
      name: g.name, customers: [...new Set(g.forecasts.map(b => b.customer))], terms: g.terms, from,
      budget: total, used: sum(used), rest: Math.round((total - sum(used)) * 100) / 100,
      forecasts: g.forecasts.sort((a, b) => a.date.localeCompare(b.date)).map(row),
      admin: used.sort((a, b) => a.date.localeCompare(b.date)).map(row),
      before: { count: before.length, hours: sum(before) },
      timeline,
    };
  }).sort((a, b) => b.from.localeCompare(a.from));
  return { today, budgets };
}

module.exports = { analyse, loadConfig };

  },
  './ledger': (module, require) => {
// Lokale Simulation: Stand des Zeitkontos und Vormerkungen liegen in derselben CSV.
const { addDays, mondayOf } = require('./analysis');
const { revisionOf } = require('./data');
const today = require('./today');
const store = require('./store');

function sync() {
  if (require('./data').external) throw new Error('Demo-Sync ist für externe Daten gesperrt.');
  const monday = mondayOf(today());
  const from = addDays(monday, -7);
  const to = addDays(monday, 13);
  const entries = store.load();
  const matched = entries.filter(b => b.ledgerNo && b.date >= from && b.date <= to).length;
  const open = status => entries.filter(b => b.status === status).length;
  return { from, to, results: [{ matched, openLocal: open('lokal'), toDelete: open('löschen'), toUpdate: open('ändern') }] };
}

function transfer({ submit, revision }) {
  if (require('./data').external) throw new Error('Demo-Sync ist für externe Daten gesperrt.');
  const entries = store.load();
  const pending = entries.filter(b => ['lokal', 'ändern', 'löschen'].includes(b.status));
  const current = revisionOf(pending);
  if (submit && revision !== current) throw new Error('Buchungen seit der Vorschau geändert. Bitte erneut prüfen.');
  if (!pending.length) return { nothing: true, results: [] };
  const results = pending.map(b => {
    const label = [b.customer, b.project, b.assignment, b.role, b.location].filter(Boolean).join(' · ');
    const problems = [];
    if (b.status !== 'löschen') {
      if (!b.descInvoice.trim()) problems.push('Rechnungstext fehlt');
      if (!b.location) problems.push('Ort fehlt');
      if (!b.projectId) problems.push('Buchungsziel fehlt');
    }
    return {
      date: b.date, hours: b.hours, ledgerHours: b.ledgerHours, ledgerNo: b.ledgerNo,
      label, target: label, text: b.descInvoice, problems,
      delete: b.status === 'löschen', update: b.status === 'ändern',
    };
  });
  const problems = results.some(r => r.problems.length);
  if (!submit || problems) return { results, problems, revision: current, submitted: false };

  for (const [i, b] of pending.entries()) {
    if (b.status !== 'löschen') {
      b.status = 'gebucht';
      b.ledgerNo ||= `BUCH-${crypto.randomUUID().slice(0, 12)}`;
      b.ledgerStatus = 'frei';
      b.ledgerHours = b.ledgerTexts = null;
    }
    results[i].ledgerNo = b.ledgerNo;
    results[i].ok = true;
  }
  store.save(entries.filter(b => b.status !== 'löschen'));
  return { submitted: true, results, resync: sync() };
}

module.exports = { sync, transfer };

  },
  './actions': (module, require) => {
const store = require('./store');
const { analyse, holidays } = require('./analysis');
const { updated, readCalendar } = require('./data');
const budget = require('./budget');
const ledger = require('./ledger');

function entries() {
  const year = new Date().getFullYear();
  const days = {};
  for (const y of [year - 1, year, year + 1]) Object.assign(days, Object.fromEntries(holidays(y)));
  const approved = {};
  const calendar = readCalendar();
  for (const week of analyse({ calendar }).weeks) {
    for (const d of week.days) if (d.approved) approved[d.date] = d.approved;
  }
  return { entries: store.load(), updated: updated(), holidays: days, calendar, rollApproved: approved };
}

module.exports = {
  projects: store.loadProjects,
  entries,
  analysis: () => analyse(),
  budget: budget.analyse,
  save: store.saveLocal,
  delete: b => store.markDelete(b.ids, b.mark),
  move: b => store.markMove(b.id, b.date, b.hours, b.target),
  text: b => store.markText(b.id, b.descInvoice, b.descInternal),
  sync: ledger.sync,
  transfer: ledger.transfer,
};

  },
  './init': (module, require) => {
const { initialize, write } = require('./data');
const { writeCsv } = require('./csv');
const { addDays, sollOf } = require('./analysis');
const store = require('./store');

const projects = [
  ['Gräfin Goldquak', 'TALER', 'Geldspeicher entklimpern', 'Münzsortierung', 'Klangprüfung', 'KLANG', 'X', 'X', 'Remote|Onsite in Talerteich'],
  ['Gräfin Goldquak', 'TALER', 'Geldspeicher entklimpern', 'Münzsortierung', 'Schatzmeisterei', 'SCHATZ', 'X', '', 'Remote|Onsite in Talerteich'],
  ['Gräfin Goldquak', 'TALER', 'Geldspeicher entklimpern', 'Talerbad', 'Bademeisterin', 'BAD', 'X', 'X', 'Remote|Onsite in Talerteich'],
  ['Gräfin Goldquak', 'FEDER', 'Federleichte Finanzen', 'Sparplan', 'Erbsenzähler', 'ERBSE', 'X', 'X', 'Remote|Onsite in Federfels'],
  ['Wolkenwäscherei Flausch', 'WOLKE', 'Wetter mit Weichspüler', 'Schonwaschgang', 'Wolkenwart', 'WOLLE', 'X', 'X', 'Remote|Onsite in Nieselheim'],
  ['Wolkenwäscherei Flausch', 'WOLKE', 'Wetter mit Weichspüler', 'Regenbogen', 'Farbsortiererin', 'BUNT', 'X', 'X', 'Remote|Onsite in Nieselheim'],
  ['Baron von Brösel', 'KEKS', 'Krümelloses Knuspern', 'Keksstatik', 'Knusperprüfer', 'KNACK', 'X', 'X', 'Remote|Onsite in Zwiebacken'],
  ['Baron von Brösel', 'KEKS', 'Krümelloses Knuspern', 'Bruchtest', 'Probebiss', 'BISS', 'X', 'X', 'Remote|Onsite in Zwiebacken'],
  ['Schneckenpost Eilig', 'SCHLEIM', 'Express bis übermorgen', 'Spurplanung', 'Tempoberater', 'TEMPO', 'X', 'X', 'Remote|Onsite in Kriechfurt'],
  ['Schneckenpost Eilig', 'SCHLEIM', 'Express bis übermorgen', 'Turbohaus', 'Hausmeister', 'HAUS', 'X', '', 'Remote|Onsite in Kriechfurt'],
  ['Kicherbüro', 'BÜRO-ORDNUNG', 'Zentrale für Unsinn – Admin', 'Ablage', 'Papierbändiger', 'PAPIER', '', 'X', 'Remote|Onsite in Faxenhausen'],
  ['Kicherbüro', 'BÜRO-WISSEN', 'Quatschakademie', 'Fortbildung', 'Scherzlehrling', 'WITZ', '', 'X', 'Remote|Onsite in Faxenhausen'],
];
const columns = ['Kunde', 'ProjektID', 'Projekt', 'Arbeitspaket', 'Rolle', 'Rollencode', 'Fakturierbar', 'NichtFakturierbar', 'Orte'];
const budgetColumns = ['Budget', 'Kunden', 'Suchbegriffe', 'Ab'];
const rollColumns = ['Datum', 'Tage', 'Art', 'Gebucht', 'SaldoNach', 'Beleg', 'Kommentar'];

// Monatlicher Schwerpunkt, zweites Vorhaben, interne Zeit und zusätzliche Projektstunden.
const phases = [
  ['ERBSE', 'KLANG', 1.25, 0, 'Inventur der Glückspfennige', 'Klimperkataster anlegen'],
  ['KLANG', 'BAD', 1, 0.25, 'Münzen nach Tonlage sortieren', 'Tiefenmesser in Talern eichen'],
  ['BAD', 'SCHATZ', 0.5, 0.75, 'Probebaden im Kleingeld', 'Schatzkammer abnehmen'],
  ['WOLLE', 'TEMPO', 1, 0, 'Fleckenkarte für Gewitterwolken', 'Schleichwege vermessen'],
  ['WOLLE', 'BUNT', 0.5, 0.25, 'Schleudergang für Schäfchenwolken', 'Pastellregen mischen'],
  ['BUNT', 'KNACK', 0.5, 0.5, 'Doppelregenbogen ausrollen', 'Keksfundament berechnen'],
  ['TEMPO', 'HAUS', 0.75, 0.25, 'Eilpost auf Salatblättern', 'Windkanal für Schneckenhäuser'],
  ['HAUS', 'BISS', 1.25, 0, 'Briefkasten im Erdgeschoss', 'Eiswaffel auf Knusperdauer prüfen'],
  ['TEMPO', 'ERBSE', 0.25, 0.75, 'Expresslinie in Betrieb nehmen', 'Porto in Erbsen abrechnen'],
  ['KNACK', 'BISS', 0.75, 0, 'Tragende Lebkuchenwände', 'Krümeltest auf Samt'],
  ['BISS', 'KNACK', 0.5, 0.5, 'Spekulatius zur Abnahme vorlegen', 'Keksbrücke eröffnen'],
  ['SCHATZ', 'BUNT', 0.5, 0.25, 'Talerstapel zum Jahresende zählen', 'Nordlichter bügeln'],
];
const vacations = [
  ['01-02', '01-05'], ['04-07', '04-10'], ['05-15', '05-15'], ['08-03', '08-14'],
  ['10-26', '10-30'], ['12-24', '12-31'],
];

function fillYear(add) {
  let workday = 0;
  for (let date = '2026-01-01'; date <= '2026-12-31'; date = addDays(date, 1)) {
    // Die beiden handgeschriebenen Dezemberwochen enthalten bereits alle Buchungen.
    if (date >= '2026-12-07' && date <= '2026-12-20') continue;
    const hours = sollOf(date);
    if (!hours) continue;
    if (vacations.some(([start, end]) => date.slice(5) >= start && date.slice(5) <= end)) {
      add(date, null, hours, 'Urlaub am Stillen Tümpel', '', false, 'Urlaub');
      continue;
    }
    const month = Number(date.slice(5, 7));
    const [main, second, admin, extra, task, support] = phases[month - 1];
    const n = workday++;
    const onsite = n % 5 === 1 || n % 7 === 3;
    const travel = onsite ? [0.5, 1, 0.75][n % 3] : 0;
    const internal = admin + [-0.25, 0, 0.25, 0][n % 4];
    const additional = n % 2 ? extra * 2 : 0;
    const followUp = [1.5, 2.25, 0, 3, 1][n % 5];
    const stage = ['Entwurf', 'Praxistest', 'Feinschliff'][Math.min(2, Math.floor((Number(date.slice(8)) - 1) / 10))];
    if (travel) add(date, main, travel, 'Anreise mit dem Seifenblasenexpress', '', true, 'Reise');
    add(date, main, hours + additional - internal - travel - followUp,
      `${task} · ${stage}`, `${main}-${100 + n}`, onsite);
    if (followUp) add(date, second, followUp, support, `${second}-${500 + n}`);
    if (internal) {
      const training = n % 3 === 0;
      add(date, training ? 'WITZ' : 'PAPIER', internal,
        training ? 'Wortspiele für Fortgeschrittene' : 'Lose Enden alphabetisch sortieren');
    }
  }
}

function init() {
  if (!initialize()) return;
  const { own } = require('./data');
  const monday = '2026-12-14';
  const date = n => addDays(monday, n);
  function table(name, header, rows) {
    const records = own ? [] : rows.map(row => Object.fromEntries(header.map((key, i) => [key, row[i]])));
    write(name, writeCsv(header, records));
  }
  table('projekte.csv', columns, projects);
  table('budget.csv', budgetColumns, [
    ['Goldquak', 'Gräfin Goldquak', 'Goldquak', ''],
    ['Flausch', 'Wolkenwäscherei Flausch', 'Flausch', ''],
  ]);
  table('rollstunden.csv', rollColumns, [
    [date(-2), '0,25', 'Gutschrift', date(-1), '0,25', 'ROLLE-1', 'Eilzustellung am Samstag'],
  ]);
  if (own) return store.save([]);

  const targets = new Map(store.loadProjects().map(p => [p.roleCode, p]));
  const bookings = [];
  function add(dateStr, role, hours, text, internal = '', onsite = false, kind) {
    const p = targets.get(role);
    const id = String(bookings.length + 1).padStart(3, '0');
    const local = dateStr > monday && dateStr <= date(4);
    bookings.push({
      id: `beispiel-${id}`, date: dateStr, target: p?.key || '', hours, descInvoice: text, descInternal: internal,
      project: kind === 'Urlaub' ? 'Urlaub' : '',
      location: p?.locations[Number(onsite)] || '', kind: kind || (p.billable ? 'fakturiert' : 'nicht fakturiert'),
      status: local ? 'lokal' : 'gebucht', ledgerStatus: local ? '' : dateStr < date(-2) || !p ? 'fest' : 'frei',
      ledgerNo: local ? '' : `BUCH-${id}`, created: local ? `${dateStr}T08:00:00.000Z` : '',
    });
  }
  const book = (day, ...args) => add(date(day), ...args);
  book(-7, 'KLANG', 5, 'Klimperproben für den Westflügel', 'FORECAST');
  book(-7, 'WOLLE', 3, 'Donner im Schonprogramm');
  book(-6, 'TEMPO', 4, 'Stau auf dem Salatblatt untersuchen', 'SPUR-21', true);
  book(-6, 'BISS', 4, 'Sollbruchstelle im Butterkeks');
  book(-5, 'BUNT', 3, 'Reserve für verblasste Bögen', 'FORECAST');
  book(-5, 'BAD', 6, 'Sprungbrett für Kleingeld abnehmen', 'BAD-11', true);
  book(-4, 'ERBSE', 5, 'Zinseszins in Erbsen umrechnen');
  book(-4, 'PAPIER', 2, 'Filz unter die Münzrutsche kleben', 'Goldquak');
  book(-4, 'PAPIER', 1, 'FZA');
  book(-3, 'KNACK', 5.5, 'Traglast der Keksdose messen');
  book(-3, 'WITZ', 2.5, 'Pausen in Pointen einbauen');
  book(-2, 'HAUS', 2, 'Expressbrief an die Schildkröte');
  book(0, 'KLANG', 1, 'Anfahrt mit der Talerfähre', '', true, 'Reise');
  book(0, 'BAD', 4, 'Wellenhöhe bei Münzeinwurf messen', 'BAD-12', true);
  book(0, 'TEMPO', 3, 'Umleitung um die Gießkanne');
  book(1, 'WOLLE', 3.75, 'Schrumpfwolken in Form ziehen', 'FLAUM-17', true);
  book(1, 'BISS', 2.75, 'Zweiter Probebiss zur Sicherheit');
  book(1, 'PAPIER', 1.5, 'Blau und Indigo trennen', 'Flausch');
  book(2, 'HAUS', 2, 'Spoiler am Schneckenhaus testen', 'SPUR-22', true);
  book(2, 'SCHATZ', 3.5, 'Taler nach Tonhöhe stapeln', 'GOLD-44', true);
  book(2, 'BUNT', 2.5, 'Regenbogen links auf rechts drehen');
  book(3, 'KNACK', 4.25, 'Bröselbrücke bei Seitenwind prüfen', '', true);
  book(3, 'ERBSE', 2, 'Notgroschen verstecken');
  book(3, 'WITZ', 1.75, 'Grundkurs im Ernstbleiben');
  book(4, 'BUNT', 3, 'Farben zum Trocknen aufhängen');
  book(4, 'TEMPO', 2, 'Blitzer für Schrittgeschwindigkeit justieren');
  book(4, 'PAPIER', 1, 'Schallmessung im Südflügel', 'Goldquak');
  fillYear(add);
  store.save(bookings);
}

module.exports = { init, columns, budgetColumns, rollColumns };

  },
  };
  const cache = new Map();
  return function load(name) {
    if (!cache.has(name)) {
      const module = {};
      modules[name](module, load);
      cache.set(name, module.exports);
    }
    return cache.get(name);
  };
})();
const Yats = (() => {
  const prefs = new Map();
  const actions = require('./actions');
  require('./init').init();

  // Reports share only the current main tab's data. Opening a report directly
  // starts a separate demo, and reloading the main tab creates a fresh instance.
  const report = document.getElementById('back');
  const parentUrl = new URL('./', location.href).href;
  function source() {
    if (!report || !window.opener || window.opener.closed) return actions;
    try {
      const url = new URL(window.opener.location.href);
      if (url.href.split(/[?#]/)[0].replace(/index\.html$/, '') === parentUrl) {
        return window.opener.yatsReports || actions;
      }
    } catch (err) {
      if (err.name !== 'SecurityError') throw err;
    }
    return actions;
  }
  if (!report) {
    window.yatsReports = { entries: actions.entries, analysis: actions.analysis, budget: actions.budget };
    const reset = document.getElementById('powerOff');
    reset.title = 'Demo zurücksetzen';
    reset.setAttribute('aria-label', reset.title);
    reset.textContent = '↺';
  }
  window.addEventListener('pageshow', event => {
    if (event.persisted) location.reload();
  });
  return {
    demo: true,
    preferences: {
      getItem: key => prefs.get(key) ?? null,
      setItem: (key, value) => prefs.set(key, value),
    },
    async call(name, payload) {
      return source()[name](payload);
    },
  };
})();
