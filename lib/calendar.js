// Arbeitskalender aus SAP („My Timesheet“, WorkCalendarCollection): Soll-Stunden und Feiertage je Tag.
// Wird beim Sync mitgelesen und in kalender.csv gespeichert.
// Wo SAP einen Tag kennt, gilt sein Soll; sonst rechnet lib/analysis.js mit den Feiertagen Baden-Württemberg.
const data = require('./data');
const { parseCsv } = require('./csv');

const CALENDAR_CSV = 'kalender.csv';
let cache = null;

// → Map Datum → { soll, holiday }
function load() {
  return cache || refresh();
}
function refresh() {
  const rows = parseCsv(data.read(CALENDAR_CSV), ';', true);
  return cache = new Map(rows.map(r => [r.Datum, { soll: parseFloat(String(r.Soll).replace(',', '.')) || 0, holiday: r.Feiertag || '' }]));
}

// rows: [[Datum, Soll, Feiertag], ...] aus SAP; überschreibt die Tage des Zeitraums
function merge(rows) {
  const cal = new Map(refresh());
  let changed = 0;
  for (const [date, soll, holiday] of rows) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const v = { soll: Number(soll) || 0, holiday: holiday || '' };
    const old = cal.get(date);
    if (!old || old.soll !== v.soll || old.holiday !== v.holiday) changed++;
    cal.set(date, v);
  }
  const cell = s => (/[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
  const lines = [...cal.entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([d, v]) => `${d};${String(v.soll).replace('.', ',')};${cell(v.holiday)}`);
  data.write(CALENDAR_CSV, '\uFEFF' + ['Datum;Soll;Feiertag', ...lines].join('\r\n') + '\r\n');
  cache = cal;
  return { days: rows.length, changed };
}

module.exports = { CALENDAR_CSV, load, refresh, merge };
