'use strict';
const data = require('./data');
const store = require('./store');
const analysis = require('./analysis');
const calendar = require('./calendar');
const budget = require('./budget');

function entries() {
  const year = new Date().getFullYear();
  const holidays = {}, rollApproved = {};
  for (const y of [year - 1, year, year + 1])
    for (const [day, value] of analysis.holidays(y)) holidays[day] = value;
  for (const week of analysis.analyse().weeks)
    for (const day of week.days) if (day.approved) rollApproved[day.date] = day.approved;
  return { entries: store.load(), projects: store.loadProjects(), holidays, rollApproved,
    calendar: Object.fromEntries(calendar.load()), updated: data.updated(), ...data.status() };
}

function get(url) {
  const { brands, travelKeywords, sap } = data.settings;
  switch (url.pathname) {
    case '/api/config/ui': return { brands, travelKeywords, partTimeRole: sap?.partTimeRole, sapEnabled: data.sapEnabled };
    case '/api/projects': return store.loadProjects();
    case '/api/budget': return budget.analyse();
    case '/api/analysis': return analysis.analyse({ until: url.searchParams.get('until') || undefined });
    case '/api/entries': return entries();
    case '/api/status': return data.status();
    default: throw Object.assign(Error('Unbekannte Route.'), { status: 404 });
  }
}

function update(route, body) {
  switch (route) {
    case 'PUT /api/entries': return { count: store.saveLocal(body) };
    case 'POST /api/sap-move': return store.markMove(body.id, body.date, body.hours, body.target);
    case 'POST /api/sap-text': return store.markText(body.id, body.descInvoice, body.descInternal);
    case 'POST /api/sap-delete': return store.markDelete(body.ids, body.mark !== false);
    default: throw Object.assign(Error('Unbekannte Route.'), { status: 404 });
  }
}
module.exports = { get, update };
