'use strict';

const MIN_HOURS = 10;      // mindestens sichtbare Stunden pro Tag (mehr, wenn gebucht)
const SOLL = 8;            // Sollstunden (hell markiert)
const STEP = 0.25;         // Raster in Stunden
const HOUR_PX = 36;        // muss zu --hour in style.css passen
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const STATUS_TEXT = {
  lokal: 'Nur lokal – noch nicht im SAP-Timesheet',
  'übertragen': 'Ins SAP-Timesheet übertragen – im SAP-Export noch nicht zurück',
  sap: 'In SAP gebucht',
  'löschen': 'Zum Löschen in SAP vorgemerkt – wird beim nächsten Übertragen gelöscht',
  'ändern': 'Änderung (Dauer/Text) vorgemerkt – wird beim nächsten Übertragen in SAP aktualisiert',
};

const SAP_STATUS = { 10: 'in Bearbeitung', 20: 'freigegeben', 30: 'genehmigt', 40: 'abgelehnt', 60: 'storniert' };

// Kundenfarben: BRANDS, brandColors … in brands.js (gemeinsam mit Utilization, Analytics, Pre-Booked)

const state = {
  projects: [],
  byKey: new Map(),
  entries: [],
  updated: null,
  weekStart: mondayOf(new Date()),
  target: null,
  selected: null,
  open: new Set(),
  search: '',
  hours: MIN_HOURS,
};

// --- Hilfsfunktionen -------------------------------------------------------
function store(k, v) {
  try {
    if (v === undefined) return JSON.parse(localStorage.getItem('mts.' + k));
    localStorage.setItem('mts.' + k, JSON.stringify(v));
  } catch { return null; }
}
function mondayOf(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t - y0) / 86400000 + 1) / 7);
}
const dm = d => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.`;
const fmtH = h => (Math.round(h * 100) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 });
const fmtEur = n => n.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
const snap = h => Math.round(h / STEP) * STEP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const $ = id => document.getElementById(id);
const editable = e => e.status === 'lokal';

function colors(key) {
  const p = state.byKey.get(key);
  return brandColors(p && p.customer);
}
function entryColors(e) {
  const p = state.byKey.get(e.target);
  return brandColors((p && p.customer) || e.customer);
}
function styleOf([bg, fg, bd, stripe]) { return `background:${bg};color:${fg};border-color:${bd};border-left-color:${stripe || bd}`; }
function styleFor(key) { return styleOf(colors(key)); }

function leafLabel(p) {
  const multiRole = state.projects.filter(x => x.projectId === p.projectId && x.assignment === p.assignment).length > 1;
  if (p.assignment && multiRole) return `${p.assignment} · ${p.role}`;
  return p.assignment || (multiRole ? p.role : p.project);
}
const shortCustomer = c => String(c || '').replace(/\s+(GmbH(\s*&\s*Co\.?\s*KG)?|AG|SE|KG|e\.\s?V\.)$/i, '');
function shortLabel(key) {
  const p = state.byKey.get(key);
  if (!p) return 'Unbekanntes Ziel';
  const leaf = leafLabel(p);
  return leaf === p.project ? p.project : `${p.project} › ${leaf}`;
}
// Bezeichnung einer Buchung – auch für SAP-Buchungen ohne eindeutiges Ziel
function entryLabel(e) {
  const p = state.byKey.get(e.target);
  if (p) return shortLabel(e.target);
  return [e.project, e.assignment].filter(Boolean).join(' › ') || 'Unbekannt';
}
function entryTitle(e) {
  const p = state.byKey.get(e.target);
  if (p) { const leaf = leafLabel(p); return leaf === p.project ? p.project : leaf; }
  return e.project || 'Unbekannt';
}
function entrySub(e) {
  const p = state.byKey.get(e.target);
  if (p && leafLabel(p) !== p.project) return p.project;
  return e.customer || '';
}
function toast(msg, undoable = false) {
  const t = $('toast');
  t.textContent = msg + (undoable ? ' · Strg+Z = rückgängig' : '');
  t.classList.toggle('undo', undoable);
  t.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), undoable ? 5000 : 2600);
}

// --- Rückgängig (Strg+Z) -------------------------------------------------------
// Merkt sich den Stand der lokalen Buchungen vor jeder Änderung und Löschvormerkungen für SAP-Buchungen.
const undoStack = [];
let lastLocal = '[]', lastPush = 0;
const localJson = () => JSON.stringify(state.entries.filter(editable));
function rememberLocal() {                       // vor dem Speichern aufrufen (Zustand ist schon geändert)
  const now = localJson();
  if (now === lastLocal) return;
  const t = Date.now();
  if (!(undoStack.length && undoStack.at(-1).type === 'local' && t - lastPush < 1500)) // Tippen etc. zusammenfassen
    undoStack.push({ type: 'local', data: lastLocal });
  if (undoStack.length > 100) undoStack.shift();
  lastLocal = now; lastPush = t;
}
async function undo() {
  const h = undoStack.pop();
  if (!h) { toast('Nichts zum Rückgängigmachen'); return; }
  if (h.type === 'local') {
    state.entries = [...state.entries.filter(e => !editable(e)), ...JSON.parse(h.data)];
    lastLocal = h.data;
    if (!state.entries.some(e => e.id === state.selected)) state.selected = null;
    save(true);
    render();
    toast('Rückgängig gemacht');
  } else if (h.type === 'move') {
    await moveSap({ id: h.id }, h.from, true, h.fromHours ?? null);
    toast('Rückgängig gemacht');
  } else if (h.type === 'mark') {
    await markDelete(h.ids, !h.mark, true);
    toast('Rückgängig gemacht');
  }
}

// --- Laden / Speichern -----------------------------------------------------
let revision;
async function change(path, options) {
  const r = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', 'If-Match': revision } });
  if (r.status === 409) {
    saveError = 'Daten geändert. Nicht gespeichert. Seite neu laden.';
    $('dataWarning').textContent = saveError;
    document.querySelector('.main').inert = true;
  }
  if (r.ok) revision = r.headers.get('etag');
  return r;
}
const initTitle = $('sapInit').title, syncTitle = $('sapSync').title, sfTitle = $('sfSync').title;
function showStatus(r) {
  $('dataWarning').textContent = r.warning || '';
  document.querySelector('.main').inert = r.readOnly;
  $('sapSync').hidden = !!r.demo || r.needsInitialization;
  $('sapInit').hidden = !!r.demo || !r.needsInitialization;
  const hint = r.readOnly ? 'Nur Lesen' : !ui.sapEnabled ? 'SAP in der externen config.json einrichten und YATS neu starten.' : '';
  // ohne SAP-Systemwerte erfasst der Initialisierungsdialog die Launchpad-Adresse
  $('sapInit').disabled = !!r.readOnly;
  $('sapSync').disabled = !!hint || !!$('sapBusy').open;
  $('sapInit').title = r.readOnly ? 'Nur Lesen' : initTitle;
  $('sapSync').title = hint || syncTitle;
  $('sfSync').hidden = !!r.demo || !ui.sfEnabled;
  $('sfSync').disabled = !!r.readOnly || !!$('sapBusy').open;
  $('sfSync').title = r.readOnly ? 'Nur Lesen' : sfTitle;
}
async function fetchEntries(stillCurrent = () => true) {
  const response = await fetch('/api/entries');
  const r = await response.json();
  if (!response.ok) throw Error(r.error);
  if (!stillCurrent()) return false;
  revision = response.headers.get('etag');
  showStatus(r);
  state.projects = r.projects;
  state.byKey = new Map(r.projects.map(p => [p.key, p]));
  if (state.target && (!state.byKey.has(state.target) || state.byKey.get(state.target).bookable === false)) state.target = null;
  state.entries = r.entries;
  state.updated = r.updated;
  state.holidays = r.holidays || {};
  state.calendar = r.calendar || {};
  state.rollApproved = r.rollApproved || {};
  lastLocal = localJson(); // Stand von außen (Chat, Sync) ist die neue Grundlage
  return true;
}

async function load() {
  await uiReady;
  await fetchEntries();
  render();
}

let saveTimer, savePending = false, saveError = ''; // solange gespeichert wird, nicht von außen neu laden
let saveQueue = Promise.resolve(), generation = 0;
function save(fromUndo = false) {
  if (!fromUndo) rememberLocal();
  clearTimeout(saveTimer);
  savePending = true;
  const current = ++generation;
  saveTimer = setTimeout(() => { saveQueue = saveQueue.then(async () => {
    if (saveError) { savePending = false; return; }
    try {
      const r = await change('/api/entries', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.entries.filter(editable)),
      });
      if (!r.ok) throw new Error((await r.json()).error || r.status);
      saveError = '';
    } catch (err) {
      saveError = 'Speichern fehlgeschlagen: ' + err.message;
      $('dataWarning').textContent = saveError + ' Bitte neu laden.';
      toast(saveError);
    } finally { if (generation === current) savePending = false; }
  }); }, 250);
}

// SAP-Buchungen zum Löschen vormerken / Vormerkung aufheben (gelöscht wird erst beim nächsten Übertragen)
async function markDelete(ids, mark, fromUndo = false) {
  const r = await change('/api/sap-delete', { method: 'POST',
    body: JSON.stringify({ ids, mark }) }).then(x => x.json());
  if (r.error) { toast('Fehler: ' + r.error); return; }
  if (r.refused && r.refused.length) toast('Schon genehmigt – in SAP nicht mehr löschbar');
  else if (!fromUndo && r.count) {
    undoStack.push({ type: 'mark', ids, mark });
    toast(mark ? 'Zum Löschen in SAP vorgemerkt – passiert erst beim nächsten Übertragen' : 'Löschvormerkung aufgehoben', true);
  }
  await fetchEntries();
  render();
}
// Texte einer SAP-Buchung lassen sich ändern, solange SAP sie nicht genehmigt hat (auch ohne buchbares Ziel, z. B. Admin alt)
const textEditableSap = e => ['sap', 'ändern'].includes(e.status) && e.sapNo && ['10', '20'].includes(String(e.sapStatus));
// Textänderung vormerken – passiert erst beim nächsten Übertragen (Update der SAP-Zeile)
async function markSapText(e, patch) {
  const r = await change('/api/sap-text', { method: 'POST',
    body: JSON.stringify({ id: e.id, ...patch }) }).then(x => x.json());
  if (r.error) { toast('Fehler: ' + r.error); await fetchEntries(); render(); return; }
  toast(r.status === 'ändern' ? 'Textänderung vorgemerkt – passiert erst beim nächsten Übertragen' : 'Wieder wie in SAP – keine Änderung vorgemerkt', true);
  await fetchEntries();
  render();
}
const movableSap = e => ['sap', 'ändern'].includes(e.status) && e.sapNo && state.byKey.has(e.target) && ['10', '20'].includes(String(e.sapStatus));
// SAP-Buchung verschieben (anderer Tag) und/oder Dauer ändern – vorgemerkt, passiert erst beim nächsten Übertragen
async function moveSap(e, date, fromUndo = false, hours = null, target = null) {
  const from = e.date, fromHours = e.hours;
  const r = await change('/api/sap-move', { method: 'POST',
    body: JSON.stringify({ id: e.id, date, hours, target }) }).then(x => x.json());
  if (r.error) { toast('Fehler: ' + r.error); return; }
  if (!fromUndo) {
    undoStack.push({ type: 'move', id: e.id, from, fromHours });
    if (r.retargeted) {
      toast(`Umbuchen auf ${shortLabel(target)} vorgemerkt – passiert erst beim nächsten Übertragen`, true);
      await fetchEntries();
      if (r.copyId) state.selected = r.copyId;
      render();
      return;
    }
    const d = new Date(date + 'T00:00:00');
    const what = [date !== from && `auf ${DAYS[(d.getDay() + 6) % 7]} ${dm(d)}`,
      hours != null && Math.abs(hours - fromHours) > 1e-9 && `auf ${fmtH(hours)} h`].filter(Boolean).join(' und ');
    toast(r.moved ? `${r.updated ? 'Dauer' : 'Ändern'} ${what} vorgemerkt – passiert erst beim nächsten Übertragen` : 'Änderung aufgehoben', true);
  }
  await fetchEntries();
  if (r.copyId) state.selected = r.copyId;
  render();
}
function toggleDelete(e) {
  if (e.status === 'löschen') return markDelete([e.id], false);
  if (e.status === 'ändern') return markDelete([e.id], true); // vorgemerkte Dauer verwerfen und löschen vormerken
  if (e.status !== 'sap' || !e.sapNo) { toast('Übertragen, aber noch nicht aus SAP zurück – erst synchronisieren'); return; }
  if (!['10', '20'].includes(String(e.sapStatus))) { toast('Schon genehmigt bzw. Abwesenheit – in SAP nicht löschbar'); return; }
  return markDelete([e.id], true);
}

// --- Rendering -------------------------------------------------------------
function render() {
  renderBar();
  renderTree();
  renderGrid();
  renderDetail();
}

function weekDates() { return DAYS.map((_, i) => addDays(state.weekStart, i)); }
function weekEntries() {
  const dates = new Set(weekDates().map(iso));
  return state.entries.filter(e => dates.has(e.date));
}

function renderBar() {
  const end = addDays(state.weekStart, 6);
  $('weekLabel').textContent = `KW ${isoWeek(state.weekStart)} · ${dm(state.weekStart)} – ${dm(end)}${end.getFullYear()}`;
  const list = weekEntries();
  const sum = list.reduce((s, e) => s + e.hours, 0);
  const open = list.filter(e => e.status !== 'sap').reduce((s, e) => s + e.hours, 0);
  const target = [0, 1, 2, 3, 4, 5, 6].reduce((t, i) => t + sollOfDate(iso(addDays(state.weekStart, i))).soll, 0);
  $('weekSum').innerHTML = `Woche ${fmtH(sum)} / ${fmtH(target)} h` +
    (open ? ` · <span class="openmark">${fmtH(open)} h nicht in SAP</span>` : '');
  $('weekSum').title = state.updated ? `buchungen.csv, Stand ${new Date(state.updated).toLocaleString('de-DE')}` : '';
}

// Ziele der letzten zwei Wochen (eigene und aus SAP), zuletzt genutzte zuerst, höchstens 10.
// „Genutzt“ = Buchungstag oder – bei eigenen Buchungen – Anlagetag, je nachdem was jünger ist.
function recentTargets() {
  const since = new Date(); since.setDate(since.getDate() - 14);
  const from = iso(since);
  const last = new Map();
  for (const e of state.entries) {
    if (!state.byKey.has(e.target) || e.absence > 0 || e.target.endsWith('|' + ui.partTimeRole)) continue;
    const used = [e.date, e.source === 'lokal' ? (e.created || '').slice(0, 10) : ''].sort().pop();
    if (used < from) continue;
    const cur = last.get(e.target);
    if (!cur || used > cur.used || (used === cur.used && e.hours > cur.hours)) last.set(e.target, { used, hours: e.hours });
  }
  return [...last].sort((a, b) => b[1].used.localeCompare(a[1].used) || b[1].hours - a[1].hours)
    .map(([k]) => k).slice(0, 10);
}

function renderTree() {
  const sel = $('selected');
  if (state.target) {
    const p = state.byKey.get(state.target);
    sel.style.cssText = styleFor(state.target);
    sel.innerHTML = `<div class="lbl">Gewählt · ${esc(p.customer)}</div><div>${esc(shortLabel(state.target))}</div>`;
  } else {
    sel.style.cssText = 'border:2px dashed var(--border-strong)';
    sel.innerHTML = '<div class="muted">Noch kein Projekt gewählt</div>';
  }

  const words = state.search.toLowerCase().split(/\s+/).filter(Boolean);
  const match = p => words.every(w =>
    [p.customer, p.project, p.assignment, p.role, p.projectId].join(' ').toLowerCase().includes(w));
  const html = [];
  const leaf = (key, cls, label, sub = '') => {
    if (state.byKey.get(key).bookable === false) {
      html.push(`<div class="node historical ${cls}" aria-disabled="true" title="${esc(shortLabel(key))} · nicht mehr buchbar">
        <span class="chev"></span><span class="name">${esc(label)}</span><span class="sub">nicht buchbar</span></div>`);
      return;
    }
    const [, , bd] = colors(key);
    const name = `<span class="name">${esc(label)}</span>`;
    html.push(`<div class="node leaf ${cls}${key === state.target ? ' active' : ''}" data-key="${esc(key)}" title="${esc(state.byKey.get(key).customer + ' · ' + shortLabel(key))}">
      <span class="chev"></span><span class="dot" style="background:${bd}"></span>
      ${name}${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</div>`);
  };

  if (!words.length) {
    const recent = recentTargets();
    if (recent.length) {
      html.push('<div class="group">Zuletzt genutzt</div>');
      // nach Kunde gruppiert; Kunden in der Reihenfolge ihrer zuletzt genutzten Ziele
      const byCust = new Map();
      for (const k of recent) {
        const c = state.byKey.get(k).customer;
        if (!byCust.has(c)) byCust.set(c, []);
        byCust.get(c).push(k);
      }
      // als Baum: Kunde › Projekt › Arbeitspaket/Rolle, immer aufgeklappt
      for (const [cust, keys] of byCust) {
        html.push(`<div class="rcust" title="${esc(cust)}">${esc(shortCustomer(cust))}</div>`);
        const byProj = new Map();
        for (const k of keys) {
          const pid = state.byKey.get(k).projectId;
          if (!byProj.has(pid)) byProj.set(pid, []);
          byProj.get(pid).push(k);
        }
        for (const ks of byProj.values()) {
          const p0 = state.byKey.get(ks[0]);
          if (ks.length === 1 && leafLabel(p0) === p0.project) { leaf(ks[0], 'l2', p0.project); continue; }
          const [, , bd] = colors(ks[0]);
          html.push(`<div class="node l2 rproj"><span class="chev"></span><span class="dot" style="background:${bd}"></span>
            <span class="name">${esc(p0.project)}</span></div>`);
          ks.forEach(k => leaf(k, 'l3', leafLabel(state.byKey.get(k))));
        }
      }
    }
  }
  html.push(`<div class="group">${words.length ? 'Treffer' : 'Kunden'}</div>`);

  const customers = [...new Set(state.projects.map(p => p.customer))]
    .sort((a, b) => (a.startsWith('cbs') - b.startsWith('cbs')) || a.localeCompare(b));
  for (const cust of customers) {
    const custRows = state.projects.filter(p => p.customer === cust && match(p));
    if (!custRows.length) continue;
    const cOpen = words.length || state.open.has('c:' + cust);
    html.push(`<div class="node l1" data-open="c:${esc(cust)}"><span class="chev">${cOpen ? '▾' : '▸'}</span>
      <span class="name">${esc(cust)}</span></div>`);
    if (!cOpen) continue;
    for (const pid of [...new Set(custRows.map(p => p.projectId))]) {
      const rows = custRows.filter(p => p.projectId === pid);
      const p0 = rows[0];
      if (rows.length === 1 && leafLabel(p0) === p0.project) { leaf(p0.key, 'l2', p0.project); continue; }
      const pOpen = words.length || state.open.has('p:' + pid);
      const [, , bd] = colors(p0.key);
      html.push(`<div class="node l2" data-open="p:${esc(pid)}"><span class="chev">${pOpen ? '▾' : '▸'}</span>
        <span class="dot" style="background:${bd}"></span><span class="name">${esc(p0.project)}</span>
        <span class="sub">${rows.length}</span></div>`);
      if (pOpen) rows.forEach(p => leaf(p.key, 'l3', leafLabel(p)));
    }
  }
  $('tree').innerHTML = html.join('');
}

// Blöcke eines Tages lückenlos ab 0 h stapeln (Reihenfolge = aktuelle Position)
function compact(date) {
  const day = state.entries.filter(e => e.date === date)
    .sort((a, b) => a.start - b.start || String(a.created || '').localeCompare(String(b.created || '')));
  let t = 0;
  for (const e of day) { e.start = t; t += e.hours; }
  return day;
}
// Nur die Positionen im DOM nachziehen (während Ziehen/Längenänderung)
function relayout(date) {
  const col = document.querySelector(`.col[data-date="${date}"]`);
  for (const e of compact(date)) {
    const el = col && col.querySelector(`.blk[data-id="${CSS.escape(e.id)}"]`);
    if (el) el.style.top = e.start * HOUR_PX + 'px';
  }
}

function renderGrid() {
  // Vorwoche (oben, Kopierbasis) und aktuelle Woche: gleich groß, beide voll bearbeitbar
  const dates = weekDates();
  const show = store('showPrev') !== false;
  const pdates = dates.map(d => addDays(d, -7));
  [...dates, ...(show ? pdates : [])].forEach(d => compact(iso(d)));
  const list = weekEntries();
  const pset = new Set(pdates.map(iso));
  const prevEntries = state.entries.filter(e => pset.has(e.date));
  const plist = show ? prevEntries : [];
  const days = weekStats(dates, list);
  const prevDays = weekStats(pdates, prevEntries);
  renderFzaBalance([...prevDays, ...days]);
  state.hours = Math.max(MIN_HOURS, Math.ceil([...list, ...plist].reduce((m, e) => Math.max(m, e.start + e.hours), 0)));

  $('dayHeads').innerHTML = `<div class="kw">KW ${isoWeek(dates[0])}${weekUtilHtml(days)}</div>` + headsHtml(days);
  $('grid').innerHTML = gridHtml(dates, list, state.hours);

  $('prevHeads').className = 'grid heads prevheads' + (show ? '' : ' off');
  $('prevHeads').innerHTML = `<div class="kw toggle" title="Vorwoche ein-/ausblenden">${show ? '▾' : '▸'} KW ${isoWeek(pdates[0])}${show ? weekUtilHtml(prevDays) : ''}</div>`
    + (show ? headsHtml(prevDays) : '<div class="day toggle muted" style="grid-column: 2 / -1">Vorwoche einblenden</div>');
  $('gridPrev').innerHTML = show ? gridHtml(pdates, plist, state.hours) : '';

  const words = findWords();
  const hits = words.length ? [...list, ...plist].filter(e => findHit(e, words)) : [];
  $('findCount').textContent = words.length ? `${hits.length} Treffer · ${fmtH(hits.reduce((s, e) => s + e.hours, 0))} h` : '';
  $('find').classList.toggle('nohit', words.length > 0 && !hits.length);
}

// Suche (Kopfzeile): alle Wörter müssen vorkommen, Groß-/Kleinschreibung egal
const findWords = () => String(state.find || '').toLowerCase().split(/\s+/).filter(Boolean);
function findHit(e, words) {
  const p = state.byKey.get(e.target) || {};
  const hay = [entryLabel(e), e.customer, p.customer, e.project, p.project, e.assignment, p.assignment, e.role, p.role,
    e.kind, e.location, e.descInvoice, e.descInternal, e.sapNo && e.sapNo.replace(/^0+/, ''), e.status]
    .filter(Boolean).join(' ').toLowerCase();
  return words.every(w => hay.includes(w));
}
function findCls(e) {
  const words = findWords();
  return words.length ? (findHit(e, words) ? ' hit' : ' miss') : '';
}

// Kennzahlen eines Tages wie in der Auswertung (lib/analysis.js):
//   Billable-Quote (fakturiert + Reise) / (Soll − Abwesenheit), Soll 8 h je Werktag (Feiertage 0 bzw. 4 h) minus Teilzeit;
//   FZV = fakturiert + Reise über dem Soll, FZA = Buchung „FZA“ (zählt wie Abwesenheit);
//   Rollstunden an freien Tagen (Soll 0): fakturiert + internationale Reise (höchstens 8 h). Künftige Tage: Quote „–“.
const UTIL_GOOD = 0.8; // ab dieser Quote grün
const TRAVEL_CAP = 8;
// Vorausbuchung: FORECAST im internen oder Rechnungstext (wie lib/forecast.js) – zählt nicht in FZV und Rollstunden
const isForecast = e => /\bFORECAST\b/.test(e.descInternal || '') || /\bFORECAST\b/.test(e.descInvoice || '');
const hasFzaText = e => /^\s*FZA\b/i.test(e.descInvoice || '');
// Reise auf Kundenkosten: Kundenauftrag (Projekt „C-…“); ohne Ziel: Kunde außerhalb von cbs. Interne Reise („I-…“) zählt nicht.
const isCustomerTravel = e => {
  const id = String(e.target || '').split('|')[0];
  return id ? !id.startsWith('I-') : !/^cbs\b/i.test(e.customer || '');
};
const isIntlTravel = e => /^others$/i.test(e.location || '')
  || `${e.descInvoice || ''} ${e.descInternal || ''}`.toLowerCase().split(/\W+/)
    .some(w => ui.travelKeywords.some(term => w === term.toLowerCase()));
function sollOfDate(date) {
  const cal = (state.calendar || {})[date]; // Soll laut SAP-Kalender (beim Sync abgeglichen)
  if (cal) return { soll: cal.soll, holiday: cal.holiday || '' };
  const wd = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const hol = (state.holidays || {})[date];
  return { soll: wd >= 5 ? 0 : hol ? hol.soll : SOLL, holiday: hol ? hol.name : '' };
}
function utilOf(date, day) {
  const s = sollOfDate(date);
  let soll = s.soll;
  const u = { date, holiday: s.holiday, future: date > iso(new Date()), free: !soll, soll: 0, billed: 0, absence: 0, base: 0,
    fzv: 0, fza: 0, roll: 0, approved: (state.rollApproved || {})[date] || 0 };
  let teilzeit = 0, intl = 0, forecast = 0;
  for (const e of day) {
    const kind = ['fakturiert', 'nicht fakturiert', undefined, ''].includes(e.kind) ? (e.billable ? 'fakturiert' : 'nicht fakturiert') : e.kind;
    if (!soll) { // freier Tag: Rollstunden
      if (kind === 'fakturiert' && !isForecast(e)) u.roll += e.hours;
      else if (kind === 'Reise' && isIntlTravel(e)) intl += e.hours;
      continue;
    }
    if (kind === 'nicht fakturiert' && hasFzaText(e)) { u.fza += e.hours; u.absence += e.hours; }
    else if (kind === 'fakturiert' || (kind === 'Reise' && isCustomerTravel(e))) { u.billed += e.hours; if (kind === 'fakturiert' && isForecast(e)) forecast += e.hours; }
    else if (kind === 'Teilzeit') teilzeit += e.hours;
    else if (kind !== 'nicht fakturiert' && kind !== 'Reise') u.absence += e.hours; // interne Reise: wie nicht fakturiert
  }
  u.roll += Math.min(intl, TRAVEL_CAP);
  if (!soll) return u;
  u.soll = soll = Math.max(0, soll - teilzeit);
  u.absence = Math.min(u.absence, soll);
  u.base = soll - u.absence;
  if (soll) u.fzv = Math.max(0, u.billed - forecast - u.base);
  return u;
}
const pct = (num, den) => `${Math.round(num / den * 100)} %`;
const utilCls = (num, den) => (num / den >= UTIL_GOOD ? 'good' : '');
const signed = (n, sign) => `${n < 0 ? '−' : sign}${fmtH(Math.abs(n))}`;

function weekStats(dates, list) {
  return dates.map(d => {
    const date = iso(d);
    const day = list.filter(e => e.date === date);
    return { d, day, util: utilOf(date, day) };
  });
}

function renderFzaBalance(days) {
  const start = days[0].d, end = days.at(-1).d;
  const startYear = start.getFullYear() === end.getFullYear() ? '' : start.getFullYear();
  const total = days.reduce((sum, { util }) => sum + util.fzv - util.fza, 0);
  const hours = Math.round(total * 100) / 100;
  const period = $('fzaPeriod');
  const range = `${dm(start)}${startYear} – ${dm(end)}${end.getFullYear()}`;
  const value = $('fzaValue');
  const text = `${signed(hours, hours > 0 ? '+' : '')} h`;
  if (period.textContent !== range) period.textContent = range;
  if (value.textContent !== text) {
    value.textContent = text;
    value.className = hours > 0 ? 'positive' : hours < 0 ? 'negative' : '';
  }
}

function weekUtilHtml(days) {
  let billed = 0, base = 0, roll = 0;
  for (const { util: u } of days) {
    if (!u.future) { billed += u.billed; base += u.base; }
    roll += u.roll;
  }
  const tip = [base ? `Billable-Quote bis heute: ${fmtH(billed)} h von ${fmtH(base)} h` : '',
    `Rollstunden ${fmtH(roll)} h`].filter(Boolean).join('&#10;');
  return base ? ` <span class="util ${utilCls(billed, base)}" title="${tip}">${pct(billed, base)}</span>` : ` <span class="util muted" title="${tip}">&nbsp;</span>`;
}

function headsHtml(days) {
  const today = iso(new Date());
  return days.map(({ d, day, util: u }, i) => {
    const date = u.date;
    const sum = day.reduce((s, e) => s + e.hours, 0);
    const open = day.filter(e => e.status !== 'sap').reduce((s, e) => s + e.hours, 0);
    // Soll des Tages laut SAP-Kalender (z. B. Heiligabend/Silvester 4 h); abweichend von 8 h als „x / Soll h“
    const target = sollOfDate(date).soll;
    const hCls = !target ? '' : sum > target ? 'over' : (sum === target ? 'ok' : '');
    const parts = [`<span class="h ${hCls}" title="Soll laut SAP-Kalender: ${fmtH(target)} h">${fmtH(sum)}${target && target !== SOLL ? ` / ${fmtH(target)}` : ''} h</span>`];
    if (open && open !== sum) parts.push(`<span class="openmark" title="noch nicht in SAP">${fmtH(open)} offen</span>`);
    if (u.free) {
      if (u.holiday) parts.push(`<span class="muted" title="${esc(u.holiday)}">Feiertag</span>`);
      if (u.roll) {
        const ok = u.approved * 8 >= u.roll - 0.01;
        parts.push(`<span class="roll" title="Rollstunden: fakturiert + internationale Reise an freien Tagen · ${ok ? 'genehmigt' : u.approved ? `${fmtH(u.approved * 8)} h genehmigt` : 'noch nicht genehmigt'}">Roll +${fmtH(u.roll)}${ok ? ' ✓' : ''}</span>`);
      }
    } else if (u.base) {
      parts.push(u.future ? '<span class="util muted" title="Billable-Quote zählt ab dem Tag selbst">–</span>'
        : `<span class="util ${utilCls(u.billed, u.base)}" title="Billable-Quote: ${fmtH(u.billed)} h fakturiert/Reise von ${fmtH(u.base)} h (Soll − Abwesenheit)">${pct(u.billed, u.base)}</span>`);
    }
    return `<div class="day${date === today ? ' today' : ''}${u.free ? ' free' : ''}"><span class="dt">${DAYS[i]} ${dm(d)}</span>
      <span class="kpi">${parts.join('<i>·</i>')}</span></div>`;
  }).join('');
}

// Stundenleiste + 7 Tagesspalten
function gridHtml(dates, list, nHours) {
  const px = HOUR_PX;
  const hours = [`<div class="hours" style="height:${nHours * px}px">`];
  for (let h = 0; h <= nHours; h++) hours.push(`<span style="top:${h * px}px">${h}</span>`);
  hours.push('</div>');
  const cols = dates.map((d, i) => {
    const date = iso(d);
    const target = sollOfDate(date).soll; // Soll laut SAP-Kalender: hell bis zum Soll, Linie am Soll-Ende
    const slots = Array.from({ length: nHours }, (_, h) =>
      `<div class="slot ${h < target ? 'soll' : 'extra'}${target && h === target ? ' eight' : ''}"></div>`).join('');
    const blocks = list.filter(e => e.date === date).map(e => blockHtml(e)).join('');
    return `<div class="col${i >= 5 || !target ? ' weekend' : ''}" data-date="${date}">${slots}${blocks}</div>`;
  });
  return hours.join('') + cols.join('');
}

function statusMark(e) {
  if (e.status === 'übertragen') return `<span class="mark sent" title="${STATUS_TEXT['übertragen']}">⇢</span>`;
  if (e.status === 'sap') return '';
  if (e.status === 'löschen') return `<span class="mark del" title="${STATUS_TEXT['löschen']}">✕</span>`;
  if (e.status === 'ändern') return `<span class="mark chg" title="${STATUS_TEXT['ändern']}${Math.abs(e.sapHours - e.hours) > 1e-9 ? ` (in SAP ${fmtH(e.sapHours)} h)` : ''}${e.sapTexts ? ' (Text geändert)' : ''}">↕</span>`;
  return e.descInvoice ? '' : '<span class="warn" title="Beschreibung (Rechnung) fehlt"></span>';
}

function blockHtml(e) {
  const tall = e.hours >= 1;
  const ro = !editable(e);
  const sub = e.descInvoice || entrySub(e);
  const roCls = e.status === 'sap' ? 'sap' : e.status === 'löschen' ? 'sap del' : e.status === 'ändern' ? 'sap chg' : 'sent';
  return `<div class="blk${ro ? ' ro ' + roCls : ''}${e.id === state.selected ? ' sel' : ''}${findCls(e)}" data-id="${esc(e.id)}"
    style="top:${e.start * HOUR_PX}px;height:${e.hours * HOUR_PX - 2}px;${styleOf(entryColors(e))}"
    title="${esc(entryLabel(e))} · ${fmtH(e.hours)} h\n${STATUS_TEXT[e.status]}${e.descInvoice ? '\n' + esc(e.descInvoice) : ''}">
    ${statusMark(e)}
    <div class="t">${esc(entryTitle(e))} · ${fmtH(e.hours)} h</div>
    ${tall ? `<div class="h">${esc(sub.split('\n')[0])}</div>` : ''}
    ${!ro || movableSap(e) ? '<div class="grip"></div>' : ''}</div>`;
}

// Symbole der Detail-Knöpfe (Text kommt per Mouse-Over)
const svg = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  copy: svg('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'),
  rebook: svg('<path d="M16 3l4 4-4 4"/><path d="M20 7H4"/><path d="M8 21l-4-4 4-4"/><path d="M4 17h16"/>'),
  trash: svg('<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/>'),
  restore: svg('<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>'),
};
function renderDetail() {
  const box = $('detail');
  const e = state.entries.find(x => x.id === state.selected);
  if (!e) {
    $('detailHead').textContent = 'Details';
    box.innerHTML = '<p class="hint">Block anklicken, um Details zu sehen und zu bearbeiten.</p>';
    return;
  }
  const d = new Date(e.date + 'T00:00:00');
  const wd = DAYS[(d.getDay() + 6) % 7];
  $('detailHead').textContent = `Details · ${wd} ${dm(d)}`;
  const local = editable(e);
  const p = state.byKey.get(e.target);
  // Stunden: lokal direkt, SAP-Buchung als vorgemerkte Dauer-Änderung, sonst nur ansehen
  const hoursEditable = local || (movableSap(e) && e.status !== 'löschen');
  const statusCls = { lokal: 'lokal', 'übertragen': 'sent', sap: 'sap', 'löschen': 'del', 'ändern': 'chg' }[e.status];
  const statusTxt = { lokal: 'lokal – noch nicht in SAP', 'übertragen': 'übertragen, wartet auf SAP', sap: 'in SAP gebucht',
    'löschen': 'Löschen vorgemerkt', 'ändern': 'Änderung vorgemerkt' }[e.status];
  const textEdit = !local && textEditableSap(e);
  const sapTxt = e.sapNo ? `Nr. ${e.sapNo.replace(/^0+/, '')}${e.sapStatus ? ' · ' + (SAP_STATUS[e.sapStatus] || 'Status ' + e.sapStatus) : ''}` : '';
  const customer = (p && p.customer) || e.customer || '';
  const project = (p && p.project) || e.project || '';
  const assignment = (p && p.assignment) || e.assignment || '';
  const role = (p && p.role) || e.role || '';
  const title = entryTitle(e);
  const k = (label, top = false) => `<span class="k${top ? ' top' : ''}">${label}</span>`;
  const v = (value, multi = false) => `<span class="v${multi ? ' multi' : ''}">${esc(value || '–')}</span>`;

  let billing;
  if (local) {
    const canToggle = p ? p.billable && p.unbillable : true;
    billing = `<label class="chk" title="${canToggle ? '' : 'Für diese Rolle fest vorgegeben'}"><input type="checkbox" id="dBill"${e.billable ? ' checked' : ''}${canToggle ? '' : ' disabled'}> fakturierbar</label>`;
  } else {
    billing = v([
      e.invoiced && `${fmtH(e.invoiced)} h fakturiert`, e.unbilled && `${fmtH(e.unbilled)} h nicht fakturiert`,
      e.travel && `${fmtH(e.travel)} h Reise`, e.absence && `${fmtH(e.absence)} h ${e.kind || 'Abwesenheit'}`,
    ].filter(Boolean).join(' · ') || (e.billable ? 'fakturiert' : 'nicht fakturiert'));
  }
  const locs = [...new Set([...((p && p.locations) || []), e.location].filter(Boolean))];
  const locHtml = local
    ? `<select id="dLoc">${locs.map(l => `<option${l === e.location ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
    : v(e.location);
  const hoursHtml = hoursEditable
    ? `<div class="hrs"><button type="button" data-step="-0.25" title="¼ h weniger">−</button>
        <input type="text" id="dHours" inputmode="decimal" value="${fmtH(e.hours)}" title="Stunden (Raster 0,25 – Enter übernimmt)">
        <span>h</span><button type="button" data-step="0.25" title="¼ h mehr">+</button></div>`
    : v(`${fmtH(e.hours)} h`);
  let note = '';
  if (e.status === 'ändern' && Math.abs(e.sapHours - e.hours) > 1e-9) note = `<span class="note">in SAP noch ${fmtH(e.sapHours)} h – wird beim Übertragen geändert</span>`;
  else if (!local && hoursEditable) note = '<span class="note" style="color:var(--muted)">Änderung wird bis zum Übertragen vorgemerkt</span>';
  let action = '';
  if (local) action = `<button id="dDel" class="danger" title="Block löschen (Entf)" aria-label="Löschen">${ICON.trash}</button>`;
  else if (e.status === 'löschen') action = `<button id="dUndel" title="Löschvormerkung aufheben" aria-label="Löschvormerkung aufheben">${ICON.restore}</button>`;
  else if (e.status !== 'übertragen' && e.sapNo && ['10', '20'].includes(String(e.sapStatus))) action = `<button id="dDelSap" class="danger" title="In SAP löschen (vormerken – passiert beim nächsten Übertragen)" aria-label="In SAP löschen">${ICON.trash}</button>`;

  box.innerHTML = `
    <div class="card" style="${p ? styleFor(e.target) : styleOf(entryColors(e))}">
      <div class="ttl">${esc(title)}</div>
      <div class="sub">${esc([shortCustomer(customer), project && project !== title ? project : ''].filter(Boolean).join(' › '))}</div>
      <div class="meta"><span class="status ${statusCls}" title="${esc(STATUS_TEXT[e.status])}">${statusTxt}</span>${sapTxt ? `<span>${esc(sapTxt)}</span>` : ''}</div>
    </div>
    <div class="form">
      ${k('Datum')}${v(`${wd} ${dm(d)}${d.getFullYear()}`)}
      ${k('Stunden')}${hoursHtml}${note}
      ${k('Abrechnung')}${billing}
      ${k('Ort')}${locHtml}
      ${assignment ? k('Arbeitspaket') + v(assignment) : ''}
      ${role ? k('Rolle') + v(role) : ''}
      ${k('Rechnung', true)}${local || textEdit
        ? `<textarea id="dInv" rows="3" class="${e.descInvoice ? '' : 'missing'}" placeholder="Beschreibung für die Rechnung (Pflicht)">${esc(e.descInvoice)}</textarea>`
        : v(e.descInvoice, true)}
      ${e.sapTexts && e.sapTexts[0] !== (e.descInvoice || '') ? `<span></span><span class="note">in SAP noch „${esc(e.sapTexts[0])}“ – wird beim Übertragen geändert</span>` : ''}
      ${k('Intern')}${local || textEdit ? `<input type="text" id="dInt" placeholder="z. B. Ticket" value="${esc(e.descInternal)}">` : v(e.descInternal)}
      ${e.sapTexts && e.sapTexts[1] !== (e.descInternal || '') ? `<span></span><span class="note">in SAP noch „${esc(e.sapTexts[1] || '–')}“</span>` : ''}
      ${textEdit && !e.sapTexts ? '<span></span><span class="note" style="color:var(--muted)">Textänderung wird bis zum Übertragen vorgemerkt</span>' : ''}
    </div>
    <div class="actions">
      ${copyable(e) ? `<button id="dCopy" title="Kopieren nach einem anderen Tag (auch Rechtsklick auf den Block)" aria-label="Kopieren">${ICON.copy}</button>` : ''}
      ${retargetable(e) ? `<button id="dRetarget" title="${local ? 'Auf ein anderes Projekt umbuchen' : 'Auf ein anderes Projekt umbuchen – SAP-Zeile wird beim Übertragen gelöscht und auf dem neuen Projekt neu angelegt'}" aria-label="Umbuchen">${ICON.rebook}</button>` : ''}
      ${action}
    </div>`;

  const upd = (patch, rerender = true) => {
    Object.assign(e, patch);
    save();
    if (rerender) { renderGrid(); renderBar(); }
  };
  if (hoursEditable) {
    const inp = $('dHours');
    const apply = raw => {
      let h = parseFloat(String(raw).replace(',', '.'));
      if (!(h > 0)) { inp.value = fmtH(e.hours); toast('Stunden ungültig'); return; }
      h = clamp(Math.round(h / STEP) * STEP, STEP, 24);
      inp.value = fmtH(h);
      if (Math.abs(h - e.hours) < 1e-9) return;
      if (local) { upd({ hours: h }); keepSelectedVisible(); }
      else moveSap(e, e.date, false, h); // SAP-Buchung: Dauer-Änderung vormerken
    };
    inp.onchange = () => apply(inp.value);
    inp.onkeydown = ev => { if (ev.key === 'Enter') { apply(inp.value); inp.select(); } };
    box.querySelectorAll('.hrs button').forEach(btn => btn.onclick = () => {
      const cur = parseFloat(String(inp.value).replace(',', '.')) || e.hours;
      apply(cur + Number(btn.dataset.step));
    });
  }
  if (local) {
    $('dLoc').onchange = ev => upd({ location: ev.target.value }, false);
    $('dBill').onchange = ev => upd({ billable: ev.target.checked });
    $('dInv').oninput = ev => {
      const fza = hasFzaText(e), forecast = isForecast(e);
      ev.target.classList.toggle('missing', !ev.target.value.trim());
      upd({ descInvoice: ev.target.value }, false);
      if (fza !== hasFzaText(e) || forecast !== isForecast(e)) renderGrid();
    };
    $('dInv').onchange = () => renderGrid();
    $('dInt').oninput = ev => {
      const forecast = isForecast(e);
      upd({ descInternal: ev.target.value }, false);
      if (forecast !== isForecast(e)) renderGrid();
    };
    $('dDel').onclick = () => removeSelected();
  }
  if (textEdit) {
    // SAP-Buchung: Text erst beim Verlassen des Feldes vormerken (nicht bei jedem Tastendruck)
    $('dInv').oninput = ev => ev.target.classList.toggle('missing', !ev.target.value.trim());
    $('dInv').onchange = ev => {
      if (!ev.target.value.trim()) { toast('Rechnungstext darf nicht leer sein'); ev.target.value = e.descInvoice; return; }
      if (ev.target.value !== e.descInvoice) markSapText(e, { descInvoice: ev.target.value });
    };
    $('dInt').onchange = ev => { if (ev.target.value !== (e.descInternal || '')) markSapText(e, { descInternal: ev.target.value }); };
  }
  if ($('dCopy')) $('dCopy').onclick = ev => { const r = ev.currentTarget.getBoundingClientRect(); openCopyMenu(e, r.left, r.bottom + 4); };
  if ($('dUndel')) $('dUndel').onclick = () => toggleDelete(e);
  if ($('dDelSap')) $('dDelSap').onclick = () => toggleDelete(e);
  if ($('dRetarget')) $('dRetarget').onclick = ev => { const r = ev.currentTarget.getBoundingClientRect(); openRetargetMenu(e, r.left, r.bottom + 4); };
}

// --- Umbuchen auf ein anderes Projekt -------------------------------------------------
// Lokal: Block einfach umhängen. SAP-Buchung: wie Verschieben – SAP-Zeile löschen vormerken + lokale Kopie auf dem neuen Ziel.
const retargetable = e => e && (editable(e) || (movableSap(e) && e.status !== 'löschen'));
function retargetEntry(e, key) {
  const np = state.byKey.get(key);
  if (!np || key === e.target) return;
  if (!editable(e)) { moveSap(e, e.date, false, null, key); return; }
  Object.assign(e, { target: key, projectId: np.projectId, project: np.project, customer: np.customer,
    location: np.locations.includes(e.location) ? e.location : defaultLocation(np),
    billable: np.billable && (e.billable || !np.unbillable) });
  save();
  render();
  toast(`Umgehängt auf ${shortLabel(key)}`, true);
}
function openRetargetMenu(e, x, y) {
  closeCopyMenu();
  const m = document.createElement('div');
  m.id = 'copyMenu'; // teilt Schließen (Klick daneben, Esc) mit dem Kopieren-Menü
  m.className = 'ctxmenu retarget';
  m.innerHTML = `<div class="ctxhead">Umbuchen auf</div>
    <input type="search" class="rtsearch" placeholder="Projekt suchen">
    <div class="rtlist"></div>
    <div class="ctxhint muted">${editable(e) ? 'Block wird umgehängt' : 'SAP-Zeile wird beim Übertragen gelöscht und neu angelegt'}</div>`;
  document.body.appendChild(m);
  const first = [...new Set([state.target, ...recentTargets()].filter(k => k && k !== e.target && state.byKey.has(k)))];
  const label = k => { const p = state.byKey.get(k); return `${shortCustomer(p.customer)} · ${shortLabel(k)}`; };
  const fill = () => {
    const words = m.querySelector('input').value.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = k => { const p = state.byKey.get(k); const s = [p.customer, p.project, p.assignment, p.role, k].join(' ').toLowerCase(); return words.every(w => s.includes(w)); };
    const keys = words.length
      ? state.projects.map(p => p.key).filter(k => k !== e.target && hit(k))
      : [...first, ...state.projects.map(p => p.key).filter(k => k !== e.target && !first.includes(k))];
    m.querySelector('.rtlist').innerHTML = keys.filter(k => state.byKey.get(k).bookable !== false).map((k, i) =>
      `${!words.length && i === first.length && first.length ? '<hr>' : ''}<button data-key="${esc(k)}" style="${styleFor(k)}" title="${esc(k)}">${esc(label(k))}</button>`).join('')
      || '<div class="muted" style="padding:4px">Kein Treffer</div>';
  };
  fill();
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + 'px';
  const inp = m.querySelector('input');
  inp.focus();
  inp.addEventListener('input', fill);
  inp.addEventListener('keydown', ev => {
    if (ev.key === 'Escape') closeCopyMenu();
    if (ev.key === 'Enter') { const b = m.querySelector('.rtlist button'); if (b) { closeCopyMenu(); retargetEntry(e, b.dataset.key); } }
  });
  m.querySelector('.rtlist').addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (b) { closeCopyMenu(); retargetEntry(e, b.dataset.key); }
  });
}

// --- Bereiche der linken Spalte (Projekt / Details / Bedienung): auf-/zuklappen, Zustand gemerkt ---
const PANE_DEFAULT = { proj: true, detail: true, help: false };
function paneOpen(name) { const v = store('pane.' + name); return v == null ? PANE_DEFAULT[name] : v; }
function setPane(name, open, keep = true) {
  const el = document.querySelector(`.pane-h[data-pane="${name}"]`).parentElement;
  el.classList.toggle('closed', !open);
  if (keep) store('pane.' + name, open);
}
for (const name of Object.keys(PANE_DEFAULT)) setPane(name, paneOpen(name), false);
document.querySelectorAll('.pane-h').forEach(h => h.addEventListener('click', () =>
  setPane(h.dataset.pane, h.parentElement.classList.contains('closed'))));

function row(label, value, multi = false) {
  if (!value) return '';
  return `<span class="k">${label}</span><span class="v${multi ? ' multi' : ''}">${esc(value)}</span>`;
}

// --- Bearbeiten ------------------------------------------------------------
function defaultLocation(p) {
  return p.locations.includes('Remote') ? 'Remote' : (p.locations[0] || '');
}
function others(date, exceptId) {
  return state.entries.filter(e => e.date === date && e.id !== exceptId);
}
function overlaps(date, start, end, exceptId) {
  return others(date, exceptId).some(o => start < o.start + o.hours - 1e-9 && end > o.start + 1e-9);
}

function select(id) {
  state.selected = id;
  document.querySelectorAll('.blk').forEach(b => b.classList.toggle('sel', b.dataset.id === id));
  renderDetail();
  if (id && $('paneDetail').classList.contains('closed')) setPane('detail', true, false); // Auswahl zeigt die Details
  keepSelectedVisible();
}
// Das Detailfenster schiebt sich unten herein – den gewählten Block dabei im sichtbaren Bereich halten
function keepSelectedVisible() {
  requestAnimationFrame(() => {
    const b = document.querySelector('.blk.sel:not(.ghost)');
    if (b) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}

// Pfeiltasten: ↑/↓ = vorige/nächste Buchung im Tag, ←/→ = Buchung am Nachbartag auf etwa gleicher Höhe
// (Tage ohne Buchung werden übersprungen; Vorwoche und aktuelle Woche bilden eine Reihe nach Datum)
function selectNeighbor(dir) {
  const cols = [...document.querySelectorAll('#gridPrev .col, #grid .col')]
    .map(col => ({ date: col.dataset.date,
      blks: [...col.querySelectorAll('.blk[data-id]:not(.ghost):not(.preview)')].sort((a, b) => a.offsetTop - b.offsetTop) }))
    .filter(c => c.blks.length)
    .sort((a, b) => a.date < b.date ? -1 : 1);
  if (!cols.length) return;
  const cur = state.selected && document.querySelector(`.blk[data-id="${CSS.escape(state.selected)}"]:not(.ghost)`);
  let ci = cur ? cols.findIndex(c => c.blks.includes(cur)) : -1;
  if (ci < 0) { // nichts gewählt: heute bzw. erster Tag mit Buchungen
    const today = iso(new Date());
    ci = Math.max(0, cols.findIndex(c => c.date >= today));
    if (cols.findIndex(c => c.date >= today) < 0) ci = cols.length - 1;
    select(cols[ci].blks[0].dataset.id);
    return;
  }
  const bi = cols[ci].blks.indexOf(cur);
  let next;
  if (dir === 'Up') next = cols[ci].blks[bi - 1];
  else if (dir === 'Down') next = cols[ci].blks[bi + 1];
  else {
    const c = cols[ci + (dir === 'Left' ? -1 : 1)];
    if (c) { // Block, der der aktuellen Höhe am nächsten liegt
      const y = cur.offsetTop;
      next = c.blks.reduce((best, b) => Math.abs(b.offsetTop - y) < Math.abs(best.offsetTop - y) ? b : best);
    }
  }
  if (next) select(next.dataset.id);
}

function removeSelected() {
  const i = state.entries.findIndex(e => e.id === state.selected);
  if (i < 0 || !editable(state.entries[i])) return;
  const [e] = state.entries.splice(i, 1);
  state.selected = null;
  compact(e.date);
  save();
  render();
  toast(`Gelöscht: ${entryLabel(e)} · ${fmtH(e.hours)} h`, true);
}

function hourAt(col, clientY) {
  return (clientY - col.getBoundingClientRect().top) / HOUR_PX;
}
// Spalte unter der Maus – aktuelle Woche oder Vorwoche (nach der Höhe)
function colAt(clientX, clientY) {
  const inX = c => { const r = c.getBoundingClientRect(); return clientX >= r.left && clientX < r.right; };
  if (clientY != null) {
    const prev = $('gridPrev').getBoundingClientRect();
    if (clientY >= prev.top && clientY < prev.bottom) return [...document.querySelectorAll('#gridPrev .col')].find(inX);
  }
  return [...document.querySelectorAll('#grid .col')].find(inX);
}

let drag = null;
// Aktuelle Woche (#grid) und Vorwoche (#gridPrev) teilen sich die Maus-Logik
const onGrids = (type, fn) => ['grid', 'gridPrev'].forEach(id => $(id).addEventListener(type, fn));

// Mittelklick (Mausrad) auf einen Block = sofort löschen, wie beim Schließen eines Browser-Tabs (nur lokale Blöcke)
onGrids('mousedown', ev => { if (ev.button === 1) ev.preventDefault(); }); // kein Auto-Scroll
onGrids('auxclick', ev => {
  if (ev.button !== 1) return;
  const blk = ev.target.closest('.blk');
  if (!blk || blk.classList.contains('preview')) return;
  ev.preventDefault();
  const e = state.entries.find(x => x.id === blk.dataset.id);
  if (!e) return;
  if (!editable(e)) { select(e.id); toggleDelete(e); return; } // SAP-Block: Löschen vormerken / aufheben
  state.selected = e.id;
  removeSelected();
});

// --- Kopieren: Rechtsklick auf einen Block -----------------------------------------
// Rechte Maustaste gedrückt halten und auf einen Tag ziehen = Kopie dort ablegen; einfacher Rechtsklick = Menü
// „Kopieren nach“ mit den Tagen der Woche oder einem Datum. Die Kopie ist immer eine neue lokale Buchung.
const copyable = e => e && state.byKey.has(e.target);
function copyEntry(src, date, start = 99) {
  const p = state.byKey.get(src.target);
  if (!p) { toast('Kein buchbares Ziel (Abwesenheit oder altes Projekt) – nicht kopierbar'); return; }
  const e = {
    id: uid(), status: 'lokal', source: 'lokal', date, start, hours: src.hours,
    target: src.target, projectId: p.projectId, project: p.project, customer: p.customer,
    location: p.locations.includes(src.location) ? src.location : defaultLocation(p),
    billable: src.billable, descInvoice: src.descInvoice || '', descInternal: src.descInternal || '',
    created: new Date().toISOString(),
  };
  if (['Teilzeit', 'Reise'].includes(src.kind)) e.kind = src.kind;
  state.entries.push(e);
  state.selected = e.id;
  compact(date);
  save();
  render();
  const d = new Date(date + 'T00:00:00');
  toast(`Kopiert nach ${DAYS[(d.getDay() + 6) % 7]} ${dm(d)}${d.getFullYear()}: ${entryTitle(e)} · ${fmtH(e.hours)} h`, true);
}

function closeCopyMenu() { const m = $('copyMenu'); if (m) m.remove(); }
function openCopyMenu(e, x, y) {
  closeCopyMenu();
  const today = iso(new Date());
  const m = document.createElement('div');
  m.id = 'copyMenu';
  m.className = 'ctxmenu';
  m.innerHTML = `<div class="ctxhead">Kopieren nach</div>
    <div class="ctxdays">${weekDates().map((d, i) => `<button data-date="${iso(d)}" class="${iso(d) === e.date ? 'src' : ''}${iso(d) === today ? ' today' : ''}"
      title="${DAYS[i]} ${dm(d)}${d.getFullYear()}">${DAYS[i]}<small>${dm(d)}</small></button>`).join('')}</div>
    <div class="ctxdate"><input type="date" value="${esc(e.date)}"><button class="go">Kopieren</button></div>
    <div class="ctxhint muted">Tipp: rechte Maustaste halten und auf einen Tag ziehen</div>`;
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  const go = date => { closeCopyMenu(); if (date) copyEntry(e, date); };
  m.addEventListener('click', ev => {
    const b = ev.target.closest('button');
    if (!b) return;
    go(b.classList.contains('go') ? m.querySelector('input').value : b.dataset.date);
  });
  m.querySelector('input').addEventListener('keydown', ev => {
    if (ev.key === 'Enter') go(ev.target.value);
    if (ev.key === 'Escape') closeCopyMenu();
  });
}
document.addEventListener('pointerdown', ev => { if (!ev.target.closest('#copyMenu')) closeCopyMenu(); }, true);
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') closeCopyMenu(); });
onGrids('contextmenu', ev => ev.preventDefault()); // eigenes Menü statt Browser-Menü

onGrids('pointerdown', ev => {
  if (ev.button === 2) {
    const blk = ev.target.closest('.blk');
    const col = ev.target.closest('.col');
    if (!blk || !col || blk.classList.contains('preview')) return;
    const e = state.entries.find(x => x.id === blk.dataset.id);
    if (!e) return;
    select(e.id);
    if (!copyable(e)) { toast('Kein buchbares Ziel (Abwesenheit oder altes Projekt) – nicht kopierbar'); return; }
    const ghost = blk.cloneNode(true);
    ghost.classList.add('ghost', 'copy');
    ghost.classList.remove('sel');
    drag = { mode: 'copy', e, blk: ghost, date: e.date, offset: hourAt(col, ev.clientY) - e.start,
      x: ev.clientX, y: ev.clientY, moved: false, top: e.start };
    ev.currentTarget.setPointerCapture(ev.pointerId);
    return;
  }
  if (ev.button !== 0) return;
  const col = ev.target.closest('.col');
  if (!col) return;
  const blk = ev.target.closest('.blk');
  ev.preventDefault();

  if (blk) {
    const e = state.entries.find(x => x.id === blk.dataset.id);
    select(e.id);
    if (!editable(e)) {
      // SAP-Buchung mit buchbarem Ziel: auf einen anderen Tag ziehen = Verschieben vormerken
      if (movableSap(e)) {
        const ghost = blk.cloneNode(true);
        ghost.classList.add('ghost');
        // untere Kante = Dauer ändern, sonst verschieben
        const mode = ev.target.classList.contains('grip') ? 'sapresize' : 'sapmove';
        drag = { mode, e, blk: ghost, from: e.date, date: e.date, hours: e.hours, offset: hourAt(col, ev.clientY) - e.start, moved: false,
          x: ev.clientX, y: ev.clientY };
        col.appendChild(ghost);
        ev.currentTarget.setPointerCapture(ev.pointerId);
      }
      return;
    }
    const resize = ev.target.classList.contains('grip');
    drag = { mode: resize ? 'resize' : 'move', e, blk, offset: hourAt(col, ev.clientY) - e.start, moved: false,
      x: ev.clientX, y: ev.clientY };
  } else {
    const date = col.dataset.date;
    const start = clamp(Math.floor(hourAt(col, ev.clientY) / STEP) * STEP, 0, state.hours - STEP);
    if (overlaps(date, start, start + STEP)) return;
    const pv = document.createElement('div');
    pv.className = 'blk preview';
    if (state.target) pv.style.cssText = styleFor(state.target);
    col.appendChild(pv);
    drag = { mode: 'create', col, date, start, end: start + STEP, limit: state.hours, pv, moved: false };
    paintPreview();
  }
  ev.currentTarget.setPointerCapture(ev.pointerId);
});

function paintPreview() {
  const { pv, start, end } = drag;
  pv.style.top = start * HOUR_PX + 'px';
  pv.style.height = (end - start) * HOUR_PX - 2 + 'px';
  pv.innerHTML = `<div class="t">${fmtH(end - start)} h</div>`;
}

onGrids('pointermove', ev => {
  if (!drag) return;
  if (drag.mode === 'create') {
    const h = Math.ceil(hourAt(drag.col, ev.clientY) / STEP) * STEP;
    drag.end = clamp(h, drag.start + STEP, drag.limit);
    drag.moved = true;
    paintPreview();
    return;
  }
  const { e, blk } = drag;
  // Erst ab ein paar Pixeln als Ziehen werten, sonst ist es ein einfacher Klick (Auswahl bzw. Menü) –
  // wichtig bei kurzen Blöcken, wo jedes Zittern sonst die Dauer ändert
  if (!drag.moved && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) < 5) return;
  if (drag.mode === 'copy') {
    const col = colAt(ev.clientX, ev.clientY) || blk.parentElement || document.querySelector(`#grid .col[data-date="${e.date}"]`)
      || document.querySelector('#grid .col');
    if (blk.parentElement !== col) col.appendChild(blk);
    drag.top = Math.max(0, hourAt(col, ev.clientY) - drag.offset);
    blk.style.top = drag.top * HOUR_PX + 'px';
    drag.date = col.dataset.date;
    drag.moved = true;
    return;
  }
  if (drag.mode === 'sapresize') {
    const end = clamp(snap(hourAt(blk.parentElement, ev.clientY)), e.start + STEP, 24);
    drag.hours = end - e.start;
    blk.style.height = drag.hours * HOUR_PX - 2 + 'px';
    blk.querySelector('.t').textContent = `${entryTitle(e)} · ${fmtH(drag.hours)} h`;
    drag.moved = true;
    return;
  }
  if (drag.mode === 'sapmove') {
    const col = colAt(ev.clientX, ev.clientY) || blk.parentElement;
    if (blk.parentElement !== col) col.appendChild(blk);
    blk.style.top = Math.max(0, hourAt(col, ev.clientY) - drag.offset) * HOUR_PX + 'px';
    drag.date = col.dataset.date;
    drag.moved = true;
    return;
  }
  if (drag.mode === 'resize') {
    const col = blk.parentElement;
    const end = clamp(snap(hourAt(col, ev.clientY)), e.start + STEP, 24);
    if (end - e.start !== e.hours) {
      e.hours = end - e.start;
      blk.style.height = e.hours * HOUR_PX - 2 + 'px';
      blk.querySelector('.t').textContent = `${entryTitle(e)} · ${fmtH(e.hours)} h`;
      relayout(e.date); // nachfolgende Blöcke rutschen mit
      drag.moved = true;
    }
    return;
  }
  // verschieben (auch auf andere Tage); beim Loslassen wird der Tag wieder lückenlos gestapelt,
  // die Ablageposition bestimmt nur die Reihenfolge
  const col = colAt(ev.clientX, ev.clientY) || blk.parentElement;
  const date = col.dataset.date;
  const start = Math.max(0, hourAt(col, ev.clientY) - drag.offset);
  if (Math.abs(start - e.start) > 1e-6 || date !== e.date) {
    e.start = start;
    e.date = date;
    if (blk.parentElement !== col) col.appendChild(blk);
    blk.style.top = start * HOUR_PX + 'px';
    blk.style.zIndex = 3;
    drag.moved = true;
  }
});

onGrids('pointerup', ev => {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.mode === 'copy') {
    d.blk.remove();
    if (d.moved) copyEntry(d.e, d.date, d.top - 0.001); // Ablageposition bestimmt die Reihenfolge im Tag
    else openCopyMenu(d.e, ev.clientX, ev.clientY);
    return;
  }
  if (d.mode === 'sapmove') {
    d.blk.remove();
    if (d.moved && d.date !== d.from) moveSap(d.e, d.date);
    return;
  }
  if (d.mode === 'sapresize') {
    d.blk.remove();
    if (d.moved && Math.abs(d.hours - d.e.hours) > 1e-9) moveSap(d.e, d.e.date, false, d.hours);
    return;
  }
  if (d.mode === 'create') {
    d.pv.remove();
    if (!state.target) { toast('Erst links ein Projekt wählen'); return; }
    // Einfacher Klick ohne Ziehen = 1 Stunde
    const end = d.moved ? d.end : Math.min(d.start + 1, d.limit);
    const p = state.byKey.get(state.target);
    const e = {
      id: uid(), status: 'lokal', source: 'lokal', date: d.date, start: d.start, hours: end - d.start,
      target: state.target, projectId: p.projectId, project: p.project, customer: p.customer,
      location: defaultLocation(p), billable: p.billable, descInvoice: '', descInternal: '',
      created: new Date().toISOString(),
    };
    state.entries.push(e);
    state.selected = e.id;
    save();
    render();
    keepSelectedVisible();
    setTimeout(() => $('dInv') && $('dInv').focus({ preventScroll: true }), 0);
    return;
  }
  if (d.moved) {
    if (d.mode === 'move') d.e.start -= 0.001; // auf die Oberkante eines Blocks gezogen = davor einsortieren
    render();
    save();
  }
});

// --- Projektbaum -----------------------------------------------------------
$('tree').addEventListener('click', ev => {
  const node = ev.target.closest('.node');
  if (!node) return;
  if (node.dataset.open) {
    const k = node.dataset.open;
    state.open.has(k) ? state.open.delete(k) : state.open.add(k);
  } else if (node.dataset.key) {
    state.target = node.dataset.key;
  }
  renderTree();
  renderDetail();
});

$('search').addEventListener('input', ev => { state.search = ev.target.value; renderTree(); });
$('search').addEventListener('keydown', ev => {
  if (ev.key !== 'Enter') return;
  const first = document.querySelector('#tree .node.leaf');
  if (first) { first.click(); ev.target.value = ''; state.search = ''; renderTree(); ev.target.blur(); }
});

// --- Woche / Tastatur ------------------------------------------------------
function goWeek(delta) {
  state.weekStart = delta === 0 ? mondayOf(new Date()) : addDays(state.weekStart, 7 * delta);
  state.selected = null;
  render();
}
// Breite der linken Spalte: rechten Rand ziehen (gemerkt), Doppelklick = Standard 300 px
const SIDE_DEFAULT = 300;
function setSideWidth(w, keep = true) {
  w = clamp(Math.round(w), 220, Math.max(220, Math.min(800, innerWidth - 500)));
  document.documentElement.style.setProperty('--side-w', w + 'px');
  if (keep) store('sideWidth', w);
}
setSideWidth(store('sideWidth') || SIDE_DEFAULT, false);
$('sideResize').addEventListener('pointerdown', ev => {
  if (ev.button !== 0) return;
  ev.preventDefault();
  const el = ev.currentTarget, left = el.parentElement.getBoundingClientRect().left;
  el.setPointerCapture(ev.pointerId);
  el.classList.add('on'); document.body.classList.add('resizing');
  const move = e => setSideWidth(e.clientX - left);
  const up = () => {
    el.classList.remove('on'); document.body.classList.remove('resizing');
    el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up);
  };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
});
$('sideResize').addEventListener('dblclick', () => setSideWidth(SIDE_DEFAULT));

// Vorwoche ein-/ausblenden (Klick auf ihre Kopfzeile, wird gemerkt)
$('prevHeads').addEventListener('click', ev => {
  if (!ev.target.closest('.toggle')) return;
  store('showPrev', store('showPrev') === false);
  renderGrid();
});

$('sapHistory').onclick = () => window.open('verlauf.html', 'mtsVerlauf');
$('openAnalysis').onclick = () => window.open('auswertung.html', 'mtsAuswertung');
$('openAnalytics').onclick = () => window.open('analytics.html', 'mtsAnalytics');
$('openBudget').onclick = () => window.open('budget.html', 'mtsBudget');

// Suche: Freitext über die angezeigten Wochen – passende Buchungen hervorheben, der Rest wird blass
$('find').addEventListener('input', ev => { state.find = ev.target.value; renderGrid(); });
$('find').addEventListener('keydown', ev => {
  if (ev.key === 'Escape' && ev.target.value) { ev.target.value = ''; state.find = ''; renderGrid(); ev.stopPropagation(); }
});
$('prev').onclick = () => goWeek(-1);
$('next').onclick = () => goWeek(1);
$('today').onclick = () => goWeek(0);

document.addEventListener('keydown', ev => {
  if ($('sapBusy').open || $('initDialog').open) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (ev.altKey && ev.key === 'ArrowLeft') { goWeek(-1); ev.preventDefault(); }
  else if (ev.altKey && ev.key === 'ArrowRight') { goWeek(1); ev.preventDefault(); }
  else if (typing) {
    const el = document.activeElement;
    if (ev.key === 'Escape') el.blur();
    // Strg+Z in einem noch unveränderten Feld → App-Rückgängig statt Text-Rückgängig
    else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z' && el.value === el.defaultValue) { el.blur(); undo(); ev.preventDefault(); }
  }
  else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { undo(); ev.preventDefault(); }
  else if ((ev.key === 'Delete' || ev.key === 'Backspace') && state.selected) { removeSelected(); ev.preventDefault(); }
  else if (ev.key === 'Escape') select(null);
  else if (/^Arrow(Up|Down|Left|Right)$/.test(ev.key) && !ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !drag) {
    selectNeighbor(ev.key.slice(5)); ev.preventDefault();
  }
  else if (ev.key === '/'){ $('search').focus(); ev.preventDefault(); }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'f') { $('find').focus(); $('find').select(); ev.preventDefault(); }
});

let checking = false;
async function refreshExternal() {
  const idle = () => revision && !drag && !savePending && !saveError && !$('sapBusy').open && !$('initDialog').open &&
    !document.hidden && !document.activeElement?.matches('input,textarea,[contenteditable]');
  if (checking || !idle()) return;
  checking = true;
  try {
    const r = await fetch('/api/status');
    const status = await r.json();
    if (!r.ok) throw Error(status.error);
    if (!idle()) return;
    showStatus(status);
    if (r.headers.get('etag') !== revision) {
      const before = revision;
      if (!await fetchEntries(() => idle() && revision === before)) return;
      undoStack.length = 0;
      state.selected = null;
      render();
    }
  } catch (e) { $('dataWarning').textContent = e.message; }
  finally { checking = false; }
}
window.addEventListener('focus', refreshExternal);
window.setInterval?.(refreshExternal, 5000);
$('toast').addEventListener('click', () => { if ($('toast').classList.contains('undo')) { $('toast').classList.remove('show'); undo(); } });

// --- SAP-Sync und lokales Protokoll ---
function confirmShutdown(html) {
  const d = $('sapDlg');
  $('sapDlgBody').innerHTML = html;
  d.returnValue = '';
  d.showModal();
  return new Promise(resolve => d.addEventListener('close', () => resolve(d.returnValue === 'ok'), { once: true }));
}
async function sapCall(path, body = {}) {
  const r = await change(path, { method: 'POST', body: JSON.stringify(body) });
  const j = await r.json().catch(() => { throw new Error('Ungültige Serverantwort (HTTP ' + r.status + ')'); });
  if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status);
  return j;
}
// gleiche Regeln wie tools/sap-edge.js fromLaunchpad: nur https ohne Zugangsdaten, dreistelliger sap-client
function launchpadError(value) {
  try {
    const url = new URL(value.trim());
    const language = url.searchParams.get('sap-language');
    if (url.protocol === 'https:' && !url.username && !url.password && /^\d{3}$/.test(url.searchParams.get('sap-client') || '') &&
        (language === null || /^[A-Z]{2}$/i.test(language))) return '';
  } catch { /* ungültig */ }
  return 'Vollständige https-Adresse des SAP-Launchpads mit sap-client aus der Adresszeile kopieren.';
}
$('sapInit').onclick = () => {
  const year = new Date().getFullYear();
  const dir = $('initDir'), from = $('initFrom');
  const dialog = $('initDialog'), start = $('initStart'), cancel = $('initCancel');
  const status = $('initStatus'), progress = $('initProgress');
  const launchpad = $('initLaunchpad'), needsSap = !ui.sapEnabled;
  let running = false, stop = false;
  $('initSap').hidden = !needsSap;
  launchpad.required = needsSap;
  launchpad.disabled = false;
  if (needsSap) launchpad.setCustomValidity('');
  // Vorbelegung aus einem offenen Launchpad-Tab im YATS-Edge; ohne Treffer bleibt das Feld leer
  if (needsSap && !launchpad.value) fetch('/api/sap/launchpad').then(r => r.json())
    .then(j => { if (j.launchpad && !launchpad.value) launchpad.value = j.launchpad; }).catch(() => {});
  dir.value = ui.dataDir;
  dir.readOnly = !!ui.fixedDir;
  $('initHint').textContent = ui.fixedDir ? 'Durch YATS_DATA_DIR vorgegeben.' :
    'Für einen Wechsel einen neuen oder leeren privaten Ordner außerhalb des Repositories wählen.';
  from.value = `${year}-01-01`;
  from.max = `${year}-12-31`;
  $('initRange').textContent = `Bis einschließlich 31.12.${year} werden Buchungen, Kalender und Projekte nur gelesen. Keine Übertragung an SAP.`;
  $('initConflicts').textContent = '';
  status.textContent = '';
  progress.value = 0;
  start.hidden = cancel.disabled = dir.disabled = from.disabled = false;
  start.textContent = 'Zeitraum einlesen';
  cancel.textContent = 'Abbrechen';
  cancel.onclick = () => {
    if (!running) return dialog.close();
    stop = true;
    cancel.disabled = true;
    cancel.textContent = 'Abbruch vorgemerkt …';
  };
  dialog.oncancel = event => {
    if (running) { event.preventDefault(); if (!cancel.disabled) cancel.onclick(); }
  };
  start.onclick = async () => {
    if (needsSap) launchpad.setCustomValidity(launchpadError(launchpad.value));
    if (running || (needsSap && !launchpad.reportValidity()) || !dir.reportValidity() || !from.reportValidity()) return;
    running = dir.disabled = from.disabled = launchpad.disabled = true;
    stop = false;
    progress.value = 0;
    $('initConflicts').textContent = '';
    start.hidden = true;
    cancel.textContent = 'Nach diesem Monat abbrechen';
    let completed = 0, success = false;
    try {
      status.textContent = 'Letzte Änderungen speichern …';
      while (savePending) await new Promise(resolve => setTimeout(resolve, 100));
      if (saveError) throw Error(saveError);
      const step = body => sapCall('/api/sap/initialize', body);
      let next = from.value, token;
      progress.max = (year - Number(next.slice(0, 4))) * 12 + 13 - Number(next.slice(5, 7));
      while (next && !stop) {
        status.textContent = `${next.slice(5, 7)}/${next.slice(0, 4)} wird geladen (${completed + 1}/${progress.max}) …`;
        const part = await step(token ? { token } : { dir: dir.value.trim(), from: from.value,
          ...(needsSap && !ui.sapEnabled ? { launchpad: launchpad.value.trim() } : {}) });
        // der Server hat die Systemwerte gespeichert und SAP aktiviert
        if (needsSap) ui.sapEnabled = true;
        token = part.token;
        next = part.next;
        progress.max = part.total;
        progress.value = completed = part.completed;
      }
      if (stop) {
        if (token) await step({ token, cancel: true });
        status.textContent = 'Abgebrochen. Keine Daten übernommen.';
        return;
      }
      cancel.disabled = true;
      status.textContent = 'Daten lokal speichern …';
      const result = await step({ token });
      success = true;
      ui.dataDir = dir.value = result.dir;
      status.textContent = `Fertig: ${completed} ${completed === 1 ? 'Monat' : 'Monate'}, ${result.sapRows} SAP-Buchungen.`;
      const conflicts = result.conflicts.map(c => `${c.date} (${c.status})`);
      if (conflicts.length) $('initConflicts').textContent = `${conflicts.length} Konflikt(e) – SAP-Gegenstück fehlt, lokal erhalten: ${conflicts.join(', ')}`;
      try {
        await fetchEntries();
        undoStack.length = 0;
        state.selected = null;
        render();
      } catch (err) { status.textContent += ` Bitte neu laden: ${err.message}`; }
    } catch (err) {
      status.textContent = `Nach ${completed} Monaten gestoppt: ${err.message}`;
    } finally {
      running = cancel.disabled = false;
      if (!success && !saveError && !$('sapInit').disabled) {
        dir.disabled = from.disabled = launchpad.disabled = false;
        start.textContent = 'Zeitraum erneut einlesen';
        start.hidden = false;
      }
      cancel.textContent = 'Schließen';
    }
  };
  dialog.showModal();
};
const sapD = d => d.slice(8, 10) + '.' + d.slice(5, 7) + '.';
function sapSyncText(s) {
  const t = { newSap: 0, deleted: 0, matched: 0 };
  for (const r of s.results) for (const k in t) t[k] += r[k] || 0;
  return `Aus SAP gelesen (${sapD(s.from)}–${sapD(s.to)}): ${t.matched} abgeglichen` +
    (t.newSap ? `, ${t.newSap} neu` : '') + (t.deleted ? `, ${t.deleted} in SAP gelöscht` : '') + '.';
}
function sapOutcome(run, sent) {
  run.response = Date.now();
  run.submitted = sent.submitted === true;
  run.results = sent.results || [];
  if (sent.submitted === false) return 'Nicht übertragen: ' + (sent.reason || 'Keine Bestätigung');
  if (!run.submitted) return 'Ausgang unklar – SAP-Antwort fehlt.';
  const confirmed = run.results.filter(r => r.ok === true && !r.errorMsg && !r.problems?.length).length;
  if (sent.failed || sent.problems || confirmed !== run.results.length || run.results.length !== run.delta.length)
    return `Übertragung prüfen: ${confirmed} von ${run.results.length} Zeile(n) bestätigt, ${run.delta.length} geplant.`;
  if (run.results.some((row, i) => {
    const planned = run.delta[i];
    return ['id', 'date', 'target', 'hours', 'text', 'sap', 'delete', 'update'].some(k => row[k] !== planned[k])
      || JSON.stringify(row.ids) !== JSON.stringify(planned.ids);
  })) return 'SAP hat andere Zeilen als im Probelauf bestätigt – bitte prüfen.';
  // Jeder Monatsabschnitt enthält die Gesamtzahl aller noch offenen Vormerkungen.
  const last = sent.resync?.results?.at(-1);
  if (!last) return 'SAP-Antwort erhalten, Nachabgleich nicht bestätigt.';
  const open = (last.openLocal || 0) + (last.toDelete || 0) + (last.toUpdate || 0);
  if (open) return `Nach dem Abgleich noch ${open} Buchung(en) offen.`;
  run.warning = false;
  return `${confirmed} Zeile(n) übertragen und abgeglichen.`;
}
$('sapBusy').addEventListener('cancel', ev => ev.preventDefault());
// Gemeinsame Busy-Anzeige für SAP-Sync und Rollstunden-Sync. Solange sie offen ist, sind beide Knöpfe
// gesperrt und refreshExternal pausiert.
function busyRun(title, steps) {
  const busy = $('sapBusy');
  $('sapBusyTitle').textContent = title;
  $('sapBusySteps').innerHTML = steps.map(s => `<li>${esc(s)}</li>`).join('');
  $('sapDelta').replaceChildren();
  $('sapSync').disabled = $('sfSync').disabled = true;
  return {
    step(index, text) {
      $('sapBusyText').textContent = text;
      busy.querySelectorAll('ol li').forEach((item, i) => {
        if (i === index) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      });
      if (!busy.open) busy.showModal();
    },
    close() {
      busy.close();
      $('sapSync').disabled = !!$('sapInit').disabled;
      $('sfSync').disabled = !!document.querySelector('.main').inert;
    },
  };
}
$('sapSync').onclick = async () => {
  const btn = $('sapSync');
  if (btn.disabled) return;
  const range = { from: iso(addDays(state.weekStart, -7)), to: iso(addDays(state.weekStart, 6)) };
  const busy = busyRun('SAP-Sync', ['Laden', 'Prüfen', 'Übertragen']);
  const step = busy.step;
  const delta = $('sapDelta');
  const run = { started: Date.now(), warning: true, message: 'Lauf nicht abgeschlossen – Ausgang unklar.' };
  const refresh = async () => { await fetchEntries(); if (!state.entries.some(e => e.id === state.selected)) state.selected = null; render(); };
  try {
    if (savePending) step(0, 'Letzte Änderung wird gespeichert …');
    while (savePending) await new Promise(r => setTimeout(r, 100)); // letzte Änderung erst speichern
    if (saveError) throw new Error(saveError);
    step(0, 'Buchungen werden aus SAP geladen …');
    const synced = await sapCall('/api/sap/sync', range);
    await refresh();
    run.sync = sapSyncText(synced);
    delta.textContent = run.sync;
    step(1, 'Änderungen werden geprüft …');
    const dry = await sapCall('/api/sap/transfer', { submit: false });
    if (dry.nothing === true && !dry.problems && !dry.results?.length) {
      run.message = 'Nichts zu übertragen.';
      run.warning = false;
      return;
    }
    if (dry.nothing || dry.submitted !== false || !Array.isArray(dry.results) || !dry.results.length)
      throw new Error('Kein gültiger Probelauf.');
    const entries = new Map(state.entries.map(e => [e.id, e]));
    run.delta = dry.results.map(r => {
      const entry = entries.get(r.id || r.ids?.[0]);
      return { ...r, before: entry?.sapTexts, internal: !r.update && entry?.descInternal };
    });
    if (dry.problems || run.delta.some(r => r.problems?.length || r.ok === false || r.errorMsg)) {
      run.message = 'Probelauf mit Problemen – nichts gesendet.';
      return;
    }
    delta.innerHTML = `<p>${esc(run.sync)}</p><b>${run.delta.length} Zeile(n) zur Übertragung</b>${sapList(run.delta)}`;
    run.sending = Date.now();
    try { run.id = await sapLogStore(run); } catch (err) {
      delete run.sending;
      throw new Error('Protokoll nicht verfügbar: ' + err.message);
    }
    step(2, 'Buchungen werden übertragen und abgeglichen …');
    const sent = await sapCall('/api/sap/transfer', { submit: true });
    run.message = sapOutcome(run, sent);
  } catch (err) {
    run.message = (run.id ? 'Ausgang unklar – SAP prüfen: ' : 'Nicht gesendet: ') + err.message;
  } finally {
    run.finished = Date.now();
    if (!saveError && (run.id || run.warning)) {
      try { await refresh(); } catch (err) {
        run.warning = true;
        run.message += ' Ansicht nicht aktualisiert: ' + err.message;
      }
    }
    try { await sapLogStore(run); } catch (err) {
      run.warning = true;
      run.message += ' Protokoll nicht gespeichert: ' + err.message;
    }
    busy.close();
    $('sapHistory').classList.toggle('warning', run.warning);
    toast(run.message + (run.warning ? ' · Details im SAP-Sync-Verlauf' : ''));
  }
};

// --- Genehmigte Rollstunden (Zeitkonto) aus SuccessFactors: nur lesen, rollstunden.csv abgleichen ---
// Tage bis heute mit gearbeiteten Rollstunden („Roll +“), die das Konto noch nicht abdeckt (wie das ✓ im Kalender)
function rollOpenDays() {
  const byDate = Map.groupBy(state.entries, e => e.date);
  return [...byDate].filter(([date, day]) => {
    const u = utilOf(date, day);
    return u.free && !u.future && u.roll > 0 && u.approved * 8 < u.roll - 0.01;
  }).length;
}
$('sfSync').onclick = async () => {
  if ($('sfSync').disabled) return;
  const busy = busyRun('Rollstunden-Sync', ['Lesen und prüfen', 'Anzeigen']);
  let message;
  try {
    if (savePending) busy.step(0, 'Letzte Änderung wird gespeichert …');
    while (savePending) await new Promise(r => setTimeout(r, 100)); // letzte Änderung erst speichern
    if (saveError) throw new Error(saveError);
    busy.step(0, 'Genehmigte Rollstunden und Saldo werden aus SuccessFactors gelesen und geprüft …');
    const r = await sapCall('/api/sf/rollstunden');
    busy.step(1, 'Ansicht wird aktualisiert …');
    await fetchEntries();
    render();
    const open = rollOpenDays();
    message = `${r.postings} genehmigte Rollstunden-Buchung(en) · Saldo ${String(r.balance).replace('.', ',')} Tage · `
      + (open ? `${open} Tag(e) mit Rollstunden noch nicht genehmigt` : 'alle gearbeiteten Rollstunden genehmigt');
  } catch (err) {
    message = 'Rollstunden nicht abgeglichen: ' + err.message;
  } finally {
    busy.close();
    toast(message);
  }
};

// --- Ausknopf: Server stoppen ---
$('powerOff').onclick = async () => {
  while (savePending) await new Promise(r => setTimeout(r, 100)); // letzte Änderung erst speichern
  const open = state.entries.filter(e => ['lokal', 'ändern', 'löschen'].includes(e.status));
  const hours = open.filter(e => e.status === 'lokal').reduce((a, e) => a + Number(e.hours || 0), 0);
  const note = open.length
    ? `<p class="sap-bad">Noch nicht in SAP: ${open.length} Buchung(en)${hours ? ', ' + sapH(hours) + ' neu' : ''}. Sie bleiben lokal gespeichert und können beim nächsten Mal übertragen werden.</p>`
    : '<p>Alles ist in SAP.</p>';
  if (saveError) { toast(saveError); return; }
  if (!await confirmShutdown(note + (ui.sapEnabled || ui.sfEnabled ? '<p>Lokalen Server und das YATS-Edge (SAP/SuccessFactors) beenden?</p>'
    : '<p>Lokalen Server beenden?</p>'))) return;
  try {
    const r = await fetch('/api/shutdown', { method: 'POST', headers: { 'X-YATS': 'shutdown' } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'HTTP ' + r.status);
    document.body.innerHTML = '<p style="font:16px system-ui;padding:40px">YATS ist beendet. Dieses Fenster kann geschlossen werden.</p>';
  } catch (err) { toast('Beenden fehlgeschlagen: ' + err.message); }
};

load().catch(err => { $('dataWarning').textContent = 'Laden fehlgeschlagen: ' + err.message; });
