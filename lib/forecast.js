// Vorausbuchung („Forecast“, 10.12.2026): Buchung, die beim Kunden schon abgerechnet ist, aber erst später
// geleistet wird. Erkennungszeichen ist das Wort FORECAST in Großbuchstaben – bevorzugt im internen Text (kurzes Feld,
// dort wird später auch die Abarbeitung vermerkt), aus Altbestand auch im Rechnungstext.
// Folgen: zählt nicht in den Freizeitverlust (FZV) und nicht in die Rollstunden (nicht gearbeitet), wohl aber in die
// Billable-Quote (fakturiert); bildet ab 01.12.2026 das Budget in Pre-Booked (lib/budget.js).
// Gleiche Regel im Browser: public/app.js (isForecast).
const FORECAST = /\bFORECAST\b/;
const isForecast = b => FORECAST.test(b.descInternal || '') || FORECAST.test(b.descInvoice || '');

module.exports = { isForecast, FORECAST };
