// Rollstunden-Export aus SuccessFactors (Zeitkonto) in rollstunden.csv übernehmen.
// Aufruf: node tools/import-rollstunden.js <export.csv>
//
// Erwartetes Format (Kopf): Posting Date,Posting Type,Amount,Balance Before,Balance After,Created By,Created On,Comment
// Der gearbeitete Tag steht im Kommentar (TT.MM.JJJJ), die Request-ID am Ende. Vorhandene Zeilen werden über
// Request-ID (sonst Buchungsdatum + Kommentar) erkannt und nicht doppelt angelegt.
const data = require('../lib/data');
const { parseCsv } = require('../lib/csv');
const { ROLL_CSV } = require('../lib/analysis');

const COLUMNS = ['Datum', 'Tage', 'Art', 'Gebucht', 'SaldoNach', 'RequestId', 'Kommentar'];
const cell = v => { v = v == null ? '' : String(v); return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
const days = s => parseFloat(String(s || '').replace(/[−–]/g, '-').replace(/days?/, '').trim()) || 0;
const fmt = n => String(Math.round(n * 10000) / 10000).replace('.', ',');

// Eine SuccessFactors-Kontobuchung → Rollstunden-Zeilen (gemeinsam für Export-Datei und direkten Abgleich)
function toRow({ posted, type, amount, after, comment }) {
  comment = String(comment || '').trim();
  const d = comment.match(/(\d{2})\.(\d{2})\.(\d{4})/);
  const req = comment.match(/Request ID:\s*(\d+)/i);
  return {
    // ohne Datum im Kommentar: Zuordnung über die Stunden (lib/analysis.js)
    Datum: d ? `${d[3]}-${d[2]}-${d[1]}` : '', Tage: fmt(amount), Art: type, Gebucht: posted,
    SaldoNach: fmt(after), RequestId: req ? req[1] : '', Kommentar: comment,
  };
}

// Eine Zeile des SuccessFactors-Exports → Rollstunden-Zeile
function fromSf(line) {
  const parts = line.split(',');
  if (parts.length < 8 || !/^\d{4}-\d{2}-\d{2}$/.test(parts[0])) return null;
  const [posted, type, amount, , after] = parts;
  return toRow({ posted, type, amount: days(amount), after: days(after), comment: parts.slice(7).join(',') });
}

function load() {
  return parseCsv(data.read(ROLL_CSV), ';', true);
}
function save(rows) {
  rows.sort((a, b) => a.Gebucht.localeCompare(b.Gebucht) || a.Datum.localeCompare(b.Datum));
  data.write(ROLL_CSV, '\uFEFF' + [COLUMNS.join(';'), ...rows.map(r => COLUMNS.map(c => cell(r[c])).join(';'))].join('\r\n') + '\r\n');
}
// Zeilen ohne Request-ID: Buchungstag + Kommentar (ohne Glättungshinweis) – die Menge kann in  geglättet sein
const keyOf = r => r.RequestId ? 'id:' + r.RequestId : `x:${r.Gebucht}|${String(r.Kommentar).replace(/ \(geglättet:.*\)$/, '')}`;

function merge(newRows) {
  const rows = load();
  const known = new Set(rows.map(keyOf));
  let added = 0;
  for (const r of newRows) if (r && !known.has(keyOf(r))) { rows.push(r); known.add(keyOf(r)); added++; }
  save(rows);
  return { added, total: rows.length };
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('Aufruf: node tools/import-rollstunden.js <export.csv>'); process.exit(1); }
  const lines = data.read(file).replace(/^\uFEFF/, '').split(/\r?\n/);
  data.change(data.revision(), () => merge(lines.map(fromSf))).then(({ result: r }) =>
    console.log(`${r.added} neue Rollstunden-Buchungen, ${r.total} insgesamt → rollstunden.csv`));
}

module.exports = { fromSf, toRow, days, merge, load, save, COLUMNS };
