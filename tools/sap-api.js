// Lesen und Schreiben im konfigurierten OData-Dienst direkt aus Node (Sitzung über tools/sap-edge.js).
// Nachbau dessen, was die App selbst tut (Zeiterfassung):
//   Personalnummer   ConcurrentEmploymentSet (Standard-Zuordnung)
//   Projektstruktur  WizardProjectMetaSet (SelectedMonth 'JJJJMM01', SelectedEmployee) wie __getProjectWizard_V2
//   Buchungen        WorkCalendarCollection?$expand=TimeEntries
//   Schreiben        TimeEntryCollection per $batch (C/U/D, AllowRelease "X") wie onSendApproval
'use strict';
const sap = require('./sap-edge');
const { settings } = require('../lib/data');
// Bei jedem Zugriff lesen: die Einrichtung kann die SAP-Werte zur Laufzeit ergänzen
const config = new Proxy({}, { get: (_, key) => settings.sap?.[key] });

const dt = s => `datetime'${s}T00:00:00'`;
const isoDate = v => new Date(Number(String(v).replace(/\D/g, ''))).toISOString().slice(0, 10);
const norm = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

let pernrCache;
async function pernr() {
  if (pernrCache) return pernrCache;
  const list = (await sap.get('ConcurrentEmploymentSet', config.employeeService)).results;
  const a = list.find(x => x.IsDefaultAssignment) || list[0];
  if (!a) throw new Error('Keine Personalnummer gefunden');
  return (pernrCache = a.EmployeeId);
}

// Projektstruktur eines Monats wie im App-Modell ProjectWizard: { [Kunde]: { custName, projects: { [PspidEdit]: … } } }
const structureCache = new Map();
async function structure(date) {
  const month = date.slice(0, 7).replace('-', '') + '01';
  if (structureCache.has(month)) return structureCache.get(month);
  const d = await sap.get('WizardProjectMetaSet?$expand=ToProjectActivities,ToProjectAssobj,ToProjectLocations,ToProjectPhases,ToProjectTeam'
    + '&$filter=' + encodeURIComponent(`SelectedMonth eq '${month}' and SelectedEmployee eq '${await pernr()}'`));
  const s = {};
  for (const e of d.results) {
    const p = { pspnr: e.Pspnr, projName: e.ProjName, projectKey: String(e.PspidEdit), salesOrder: e.SalesOrder,
      assignments: {}, locations: {}, phases: {}, teams: {} };
    for (const a of e.ToProjectAssobj.results) p.assignments[a.Id] = a;
    for (const l of e.ToProjectLocations.results) p.locations[l.Name1] = l;
    for (const ph of e.ToProjectPhases.results) p.phases[ph.Id] = ph;
    for (const t of e.ToProjectTeam.results) p.teams[t.LstarName] = t;
    (s[e.CustName] = s[e.CustName] || { custName: e.CustName, projects: {} }).projects[p.projectKey] = p;
  }
  structureCache.set(month, s);
  return s;
}

// Zeitraum in Monatsstücke
function months(from, to) {
  const chunks = [];
  for (let a = from; a <= to;) {
    const d = new Date(a + 'T00:00:00Z');
    const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
    const b = end < to ? end : to;
    chunks.push([a, b]);
    a = addDays(b, 1);
  }
  return chunks;
}

// Rohdaten (Tage mit TimeEntries) eines Zeitraums
async function calendarDays(from, to) {
  return (await sap.get('WorkCalendarCollection?$expand=TimeEntries&$filter='
    + encodeURIComponent(`StartDate eq ${dt(from)} and EndDate eq ${dt(to)} and Pernr eq '${await pernr()}'`))).results;
}

// Lesen: { from, to, rows, calendar }
//   rows: [SapNr, Datum, Std, Stundenart, SapStatus, Kundenauftrag, Projekt, Kunde, Arbeitspaket, Leistungsart,
//          VistaRolle, Ort, TextRechnung, TextIntern]; calendar: [Datum, Soll, Feiertag]
async function read(from, to) {
  const rows = [], calendar = [], seen = new Set();
  for (const [a, b] of months(from, to)) {
    const locName = {};
    for (const c of Object.values(await structure(a))) for (const p of Object.values(c.projects))
      for (const l of Object.values(p.locations)) locName[l.Partner] = l.Name1;
    const days = await calendarDays(a, b);
    if (!days.length || days.some(day => !day.TimeEntries?.results || day.TimeEntries.__next))
      throw Error('SAP-Kalender unvollständig. Kein Abgleich.');
    for (const day of days) if (/^\d{8}$/.test(day.CaleDate || '')) {
      const date = `${day.CaleDate.slice(0, 4)}-${day.CaleDate.slice(4, 6)}-${day.CaleDate.slice(6, 8)}`;
      if (date >= from && date <= to)
        calendar.push([date, parseFloat(day.TargetHours) || 0, day.Status === 'HOLIDAY' ? day.HolidayText || 'Feiertag' : '']);
    }
    for (const day of days) for (const e of day.TimeEntries.results) {
      const f = e.TimeEntryDataFields;
      if (!f || !Number(f.CATSHOURS) || seen.has(e.Counter)) continue;
      const date = isoDate(f.WORKDATE);
      if (date < from || date > to) continue;
      seen.add(e.Counter);
      rows.push([e.Counter, date, Number(f.CATSHOURS), f.AWART, e.Status, f.SALES_ORDER, e.ProjectName, e.CustomerName,
        f.ASSGN_OBJ, f.LSTAR, f.VISTA_ROLE, locName[String(f.KUNDEN_STANDORT).replace(/^0+/, '')] || '',
        f.LONGTEXT_DATA || f.LTXA1 || '', f.INT_DESC || '']);
    }
  }
  return { from, to, rows, calendar };
}

// Ziele für projekte.csv aus der Projektstruktur:
// je Projekt × Arbeitspaket (falls vorhanden) × Rolle eine Zeile – Spalten wie lib/store.js (loadProjects) sie liest.
const PROJECT_COLUMNS = require('../lib/schema').headers['projekte.csv'].split(';');
async function projectRows(dates) {
  const raw = [];
  const rows = [], seen = new Set();
  for (const date of dates) {
    const month = date.slice(0, 7).replace('-', '') + '01';
    const d = await sap.get('WizardProjectMetaSet?$expand=ToProjectAssobj,ToProjectLocations,ToProjectTeam'
      + '&$filter=' + encodeURIComponent(`SelectedMonth eq '${month}' and SelectedEmployee eq '${await pernr()}'`));
    for (const e of d.results) {
      if ([e.ToProjectAssobj, e.ToProjectLocations, e.ToProjectTeam].some(part => part.__next || !Array.isArray(part.results)))
        throw Error('SAP-Projektliste unvollständig.');
      raw.push(e);
    }
  }
  const clean = s => String(s ?? '').replace(/[;\r\n]+/g, ' ').trim();
  const hours = v => (Number(v) || 0).toFixed(2);
  for (const e of raw) {
    const places = e.ToProjectLocations.results.map(l => l.Name1).join(' | ');
    const assignments = e.ToProjectAssobj.results.length ? e.ToProjectAssobj.results : [null];
    for (const a of assignments) for (const t of e.ToProjectTeam.results) {
      const code = t.VistaRole ? `${t.Lstar}-${t.VistaRole}` : t.Lstar;
      const key = [e.PspidEdit, a ? a.AssgnObj : '', code].join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push([e.CustName, e.PspidEdit, e.ProjName, e.SalesOrder, e.ProjectLeadName, '', '', a ? a.AssgnObj : '',
        t.LstarName, code, t.AllowBilled ? 'X' : '', t.AllowUnbilled ? 'X' : '', places,
        hours(a ? a.BookedHours : e.BookedHours), hours(a ? a.TargetHours : e.TargetHours)].map(clean));
    }
  }
  return rows;
}
function projectCsv(active, previous = PROJECT_COLUMNS.join(';'), historical = []) {
  const { parseCsv, cell } = require('../lib/csv');
  const targets = new Map();
  function put(row, bookable) {
    targets.set([row[1], row[7], row[9]].join('|'), [...row, bookable]);
  }
  for (const p of parseCsv(previous, ';', true)) put(PROJECT_COLUMNS.slice(0, -1).map(k => p[k]), 'Nein');
  for (const row of historical) put(row, 'Nein');
  for (const row of active) put(row, 'Ja');
  const rows = [...targets.values()].sort((a, b) => a.at(-1).localeCompare(b.at(-1)));
  return '\uFEFF' + [PROJECT_COLUMNS, ...rows].map(r => r.map(cell).join(';')).join('\r\n') + '\r\n';
}

// Datensatzvorlage der App (Worklist.recordTemplate)
function recordTemplate(empID) {
  const f = {};
  for (const k of 'AENAM ALLDF APNAM ARBPL AUERU AUFKZ AWART BELNR BEMOT BUDGET_PD BUKRS CPR_EXTID CPR_GUID CPR_OBJGEXTID CPR_OBJGUID CPR_OBJTYPE ERNAM ERUZU EXTAPPLICATION EXTDOCUMENTNO EXTSYSTEM FUNC_AREA FUND GRANT_NBR HRBUDGET_PD HRFUNC_AREA HRFUND HRGRANT_NBR HRKOSTL HRLSTAR KAPAR KOKRS LGART LOGSYS LONGTEXT LONGTEXT_DATA LSTAR LSTNR LTXA1 MEINH OTYPE POSID PRAKN RAUFNR REASON RKDAUF RKOSTL RKSTR RNPLNR RPRZNR SBUDGET_PD SEBELN SKOSTL SPRZNR STATKEYFIG STATUS S_FUNC_AREA S_FUND S_GRANT_NBR TASKCOMPONENT TASKCOUNTER TASKLEVEL TASKTYPE TCURR TRFGR TRFST UNIT UVORN VERSL VORNR VTKEN WABLNR WAERS WERKS WORKDATE WTART INT_DESC'.split(' ')) f[k] = '';
  Object.assign(f, { APDAT: null, ARBID: '00000000', AUTYP: '00', BEGUZ: '000000', BWGRL: '0.0', CATSAMOUNT: '0.0', CATSHOURS: '0.00',
    CATSQUANTITY: '0.0', ENDUZ: '000000', ERSDA: null, ERSTM: null, HRCOSTASG: '0', KAPID: '00000000', LAEDA: null, LAETM: null,
    OFMNW: '0.0', PAOBJNR: '0000000000', PEDD: null, PERNR: '00000000', PLANS: '00000000', PRAKZ: '0000', PRICE: '0.0',
    RAPLZL: '00000000', RAUFPL: '0000000000', REFCOUNTER: '000000000000', REINR: '0000000000', RKDPOS: '000000', RPROJ: '00000000',
    SEBELP: '00000', SPLIT: 0, WORKITEMID: '000000000000' });
  return { AllowEdit: '', AllowRelease: '', AssignmentId: '', AssignmentName: '', CustomerName: '', ProjectName: '', CatsDocNo: '',
    Counter: '', Pernr: empID, RefCounter: '', RejReason: '', Status: '', TimeEntryDataFields: f, TimeEntryOperation: '' };
}

// Vorhandenen SAP-Datensatz als Vorlage für U/D: alle Rohfelder übernehmen
function fromExisting(empID, raw) {
  const rec = recordTemplate(empID);
  for (const k of Object.keys(rec)) if (k !== 'TimeEntryDataFields' && k in raw) rec[k] = raw[k];
  for (const [k, v] of Object.entries(raw.TimeEntryDataFields))
    if (k !== '__metadata' && (v === null || typeof v !== 'object')) rec.TimeEntryDataFields[k] = v;
  return rec;
}

// Baut und prüft die Datensätze wie bisher tools/sap-write.js (Probelauf). Ergebnis: { results, records }
async function prepare({ lines = [], deletes = [], updates = [] }) {
  const empID = await pernr();
  const dates = [...lines, ...deletes, ...updates].map(l => l.date).sort();
  const existing = [];
  if (dates.length) for (const [a, b] of months(dates[0], dates.at(-1))) for (const d of await calendarDays(a, b))
    for (const e of d.TimeEntries.results) {
      const f = e.TimeEntryDataFields;
      if (!f || !Number(f.CATSHOURS) || e.Status === '99') continue;
      existing.push({ date: isoDate(f.WORKDATE), lstar: f.LSTAR, vista: f.VISTA_ROLE, assign: f.ASSGN_OBJ,
        hours: Number(f.CATSHOURS), text: norm(f.LONGTEXT_DATA), counter: e.Counter, raw: e });
    }

  const results = [], records = [];
  for (const line of lines) {
    const r = { ids: line.ids, date: line.date, target: line.target, hours: line.hours, billable: line.billable, text: line.descInvoice, problems: [] };
    results.push(r);
    const [projectId, assignmentName, roleCode] = line.target.split('|');
    let customer, project;
    for (const c of Object.values(await structure(line.date))) if (c.projects[projectId]) { customer = c; project = c.projects[projectId]; }
    if (!project) { r.problems.push('Projekt ' + projectId + ' nicht in der Wertehilfe'); continue; }
    const team = Object.values(project.teams).find(t => (t.VistaRole ? `${t.Lstar}-${t.VistaRole}` : t.Lstar) === roleCode);
    if (!team) { r.problems.push('Rolle ' + roleCode + ' nicht im Projekt'); continue; }
    const location = project.locations[line.location];
    if (!location) { r.problems.push('Ort ' + line.location + ' nicht im Projekt'); continue; }
    const assignments = Object.values(project.assignments);
    const assignment = assignmentName ? assignments.find(a => a.AssgnObj === assignmentName) : null;
    if (assignmentName && !assignment) { r.problems.push('Arbeitspaket ' + assignmentName + ' nicht im Projekt'); continue; }
    if (!assignmentName && assignments.length) { r.problems.push('Projekt verlangt ein Arbeitspaket'); continue; }
    if (Object.keys(project.phases).length) { r.problems.push('Projekt hat Phasen – nur über die Oberfläche buchbar'); continue; }
    if (line.kind === 'Teilzeit' && (!config.partTimeRole || team.Lstar !== config.partTimeRole)) { r.problems.push('Teilzeit nur auf Rolle Part Time'); continue; }
    if (line.billable && !team.AllowBilled) { r.problems.push('Rolle erlaubt keine fakturierbaren Stunden'); continue; }
    if (!line.billable && !team.AllowUnbilled) { r.problems.push('Rolle erlaubt keine nicht fakturierbaren Stunden'); continue; }
    const dow = new Date(line.date + 'T00:00:00Z').getUTCDay();
    if ((dow === 0 || dow === 6) && !team.AllowWeekend) r.problems.push('Wochenende – Rolle erlaubt keine Wochenendbuchung');
    if (!(line.hours > 0) || Math.round(line.hours * 4) !== line.hours * 4) { r.problems.push('Stunden ungültig: ' + line.hours); continue; }
    if (!line.descInvoice) { r.problems.push('Rechnungstext fehlt'); continue; }
    if (assignment && assignment.BlockFlag && Number(assignment.TargetHours) > 0 && line.billable) {
      const pct = (Number(assignment.BookedHours) + line.hours) / Number(assignment.TargetHours) * 100;
      if (pct >= Number(assignment.BlockThreshold)) r.problems.push(`Arbeitspaket-Kontingent: ${pct.toFixed(0)} % ≥ Sperre ${assignment.BlockThreshold} %`);
    }
    const dup = existing.find(e => e.date === line.date && e.lstar === team.Lstar && (e.vista || '') === (team.VistaRole || '')
      && (e.assign || '') === (assignment ? assignment.AssgnObj : '') && e.hours === line.hours && e.text === norm(line.descInvoice));
    if (dup) { r.problems.push('Steht schon in SAP (Nr. ' + dup.counter + ')'); r.alreadyInSap = dup.counter; continue; }
    const rel = await sap.get('ProjectReleaseCheckSet?$filter=' + encodeURIComponent(
      `RAPLZL eq '${team.Aplzl}' and RAUFPL eq '${team.Aufpl}' and WORKDATE eq ${dt(line.date)}`));
    if (rel.RELEASED || (rel.results && rel.results.some(x => x.RELEASED))) { r.problems.push('Projekt für diesen Tag bereits abgerechnet/gesperrt'); continue; }

    const rec = recordTemplate(empID);
    const kind = config.partTimeRole && team.Lstar === config.partTimeRole || line.kind === 'Teilzeit' ? 'Teilzeit'
      : line.kind === 'Reise' ? 'Reise' : line.billable ? 'fakturiert' : 'nicht fakturiert';
    const awart = Object.keys(config.kinds).find(code => config.kinds[code] === kind);
    if (!awart) { r.problems.push('Zuordnung der Stundenart fehlt.'); continue; }
    const f = rec.TimeEntryDataFields;
    Object.assign(f, {
      LSTAR: team.Lstar, RNPLNR: team.Rnplnr, WERKS: team.Werks, SEBELP: team.Sebelp, SEBELN: team.Sebeln,
      RKDPOS: '000000', LSTNR: team.Lstnr, LTXA1: team.LstarName, SPLIT: '000', ARBPL: team.Arbpl, VORNR: team.Vornr,
      RAUFPL: team.Aufpl, RAPLZL: team.Aplzl, ARBID: team.Arbid, AUTYP: '20',
      KUNDEN_STANDORT: location.Partner, PROJEKT_PHASE: '', ASSGN_OBJ: assignment ? assignment.AssgnObj : '', PROJID: '00',
      PROJACTV: '', SALES_ORDER: project.salesOrder, VISTA_ROLE: team.VistaRole,
      ZZ_PHASE_ID: '', ZZ_ACTIVITY_ID: '', ZZ_ASSGN_OBJ_ID: assignment ? assignment.Id : '',
      AWART: awart,
      CATSHOURS: line.hours.toFixed(2), WORKDATE: line.date + 'T00:00:00',
      LONGTEXT: 'X', LONGTEXT_DATA: line.descInvoice, INT_DESC: line.descInternal || '',
    });
    for (const k of ['ERSDA', 'LAEDA', 'LAETM', 'ERSTM', 'APDAT']) delete f[k];
    Object.assign(rec, { CustomerName: customer.custName, ProjectName: project.projName, Counter: '',
      TimeEntryOperation: 'C', AllowRelease: 'X', Pernr: empID, RecRowNo: String(records.length + 1) });
    r.recRowNo = rec.RecRowNo;
    r.sap = `${customer.custName} › ${project.projName}${assignment ? ' › ' + assignment.AssgnObj : ''} · ${team.LstarName}`
      + `${team.VistaRoleName ? ' (' + team.VistaRoleName + ')' : ''} · ${location.Name1} · ${f.AWART} · ${f.CATSHOURS} h`;
    records.push({ rec, r });
  }

  for (const del of deletes) {
    const r = { id: del.id, sapNo: del.sapNo, date: del.date, hours: del.hours, label: del.label, delete: true, problems: [] };
    results.push(r);
    const hit = existing.find(e => e.counter === del.sapNo);
    if (!hit) { r.problems.push('Nicht (mehr) in SAP – schon gelöscht? Nachsynchronisieren.'); r.gone = true; continue; }
    if (hit.date !== del.date) { r.problems.push(`Datum weicht ab (SAP: ${hit.date})`); continue; }
    if (!['10', '20'].includes(String(hit.raw.Status))) { r.problems.push('SAP-Status ' + hit.raw.Status + ' – nicht mehr löschbar'); continue; }
    const rec = fromExisting(empID, hit.raw);
    const f = rec.TimeEntryDataFields;
    f.WORKDATE = hit.date + 'T00:00:00';
    f.CATSHOURS = Number(f.CATSHOURS).toFixed(2);
    for (const k of ['ERSDA', 'LAEDA', 'LAETM', 'ERSTM', 'APDAT']) delete f[k];
    Object.assign(rec, { TimeEntryOperation: 'D', AllowRelease: 'X', Pernr: empID, RecRowNo: String(records.length + 1) });
    r.recRowNo = rec.RecRowNo;
    r.sap = `${hit.raw.CustomerName || ''} › ${hit.raw.ProjectName || ''}${f.ASSGN_OBJ ? ' › ' + f.ASSGN_OBJ : ''} · ${f.LSTAR} · ${f.AWART} · ${f.CATSHOURS} h · „${(f.LONGTEXT_DATA || '').split('\n')[0]}“`;
    records.push({ rec, r });
  }

  for (const up of updates) {
    const r = { id: up.id, sapNo: up.sapNo, date: up.date, hours: up.hours, sapHours: up.sapHours, label: up.label, update: true, problems: [] };
    results.push(r);
    const hit = existing.find(e => e.counter === up.sapNo);
    if (!hit) { r.problems.push('Nicht (mehr) in SAP – nachsynchronisieren.'); continue; }
    if (hit.date !== up.date) { r.problems.push(`Datum weicht ab (SAP: ${hit.date})`); continue; }
    if (!['10', '20'].includes(String(hit.raw.Status))) { r.problems.push('SAP-Status ' + hit.raw.Status + ' – nicht mehr änderbar'); continue; }
    if (up.sapHours != null && Math.abs(hit.hours - up.sapHours) > 1e-9) { r.problems.push(`In SAP inzwischen ${hit.hours} h statt ${up.sapHours} h – nachsynchronisieren.`); continue; }
    if (up.hours == null) r.hours = up.hours = hit.hours;
    if (!(up.hours > 0) || Math.round(up.hours * 4) !== up.hours * 4) { r.problems.push('Stunden ungültig: ' + up.hours); continue; }
    const hf = hit.raw.TimeEntryDataFields;
    if (up.sapTexts && (norm(hf.LONGTEXT_DATA || hf.LTXA1) !== norm(up.sapTexts[0]) || norm(hf.INT_DESC) !== norm(up.sapTexts[1]))) {
      r.problems.push('Text in SAP inzwischen geändert – nachsynchronisieren.'); continue;
    }
    const rec = fromExisting(empID, hit.raw);
    const f = rec.TimeEntryDataFields;
    f.WORKDATE = hit.date + 'T00:00:00';
    f.CATSHOURS = Number(up.hours).toFixed(2);
    if (up.descInvoice) Object.assign(f, { LONGTEXT: 'X', LONGTEXT_DATA: up.descInvoice });
    if (up.descInternal != null) f.INT_DESC = up.descInternal;
    for (const k of ['ERSDA', 'LAEDA', 'LAETM', 'ERSTM', 'APDAT']) delete f[k];
    Object.assign(rec, { TimeEntryOperation: 'U', AllowRelease: 'X', Pernr: empID, RecRowNo: String(records.length + 1) });
    r.recRowNo = rec.RecRowNo;
    r.sap = `${hit.raw.ProjectName || ''}${f.ASSGN_OBJ ? ' › ' + f.ASSGN_OBJ : ''} · ${f.LSTAR} · ${f.AWART} · ${hit.hours} → ${f.CATSHOURS} h${up.descInvoice ? ' · Text → „' + up.descInvoice + '“' : ''}${up.descInternal != null ? ' · intern → „' + up.descInternal + '“' : ''}`;
    records.push({ rec, r });
  }
  return { results, records };
}

// Abschicken (ein $batch, ein Changeset; erst D, dann U, dann C wie die App). Setzt ok/counter/errorMsg je Ergebnis.
async function submit(records) {
  const rank = { D: 0, U: 1, C: 2 };
  const ordered = [...records].sort((x, y) => rank[x.rec.TimeEntryOperation] - rank[y.rec.TimeEntryOperation]);
  const parts = await sap.batch(ordered.map(({ rec }) => ({ path: 'TimeEntryCollection',
    body: { __metadata: { type: config.entityType }, ...rec } })));
  const failed = parts.find(p => p.status >= 400);
  if (failed) {
    let msg = `HTTP ${failed.status}`;
    try {
      const err = JSON.parse(failed.raw).error;
      msg = err.innererror && err.innererror.errordetails && err.innererror.errordetails.length
        ? err.innererror.errordetails.map(d => `${d.severity}: ${d.message}`).join(' | ') : err.message.value;
    } catch { /* keine Details */ }
    return { submitted: false, reason: 'SAP hat den Stapel abgelehnt: ' + msg };
  }
  if (parts.some(p => p.data && p.data.ErrorMsg === 'APPBLOCKED'))
    return { submitted: false, reason: 'APPBLOCKED – App gesperrt (z. B. Monatsabschluss), nichts gebucht.' };
  for (const p of parts) {
    const hit = p.data && records.find(x => x.rec.RecRowNo === String(parseInt(p.data.RecRowNo, 10)));
    if (!hit) continue;
    hit.r.errorMsg = p.data.ErrorMsg || '';
    hit.r.ok = !p.data.ErrorMsg;
    hit.r.counter = p.data.Counter || '';
    hit.r.status = p.data.Status || '';
  }
  return { submitted: true, parts: parts.length };
}

function begin() {
  pernrCache = undefined;
  structureCache.clear();
}
module.exports = { begin, pernr, structure, read, prepare, submit, months, addDays, projectRows, projectCsv };
