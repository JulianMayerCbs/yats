// Auswertungsfenster: Billable-Quote und Rollstunden.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const h = n => (Math.round(n * 100) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 });
const d = n => (Math.round(n * 1000) / 1000).toLocaleString('de-DE', { maximumFractionDigits: 3 });
const pct = n => Math.round(n * 100) + ' %';
const dm = s => s.slice(8, 10) + '.' + s.slice(5, 7) + '.';
const dmy = s => s ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : '';
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

let data = null, entries = [];
let year = new Date().getFullYear(); // null = gesamt

async function load() {
  [data, { entries }] = await Promise.all([Yats.call('analysis'), Yats.call('entries')]);
  if (year !== null && !data.years[year]) year = Number(Object.keys(data.years).sort().pop());
  render();
}

function render() {
  const years = Object.keys(data.years).map(Number).sort();
  $('years').innerHTML = [...years.map(y => `<button data-y="${y}" class="${y === year ? 'on' : ''}">${y}</button>`),
    `<button data-y="" class="${year === null ? 'on' : ''}">Gesamt</button>`].join('');
  $('asOf').textContent = 'Stand ' + dmy(data.until);
  renderKpis();
  renderChart();
  renderCustomers();
  renderWeeks();
  renderRoll();
}

function totals() {
  const keys = ['soll', 'billable', 'travel', 'unbilled', 'absence', 'fzv', 'fza', 'offBillable', 'offTravelIntl', 'rollHours', 'approved'];
  const ys = year === null ? Object.values(data.years) : [data.years[year]].filter(Boolean);
  const s = Object.fromEntries(keys.map(k => [k, ys.reduce((t, y) => t + y[k], 0)]));
  s.ratio = s.soll - s.absence > 0 ? (s.billable + s.travel) / (s.soll - s.absence) : 0;
  return s;
}

function kpi(k, v, s = '', cls = '') {
  return `<div class="kpi ${cls}"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
}

function renderKpis() {
  const s = totals();
  // Rollstunden durchgehend in Stunden; Zeitkonto (Tage) × 8, Tage nur als Zusatz
  const worked = s.rollHours, approved = s.approved * 8, open = worked - approved;
  const roll = data.roll;
  const days = hrs => `= ${d(hrs / 8)} Tage`;
  $('kpis').innerHTML = [
    kpi('Billable-Quote ' + (year ?? 'gesamt'), pct(s.ratio), `${h(s.billable + s.travel)} h fakturiert + Reise von ${h(s.soll - s.absence)} h (Soll ohne Teilzeit und Abwesenheit)`, 'hero'),
    kpi('FZV-Saldo ' + (year ?? 'gesamt'), `${s.fzv - s.fza < 0 ? '−' : ''}${h(Math.abs(s.fzv - s.fza))} h`,
      `${h(s.fzv)} h FZV (Billable über Soll) − ${h(s.fza)} h FZA genommen`, 'hero'),
    kpi('Rollstunden gearbeitet', h(worked) + ' h', `${days(worked)} · ${h(s.offBillable)} h fakturiert`
      + (s.offTravelIntl ? ` + ${h(Math.min(s.offTravelIntl, s.rollHours - s.offBillable))} h Reise` : '') + ' an freien Tagen'),
    kpi('Rollstunden genehmigt', h(approved) + ' h', `${days(approved)} · `
      + (open > 0.01 ? `<span class="neg">${h(open)} h noch nicht genehmigt</span>`
        : open < -0.01 ? `<span class="warn">${h(-open)} h mehr genehmigt als gearbeitet</span>` : '<span class="pos">alles genehmigt</span>')),
    roll.balance != null ? kpi('Roll-Konto (lokal)', h(roll.balance * 8) + ' h',
      `${days(roll.balance * 8)} · Stand ${dmy(roll.balanceAsOf)}` + (roll.takenDays ? ` · ${h(roll.takenDays * 8)} h genommen` : ''), 'hero') : '',
  ].join('');
}

// Monatsbalken (Rollstunden gearbeitet/genehmigt, linke Achse) + Linie Billable-Quote (rechte Achse)
function renderChart() {
  const keys = Object.keys(data.months).sort().filter(k => (year === null || k.startsWith(String(year))) && k <= data.until.slice(0, 7));
  if (!keys.length) { $('chart').innerHTML = '<p class="muted">Keine Daten.</p>'; return; }
  const ms = keys.map(k => ({ k, ...data.months[k] }));
  const W = 1000, H = 240, pl = 40, pr = 44, pt = 12, pb = 26;
  const maxH = Math.max(16, ...ms.map(m => Math.max(m.rollHours, m.approved * 8)));
  const top = Math.ceil(maxH / 8) * 8;
  const maxQ = Math.max(1.2, ...ms.map(m => m.ratio));
  const qTop = Math.ceil(maxQ * 5) / 5;
  const bw = (W - pl - pr) / ms.length;
  const yD = v => pt + (1 - v / top) * (H - pt - pb);
  const yQ = v => pt + (1 - v / qTop) * (H - pt - pb);
  const out = [];
  const stepD = top <= 32 ? 8 : top <= 80 ? 16 : 40;
  for (let g = 0; g <= top; g += stepD) out.push(`<line class="grid" x1="${pl}" x2="${W - pr}" y1="${yD(g)}" y2="${yD(g)}"/><text x="${pl - 6}" y="${yD(g) + 4}" text-anchor="end">${g}</text>`);
  for (let q = 0; q <= qTop + 1e-9; q += 0.2) out.push(`<text x="${W - pr + 6}" y="${yQ(q) + 4}">${Math.round(q * 100)}%</text>`);
  out.push(`<line class="ref" x1="${pl}" x2="${W - pr}" y1="${yQ(1)}" y2="${yQ(1)}"/>`);
  const inner = Math.min(18, bw * 0.32);
  ms.forEach((m, i) => {
    const cx = pl + bw * (i + 0.5);
    const wh = m.rollHours, ah = m.approved * 8;
    out.push(`<rect class="bar worked" x="${cx - inner - 1}" y="${yD(wh)}" width="${inner}" height="${yD(0) - yD(wh)}" rx="2"><title>${label(m.k)}: ${h(wh)} Rollstunden gearbeitet (${d(wh / 8)} Tage)</title></rect>`);
    out.push(`<rect class="bar approved" x="${cx + 1}" y="${yD(ah)}" width="${inner}" height="${yD(0) - yD(ah)}" rx="2"><title>${label(m.k)}: ${h(ah)} Rollstunden genehmigt (${d(ah / 8)} Tage)</title></rect>`);
    if (ms.length <= 14 || i % Math.ceil(ms.length / 14) === 0)
      out.push(`<text x="${cx}" y="${H - 8}" text-anchor="middle">${year === null ? m.k.slice(5) + '/' + m.k.slice(2, 4) : MONTHS[+m.k.slice(5) - 1]}</text>`);
  });
  // Quote nur für Monate mit genug Soll-Zeit (angebrochener Monat / reiner Urlaub verzerren sonst)
  const pts = ms.map((m, i) => ({ x: pl + bw * (i + 0.5), y: yQ(m.ratio), m })).filter(p => p.m.soll - p.m.absence >= 16);
  out.push(`<path class="quote" d="${pts.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ',' + p.y.toFixed(1)).join('')}"/>`);
  pts.forEach(p => out.push(`<circle class="quote-dot" cx="${p.x}" cy="${p.y}" r="3"><title>${label(p.m.k)}: Billable-Quote ${pct(p.m.ratio)}</title></circle>`));
  out.push(`<line class="axis" x1="${pl}" x2="${W - pr}" y1="${yD(0)}" y2="${yD(0)}"/>`);
  $('chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Rollstunden und Billable-Quote je Monat">${out.join('')}</svg>`;
}
const label = k => MONTHS[+k.slice(5) - 1] + ' ' + k.slice(0, 4);

// Fakturierte Stunden (fakturiert + Reise auf Kundenprojekten, wie in der Billable-Quote) je Kunde und Monat,
// gestapelt in den Kundenfarben (brands.js)
function renderCustomers() {
  const until = data.until.slice(0, 7);
  const billed = e => (e.invoiced || 0) + (e.travel && (e.projectId ? !e.projectId.startsWith('BÜRO-') : !/^Kicherbüro\b/i.test(e.customer || '')) ? e.travel : 0);
  const per = new Map(), tot = new Map();
  for (const e of entries) {
    const m = e.date.slice(0, 7), v = billed(e);
    if (!v || m > until || (year !== null && !m.startsWith(String(year)))) continue;
    const c = e.customer || '(ohne Kunde)';
    if (!per.has(m)) per.set(m, new Map());
    per.get(m).set(c, (per.get(m).get(c) || 0) + v);
    tot.set(c, (tot.get(c) || 0) + v);
  }
  const keys = Object.keys(data.months).sort().filter(k => (year === null || k.startsWith(String(year))) && k <= until);
  const custs = [...tot].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  $('custLegend').innerHTML = custs.map(c => `<span>${brandDot(c)}${esc(c.replace(/\s+(GmbH(\s*[+&]\s*Co\.?\s*KG(aA)?)?|SE(\s*&\s*Co\.?\s*KG(aA)?)?|AG)$/i, ''))} ${h(tot.get(c))} h</span>`).join('');
  if (!keys.length || !custs.length) { $('custChart').innerHTML = '<p class="muted">Keine fakturierten Stunden.</p>'; return; }
  const W = 1000, H = 220, pl = 40, pr = 44, pt = 12, pb = 26;
  const sums = keys.map(k => [...(per.get(k) || new Map()).values()].reduce((a, b) => a + b, 0));
  const top = Math.max(40, Math.ceil(Math.max(...sums) / 40) * 40);
  const y = v => pt + (1 - v / top) * (H - pt - pb);
  const bw = (W - pl - pr) / keys.length, inner = Math.min(36, bw * 0.6);
  const out = [];
  const step = top <= 80 ? 20 : top <= 200 ? 40 : 80;
  for (let g = 0; g <= top; g += step) out.push(`<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y(g)}" y2="${y(g)}"/><text x="${pl - 6}" y="${y(g) + 4}" text-anchor="end">${g}</text>`);
  keys.forEach((k, i) => {
    const cx = pl + bw * (i + 0.5), m = per.get(k) || new Map();
    let acc = 0;
    for (const c of custs) {
      const v = m.get(c); if (!v) continue;
      const [, , main, stripe] = brandColors(c);
      out.push(`<rect x="${cx - inner / 2}" y="${y(acc + v)}" width="${inner}" height="${Math.max(y(acc) - y(acc + v) - 1, 1)}" rx="2" fill="${main}" stroke="${stripe}" stroke-width="1"><title>${label(k)} · ${esc(c)}: ${h(v)} h</title></rect>`);
      acc += v;
    }
    if (acc) out.push(`<text x="${cx}" y="${y(acc) - 4}" text-anchor="middle">${h(acc)}</text>`);
    if (keys.length <= 14 || i % Math.ceil(keys.length / 14) === 0)
      out.push(`<text x="${cx}" y="${H - 8}" text-anchor="middle">${year === null ? k.slice(5) + '/' + k.slice(2, 4) : MONTHS[+k.slice(5) - 1]}</text>`);
  });
  out.push(`<line class="axis" x1="${pl}" x2="${W - pr}" y1="${y(0)}" y2="${y(0)}"/>`);
  $('custChart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Fakturierte Stunden je Kunde und Monat">${out.join('')}</svg>`;
}

function cell(v, fmt = h, cls = '') { return `<td class="${v ? cls : 'zero'}">${v ? fmt(v) : '–'}</td>`; }

function renderWeeks() {
  const only = $('onlyRoll').checked;
  const ws = data.weeks.filter(w => (year === null || w.year === year) && !w.future)
    .filter(w => !only || w.rollHours || w.rollApprovedDays || w.offTravel || w.offOther || w.fzv || w.fza);
  const head = `<tr><th>KW</th><th>Woche</th><th>Soll</th><th>fakt.</th><th>Reise</th><th>nicht fakt.</th><th>Abw.</th><th>Quote</th><th>FZV</th><th>FZA</th>
    <th>frei fakt.</th><th>frei Reise</th><th>Rollstunden</th><th>genehmigt</th><th></th></tr>`;
  const rows = ws.slice().reverse().map(w => {
    const badge = !(w.rollHours || w.rollApprovedDays) ? ''
      : `<span class="badge ${w.rollCheck.replace(' ', '')}">${w.rollCheck}</span>`;
    const travelNote = w.offTravel ? `${h(w.offTravel)}${w.offTravelIntl ? ' (intl. ' + h(w.offTravelIntl) + ')' : ' (Inland)'}` : '';
    return `<tr><td>${w.year}/${String(w.week).padStart(2, '0')}</td><td class="l">${dm(w.monday)}–${dm(w.days[6].date)}</td>
      ${cell(w.soll)}${cell(w.billable)}${cell(w.travel)}${cell(w.unbilled)}${cell(w.absence)}<td>${w.soll ? pct(w.ratio) : '–'}</td>${cell(w.fzv, h, 'pos')}${cell(w.fza, h, 'neg')}
      ${cell(w.offBillable)}<td class="${w.offTravel ? '' : 'zero'}">${travelNote || '–'}</td>${cell(w.rollHours)}
      ${cell(w.rollApprovedDays * 8)}<td>${badge}</td></tr>`;
  });
  $('weeks').innerHTML = `<thead>${head}</thead><tbody>${rows.join('') || '<tr><td colspan="15" class="muted">Keine Wochen.</td></tr>'}</tbody>`;
}

function renderRoll() {
  const inYear = r => year === null || (r.date || r.matchedDate || r.posted || '').startsWith(String(year));
  const list = data.roll.entries.filter(inYear)
    .sort((a, b) => String(b.date || b.matchedDate || b.posted).localeCompare(String(a.date || a.matchedDate || a.posted)));
  // Zeitkonto führt Tage (z. B. 0,5625) – hier in Stunden (× 8), Tage im Tooltip
  const head = '<tr><th>Gearbeitet</th><th>Stunden</th><th>Art</th><th>Gebucht</th><th>Saldo danach</th><th>Request</th><th>Kommentar</th></tr>';
  $('roll').innerHTML = `<thead>${head}</thead><tbody>${list.map(r => `<tr>
    <td>${r.date ? dmy(r.date) : r.matchedDate ? `<span title="ohne Datum im Export – über die Stunden zugeordnet">${dmy(r.matchedDate)}*</span>` : '–'}</td>
    <td class="${r.days < 0 ? 'neg' : ''}" title="${d(r.days)} Tage laut Zeitkonto">${h(r.days * 8)} h</td><td class="l">${esc(r.kind)}</td>
    <td>${dmy(r.posted)}</td><td title="${r.balanceAfter != null ? d(r.balanceAfter) + ' Tage' : ''}">${r.balanceAfter != null ? h(r.balanceAfter * 8) + ' h' : ''}</td><td>${esc(r.requestId)}</td>
    <td class="l">${esc(r.comment)}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">Keine Rollstunden in diesem Zeitraum.</td></tr>'}</tbody>`;
}

$('years').addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  year = b.dataset.y ? Number(b.dataset.y) : null;
  render();
});
$('onlyRoll').addEventListener('change', renderWeeks);
window.addEventListener('focus', () => load().catch(() => null));
load().catch(err => { document.body.insertAdjacentHTML('beforeend', `<p class="neg">Laden fehlgeschlagen: ${esc(err.message)}</p>`); });
