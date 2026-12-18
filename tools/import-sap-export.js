// Normalisiert den CSV-Export des BW-Berichts „ESS - Revenue Estimation & Hours (only my own)“.
// Aufruf: node tools/import-sap-export.js
// Standard:  sap-export.csv  →  sap-zeiten.csv
//
// Eigenheiten des SAP-Exports:
// - Trennzeichen ';', mehrzeilige Beschreibungen stehen OHNE Anführungszeichen in der Datei.
//   Ein Datensatz beginnt daher immer mit „KundeNr;Kunde;Projekt;TT.MM.JJJJ;“, alle anderen Zeilen
//   gehören zur Beschreibung des vorigen Datensatzes.
// - Die letzten 8 Spalten sind fest (interne Beschreibung + Kennzahlen); alles zwischen Datum und
//   diesen 8 Spalten ist die externe Beschreibung (kann selbst ';' enthalten).
// - Zahlen im Format „1,50 H“ bzw. „460,00 EUR“; „#“ steht für leer.
// - Der Bericht liefert zusätzlich Zeilen ohne jede Stunde (Kennzahl-Unterzeilen) – die werden verworfen.
const data = require('../lib/data');
const revision = data.revision();
const text = data.read('sap-export.csv').replace(/^\uFEFF/, '');
const lines = text.split(/\r?\n/);
const header = lines.shift().split(';');
if (header[3] !== 'Calendar day' || header.length !== 13) {
  console.error('Unerwarteter Kopf im Export:', header.join(';'));
  process.exit(1);
}

const START = /^[^;]*;[^;]*;[^;]*;\d\d\.\d\d\.\d{4};/;
const records = [];
for (const line of lines) {
  if (START.test(line)) records.push(line);
  else if (records.length) records[records.length - 1] += '\n' + line;
}

const num = s => {
  const v = parseFloat(String(s || '').replace(/[^\d,-]/g, '').replace(',', '.'));
  return Number.isFinite(v) ? v : 0;
};
const clean = s => {
  s = String(s || '').replace(/\s+$/gm, '').trim();
  return s === '#' ? '' : s;
};

const rows = records.map(rec => {
  const p = rec.split(';');
  const [custNo, customer, project, day] = p.slice(0, 4);
  const tail = p.slice(-8);
  const ext = p.slice(4, -8).join(';');
  const [d, m, y] = day.split('.');
  return {
    date: `${y}-${m}-${d}`,
    custNo: clean(custNo),
    customer: clean(customer),
    project: clean(project),
    descInvoice: clean(ext),
    descInternal: clean(tail[0]),
    revenue: num(tail[1]),
    total: num(tail[3]),
    invoiced: num(tail[4]),
    travel: num(tail[5]),
    unbilled: num(tail[6]),
    absence: num(tail[7]),
  };
}).filter(r => r.total || r.invoiced || r.travel || r.unbilled || r.absence);

rows.sort((a, b) => a.date.localeCompare(b.date) || a.customer.localeCompare(b.customer) || a.project.localeCompare(b.project));

// An die Projektliste angleichen: Kunde/ProjektID über den Projektnamen; Arbeitspaket/Rolle nur,
// wenn das Projekt genau ein Ziel hat (SAP liefert diese Ebenen im Bericht nicht).
const { parseCsv, writeCsv } = require('../lib/csv');
const targets = parseCsv(data.read('projekte.csv'), ';', true);
let unmatched = new Set();
const out = rows.map(r => {
  const t = targets.filter(p => p.Projekt === r.project);
  const absence = r.project === 'Not assigned';
  if (!t.length && !absence) unmatched.add(`${r.customer} › ${r.project}`);
  return {
    Datum: r.date,
    KundeNr: r.custNo === '#' ? '' : r.custNo,
    Kunde: absence ? '' : (t[0] ? t[0].Kunde : r.customer),
    ProjektID: t[0] ? t[0].ProjektID : '',
    Projekt: absence ? 'Abwesenheit' : r.project,
    Arbeitspaket: t.length === 1 ? t[0].Arbeitspaket : '',
    Rolle: t.length === 1 ? t[0].Rolle : '',
    Ort: '',
    BeschreibungRechnung: r.descInvoice,
    BeschreibungIntern: r.descInternal,
    StdGesamt: r.total,
    StdFakturiert: r.invoiced,
    StdNichtFakturiert: r.unbilled,
    StdReise: r.travel,
    StdAbwesenheit: r.absence,
    UmsatzEUR: r.revenue,
  };
});
data.change(revision, () => data.write('sap-zeiten.csv', writeCsv(out))).then(() =>
  console.log(`${rows.length} Datensätze → sap-zeiten.csv; ${unmatched.size} unbekannte Projekte.`));
