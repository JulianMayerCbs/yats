'use strict';
const data = require('./data');
const store = require('./store');
const analysis = require('./analysis');
const calendar = require('./calendar');
const budget = require('./budget');
const colors = require('./colors');

function status(projects = store.loadProjects(), bookings) {
  const needsInitialization = projects.length === 0 && (bookings ?? store.load()).length === 0;
  return { ...data.status(), needsInitialization };
}

function entries() {
  const year = new Date().getFullYear();
  const holidays = {}, rollApproved = {};
  for (const y of [year - 1, year, year + 1])
    for (const [day, value] of analysis.holidays(y)) holidays[day] = value;
  for (const week of analysis.analyse().weeks)
    for (const day of week.days) if (day.approved) rollApproved[day.date] = day.approved;
  const bookings = store.load(), projects = store.loadProjects();
  return { entries: bookings, projects, holidays, rollApproved,
    calendar: Object.fromEntries(calendar.load()), updated: data.updated(), ...status(projects, bookings),
    customerColors: colors.forUi(colors.current(colors.customerNames(projects, bookings)).customers) };
}

function get(url) {
  const { brands, travelKeywords, sap } = data.settings;
  switch (url.pathname) {
    case '/api/config/ui': return { brands, travelKeywords, partTimeRole: sap?.partTimeRole, sapEnabled: data.sapEnabled,
      sfEnabled: data.sfEnabled, dataDir: data.dir, fixedDir: data.fixedDir, customerColors: colors.forUi(), colorPalette: colors.PALETTE };
    case '/api/projects': return store.loadProjects();
    case '/api/budget': return budget.analyse();
    case '/api/analysis': return analysis.analyse({ until: url.searchParams.get('until') || undefined });
    case '/api/entries': return entries();
    case '/api/status': return status();
    default: throw Object.assign(Error('Unbekannte Route.'), { status: 404 });
  }
}

function update(route, body) {
  switch (route) {
    case 'PUT /api/entries': return { count: store.saveLocal(body) };
    case 'POST /api/sap-move': return store.markMove(body.id, body.date, body.hours, body.target);
    case 'POST /api/sap-text': return store.markText(body.id, body.descInvoice, body.descInternal);
    case 'POST /api/sap-delete': return store.markDelete(body.ids, body.mark !== false);
    case 'POST /api/customer-color': return colors.setColor(body.customer, body.color ?? null);
    default: throw Object.assign(Error('Unbekannte Route.'), { status: 404 });
  }
}
module.exports = { get, update, status };
