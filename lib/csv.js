// Gemeinsames CSV-Format für YATS-Export (…) und normalisierten SAP-Export (sap-zeiten.csv).
// Beide Dateien haben exakt diese Spalten, damit sie sich direkt vergleichen lassen.
const COLUMNS = [
  'Datum',                // JJJJ-MM-TT
  'KundeNr',              // nur aus SAP bekannt
  'Kunde',
  'ProjektID',            // z. B. DEMO (aus projekte.csv)
  'Projekt',
  'Arbeitspaket',
  'Rolle',
  'Ort',
  'BeschreibungRechnung',
  'BeschreibungIntern',
  'StdGesamt',
  'StdFakturiert',
  'StdNichtFakturiert',
  'StdReise',
  'StdAbwesenheit',
  'UmsatzEUR',
];

function parseCsv(text, sep = ';', strict = false) {
  text = text.replace(/^﻿/, '');
  const rows = [];
  let row = [], field = '', inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQ = false;
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(v => v !== '')) rows.push(row);
  const [head = [], ...body] = rows;
  if (strict && (inQ || !head.length || body.some(r => r.length !== head.length)))
    throw Error('Unvollständige CSV-Datei. Synchronisation prüfen.');
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

function cell(v) {
  if (typeof v === 'number') v = v ? v.toFixed(2).replace('.', ',') : '';
  v = v == null ? '' : String(v);
  return /[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

// rows: Objekte mit Schlüsseln aus COLUMNS → CSV-Text (UTF-8 mit BOM, CRLF, Excel-tauglich)
function writeCsv(rows) {
  const lines = rows.map(r => COLUMNS.map(c => cell(r[c])).join(';'));
  return '﻿' + [COLUMNS.join(';'), ...lines].join('\r\n') + '\r\n';
}

module.exports = { COLUMNS, parseCsv, writeCsv, cell };
