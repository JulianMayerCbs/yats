'use strict';
const headers = {
  'buchungen.csv': 'Id;Status;Datum;Stunden;Stundenart;Ziel;Ort;TextRechnung;TextIntern;Kunde;Projekt;SapNr;SapStatus;Erstellt;SapStunden;SapTexte',
  'projekte.csv': 'Kunde;ProjektID;Projekt;Kundenauftrag;Projektleiter;Phase;Aktivitaet;Arbeitspaket;Rolle;Rollencode;Fakturierbar;NichtFakturierbar;Orte;GebuchtStd;SollStd;Buchbar',
  'rollstunden.csv': 'Datum;Tage;Art;Gebucht;SaldoNach;RequestId;Kommentar',
  'kalender.csv': 'Datum;Soll;Feiertag',
  'budget.csv': 'Budget;Kunden;Suchbegriffe;Ab',
};
function validateHeader(name, text) {
  const head = text.replace(/^\uFEFF/, '').split(/\r?\n/, 1)[0];
  if (head !== headers[name] && !(name === 'projekte.csv' && head + ';Buchbar' === headers[name]))
    throw Object.assign(Error(`Ungültiger oder fehlender Kopf: ${name}. Synchronisation prüfen.`), { status: 503 });
}
function validateSettings(settings) {
  if (!settings.adminProject || !Array.isArray(settings.travelKeywords) || !Array.isArray(settings.brands) ||
      settings.brands.some(b => !b.match || b.colors?.length !== 4 || !b.colors.every(c => /^#[a-f0-9]{6}$/i.test(c))))
    throw Object.assign(Error('config.json ungültig. Mit config.example.json vergleichen.'), { status: 503 });
}
module.exports = { headers, validateHeader, validateSettings };
