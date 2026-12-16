// Vorausbuchungen (FORECAST) je Kunde und ihre Abarbeitung auf Admin.
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const h = n => (Math.round(n * 100) / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 });
const dmy = s => s ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : '';
const days = n => (Math.round(n / 8 * 1000) / 1000).toLocaleString('de-DE', { maximumFractionDigits: 3 }) + ' Tage';

const tip = document.createElement('div');
tip.className = 'tip';
document.body.appendChild(tip);

function kpi(k, v, s = '', cls = '') {
  return `<div class="kpi ${cls}"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`;
}

function restText(b) {
  if (b.rest > 0.001) return `<span class="neg">${h(b.rest)} h noch abzuarbeiten</span>`;
  if (b.rest < -0.001) return `<span class="warn">${h(-b.rest)} h mehr abgearbeitet</span>`;
  return '<span class="pos">ausgeglichen</span>';
}

// Treppenkurven: Budget (vorausgebucht) und abgearbeitet, kumuliert über die Zeit
function chart(b) {
  const pts = b.timeline;
  if (!pts.length) return '';
  const W = 900, H = 200, L = 44, R = 70, T = 12, B = 24;
  const t0 = Date.parse(pts[0].date), t1 = Math.max(Date.parse(pts.at(-1).date), Date.parse(b.today || pts.at(-1).date), t0 + 864e5);
  const max = Math.max(b.budget, ...pts.map(p => p.done), 1);
  const x = d => L + (Date.parse(d) - t0) / (t1 - t0) * (W - L - R);
  const y = v => T + (1 - v / max) * (H - T - B);
  const step = key => {
    let d = `M${x(pts[0].date)},${y(0)}`;
    for (const p of pts) d += ` H${x(p.date)} V${y(p[key])}`;
    return d + ` H${x(new Date(t1).toISOString().slice(0, 10))}`;
  };
  const ticks = [0, max / 2, max].map(v => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`
    + `<text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${h(v)} h</text>`).join('');
  const end = new Date(t1).toISOString().slice(0, 10);
  const last = pts.at(-1);
  const dots = pts.map(p => `<circle class="hit" cx="${x(p.date)}" cy="${y(p.done)}" r="10" fill="transparent"
    data-tip="${dmy(p.date)}: Pre-Booked ${h(p.budget)} h · abgearbeitet ${h(p.done)} h"/>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${ticks}
    <line class="axis" x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}"/>
    <text x="${L}" y="${H - 6}">${dmy(pts[0].date)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${dmy(end)}</text>
    <path class="budget-line" d="${step('budget')}"/><path class="done-line" d="${step('done')}"/>
    <text class="lbl" x="${W - R + 6}" y="${y(last.budget) + 4}">Pre-Booked</text>
    <text class="lbl" x="${W - R + 6}" y="${y(last.done) + (Math.abs(y(last.done) - y(last.budget)) < 12 ? 16 : 4)}">abgearbeitet</text>
    ${dots}</svg>`;
}

function table(rows, withCustomer) {
  if (!rows.length) return '<p class="muted">Noch keine.</p>';
  const sum = rows.reduce((t, r) => t + r.hours, 0);
  return `<div class="table-wrap"><table><tr><th>Datum</th><th>Std</th>${withCustomer ? '<th class="l">Kunde</th>' : ''}<th class="l text">Text</th><th>Status</th></tr>
    ${rows.map(r => `<tr><td>${dmy(r.date)}</td><td>${h(r.hours)}</td>${withCustomer ? `<td class="l">${brandDot(r.customer)}${esc(r.customer)}</td>` : ''}
      <td class="text" title="${esc(r.internal)}">${esc(r.text).replace(/\n/g, '<br>')}</td>
      <td>${r.status === 'lokal' ? '<span class="badge local">lokal</span>' : esc(r.status)}</td></tr>`).join('')}
    <tr class="sum"><td>Summe</td><td>${h(sum)}</td>${withCustomer ? '<td></td>' : ''}<td></td><td></td></tr></table></div>`;
}

// Kundenfilter (für Screenshare/Screenshot mit dem Kunden): Klick auf eine Kundenkachel zeigt nur diesen Kunden,
// ohne Gesamtsumme und ohne andere Kundennamen. Der Filter steht in der Adresse (#Goldquak) und bleibt beim Neuladen.
let data = null;
const pageTitle = document.title;
const selected = () => decodeURIComponent(location.hash.slice(1));
const setFilter = name => { history.replaceState(null, '', name ? '#' + encodeURIComponent(name) : location.pathname); render(); };

function render() {
  if (!data) return;
  $('asOf').textContent = 'Stand ' + dmy(data.today);
  const sel = data.budgets.some(b => b.name === selected()) ? selected() : '';
  const all = sel ? data.budgets.filter(b => b.name === sel) : data.budgets;
  const open = all.reduce((t, b) => t + Math.max(b.rest, 0), 0);
  const tile = b => `<button class="kpi filter ${sel ? 'on' : ''}" data-filter="${esc(sel ? '' : b.name)}" style="border-left:5px solid ${brandMain(b.customers[0] || b.name)}"
      title="${sel ? 'Filter aufheben – alle Kunden zeigen' : 'Nur ' + esc(b.name) + ' zeigen (z. B. zum Teilen mit dem Kunden)'}">
      <div class="k">${brandDot(b.customers[0] || b.name)}${esc(b.name)}${sel ? ' <span class="x">✕</span>' : ''}</div><div class="v">${h(b.rest)} h</div>
      <div class="s">von ${h(b.budget)} h Pre-Booked · ${restText(b)}</div></button>`;
  $('kpis').innerHTML = [
    sel ? '' : kpi('Noch abzuarbeiten (alle Kunden)', h(open) + ' h', days(open), 'hero'),
    ...all.map(tile),
  ].join('');
  document.title = pageTitle + (sel ? ' – ' + sel : '');
  document.querySelector('.rules').hidden = !!sel; // Kundensicht: keine internen Regeln
  const ex = $('example');
  if (ex) ex.textContent = sel ? all[0].terms[0] : 'Kundenname';
  $('budgets').innerHTML = all.map(b => {
    const pct = b.budget ? Math.min(b.used / b.budget, 1) * 100 : 0;
    return `<section class="panel budget" style="--brand:${brandMain(b.customers[0] || b.name)};--admin:${brandMain('Kicherbüro')};border-left:5px solid var(--brand)">
      <div class="panel-head"><h2>${brandDot(b.customers[0] || b.name)}${esc(b.name)}</h2>
        <span class="muted">${b.customers.map(esc).join(', ')} · ab ${dmy(b.from)}</span></div>
      <div class="kpis three">
        ${kpi('Pre-Booked', h(b.budget) + ' h', days(b.budget))}
        ${kpi('Abgearbeitet', h(b.used) + ' h', days(b.used))}
        ${kpi('Rest', h(b.rest) + ' h', restText(b), 'hero')}
      </div>
      <div class="meter" title="${Math.round(pct)} % abgearbeitet"><div class="fill ${b.rest < 0 ? 'over' : ''}" style="width:${pct}%"></div></div>
      <div class="panel-head"><span class="legend-inline"><span class="key budget"></span>Pre-Booked <span class="key done"></span>abgearbeitet (kumuliert)</span></div>
      <div class="chart">${chart({ ...b, today: data.today })}</div>
      <div class="cols">
        <div><h3>Vorausbuchungen</h3>${table(b.forecasts, b.customers.length > 1)}</div>
        <div><h3>Abgearbeitet</h3>${table(b.admin, false)}</div>
      </div>
    </section>`;
  }).join('') || '<p class="muted">Keine Buchungen mit „FORECAST“ gefunden.</p>';
}

document.addEventListener('mousemove', ev => {
  const t = ev.target.closest && ev.target.closest('[data-tip]');
  if (!t) { tip.style.display = 'none'; return; }
  tip.textContent = t.dataset.tip;
  tip.style.display = 'block';
  tip.style.left = ev.clientX + 12 + 'px';
  tip.style.top = ev.clientY + 12 + 'px';
});

document.addEventListener('click', ev => {
  const t = ev.target.closest && ev.target.closest('[data-filter]');
  if (t) setFilter(t.dataset.filter);
});
window.addEventListener('hashchange', render);

async function load() { data = await Yats.call('budget'); render(); }
load();
window.addEventListener('focus', load);
