// Analytics: freie Auswertung der Buchungstabelle (GET /api/entries) – Pivot (Zeilen/Spalten/Filter per Drag & Drop),
// Grafik aus dem Pivot und Buchungsliste. Ohne Bibliotheken; Layout wird im Browser gemerkt (localStorage).
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (Math.round(n * 100) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 });
const pct = n => isFinite(n) ? (n * 100).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' %' : '–';
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const collator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

// Kategoriefarben in fester Reihenfolge (validierte Referenzpalette), „Weitere“ grau
const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const OTHER = '#9a9a9a', OTHER_KEY = '\u0000weitere';
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const SAP_STATUS = { 10: '10 in Bearbeitung', 20: '20 eingereicht', 30: '30 genehmigt', 40: '40 abgelehnt' };

function isoWeek(date) {
  const d = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const y = d.getUTCFullYear();
  return `${y}-KW${String(Math.ceil(((d - Date.UTC(y, 0, 1)) / 864e5 + 1) / 7)).padStart(2, '0')}`;
}
const ticketOf = e => ((e.descInternal || '').match(/\b[A-Z][A-Z0-9]{1,9}-\d{2,}\b/)
  || (e.descInvoice || '').match(/\b[A-Z][A-Z0-9]{1,9}-\d{2,}\b/) || [])[0];

// Felder (Dimensionen) – get liefert den Wert, order eine feste Reihenfolge
// Anzeigenamen der Stundenarten (10.12.2026); in Tabelle und SAP bleiben die alten Namen
const KIND_LABEL = { fakturiert: 'Faktura', 'nicht fakturiert': 'Intern', Reise: 'Reise fakturiert' };
const FIELDS = [
  { key: 'year', label: 'Jahr', get: e => e.date.slice(0, 4) },
  { key: 'quarter', label: 'Quartal', get: e => `${e.date.slice(0, 4)} Q${Math.ceil(+e.date.slice(5, 7) / 3)}` },
  { key: 'month', label: 'Monat', get: e => e.date.slice(0, 7) },
  { key: 'week', label: 'Kalenderwoche', get: e => isoWeek(e.date) },
  { key: 'date', label: 'Datum', get: e => e.date },
  { key: 'weekday', label: 'Wochentag', get: e => DAYS[(new Date(e.date + 'T00:00:00').getDay() + 6) % 7], order: DAYS },
  { key: 'customer', label: 'Kunde', get: e => e.customer || '(ohne Kunde)' },
  { key: 'project', label: 'Projekt', get: e => e.project || '(ohne Projekt)' },
  { key: 'assignment', label: 'Arbeitspaket', get: e => e.assignment || '(ohne)' },
  { key: 'role', label: 'Rolle', get: e => e.role || '(ohne)' },
  // Reise auf internen Projekten (I-…, bzw. alte cbs-Buchungen ohne Ziel) ist nicht fakturiert – eigene Art „Reise intern“
  { key: 'kind', label: 'Stundenart', get: e => e.kind === 'Reise' && (e.projectId ? e.projectId.startsWith('I-') : /^cbs\b/i.test(e.customer || ''))
    ? 'Reise intern' : KIND_LABEL[e.kind] || e.kind || '(leer)' },
  { key: 'billable', label: 'Fakturierbar', get: e => e.billable ? 'ja' : 'nein', order: ['ja', 'nein'] },
  { key: 'location', label: 'Ort', get: e => e.location || '(ohne)' },
  { key: 'ticket', label: 'Ticket', get: e => ticketOf(e) || '(ohne Ticket)' },
  { key: 'text', label: 'Text (Rechnung)', get: e => (e.descInvoice || '(leer)').split('\n')[0] },
  { key: 'status', label: 'Status', get: e => e.status },
  { key: 'sapStatus', label: 'SAP-Status', get: e => SAP_STATUS[e.sapStatus] || (e.sapStatus ? String(e.sapStatus) : '(nicht in SAP)') },
];
const F = Object.fromEntries(FIELDS.map(f => [f.key, f]));
const MEASURES = [
  { key: 'hours', label: 'Stunden', get: e => e.hours },
  { key: 'invoiced', label: 'Stunden fakturiert', get: e => e.invoiced || 0 },
  { key: 'unbilled', label: 'Stunden nicht fakturiert', get: e => e.unbilled || 0 },
  { key: 'travel', label: 'Stunden Reise', get: e => e.travel || 0 },
  { key: 'absence', label: 'Stunden Abwesenheit', get: e => e.absence || 0 },
  { key: 'count', label: 'Anzahl Buchungen', get: () => 1 },
];
const M = Object.fromEntries(MEASURES.map(m => [m.key, m]));

// --- Kundenfarben (brands.js) ----------------------------------------------
const BRAND_FIELDS = ['customer', 'project', 'assignment'];
let custIdx = null, custIdxOf = null;
function customerOf(field, value) {
  if (field === 'customer') return value;
  if (custIdxOf !== entries) {
    custIdxOf = entries; custIdx = {};
    for (const k of ['project', 'assignment']) {
      const h = new Map();
      for (const e of entries) { const v = F[k].get(e), m = h.get(v) || new Map(); m.set(e.customer, (m.get(e.customer) || 0) + e.hours); h.set(v, m); }
      custIdx[k] = new Map([...h].map(([v, m]) => [v, [...m].sort((a, b) => b[1] - a[1])[0][0]]));
    }
  }
  return custIdx[field] && custIdx[field].get(value);
}
// Feste Farben je Stundenart (Grafik): Arbeit grün/grau, Abwesenheiten lila (Urlaub kräftig, Teilzeit mittel,
// Krankheit sehr hell) und immer hinten
function kindColor(kind) {
  if (kind === 'Faktura') return '#2E9E5B';
  if (kind === 'Reise fakturiert') return '#93D3A2';
  if (kind === 'Intern') return '#C9C9C9';
  if (kind === 'Reise intern') return '#9AA59F';
  if (kind === 'Urlaub') return '#6E45B8';
  if (kind === 'Teilzeit') return '#A58CDB';
  if (kind === 'Krankheit') return '#DDD1F3';
  if (/^Abwesenheit/.test(kind)) return '#C4B3E8';
  return null;
}
const KIND_ORDER = ['Faktura', 'Reise fakturiert', 'Intern', 'Reise intern', 'Urlaub', 'Teilzeit', 'Krankheit'];
const kindRank = k => KIND_ORDER.includes(k) ? KIND_ORDER.indexOf(k) + (KIND_ORDER.indexOf(k) > 3 ? 10 : 0)
  : /^Abwesenheit/.test(k) ? 20 : 5; // Unbekanntes zwischen Arbeit und Abwesenheiten, sonstige Abwesenheit ganz hinten
const dotFor = (field, value) => BRAND_FIELDS.includes(field) && !String(value).startsWith('(') ? brandDot(customerOf(field, value)) : '';

function cmpValues(field, a, b) {
  const f = F[field];
  if (field === 'kind') return kindRank(a) - kindRank(b) || collator.compare(a, b);
  if (f.order) return f.order.indexOf(a) - f.order.indexOf(b);
  const pa = a.startsWith('('), pb = b.startsWith('('); // „(ohne …)“ ans Ende
  return pa !== pb ? (pa ? 1 : -1) : collator.compare(a, b);
}

// --- Zustand --------------------------------------------------------------
const DEFAULT = { rows: ['month'], cols: ['kind'], filters: ['customer'], ex: {}, measure: 'hours', show: 'abs',
  sort: 'label', heat: true, subtotals: true, chart: 'stack', period: '12m', from: '', to: '', q: '' };
const PRESETS = [
  ['Kunde › Projekt × Jahr', { rows: ['customer', 'project'], cols: ['year'], filters: ['kind'], sort: 'desc', chart: 'stack', period: 'all' }],
  ['Monatsverlauf nach Stundenart', { rows: ['month'], cols: ['kind'], filters: ['customer'], sort: 'label', chart: 'stack', period: '12m' }],
  ['Kunde je Monat', { rows: ['month'], cols: ['customer'], filters: ['kind'], sort: 'label', chart: 'stack', period: '12m' }],
  ['Projekt › Arbeitspaket', { rows: ['project', 'assignment'], cols: [], filters: ['customer'], sort: 'desc', chart: 'hbar', period: 'year' }],
  ['Tickets je Kunde', { rows: ['customer', 'ticket'], cols: [], filters: ['month'], sort: 'desc', chart: 'hbar', period: 'year' }],
  ['Wochentag × Stundenart', { rows: ['weekday'], cols: ['kind'], filters: [], sort: 'label', chart: 'group', period: '12m' }],
  ['Ort × Jahr', { rows: ['location'], cols: ['year'], filters: [], sort: 'desc', chart: 'group', period: 'all' }],
];
const STORE = 'yatsLayout';
let cfg = { ...DEFAULT, ...(JSON.parse(localStorage.getItem(STORE) || 'null') || {}) };
cfg.rows = cfg.rows.filter(k => F[k]); cfg.cols = cfg.cols.filter(k => F[k]); cfg.filters = cfg.filters.filter(k => F[k]);
let entries = [], updated = null;
let sel = null; // angeklickte Pivot-Zelle: { row: [...Präfix], col: [...] | null }
let listSort = { key: 'date', asc: false };
const saveCfg = () => localStorage.setItem(STORE, JSON.stringify({ ...cfg, ex: {}, q: '', from: '', to: '' }));

function periodRange(p) {
  const t = new Date(), y = t.getFullYear(), m = t.getMonth();
  switch (p) {
    case 'year': return [`${y}-01-01`, `${y}-12-31`];
    case 'lastyear': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    case '12m': return [iso(new Date(y, m - 11, 1)), iso(new Date(y, m + 1, 0))];
    case 'month': return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0))];
    case 'lastmonth': return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))];
    default: return ['', ''];
  }
}
function range() { return cfg.period === 'custom' ? [cfg.from, cfg.to] : periodRange(cfg.period); }

// --- Daten ----------------------------------------------------------------
const words = () => cfg.q.toLowerCase().split(/\s+/).filter(Boolean);
const hay = e => [e.customer, e.project, e.assignment, e.role, e.kind, e.location, e.descInvoice, e.descInternal,
  e.sapNo && e.sapNo.replace(/^0+/, ''), e.status].filter(Boolean).join(' ').toLowerCase();
function baseRows() {
  const [from, to] = range(), w = words();
  return entries.filter(e => (!from || e.date >= from) && (!to || e.date <= to) && (!w.length || w.every(x => hay(e).includes(x))));
}
const exOf = k => new Set(cfg.ex[k] || []);
function applyFilters(list, skip) {
  const active = Object.keys(cfg.ex).filter(k => k !== skip && F[k] && cfg.ex[k].length).map(k => [F[k], exOf(k)]);
  return active.length ? list.filter(e => active.every(([f, ex]) => !ex.has(f.get(e)))) : list;
}
const SEP = '\u0001';

function pivot(list) {
  const m = M[cfg.measure].get;
  const rows = new Map(), cols = new Map(), cells = new Map(), prefix = new Map();
  let grand = 0;
  for (const e of list) {
    const v = m(e);
    const rt = cfg.rows.map(k => F[k].get(e)), ct = cfg.cols.map(k => F[k].get(e));
    const rk = rt.join(SEP), ck = ct.join(SEP);
    if (!rows.has(rk)) rows.set(rk, { t: rt, total: 0 });
    if (!cols.has(ck)) cols.set(ck, { t: ct, total: 0 });
    rows.get(rk).total += v; cols.get(ck).total += v; grand += v;
    cells.set(rk + '\u0002' + ck, (cells.get(rk + '\u0002' + ck) || 0) + v);
    for (let i = 1; i <= rt.length; i++) { // Gruppensummen je Präfix (für Sortierung und Zwischensummen)
      const pk = rt.slice(0, i).join(SEP);
      prefix.set(pk, (prefix.get(pk) || 0) + v);
      const pck = pk + '\u0002' + ck;
      prefix.set(pck, (prefix.get(pck) || 0) + v);
    }
  }
  const cmpTuple = (fields, byTotal) => (a, b) => {
    for (let i = 0; i < fields.length; i++) {
      if (a.t[i] === b.t[i]) continue;
      if (byTotal) {
        const ta = prefix.get(a.t.slice(0, i + 1).join(SEP)), tb = prefix.get(b.t.slice(0, i + 1).join(SEP));
        if (ta !== tb) return cfg.sort === 'desc' ? tb - ta : ta - tb;
      }
      return cmpValues(fields[i], a.t[i], b.t[i]);
    }
    return 0;
  };
  const rowList = [...rows.entries()].map(([k, r]) => ({ k, ...r })).sort(cmpTuple(cfg.rows, cfg.sort !== 'label'));
  const colList = [...cols.entries()].map(([k, c]) => ({ k, ...c })).sort(cmpTuple(cfg.cols, false));
  return { rowList, colList, cells, prefix, grand, cell: (rk, ck) => cells.get(rk + '\u0002' + ck) || 0 };
}

// --- Felder und Zonen -----------------------------------------------------
function chipHtml(k, zone) {
  const n = (cfg.ex[k] || []).length;
  return `<span class="chip${n ? ' filtered' : ''}" draggable="true" data-k="${k}" data-zone="${zone}"
    title="${n ? n + ' Wert(e) ausgeblendet · ' : ''}ziehen zum Verschieben">${esc(F[k].label)}${n ? `<span class="n">−${n}</span>` : ''}
    <button class="f" title="Werte filtern">▾</button>${zone !== 'fields' ? '<button class="x" title="Entfernen">✕</button>' : ''}</span>`;
}
function renderZones() {
  const used = new Set([...cfg.rows, ...cfg.cols, ...cfg.filters]);
  $('fieldList').innerHTML = FIELDS.filter(f => !used.has(f.key)).map(f => chipHtml(f.key, 'fields')).join('');
  $('zRows').innerHTML = cfg.rows.map(k => chipHtml(k, 'rows')).join('');
  $('zCols').innerHTML = cfg.cols.map(k => chipHtml(k, 'cols')).join('');
  $('zFilters').innerHTML = cfg.filters.map(k => chipHtml(k, 'filters')).join('');
}
function moveField(k, zone, before = null) {
  closePop();
  const from = ['rows', 'cols', 'filters'].find(z => cfg[z].includes(k));
  for (const z of ['rows', 'cols', 'filters']) cfg[z] = cfg[z].filter(x => x !== k);
  if (zone === 'fields') { if (from === 'filters') delete cfg.ex[k]; }
  else {
    const i = before ? cfg[zone].indexOf(before) : -1;
    if (i < 0) cfg[zone].push(k); else cfg[zone].splice(i, 0, k);
  }
  sel = null;
  update();
}
let dragKey = null;
document.addEventListener('dragstart', ev => {
  const c = ev.target.closest && ev.target.closest('.chip');
  if (!c) return;
  dragKey = c.dataset.k;
  ev.dataTransfer.setData('text/plain', dragKey);
  ev.dataTransfer.effectAllowed = 'move';
  setTimeout(() => c.classList.add('dragging'));
});
document.addEventListener('dragend', () => { dragKey = null; document.querySelectorAll('.over,.dragging').forEach(x => x.classList.remove('over', 'dragging')); });
for (const z of document.querySelectorAll('.zone')) {
  z.addEventListener('dragover', ev => { if (dragKey) { ev.preventDefault(); z.classList.add('over'); } });
  z.addEventListener('dragleave', ev => { if (!z.contains(ev.relatedTarget)) z.classList.remove('over'); });
  z.addEventListener('drop', ev => {
    ev.preventDefault(); z.classList.remove('over');
    if (!dragKey) return;
    const target = ev.target.closest('.chip');
    let before = null;
    if (target && target.dataset.k !== dragKey) {
      const r = target.getBoundingClientRect();
      const after = z.classList.contains('list') ? ev.clientY > r.top + r.height / 2 : ev.clientX > r.left + r.width / 2;
      const chips = [...z.querySelectorAll('.chip')].map(c => c.dataset.k).filter(k => k !== dragKey);
      before = after ? chips[chips.indexOf(target.dataset.k) + 1] || null : target.dataset.k;
    }
    moveField(dragKey, z.dataset.zone, before);
  });
}
document.addEventListener('click', ev => {
  const chip = ev.target.closest('.chip');
  if (chip && ev.target.classList.contains('x')) return moveField(chip.dataset.k, 'fields');
  if (chip && ev.target.classList.contains('f')) return openPop(chip.dataset.k, ev.target);
  if (!ev.target.closest('#pop')) closePop();
});
document.addEventListener('dblclick', ev => {
  const chip = ev.target.closest('#fieldList .chip');
  if (chip) moveField(chip.dataset.k, 'rows');
});

// --- Werte-Filter ---------------------------------------------------------
let popKey = null;
function openPop(k, anchor) {
  popKey = k;
  const pop = $('pop');
  const m = M[cfg.measure].get;
  const sums = new Map();
  for (const e of applyFilters(baseRows(), k)) { const v = F[k].get(e); sums.set(v, (sums.get(v) || 0) + m(e)); }
  for (const v of cfg.ex[k] || []) if (!sums.has(v)) sums.set(v, 0);
  const vals = [...sums.keys()].sort((a, b) => cmpValues(k, a, b));
  pop.innerHTML = `<b>${esc(F[k].label)}</b><input type="search" placeholder="Werte suchen" id="popQ">
    <div class="acts"><button data-a="all">Alle</button><button data-a="none">Keine</button><button data-a="only">Nur gefundene</button></div>
    <div class="vals">${vals.map(v => `<label data-v="${esc(v)}"><input type="checkbox" ${exOf(k).has(v) ? '' : 'checked'}>
      <span>${esc(v)}</span><span class="h">${fmt(sums.get(v))}</span></label>`).join('')}</div>`;
  pop.hidden = false;
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(r.left, innerWidth - 320) + 'px';
  pop.style.top = Math.min(r.bottom + 4, innerHeight - 430) + 'px';
  const q = $('popQ'); q.focus();
  q.oninput = () => { const w = q.value.toLowerCase(); pop.querySelectorAll('.vals label').forEach(l => { l.hidden = !l.dataset.v.toLowerCase().includes(w); }); };
  const apply = () => {
    cfg.ex[k] = [...pop.querySelectorAll('.vals label')].filter(l => !l.querySelector('input').checked).map(l => l.dataset.v);
    if (!cfg.ex[k].length) delete cfg.ex[k];
    sel = null; update(false);
  };
  pop.querySelector('.vals').onchange = apply;
  // Enter in der Suche = „Nur gefundene“ und schließen
  q.onkeydown = ev => { if (ev.key === 'Enter') { ev.preventDefault(); pop.querySelector('[data-a=only]').click(); closePop(); } };
  pop.querySelector('.acts').onclick = ev => {
    const a = ev.target.dataset.a; if (!a) return;
    pop.querySelectorAll('.vals label').forEach(l => {
      l.querySelector('input').checked = a === 'all' ? true : a === 'none' ? false : !l.hidden;
    });
    apply();
  };
}
function closePop() { if (popKey) { popKey = null; $('pop').hidden = true; renderZones(); } }
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { closePop(); if (sel) { sel = null; renderTable(lastPivot); renderList(); } } });

// --- Pivot-Tabelle --------------------------------------------------------
let lastPivot = null, lastList = [];
const cellVal = (p, v, rowTotal, colTotal) =>
  cfg.show === 'tot' ? pct(v / p.grand) : cfg.show === 'row' ? pct(v / rowTotal) : cfg.show === 'col' ? pct(v / colTotal) : fmt(v);
function renderTable(p) {
  const nR = Math.max(cfg.rows.length, 1);
  const colHead = cfg.cols.length ? p.colList.map(c => `<th title="${esc(c.t.join(' · '))}">${c.t.map((v, j) => dotFor(cfg.cols[j], v)).join('')}${esc(c.t.join(' · '))}</th>`).join('') : '';
  const head = `<tr>${(cfg.rows.length ? cfg.rows.map(k => `<th class="l">${esc(F[k].label)}</th>`) : ['<th class="l"></th>']).join('')}
    ${colHead}<th class="tot">${cfg.cols.length ? 'Summe' : esc(M[cfg.measure].label)}</th></tr>`;
  const max = Math.max(...p.rowList.flatMap(r => cfg.cols.length ? p.colList.map(c => p.cell(r.k, c.k)) : [r.total]), 0);
  const heat = v => cfg.heat && v > 0 && cfg.cols.length ? ` style="background:rgba(37,125,224,${(0.06 + 0.5 * v / max).toFixed(3)})"` : '';
  const isSel = (row, col) => sel && JSON.stringify(sel.row) === JSON.stringify(row) && JSON.stringify(sel.col) === JSON.stringify(col);
  const td = (v, row, col, rowTotal, colTotal, extra = '') =>
    `<td class="c${v ? '' : ' zero'}${extra}${isSel(row, col) ? ' sel' : ''}" data-r="${esc(JSON.stringify(row))}" data-c="${esc(JSON.stringify(col))}"${extra ? '' : heat(v)}>${v ? cellVal(p, v, rowTotal, colTotal) : '·'}</td>`;
  const body = [];
  let prev = [];
  const sub = cfg.subtotals && cfg.rows.length > 1;
  p.rowList.forEach((r, i) => {
    const cells = r.t.map((v, j) => {
      const rep = r.t.slice(0, j + 1).join(SEP) === prev.slice(0, j + 1).join(SEP);
      return `<td class="l rk${rep ? ' rep' : ''}" title="${esc(v)}">${rep ? '' : dotFor(cfg.rows[j], v)}${esc(v)}</td>`;
    }).join('') || '<td class="l rk">Gesamt</td>';
    body.push(`<tr>${cells}${cfg.cols.length ? p.colList.map(c => td(p.cell(r.k, c.k), r.t, c.t, r.total, c.total)).join('') : ''}
      ${td(r.total, r.t, null, r.total, p.grand, ' tot')}</tr>`);
    prev = r.t;
    const next = p.rowList[i + 1];
    const groupRows = p.rowList.filter(x => x.t[0] === r.t[0]).length;
    if (sub && groupRows > 1 && (!next || next.t[0] !== r.t[0])) {
      const g = p.prefix.get(r.t[0]);
      body.push(`<tr class="sub"><td class="l rk">Σ ${esc(r.t[0])}</td>${'<td></td>'.repeat(nR - 1)}
        ${cfg.cols.length ? p.colList.map(c => td(p.prefix.get(r.t[0] + '\u0002' + c.k) || 0, [r.t[0]], c.t, g, c.total, ' tot')).join('') : ''}
        ${td(g, [r.t[0]], null, g, p.grand, ' tot')}</tr>`);
    }
  });
  const totRow = `<tr class="tot"><td class="l">Gesamtsumme</td>${'<td></td>'.repeat(nR - 1)}
    ${cfg.cols.length ? p.colList.map(c => td(c.total, [], c.t, p.grand, c.total, ' tot')).join('') : ''}${td(p.grand, [], null, p.grand, p.grand, ' tot')}</tr>`;
  $('pivot').innerHTML = `<thead>${head}</thead><tbody>${body.join('') || `<tr><td class="l muted" colspan="${nR + 2}">Keine Buchungen im Filter</td></tr>`}</tbody><tfoot>${totRow}</tfoot>`;
}
$('pivot').addEventListener('click', ev => {
  const c = ev.target.closest('td.c');
  if (!c) return;
  const next = { row: JSON.parse(c.dataset.r), col: JSON.parse(c.dataset.c) };
  sel = sel && JSON.stringify(sel) === JSON.stringify(next) ? null : next;
  renderTable(lastPivot); renderList();
  if (sel) $('list').closest('.panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// --- Grafik ---------------------------------------------------------------
function niceTicks(max, n = 5) {
  if (!(max > 0)) return [0, 1];
  const step0 = max / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map(s => s * mag).find(s => s >= step0);
  const ticks = []; for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(+v.toFixed(6));
  if (ticks.at(-1) < max) ticks.push(+(ticks.at(-1) + step).toFixed(6));
  return ticks;
}
function chartData(p) {
  const cats = p.rowList.map(r => ({ key: r.k, t: r.t, label: r.t.join(' › ') || 'Gesamt', short: r.t.at(-1) || 'Gesamt', total: r.total }));
  let series;
  const ri = cfg.rows.findIndex(k => BRAND_FIELDS.includes(k));
  if (!cfg.cols.length) series = [{ key: '', label: M[cfg.measure].label, color: PALETTE[0],
    byCat: ri >= 0 ? c => brandMain(customerOf(cfg.rows[ri], c.t[ri]))
      : cfg.rows.includes('kind') ? (k => c => kindColor(c.t[k]) || PALETTE[0])(cfg.rows.indexOf('kind')) : null }];
  else {
    let cols = p.colList;
    let other = [];
    if (cols.length > PALETTE.length) { // höchstens 7 Reihen + „Weitere“; Farbe nach Bezeichnung, nicht nach Rang
      const top = new Set([...cols].sort((a, b) => b.total - a.total).slice(0, PALETTE.length - 1).map(c => c.k));
      other = cols.filter(c => !top.has(c.k)); cols = cols.filter(c => top.has(c.k));
    }
    const bi = cfg.cols.findIndex(k => BRAND_FIELDS.includes(k)), ki = cfg.cols.indexOf('kind'), seen = {};
    series = cols.map((c, i) => {
      let color = PALETTE[i];
      if (bi >= 0) { const base = brandMain(customerOf(cfg.cols[bi], c.t[bi])); seen[base] = (seen[base] ?? -1) + 1; color = brandShade(base, seen[base]); }
      else if (ki >= 0) { const base = kindColor(c.t[ki]); if (base) { seen[base] = (seen[base] ?? -1) + 1; color = brandShade(base, seen[base]); } }
      return { key: c.k, t: c.t, label: c.t.join(' · '), color };
    });
    if (other.length) series.push({ key: OTHER_KEY, label: `Weitere (${other.length})`, color: OTHER, keys: other.map(c => c.k) });
  }
  const val = (cat, s) => !cfg.cols.length ? cat.total : s.keys ? s.keys.reduce((t, k) => t + p.cell(cat.key, k), 0) : p.cell(cat.key, s.key);
  return { cats, series, val };
}
function renderChart(p) {
  const box = $('chart'), { cats, series, val } = chartData(p);
  const col = (c, s) => s.byCat ? s.byCat(c) : s.color;
  $('legend').innerHTML = series.length > 1 ? series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('') : '';
  document.querySelectorAll('#chartTypes button').forEach(b => b.classList.toggle('on', b.dataset.c === cfg.chart));
  const W = Math.max(box.clientWidth, 400);
  if (!cats.length) { box.innerHTML = `<svg viewBox="0 0 ${W} 80" height="80"><text class="empty" x="${W / 2}" y="44" text-anchor="middle">Keine Daten im Filter</text></svg>`; return; }
  const type = cfg.chart, stacked = type === 'stack' || type === 'hbar';
  const catMax = c => stacked ? series.reduce((t, s) => t + val(c, s), 0) : Math.max(...series.map(s => val(c, s)));
  const ticks = niceTicks(Math.max(...cats.map(catMax)));
  const top = ticks.at(-1);
  const parts = [];
  if (type === 'hbar') {
    const labW = Math.min(300, Math.max(80, ...cats.map(c => Math.min(c.label.length, 46) * 6.2))), rowH = 24;
    const H = cats.length * rowH + 34, x0 = labW + 10, x1 = W - 16, sx = v => x0 + (x1 - x0) * v / top;
    ticks.forEach(t => parts.push(`<line class="grid" x1="${sx(t)}" x2="${sx(t)}" y1="6" y2="${H - 22}"/><text x="${sx(t)}" y="${H - 6}" text-anchor="middle">${fmt(t)}</text>`));
    cats.forEach((c, i) => {
      const y = 8 + i * rowH; let acc = 0;
      parts.push(`<text x="${labW}" y="${y + 15}" text-anchor="end">${esc(c.label.length > 46 ? c.label.slice(0, 45) + '…' : c.label)}</text>`);
      series.forEach(s => { const v = val(c, s); if (v > 0) { parts.push(`<rect x="${sx(acc)}" y="${y + 3}" width="${Math.max(sx(acc + v) - sx(acc) - 1, 1)}" height="${rowH - 8}" rx="2" fill="${col(c, s)}"/>`); acc += v; } });
      parts.push(`<text x="${sx(acc) + 5}" y="${y + 15}">${fmt(c.total)}</text>`);
      parts.push(`<rect class="hit" data-i="${i}" x="0" y="${y}" width="${W}" height="${rowH}"/>`);
    });
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}">${parts.join('')}</svg>`;
  } else {
    const H = 320, x0 = 54, x1 = W - 12, y0 = 12, y1 = H - 78;
    const sy = v => y1 - (y1 - y0) * v / top, bw = (x1 - x0) / cats.length;
    ticks.forEach(t => parts.push(`<line class="grid" x1="${x0}" x2="${x1}" y1="${sy(t)}" y2="${sy(t)}"/><text x="${x0 - 6}" y="${sy(t) + 4}" text-anchor="end">${fmt(t)}</text>`));
    parts.push(`<line class="axis" x1="${x0}" x2="${x1}" y1="${y1}" y2="${y1}"/>`);
    const every = Math.ceil(cats.length / Math.max(1, Math.floor((x1 - x0) / 46)));
    cats.forEach((c, i) => {
      const cx = x0 + bw * (i + 0.5);
      if (i % every === 0) {
        const lab = c.short.length > 18 ? c.short.slice(0, 17) + '…' : c.short;
        parts.push(cats.length > 8 || lab.length > 10
          ? `<text transform="translate(${cx + 3},${y1 + 10}) rotate(-35)" text-anchor="end">${esc(lab)}</text>`
          : `<text x="${cx}" y="${y1 + 16}" text-anchor="middle">${esc(lab)}</text>`);
      }
    });
    if (type === 'line') {
      series.forEach(s => {
        const pts = cats.map((c, i) => [x0 + bw * (i + 0.5), sy(val(c, s))]);
        parts.push(`<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${pts.map(q => q.join(',')).join(' ')}"/>`);
        if (cats.length <= 60) pts.forEach(([x, y]) => parts.push(`<circle cx="${x}" cy="${y}" r="4" fill="${s.color}" stroke="var(--panel)" stroke-width="2"/>`));
      });
    } else {
      const inner = Math.max(bw * 0.72, 1);
      cats.forEach((c, i) => {
        const left = x0 + bw * i + (bw - inner) / 2;
        if (type === 'stack') {
          let acc = 0;
          series.forEach(s => { const v = val(c, s); if (v > 0) {
            parts.push(`<rect x="${left}" y="${sy(acc + v)}" width="${inner}" height="${Math.max(sy(acc) - sy(acc + v) - 1, 1)}" rx="2" fill="${col(c, s)}"/>`); acc += v; } });
        } else {
          const w = inner / series.length;
          series.forEach((s, j) => { const v = val(c, s); if (v > 0)
            parts.push(`<rect x="${left + j * w}" y="${sy(v)}" width="${Math.max(w - 1, 1)}" height="${Math.max(y1 - sy(v), 1)}" rx="2" fill="${col(c, s)}"/>`); });
        }
      });
    }
    cats.forEach((c, i) => parts.push(`<rect class="hit" data-i="${i}" x="${x0 + bw * i}" y="${y0}" width="${bw}" height="${y1 - y0}"/>`));
    box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}">${parts.join('')}</svg>`;
  }
  box.onmousemove = ev => {
    const h = ev.target.closest('.hit'), tip = $('tip');
    if (!h) { tip.hidden = true; return; }
    const c = cats[+h.dataset.i];
    const lines = series.map(s => [s, val(c, s)]).filter(([, v]) => v).map(([s, v]) => `<div><i style="background:${s.color}"></i>${esc(s.label)}: <b>${fmt(v)}</b></div>`);
    tip.innerHTML = `<b>${esc(c.label)}</b>${series.length > 1 ? lines.join('') : ''}<div>Summe: <b>${fmt(c.total)}</b> ${esc(M[cfg.measure].label)}</div><div style="opacity:.7">Klick = Buchungen anzeigen</div>`;
    tip.hidden = false;
    tip.style.left = Math.min(ev.clientX + 14, innerWidth - 370) + 'px';
    tip.style.top = (ev.clientY + 14) + 'px';
  };
  box.onmouseleave = () => { $('tip').hidden = true; };
  box.onclick = ev => {
    const h = ev.target.closest('.hit'); if (!h) return;
    sel = { row: cats[+h.dataset.i].t, col: null };
    renderTable(lastPivot); renderList();
    $('list').closest('.panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}

// --- Buchungsliste --------------------------------------------------------
const LIST_COLS = [
  ['date', 'Datum', e => e.date], ['customer', 'Kunde', e => e.customer], ['project', 'Projekt', e => e.project],
  ['assignment', 'Arbeitspaket', e => e.assignment], ['role', 'Rolle', e => e.role], ['kind', 'Stundenart', e => F.kind.get(e)],
  ['location', 'Ort', e => e.location], ['hours', 'Std.', e => e.hours], ['descInvoice', 'Text (Rechnung)', e => e.descInvoice],
  ['descInternal', 'Intern', e => e.descInternal], ['status', 'Status', e => e.status], ['sapNo', 'SAP-Nr.', e => (e.sapNo || '').replace(/^0+/, '')],
];
function renderList() {
  let list = lastList;
  if (sel) list = list.filter(e => sel.row.every((v, i) => F[cfg.rows[i]].get(e) === v) && (!sel.col || sel.col.every((v, i) => F[cfg.cols[i]].get(e) === v)));
  const col = LIST_COLS.find(c => c[0] === listSort.key) || LIST_COLS[0];
  const dir = listSort.asc ? 1 : -1;
  list = [...list].sort((a, b) => {
    const x = col[2](a), y = col[2](b);
    return dir * (typeof x === 'number' ? x - y : collator.compare(String(x || ''), String(y || ''))) || a.date.localeCompare(b.date);
  });
  const LIMIT = 1000, sum = list.reduce((s, e) => s + e.hours, 0);
  $('listInfo').textContent = `${list.length} Buchungen · ${fmt(sum)} h${list.length > LIMIT ? ` · die ersten ${LIMIT} angezeigt` : ''}`;
  $('cellSel').innerHTML = sel ? `<span class="selchip">Auswahl: ${esc([...sel.row, ...(sel.col || [])].join(' · ') || 'Gesamt')}<button title="Auswahl aufheben">✕</button></span>` : '';
  const head = `<tr>${LIST_COLS.map(([k, l]) => `<th class="${k === 'hours' ? '' : 'l'}${k === listSort.key ? ' on' + (listSort.asc ? ' asc' : '') : ''}" data-k="${k}">${l}</th>`).join('')}</tr>`;
  const rows = list.slice(0, LIMIT).map(e => `<tr>${LIST_COLS.map(([k, , g]) => k === 'hours' ? `<td>${fmt(e.hours)}</td>`
    : k === 'descInvoice' || k === 'descInternal' ? `<td class="txt">${esc(g(e))}</td>` : `<td class="l">${k === 'customer' && e.customer ? brandDot(e.customer, bookingColors(e)) : ''}${esc(g(e))}</td>`).join('')}</tr>`).join('');
  $('list').innerHTML = `<thead>${head}</thead><tbody>${rows}<tr class="sum"><td class="l" colspan="7">Summe</td><td>${fmt(sum)}</td><td colspan="4"></td></tr></tbody>`;
}
$('list').addEventListener('click', ev => {
  const th = ev.target.closest('th'); if (!th) return;
  listSort = { key: th.dataset.k, asc: listSort.key === th.dataset.k ? !listSort.asc : th.dataset.k !== 'hours' && th.dataset.k !== 'date' };
  renderList();
});
$('cellSel').addEventListener('click', ev => { if (ev.target.closest('button')) { sel = null; renderTable(lastPivot); renderList(); } });

// --- Steuerung ------------------------------------------------------------
function renderControls() {
  $('measure').innerHTML = MEASURES.map(m => `<option value="${m.key}"${m.key === cfg.measure ? ' selected' : ''}>${m.label}</option>`).join('');
  $('show').value = cfg.show; $('sort').value = cfg.sort; $('heat').checked = cfg.heat; $('subtotals').checked = cfg.subtotals;
  $('q').value = cfg.q;
  const [from, to] = range();
  $('from').value = from; $('to').value = to;
  document.querySelectorAll('#periods button').forEach(b => b.classList.toggle('on', b.dataset.p === cfg.period));
  $('presets').innerHTML = PRESETS.map(([l], i) => `<button data-i="${i}">${esc(l)}</button>`).join('');
}
function update(zones = true) {
  saveCfg();
  if (zones) renderZones();
  const base = baseRows();
  lastList = applyFilters(base);
  lastPivot = pivot(lastList);
  $('total').textContent = `${lastList.length} von ${base.length} Buchungen · ${fmt(lastList.reduce((s, e) => s + e.hours, 0))} h`;
  renderTable(lastPivot); renderChart(lastPivot); renderList();
}
$('measure').onchange = ev => { cfg.measure = ev.target.value; update(false); };
$('show').onchange = ev => { cfg.show = ev.target.value; update(false); };
$('sort').onchange = ev => { cfg.sort = ev.target.value; update(false); };
$('heat').onchange = ev => { cfg.heat = ev.target.checked; update(false); };
$('subtotals').onchange = ev => { cfg.subtotals = ev.target.checked; update(false); };
$('q').oninput = ev => { cfg.q = ev.target.value; sel = null; update(false); };
$('periods').onclick = ev => { const p = ev.target.dataset.p; if (!p) return; cfg.period = p; sel = null; renderControls(); update(false); };
for (const id of ['from', 'to']) $(id).onchange = () => { cfg.period = 'custom'; cfg.from = $('from').value; cfg.to = $('to').value; sel = null; renderControls(); update(false); };
$('chartTypes').onclick = ev => { const c = ev.target.dataset.c; if (!c) return; cfg.chart = c; saveCfg(); renderChart(lastPivot); };
$('presets').onclick = ev => {
  const i = ev.target.dataset.i; if (i == null) return;
  cfg = { ...cfg, ...PRESETS[i][1] }; sel = null; renderControls(); update();
};
$('reset').onclick = () => { cfg = structuredClone(DEFAULT); sel = null; renderControls(); update(); };
let resizeT; addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => lastPivot && renderChart(lastPivot), 120); });

async function load() {
  await uiReady;
  const r = await fetch('/api/entries').then(x => x.json());
  if (r.updated === updated) return;
  entries = r.entries; updated = r.updated;
  update();
}
addEventListener('focus', () => load().catch(() => null)); // Tabelle von außen geändert (Sync, Chat) → neu laden
renderControls();
load().catch(err => { $('total').textContent = 'Laden fehlgeschlagen: ' + err.message; });
