// Budget aus Vorausbuchungen.
//   Vorausbuchung  Kundenbuchung ab START mit „FORECAST“ (Großbuchstaben) im internen oder Rechnungstext (lib/forecast.js) – Stunden, die beim Kunden
//                  schon abgerechnet sind, aber erst später geleistet werden. Summe je Kunde = Budget.
//   Abarbeitung    Buchung auf dem Admin-Projekt mit Suchbegriff im internen Text.
//   Ab             Nur Admin-Buchungen am oder nach dem Tag der ersten Vorausbuchung zählen (frühestens START). Tag =
//                  Anlagedatum in YATS (Spalte Erstellt), sonst das Buchungsdatum. Spalte „Ab“ in budget.csv
//                  überschreibt das.
//   Rest           Budget − Abarbeitung; > 0 = noch abzuarbeiten, < 0 = mehr abgearbeitet als vorausgebucht.
// Kunden und Suchbegriffe stehen in budget.csv; ein Kunde mit FORECAST ohne Eintrag dort wird mit seinem
// ersten Namenswort als Suchbegriff ausgewertet.
const data = require('./data');
const { parseCsv } = require('./csv');
const store = require('./store');
const { isForecast: hasForecast } = require('./forecast');

const ADMIN = data.settings.adminProject;
const START = '2026-12-01';
const isForecast = b => b.date >= START && hasForecast(b) && b.project !== ADMIN;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function loadConfig() {
  const list = v => String(v || '').split('|').map(s => s.trim()).filter(Boolean);
  return parseCsv(data.read('budget.csv'), ';', true).map(r => ({ name: r.Budget, customers: list(r.Kunden),
    terms: list(r.Suchbegriffe), from: (r.Ab || '').trim() }));
}

function analyse() {
  const entries = store.load().filter(b => b.status !== 'löschen');
  const config = loadConfig();
  const groups = new Map();
  const groupOf = b => {
    const c = config.find(g => g.customers.some(k => (b.customer || '').includes(k)));
    const name = c ? c.name : b.customer;
    if (!groups.has(name)) groups.set(name, c || { name, customers: [b.customer], terms: [String(b.customer).split(/[\s-]/)[0]], from: '' });
    return groups.get(name);
  };
  for (const f of entries.filter(isForecast)) (groupOf(f).forecasts ||= []).push(f);
  const admin = entries.filter(b => b.project === ADMIN);
  const today = new Date().toISOString().slice(0, 10);
  const sum = l => Math.round(l.reduce((t, b) => t + b.hours, 0) * 100) / 100;
  const row = b => ({ id: b.id, date: b.date, hours: b.hours, status: b.status, customer: b.customer, project: b.project,
    text: b.descInvoice, internal: b.descInternal, created: b.created || '' });
  const budgets = [...groups.values()].map(g => {
    const booked = b => (b.created ? String(b.created).slice(0, 10) : b.date);
    const first = g.from || g.forecasts.map(booked).sort()[0];
    const from = first > START ? first : START;
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])(${g.terms.map(esc).join('|')})(?![\\p{L}\\p{N}])`, 'u');
    const hits = admin.filter(b => re.test(b.descInternal || ''));
    const used = hits.filter(b => b.date >= from);
    const before = hits.filter(b => b.date < from);
    // Verlauf: Budget kommt mit dem Buchungsdatum der Vorausbuchung, Abarbeitung mit dem Datum der Admin-Buchung
    const events = [...g.forecasts.map(b => [b.date, b.hours, 0]), ...used.map(b => [b.date, 0, b.hours])]
      .sort((a, b) => a[0].localeCompare(b[0]));
    let budget = 0, done = 0;
    const timeline = events.map(([date, plus, minus]) => ({ date, budget: budget += plus, done: done += minus }));
    const total = sum(g.forecasts);
    return {
      name: g.name, customers: [...new Set(g.forecasts.map(b => b.customer))], terms: g.terms, from,
      budget: total, used: sum(used), rest: Math.round((total - sum(used)) * 100) / 100,
      forecasts: g.forecasts.sort((a, b) => a.date.localeCompare(b.date)).map(row),
      admin: used.sort((a, b) => a.date.localeCompare(b.date)).map(row),
      before: { count: before.length, hours: sum(before) },
      timeline,
    };
  }).sort((a, b) => b.from.localeCompare(a.from));
  return { today, start: START, budgets };
}

module.exports = { analyse, loadConfig, START };
