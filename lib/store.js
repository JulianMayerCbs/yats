// Zentrale Buchungstabelle buchungen.csv – die „Datenbank“ von YATS.
//
// Eine Zeile = eine Buchung = (sobald in SAP) genau eine SAP-Zeile. Spalten siehe COLUMNS.
// Status:
//   lokal       nur in YATS erfasst, noch nicht in SAP                          (editierbar)
//   übertragen  über die Oberfläche in SAP eingegeben, SAP-Nr. noch unbekannt (Rückfallweg)
//   sap         in SAP gebucht (SapNr gesetzt)
//   löschen     in SAP gebucht und zum Löschen vorgemerkt – wird beim nächsten Übertragen in SAP gelöscht
//   ändern      in SAP gebucht, neue Dauer und/oder neue Texte vorgemerkt – Update beim Übertragen.
//               Stunden/TextRechnung/TextIntern = neu, SapStunden = Dauer in SAP, SapTexte = JSON [Rechnung, Intern]
//               in SAP (nur gefüllt, wenn ein Text geändert wurde).
// Eigene Buchungen erkennt man an „Erstellt“ (Zeitpunkt der Anlage in YATS); reine SAP-Buchungen haben es leer.
// Kunde/Projekt sind lesbare Kopien für Excel und für Zeilen ohne Ziel (Abwesenheiten, alte Projekte);
// alles Weitere (Arbeitspaket, Rolle …) ergibt sich aus „Ziel“ und projekte.csv.
const data = require('./data');
const { parseCsv } = require('./csv');

const BOOKINGS_CSV = 'buchungen.csv';
const PROJECTS_CSV = 'projekte.csv';

const COLUMNS = ['Id', 'Status', 'Datum', 'Stunden', 'Stundenart', 'Ziel', 'Ort', 'TextRechnung', 'TextIntern',
  'Kunde', 'Projekt', 'SapNr', 'SapStatus', 'Erstellt', 'SapStunden', 'SapTexte'];
const STATUS = ['lokal', 'übertragen', 'sap', 'löschen', 'ändern'];

// Stundenart ↔ SAP-Lohnart (AWART); bei jedem Zugriff aus den Einstellungen, die die Einrichtung ergänzen kann
const awartKinds = () => data.settings.sap?.kinds || {};
const WORK_KINDS = ['fakturiert', 'nicht fakturiert', 'Reise'];
const kindOf = awart => awartKinds()[awart] || `Abwesenheit ${awart || ''}`.trim();
// Ältere Zeilen „Abwesenheit <Lohnart>“ auf den heutigen Namen bringen, sobald die Lohnart einen hat
const normKind = k => { const m = /^Abwesenheit (\d{4})$/.exec(k || ''); return m && awartKinds()[m[1]] ? awartKinds()[m[1]] : k; };

// --- Projektliste ---------------------------------------------------------
function targetKey(p) { return [p.ProjektID, p.Arbeitspaket, p.Rollencode].join('|'); }

function loadProjects() {
  return parseCsv(data.read(PROJECTS_CSV), ';', true).map(r => ({
    key: targetKey(r),
    bookable: r.Buchbar !== 'Nein',
    customer: r.Kunde,
    projectId: r.ProjektID,
    project: r.Projekt,
    salesOrder: r.Kundenauftrag,
    lead: r.Projektleiter,
    phase: r.Phase,
    activity: r.Aktivitaet,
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

// Vorgemerkte Änderung einer SAP-Buchung: Dauer und/oder Texte weichen vom Stand in SAP ab
const textChanged = b => !!b.sapTexts && (b.sapTexts[0] !== (b.descInvoice || '') || b.sapTexts[1] !== (b.descInternal || ''));
const hoursChanged = b => b.sapHours != null && Math.abs(b.sapHours - b.hours) > 1e-9;
// Status nach einer Vormerkung neu bestimmen: noch etwas offen → ändern, sonst wieder sap (Vormerkfelder leeren)
function settle(b) {
  if (!textChanged(b)) b.sapTexts = null;
  if (!hoursChanged(b)) b.sapHours = null;
  if (b.sapTexts || b.sapHours != null) { b.status = 'ändern'; if (b.sapHours == null) b.sapHours = b.hours; }
  else b.status = 'sap';
}
// Zurück auf den Stand in SAP (Dauer und Texte)
function revert(b) {
  if (b.sapHours != null) b.hours = b.sapHours;
  if (b.sapTexts) [b.descInvoice, b.descInternal] = b.sapTexts;
  b.sapHours = null; b.sapTexts = null; b.status = 'sap';
}
const num = s => {
  const v = parseFloat(String(s ?? '').replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};
const fmt = n => (n ? n.toFixed(2).replace('.', ',') : '');

// Buchung so, wie Oberfläche und Skripte sie sehen (inkl. abgeleiteter Felder)
function fromRow(r, projects) {
  const hours = num(r.Stunden);
  const kind = normKind(r.Stundenart) || 'fakturiert';
  const p = projects.get(r.Ziel);
  return {
    id: r.Id,
    status: STATUS.includes(r.Status) ? r.Status : 'lokal',
    source: r.Erstellt ? 'lokal' : 'sap',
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
    sapNo: r.SapNr || '',
    sapStatus: r.SapStatus || '',
    sapHours: r.SapStunden === '' || r.SapStunden == null ? null : num(r.SapStunden), // nur bei Status „ändern“
    sapTexts: parseTexts(r.SapTexte), // [Rechnung, Intern] in SAP – nur bei vorgemerkter Textänderung
  };
}

function toRow(b, projects) {
  const p = projects.get(b.target);
  return {
    Id: b.id, Status: b.status, Datum: b.date, Stunden: fmt(b.hours), Stundenart: b.kind,
    Ziel: b.target || '', Ort: b.location || '', TextRechnung: b.descInvoice || '', TextIntern: b.descInternal || '',
    Kunde: p ? p.customer : (b.customer || ''), Projekt: p ? p.project : (b.project || ''),
    SapNr: b.sapNo || '', SapStatus: b.sapStatus || '', Erstellt: b.created || '',
    SapStunden: b.status === 'ändern' && b.sapHours != null ? fmt(b.sapHours) || '0' : '',
    SapTexte: b.status === 'ändern' && b.sapTexts ? JSON.stringify(b.sapTexts) : '',
  };
}

// --- Laden / Speichern ------------------------------------------------------
function cell(v) {
  v = v == null ? '' : String(v);
  return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

// Reihenfolge im Tag ist egal: SAP-Buchungen nach SAP-Nr., danach eigene nach Anlage; lückenlos ab 0 h.
function order(a, b) {
  return a.date.localeCompare(b.date) || (a.sapNo ? 0 : 1) - (b.sapNo ? 0 : 1)
    || a.sapNo.localeCompare(b.sapNo) || String(a.created).localeCompare(String(b.created)) || a.id.localeCompare(b.id);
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

function load(projects = projectMap()) {
  const rows = parseCsv(data.read(BOOKINGS_CSV), ';', true);
  if (rows.some(r => !r.Id || !STATUS.includes(r.Status) || !r.Datum || !r.Stunden))
    throw Error('Unvollständige Buchung. Datei und Synchronisation prüfen.');
  return stack(rows.map(r => fromRow(r, projects)));
}

function save(bookings, projects = projectMap()) {
  const sorted = stack(bookings);
  const text = '﻿' + [COLUMNS.join(';'), ...sorted.map(b => {
    const r = toRow(b, projects);
    return COLUMNS.map(c => cell(r[c])).join(';');
  })].join('\r\n') + '\r\n';
  data.write(BOOKINGS_CSV, text);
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
    // Teilzeit/Reise (z. B. aus einer verschobenen SAP-Buchung) bleiben, sonst entscheidet „fakturierbar“
    kind: ['Teilzeit', 'Reise'].includes(e.kind) ? e.kind : e.billable ? 'fakturiert' : 'nicht fakturiert',
    target: e.target, location: e.location || '', descInvoice: e.descInvoice || '', descInternal: e.descInternal || '',
    sapNo: '', sapStatus: '', created: e.created || (prev.get(e.id) || {}).created || new Date().toISOString(),
  }));
  save([...fixed, ...local], projects);
  return local.length;
}

// Nach dem Übertragen. lines: [{ ids, sapNo, sapStatus }] vom direkten Schreibweg → Zeilen einer SAP-Buchung
// werden zu einer Zeile zusammengelegt und sind sofort `sap`. ids ohne SAP-Nr. (Oberflächen-Weg) → `übertragen`.
function markTransferred(ids = [], lines = [], updates = []) {
  const all = load();
  const byId = new Map(all.map(b => [b.id, b]));
  const drop = new Set();
  let n = 0;
  for (const l of lines) {
    const rows = (l.ids || []).map(id => byId.get(id)).filter(b => b && b.status === 'lokal');
    if (!rows.length || !l.sapNo) continue;
    const [first, ...rest] = rows;
    first.hours = rows.reduce((t, b) => t + b.hours, 0);
    Object.assign(first, { status: 'sap', sapNo: l.sapNo, sapStatus: l.sapStatus || '20' });
    rest.forEach(b => drop.add(b));
    n += rows.length;
  }
  for (const id of ids) {
    const b = byId.get(id);
    if (b && b.status === 'lokal') { b.status = 'übertragen'; n++; }
  }
  // Dauer per Update geändert: { id, sapNo (ggf. neu), sapStatus }
  for (const u of updates) {
    const b = byId.get(u.id);
    if (!b || b.status !== 'ändern') continue;
    Object.assign(b, { status: 'sap', sapHours: null, sapTexts: null, sapNo: u.sapNo || b.sapNo, sapStatus: u.sapStatus || b.sapStatus });
    n++;
  }
  save(all.filter(b => !drop.has(b)));
  return n;
}

// SAP-Buchungen zum Löschen vormerken (mark = true) oder die Vormerkung aufheben (mark = false).
// Nur freigegebene, noch nicht genehmigte Buchungen (SAP-Status 10/20) lassen sich löschen.
function markDelete(ids, mark) {
  const set = new Set(ids);
  const all = load();
  let count = 0;
  const refused = [];
  for (const b of all) {
    if (!set.has(b.id)) continue;
    if (mark && b.status === 'ändern') revert(b);
    if (mark && b.status === 'sap' && b.sapNo) {
      if (!['10', '20'].includes(String(b.sapStatus))) { refused.push(b.id); continue; }
      b.status = 'löschen'; count++;
    } else if (!mark && b.status === 'löschen') { b.status = 'sap'; count++; }
  }
  // Vormerkung aufgehoben → zugehörige Kopie einer Verschiebung (noch lokal) entfällt
  const undone = new Set(all.filter(b => set.has(b.id) && b.status === 'sap').map(b => 'move-' + b.sapNo));
  save(all.filter(b => !(undone.has(b.id) && b.status === 'lokal')));
  return { count, refused };
}

// SAP-Buchung ändern (vormerken): auf einen anderen Tag verschieben und/oder die Dauer ändern. Das Original wird zum
// Löschen vorgemerkt, eine lokale Kopie (Id move-<SapNr>) mit neuem Tag/neuer Dauer angelegt. Beim Übertragen:
// Original löschen + Kopie anlegen. Zurück auf Tag und Dauer des Originals hebt beides auf.
// target (optional): auf ein anderes Projekt umbuchen – wie Verschieben: SAP-Zeile löschen + lokale Kopie mit neuem Ziel
function markMove(id, date, hours, target) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Datum fehlt.');
  if (hours != null && !(hours > 0 && Math.abs(hours * 4 - Math.round(hours * 4)) < 1e-9)) throw new Error('Dauer ungültig (Raster 0,25 h).');
  const projects = projectMap();
  const all = load(projects);
  const b = all.find(x => x.id === id);
  if (!b || !b.sapNo || !['sap', 'löschen', 'ändern'].includes(b.status)) throw new Error('Nur SAP-Buchungen lassen sich so ändern.');
  if (!['10', '20'].includes(String(b.sapStatus))) throw new Error('Schon genehmigt – in SAP nicht mehr änderbar.');
  if (!projects.has(b.target)) throw new Error('Kein buchbares Ziel (Abwesenheit oder altes Projekt) – nicht verschiebbar.');
  const copyId = 'move-' + b.sapNo;
  let rest = all.filter(x => !(x.id === copyId && x.status === 'lokal'));
  // Ausgangslage = Stand in SAP (eine vorgemerkte Dauer-Änderung zählt nicht; vorgemerkte Texte bleiben)
  const texts = [b.descInvoice, b.descInternal];
  const sapHours = b.sapHours ?? b.hours;
  const newHours = hours == null ? (rest.find(x => x.id === copyId) || { hours: sapHours }).hours : hours;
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
      descInvoice: texts[0], descInternal: texts[1], sapNo: '', sapStatus: '', created: new Date().toISOString() });
    save(rest, projects);
    return { moved: true, copyId, retargeted: true };
  }
  // gleicher Tag → Update der SAP-Zeile (wie in der App), kein Löschen/Neuanlegen
  if (date === b.date) {
    Object.assign(b, { hours: newHours, sapHours });
    settle(b);
    save(rest, projects);
    return { moved: b.status === 'ändern', updated: b.status === 'ändern' };
  }
  revert(b);
  b.status = 'löschen';
  rest.push({ id: copyId, status: 'lokal', date, hours: newHours, kind: b.kind, target: b.target, location: b.location,
    descInvoice: texts[0], descInternal: texts[1], sapNo: '', sapStatus: '', created: new Date().toISOString() });
  save(rest, projects);
  return { moved: true, copyId };
}

// Texte einer SAP-Buchung ändern (vormerken): Rechnungs- und/oder interner Text. Der Stand in SAP wird in SapTexte gemerkt;
// beim Übertragen schickt tools/sap-write.js ein Update mit den neuen Texten. Zurück auf den SAP-Text hebt die Vormerkung auf.
function markText(id, descInvoice, descInternal) {
  const projects = projectMap();
  const all = load(projects);
  const b = all.find(x => x.id === id);
  if (!b || !b.sapNo || !['sap', 'ändern'].includes(b.status)) throw new Error('Nur SAP-Buchungen lassen sich so ändern.');
  if (!['10', '20'].includes(String(b.sapStatus))) throw new Error('Schon genehmigt – in SAP nicht mehr änderbar.');
  if (descInvoice != null && !String(descInvoice).trim()) throw new Error('Rechnungstext darf nicht leer sein.');
  if (!b.sapTexts) b.sapTexts = [b.descInvoice || '', b.descInternal || ''];
  if (descInvoice != null) b.descInvoice = String(descInvoice);
  if (descInternal != null) b.descInternal = String(descInternal);
  settle(b);
  save(all, projects);
  return { status: b.status };
}

// --- Synchronisation mit der SAP-Time-Entry-App --------------------------------
// rows aus tools/sap-read.js: [SapNr, Datum, Std, Stundenart, SapStatus, Kundenauftrag, Projekt, Kunde,
//                             Arbeitspaket, Leistungsart, VistaRolle, Ort, TextRechnung, TextIntern]
// Im Zeitraum from..to ist SAP maßgeblich: Buchungen werden über die SAP-Nr. abgeglichen und aktualisiert,
// neue angelegt, in SAP gelöschte entfernt. Lokale (noch nicht übertragene) Buchungen bleiben unberührt.
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

function syncSap(from, to, rows, { protectOpen = false } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('from/to fehlen.');
  const targets = loadProjects();
  const pmap = new Map(targets.map(p => [p.key, p]));
  const projects = protectOpen ? targets : targets.filter(p => p.bookable);
  const inRange = b => b.date >= from && b.date <= to;
  const all = load(pmap);
  const bySap = new Map(all.filter(b => b.sapNo).map(b => [b.sapNo, b]));
  const seen = new Set();
  const fresh = [];
  let updated = 0;

  for (const r of rows) {
    const [sapNo, date, hours, awart, sapStatus, salesOrder, project, customer, assignment, lstar, vista, location, text, intText] = r;
    const roleCode = vista ? `${lstar}-${vista}` : lstar;
    const t = projects.find(p => p.roleCode === roleCode && p.salesOrder === salesOrder && p.assignment === assignment)
      || projects.find(p => p.roleCode === roleCode && p.project === project && p.assignment === assignment);
    const s = {
      date, hours: Number(hours), kind: kindOf(awart), location: location || '',
      descInvoice: text || '', descInternal: intText || '', customer: customer || '', project: project || 'Abwesenheit',
      sapNo, sapStatus,
    };
    // Abgleich: SAP-Nr.; sonst eine über die Oberfläche übertragene Buchung (Tag + Ziel + Art + Stunden + Text)
    let b = bySap.get(sapNo);
    if (protectOpen && b && b.status !== 'sap') {
      seen.add(b);
      continue;
    }
    if (!b) b = all.find(x => x.status === 'übertragen' && !x.sapNo && !seen.has(x) && x.date === date
      && t && x.target === t.key && x.kind === s.kind && Math.abs(x.hours - s.hours) < 0.01 && norm(x.descInvoice) === norm(s.descInvoice)
      && (!protectOpen || (x.descInternal === s.descInternal && x.location === s.location && x.descInvoice === s.descInvoice)));
    if (b) {
      if (b.status === 'ändern') {
        // vorgemerkte Dauer/Texte, die SAP noch nicht hat, behalten; SAP-Stand neu merken
        const keep = { hours: b.hours, descInvoice: b.descInvoice, descInternal: b.descInternal, texts: !!b.sapTexts };
        Object.assign(b, s, { target: t ? t.key : b.target, sapHours: s.hours, sapTexts: null });
        b.hours = keep.hours;
        if (keep.texts) {
          b.sapTexts = [s.descInvoice, s.descInternal];
          b.descInvoice = keep.descInvoice; b.descInternal = keep.descInternal;
        }
        settle(b);
      } else {
        Object.assign(b, s, { target: t ? t.key : b.target, status: b.status === 'löschen' ? 'löschen' : 'sap', sapHours: null, sapTexts: null });
      }
      updated++;
    } else {
      b = { id: 'sap-' + sapNo, status: 'sap', ...s, target: t ? t.key : '', created: '' };
      fresh.push(b);
    }
    seen.add(b);
  }
  // Im Zeitraum entfernen: Buchungen mit SAP-Nr., die SAP nicht mehr kennt (dort gelöscht),
  // und reine SAP-Zeilen ohne SAP-Nr. (Altbestand aus dem BW-Export)
  const conflicts = protectOpen ? all.filter(b => inRange(b) && !seen.has(b) && b.status !== 'sap' &&
    (b.sapNo || b.status !== 'lokal')).map(b => ({ date: b.date, status: b.status })) : [];
  const removed = all.filter(b => inRange(b) && !seen.has(b) && (!protectOpen || b.status === 'sap') &&
    (b.sapNo || (!b.created && b.status === 'sap')));
  const gone = new Set(removed);
  const result = [...all.filter(b => !gone.has(b)), ...fresh];
  save(result, pmap);
  return { from, to, sapRows: rows.length, newSap: fresh.length, matched: updated,
    ...(protectOpen && { conflicts }),
    deleted: removed.filter(b => b.sapNo).length, replacedLegacy: removed.filter(b => !b.sapNo).length,
    openLocal: result.filter(b => b.status === 'lokal').length, waiting: result.filter(b => b.status === 'übertragen').length,
    toDelete: result.filter(b => b.status === 'löschen').length, toUpdate: result.filter(b => b.status === 'ändern').length };
}

module.exports = { BOOKINGS_CSV, COLUMNS, get KIND_OF_AWART() { return awartKinds(); }, loadProjects, load, save, saveLocal, markTransferred, markDelete, markMove, markText, syncSap };
