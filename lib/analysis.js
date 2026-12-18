// Auswertung der Buchungen: Billable-Quote und Rollstunden.
// Regeln (01.12.2026):
//   Soll       8 h je Werktag (Mo–Fr), Feiertage Baden-Württemberg 0 h, Heiligabend/Silvester 4 h, abzüglich
//              Teilzeit gemäß lokaler Zuordnung; nur bis heute.
//   Quote      (fakturiert + Reise an Soll-Tagen) / (Soll − Abwesenheit); Abwesenheit = Urlaub, Krank … (ohne Teilzeit)
//              Reise zählt nur auf Kundenprojekten; interne Reisen (Projekt „I-…“) zählen wie nicht fakturiert.
//   Roll       an freien Tagen (Wochenende, Feiertag mit 0 h Soll): fakturierte Stunden + internationale Reise
//              (höchstens 8 h je Tag); Inlandsfahrten und nicht fakturierte Stunden zählen nicht. Alles in Stunden (HR-Tage × 8),
//              abgeglichen mit den genehmigten Buchungen aus rollstunden.csv (SuccessFactors-Zeitkonto).
//              Vor 2026 (Altverfahren per Excel) gilt genehmigt = gearbeitet.
//   FZV        Freizeitverlust (03.12.2026): an Soll-Tagen fakturiert + Reise über (Soll − Teilzeit − Abwesenheit),
//              also nur Billable-Überstunden; Admin/Schulung (nicht fakturiert) erzeugen keinen FZV.
//              Vorausbuchungen (FORECAST, lib/forecast.js) zählen nicht – nicht gearbeitet, nur vorab gebucht.
//   FZA        Freizeitausgleich: nicht fakturierte Buchung mit Rechnungstext „FZA …“; zählt wie Abwesenheit (senkt das Soll).
//   Saldo      je Kalenderjahr Σ FZV − Σ FZA (bis heute).
const data = require('./data');
const { parseCsv } = require('./csv');
const store = require('./store');
const calendar = require('./calendar');
const { isForecast } = require('./forecast');
// Feiertagsname: SAP-Kalender, sonst Baden-Württemberg
const holidayName = date => (calendar.load().get(date) || {}).holiday || (holidays(+date.slice(0, 4)).get(date) || {}).name || '';

const ROLL_CSV = 'rollstunden.csv';
const DAY = 864e5;
const iso = d => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(Date.parse(s + 'T00:00:00Z') + n * DAY));
const weekday = s => (new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = Montag
const mondayOf = s => addDays(s, -weekday(s));
const isoWeek = s => { // ISO-Kalenderwoche: Woche gehört zum Jahr ihres Donnerstags
  const thu = new Date(Date.parse(s + 'T00:00:00Z') + (3 - weekday(s)) * DAY);
  const y = thu.getUTCFullYear();
  return { year: y, week: 1 + Math.floor((thu - Date.UTC(y, 0, 1)) / DAY / 7) };
};

// --- Feiertage Baden-Württemberg -------------------------------------------------
function easter(y) { // Gauß/Anonymous Gregorian
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(new Date(Date.UTC(y, month - 1, day)));
}
const holidayCache = new Map();
function holidays(y) { // Datum → { name, soll }
  if (holidayCache.has(y)) return holidayCache.get(y);
  const e = easter(y);
  const list = [
    [`${y}-01-01`, 'Neujahr', 0], [`${y}-01-06`, 'Heilige Drei Könige', 0], [addDays(e, -2), 'Karfreitag', 0],
    [addDays(e, 1), 'Ostermontag', 0], [`${y}-05-01`, 'Tag der Arbeit', 0], [addDays(e, 39), 'Christi Himmelfahrt', 0],
    [addDays(e, 50), 'Pfingstmontag', 0], [addDays(e, 60), 'Fronleichnam', 0], [`${y}-10-03`, 'Tag der Deutschen Einheit', 0],
    [`${y}-11-01`, 'Allerheiligen', 0], [`${y}-12-24`, 'Heiligabend', 4], [`${y}-12-25`, '1. Weihnachtstag', 0],
    [`${y}-12-26`, '2. Weihnachtstag', 0], [`${y}-12-31`, 'Silvester', 4],
  ];
  const m = new Map(list.map(([d, name, soll]) => [d, { name, soll }]));
  holidayCache.set(y, m);
  return m;
}
// Soll-Stunden eines Tages: laut SAP-Kalender (kalender.csv), sonst Wochenende 0, Feiertag BW 0 bzw. 4, sonst 8
function sollOf(date) {
  const cal = calendar.load().get(date);
  if (cal) return cal.soll;
  if (weekday(date) >= 5) return 0;
  const h = holidays(+date.slice(0, 4)).get(date);
  return h ? h.soll : 8;
}

// --- Rollstunden (genehmigt, aus SuccessFactors) ------------------------------------
// rollstunden.csv: Datum;Tage;Art;Gebucht;SaldoNach;RequestId;Kommentar
//   Datum = gearbeiteter Tag (Altdaten aus dem Roll-Stunden-Tool: Samstag der Woche); leer = im Export ohne Datum
//   → wird über die Stunden einem freien Arbeitstag vor dem Buchungsdatum zugeordnet. Tage < 0 = genommen (Leave Booking).
function loadRoll() {
  const num = s => parseFloat(String(s || '').replace(',', '.')) || 0;
  return parseCsv(data.read(ROLL_CSV), ';', true).map(r => ({
    date: r.Datum, days: num(r.Tage), kind: r.Art, posted: r.Gebucht, balanceAfter: r.SaldoNach === '' ? null : num(r.SaldoNach),
    requestId: r.RequestId, comment: r.Kommentar,
  }));
}

// Internationale Reise: Ort „Others“ oder konfigurierter Begriff im Text.
// Reise auf Kundenkosten: Kundenauftrag (Projekt-ID „C-…“); Altbuchungen ohne Ziel: Kunde außerhalb von cbs.
const isCustomerTravel = b => {
  const id = String(b.target || '').split('|')[0];
  return id ? !id.startsWith('I-') : !/^cbs\b/i.test(b.customer || '');
};
const isIntlTravel = b => b.kind === 'Reise' && (/^others$/i.test(b.location || '')
  || `${b.descInvoice} ${b.descInternal}`.toLowerCase().split(/\W+/).some(w => travelKeywords.has(w)));
const travelKeywords = new Set(data.settings.travelKeywords.map(w => w.toLowerCase()));
const TRAVEL_CAP = 8; // internationale Reise an freien Tagen: höchstens 8 h je Tag
// FZA: nicht fakturiert mit Rechnungstext „FZA“ (wie früher im Excel)
const isFza = b => b.kind === 'nicht fakturiert' && /^\s*FZA\b/i.test(b.descInvoice || '');
const ASSUME_BEFORE = '2026-01-01'; // davor: genehmigte Rollstunden = gearbeitete (Altverfahren)

// Auswertung für alle Wochen mit Buchungen bis heute (bzw. bis `until`)
function analyse({ until = iso(new Date()) } = {}) {
  calendar.refresh();
  const bookings = store.load();
  if (!bookings.length) return { weeks: [], years: {}, roll: { entries: [] } };
  const first = bookings.reduce((m, b) => (b.date < m ? b.date : m), bookings[0].date);
  const byDate = new Map();
  for (const b of bookings) {
    if (!byDate.has(b.date)) byDate.set(b.date, []);
    byDate.get(b.date).push(b);
  }

  // Tage: Soll-Tage (Billable-Quote) und freie Tage (Rollstunden-Kandidaten)
  const days = new Map();
  const lastBooking = bookings.reduce((m, b) => (b.date > m ? b.date : m), first);
  const endDate = lastBooking > until ? lastBooking : until;
  for (let date = mondayOf(first); date <= addDays(mondayOf(endDate), 6); date = addDays(date, 1)) {
    const soll = sollOf(date);
    const list = date <= until ? byDate.get(date) || [] : []; // künftige Tage zählen noch nicht
    const day = { date, soll: date <= until ? soll : 0, holiday: holidayName(date),
      billable: 0, travel: 0, unbilled: 0, absence: 0, teilzeit: 0, fza: 0, fzv: 0, forecast: 0, offBillable: 0, offTravel: 0, offTravelIntl: 0, offOther: 0, rollHours: 0, approved: 0 };
    for (const b of list) {
      const h = b.hours;
      if (soll > 0) {
        if (isFza(b)) { day.fza += h; day.absence += h; } // genommener Freizeitausgleich
        else if (b.kind === 'fakturiert') { day.billable += h; if (isForecast(b)) day.forecast += h; }
        else if (b.kind === 'Reise') { if (isCustomerTravel(b)) day.travel += h; else day.unbilled += h; }
        else if (b.kind === 'nicht fakturiert') day.unbilled += h;
        else if (b.kind === 'Teilzeit') day.teilzeit += h; // verringert das Soll, keine Abwesenheit
        else day.absence += h;
      } else if (b.kind === 'fakturiert') { if (!isForecast(b)) day.offBillable += h; } // Vorausbuchung = keine Rollstunde
      else if (b.kind === 'Reise') { day.offTravel += h; if (isIntlTravel(b)) day.offTravelIntl += h; }
      else if (b.kind === 'nicht fakturiert') day.offOther += h;
    }
    day.soll = Math.max(0, day.soll - day.teilzeit);
    // Abwesenheit höchstens bis zum verbleibenden Soll (z. B. Urlaub + Teilzeit am selben Tag), sonst wird der Nenner zu klein
    day.absenceRaw = day.absence;
    day.absence = Math.min(day.absence, day.soll);
    if (day.soll > 0) day.fzv = Math.max(0, day.billable - day.forecast + day.travel - (day.soll - day.absence));
    day.rollHours = day.offBillable + Math.min(day.offTravelIntl, TRAVEL_CAP);
    days.set(date, day);
  }

  // Genehmigte Rollstunden den Tagen zuordnen; ohne Datum: jüngster noch offener freier Tag mit gleichen Stunden vor der Buchung
  const roll = loadRoll();
  const covered = new Map();
  for (const r of roll) if (r.days > 0 && r.date && days.has(r.date)) {
    days.get(r.date).approved += r.days;
    covered.set(r.date, (covered.get(r.date) || 0) + r.days * 8);
  }
  for (const r of roll) if (r.days > 0 && !r.date) {
    const cand = [...days.values()].reverse().find(d => d.date < r.posted && d.rollHours > 0 // jüngster passender Tag
      && Math.abs(d.rollHours - (covered.get(d.date) || 0) - r.days * 8) < 0.01);
    if (cand) { r.matchedDate = cand.date; cand.approved += r.days; covered.set(cand.date, (covered.get(cand.date) || 0) + r.days * 8); }
  }

  // Vor 2026 lief die Genehmigung über ein Excel-/Altverfahren: dort gilt genehmigt = gearbeitet (01.12.2026)
  for (const d of days.values()) if (d.date < ASSUME_BEFORE) { d.approved = d.rollHours / 8; d.assumed = true; }

  // Wochen
  const weeks = [];
  for (let mon = mondayOf(first); mon <= mondayOf(endDate); mon = addDays(mon, 7)) {
    const ds = [0, 1, 2, 3, 4, 5, 6].map(i => days.get(addDays(mon, i)));
    const w = { monday: mon, ...isoWeek(mon), future: mon > until, days: ds };
    for (const k of ['soll', 'billable', 'travel', 'unbilled', 'absence', 'teilzeit', 'fzv', 'fza', 'offBillable', 'offTravel', 'offTravelIntl', 'offOther', 'rollHours'])
      w[k] = ds.reduce((t, d) => t + d[k], 0);
    w.rollWorkedDays = w.rollHours / 8;
    w.rollApprovedDays = ds.reduce((t, d) => t + d.approved, 0);
    w.rollCheck = Math.abs(w.rollWorkedDays - w.rollApprovedDays) < 0.01 ? 'ok' : w.rollWorkedDays > w.rollApprovedDays ? 'fehlt' : 'zu viel';
    w.assumed = ds.every(d => d.assumed);
    w.ratio = ratio(w);
    weeks.push(w);
  }

  // Jahre und Monate (nach Kalendertag)
  const sumKeys = ['soll', 'billable', 'travel', 'unbilled', 'absence', 'teilzeit', 'fzv', 'fza', 'offBillable', 'offTravelIntl', 'rollHours', 'approved'];
  const group = keyOf => {
    const m = {};
    for (const d of days.values()) {
      if (d.date > until && !d.approved) continue;
      const g = (m[keyOf(d.date)] = m[keyOf(d.date)] || Object.fromEntries(sumKeys.map(k => [k, 0])));
      for (const k of sumKeys) g[k] += d[k];
    }
    for (const g of Object.values(m)) { g.ratio = ratio(g); g.rollWorkedDays = g.rollHours / 8; g.rollApprovedDays = g.approved; g.saldo = g.fzv - g.fza; }
    return m;
  };
  const years = group(d => d.slice(0, 4));
  const months = group(d => d.slice(0, 7));

  // Kontostand: Saldo nach der letzten Buchung (gleicher Buchungstag → höchster Saldo, Buchungen kommen gesammelt)
  const lastWithBalance = roll.filter(r => r.balanceAfter != null)
    .sort((a, b) => String(a.posted).localeCompare(String(b.posted)) || a.balanceAfter - b.balanceAfter).pop();
  return {
    until, weeks, years, months,
    roll: { entries: roll, balance: lastWithBalance ? lastWithBalance.balanceAfter : null,
      balanceAsOf: lastWithBalance ? lastWithBalance.posted : null,
      approvedDays: roll.filter(r => r.days > 0).reduce((t, r) => t + r.days, 0),
      takenDays: -roll.filter(r => r.days < 0).reduce((t, r) => t + r.days, 0),
      unmatched: roll.filter(r => r.days > 0 && !r.date && !r.matchedDate) },
  };
}

// Billable-Quote: (fakturiert + Reise an Soll-Tagen) / (Soll − Abwesenheit)
function ratio(x) { return x.soll - x.absence > 0 ? (x.billable + x.travel) / (x.soll - x.absence) : 0; }

module.exports = { analyse, sollOf, holidays, isoWeek, mondayOf, isIntlTravel, isCustomerTravel, isFza, ROLL_CSV };
