// Fehlende SAP-Werte aus dem angemeldeten Launchpad im YATS-Edge ermitteln
// und vor dem Schreiben der config.json prüfen – ausschließlich lesende GETs, nichts wird gebucht oder geändert.
//
// Weg: Launchpad-Startup (Target-Mappings) → Manifeste der SAPUI5-Apps (sap.app/dataSources) → $metadata der Dienste.
//   Zeiterfassungs-App = App, deren OData-Dienst alle benötigten Entitätsmengen hat und deren JSON-Modell die
//   Stundenarten (fakturiert, nicht fakturiert, Reise) beschreibt → appHash, timesheetService, entityType, kinds.
//   Mitarbeiter-Service = Dienst mit ConcurrentEmploymentSet aus der App oder ihren Bibliotheken.
//   Teilzeit (Leistungsart und Lohnart) steht nur im App-Code; nur eindeutige Treffer zählen, sonst bleibt sie leer.
// Mehrdeutige Treffer werden als Auswahl zurückgegeben, nie geraten. Beispielwerte aus config.example.json gelten nie.
'use strict';
const example = require('../config.example.json');
const { SessionError, ServiceError } = require('./sap-edge');

const STARTUP = '/sap/bc/ui2/start_up?so=*&action=*&systemAliasesFormat=object&shellType=FLP&depth=0';
const TIMESHEET_SETS = ['WizardProjectMetaSet', 'WorkCalendarCollection', 'TimeEntryCollection', 'ProjectReleaseCheckSet'];
const ENTRY_FIELDS = ['Pernr', 'Counter', 'Status', 'TimeEntryDataFields', 'TimeEntryOperation'];
const EMPLOYEE_FIELDS = ['EmployeeId', 'IsDefaultAssignment'];
const HOUR_TYPES = { typeBilled: 'fakturiert', typeUnbilled: 'nicht fakturiert', typeTravel: 'Reise' };
const DISCOVERED = ['timesheetService', 'employeeService', 'entityType', 'appHash', 'partTimeRole', 'kinds'];
const MAX_APPS = 80;

// Felder, die fehlen oder noch die fiktiven Beispielwerte tragen
function missing(sap = {}) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const fields = DISCOVERED.filter(k => !(k === 'partTimeRole' && sap[k] === null) &&
    (sap[k] === undefined || sap[k] === '' || same(sap[k], example.sap[k])));
  if (!sap.origin || sap.origin === example.sap.origin) fields.unshift('origin');
  return fields;
}

const attr = (tag, name) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
function entitySets(xml) {
  return new Map([...xml.matchAll(/<EntitySet\b([^>]*)>/g)].map(m => [attr(m[1], 'Name'), attr(m[1], 'EntityType')]));
}
function fields(xml, qualified) {
  const name = qualified.split('.').pop();
  const schema = qualified.slice(0, -name.length - 1);
  for (const s of xml.matchAll(/<Schema\b([^>]*)>([\s\S]*?)<\/Schema>/g)) {
    if (attr(s[1], 'Namespace') !== schema) continue;
    for (const t of s[2].matchAll(/<EntityType\b([^>]*)>([\s\S]*?)<\/EntityType>/g))
      if (attr(t[1], 'Name') === name)
        return new Set([...t[2].matchAll(/<(?:Navigation)?Property\b([^>]*)\/?>/g)].map(p => attr(p[1], 'Name')));
  }
  return new Set();
}
// Prüfungen am $metadata: { ok, entityType } bzw. ein Hinweis, was fehlt
function timesheetMetadata(xml) {
  const sets = entitySets(xml);
  const entityType = sets.get('TimeEntryCollection');
  if (!TIMESHEET_SETS.every(s => sets.has(s)) || !entityType) return null;
  const have = fields(xml, entityType);
  return ENTRY_FIELDS.every(f => have.has(f)) ? entityType : null;
}
function employeeMetadata(xml) {
  const type = entitySets(xml).get('ConcurrentEmploymentSet');
  return !!type && EMPLOYEE_FIELDS.every(f => fields(xml, type).has(f));
}

// Dienstpfad aus einem Manifest: nur OData-V2-Pfade unter /sap/opu/odata/, immer mit abschließendem „/“
function servicePath(uri) {
  const p = String(uri || '').split('?')[0].replace(/\/?$/, '/');
  return /^\/sap\/opu\/odata\/[\w/-]+\/$/.test(p) ? p : null;
}

// Lesende Hilfen über eine Sitzung { get(path, accept) → { status, text } }
function reader(session) {
  const cache = new Map();
  async function fetchText(path, accept, what, strict) {
    const key = accept + ' ' + path;
    if (!cache.has(key)) cache.set(key, session.get(path, accept));
    const r = await cache.get(key);
    if (r.status >= 300 && r.status < 400 || r.status === 401) throw new SessionError();
    if (r.status !== 200) { if (strict) throw new ServiceError(what, r.status); return null; }
    return r.text;
  }
  async function json(path, what, strict = false) {
    const text = await fetchText(path, 'application/json', what, strict);
    try { return text === null ? null : JSON.parse(text); } catch { if (strict) throw Error(`${what}: ungültige Antwort.`); return null; }
  }
  const metadata = (service, what, strict = false) => fetchText(service + '$metadata', 'application/xml', what, strict);
  const code = path => fetchText(path, '*/*', 'App-Code', false);
  return { json, metadata, code };
}

// Stundenarten aus dem JSON-Modell der App: Code → Art, jede Art genau einmal
function hourTypes(model) {
  if (!model || typeof model !== 'object') return null;
  const kinds = {};
  for (const [code, entry] of Object.entries(model)) {
    const kind = HOUR_TYPES[entry?.typeReadable];
    if (!kind) continue;
    if (!/^\d{4}$/.test(code) || entry.type !== code || Object.values(kinds).includes(kind)) return null;
    kinds[code] = kind;
  }
  return Object.keys(kinds).length === Object.keys(HOUR_TYPES).length ? kinds : null;
}

// Teilzeit aus dem App-Code: Lohnart der Stundenart „typeParttime“ und die Leistungsart, die die App als Teilzeit
// erkennt. Nur wenn beides eindeutig ist; sonst bleibt Teilzeit unbelegt (partTimeRole null).
function partTime(code) {
  const unique = values => new Set(values).size === 1 ? values[0] : null;
  const awart = unique([...String(code || '').matchAll(/type:"(\d{4})",typeReadable:[\w.$]+\._i18n\("typeParttime"\)/g)].map(m => m[1]));
  const role = unique([...String(code || '').matchAll(/\.Lstar===?"(\w+)"/g)].map(m => m[1]));
  return awart && role ? { awart, role } : null;
}

function choice(field, label, options) {
  return { field, label, options: options.map(o => ({ value: o.value, label: o.label || o.value })) };
}
function pick(field, options, select) {
  if (options.length === 1) return options[0];
  const chosen = select?.[field];
  if (chosen === undefined) return null;
  const found = options.find(o => o.value === chosen);
  if (!found) throw Object.assign(Error('Auswahl passt nicht zum Launchpad. Bitte neu wählen.'), { status: 400 });
  return found;
}

// Ermitteln: { sap: {…}, choices: [{ field, label, options }] }
// select: { appHash, employeeService } – Antworten auf eine frühere Auswahl
async function discover(session, select = {}) {
  const read = reader(session);
  const startup = await read.json(STARTUP, 'Launchpad-Startup', true);
  const mappings = Object.values(startup?.targetMappings || {});
  if (!mappings.length) throw new ServiceError('Launchpad-Apps (Target-Mappings)', 404);

  const apps = new Map();
  for (const m of mappings) {
    if (m?.applicationType !== 'SAPUI5' || !/^[\w.-]+$/.test(m.semanticObject || '') || !/^[\w.-]+$/.test(m.semanticAction || '')) continue;
    let deps;
    try { deps = JSON.parse(m.applicationDependencies); } catch { continue; }
    if (typeof deps?.manifest !== 'string' || !deps.manifest.startsWith('/') || typeof deps.url !== 'string' || !deps.url.startsWith('/')) continue;
    const hash = `${m.semanticObject}-${m.semanticAction}`;
    const key = hash + ' ' + deps.manifest;
    if (!apps.has(key)) apps.set(key, { hash, title: typeof m.text === 'string' ? m.text : hash, deps });
  }
  const candidates = new Map();
  for (const app of [...apps.values()].slice(0, MAX_APPS)) {
    const manifest = await read.json(app.deps.manifest, 'App-Manifest');
    const sources = Object.values(manifest?.['sap.app']?.dataSources || {});
    const odata = [...new Set(sources.filter(d => d?.type === 'OData').map(d => servicePath(d.uri)).filter(Boolean))];
    if (!odata.length) continue;
    const models = sources.filter(d => d?.type === 'JSON' && /^[\w/.-]+\.json$/.test(d.uri || '') && !d.uri.includes('..'));
    let kinds = null;
    for (const model of models) kinds ||= hourTypes(await read.json(`${app.deps.url}/${model.uri}`, 'Stundenarten'));
    if (!kinds) continue;
    for (const service of odata) {
      const xml = await read.metadata(service, 'Zeiterfassungs-Service');
      const entityType = xml && timesheetMetadata(xml);
      if (!entityType) continue;
      const value = app.hash;
      if (!candidates.has(value)) candidates.set(value, { value, label: `${app.title} (${app.hash})`, app, odata, service, entityType, kinds });
    }
  }
  if (!candidates.size) throw new ServiceError('Zeiterfassungs-App im Launchpad', 404);
  const choices = [];
  const app = pick('appHash', [...candidates.values()], select);
  if (!app) return { sap: {}, choices: [choice('appHash', 'Zeiterfassungs-App', [...candidates.values()])] };

  // Mitarbeiter-Service: Dienste der App und ihrer eigenen (nicht sap.*) Bibliotheken
  const services = new Set(app.odata);
  for (const lib of app.app.deps.asyncHints?.libs || []) {
    if (!/^[\w.]+$/.test(lib?.name || '') || lib.name.startsWith('sap.')) continue;
    const info = await read.json(`/sap/bc/ui2/app_index/ui5_app_info_json?id=${encodeURIComponent(lib.name)}`, 'Bibliothek');
    const libManifest = info?.[lib.name]?.manifest;
    if (typeof libManifest !== 'string' || !libManifest.startsWith('/')) continue;
    for (const d of Object.values((await read.json(libManifest, 'Bibliothek'))?.['sap.app']?.dataSources || {}))
      if (d?.type === 'OData' && servicePath(d.uri)) services.add(servicePath(d.uri));
  }
  const employees = [];
  for (const service of services) {
    const xml = await read.metadata(service, 'Mitarbeiter-Service');
    if (xml && employeeMetadata(xml)) employees.push({ value: service });
  }
  if (!employees.length) throw new ServiceError('Mitarbeiter-Service (ConcurrentEmploymentSet)', 404);
  const employee = pick('employeeService', employees, select);
  if (!employee) choices.push(choice('employeeService', 'Mitarbeiter-Service', employees));

  const part = partTime(await read.code(`${app.app.deps.url}/Component-preload.js`));
  const kinds = { ...app.kinds };
  if (part && !kinds[part.awart]) kinds[part.awart] = 'Teilzeit';
  return {
    sap: { timesheetService: app.service, employeeService: employee?.value, entityType: app.entityType, appHash: app.value,
      partTimeRole: part && kinds[part.awart] === 'Teilzeit' ? part.role : null, kinds },
    choices,
  };
}

// Vor dem Schreiben: beide Dienste erreichbar und mit den benötigten Entitäten und Feldern
async function validate(session, sap) {
  const read = reader(session);
  if (missing(sap).length) throw Object.assign(Error('SAP-Werte unvollständig: ' + missing(sap).join(', ') + '.'), { status: 400 });
  const xml = await read.metadata(sap.timesheetService, 'Zeiterfassungs-Service', true);
  if (timesheetMetadata(xml) !== sap.entityType)
    throw Object.assign(Error('Zeiterfassungs-Service passt nicht: benötigte Entitäten oder Felder fehlen.'), { status: 502 });
  if (!employeeMetadata(await read.metadata(sap.employeeService, 'Mitarbeiter-Service', true)))
    throw Object.assign(Error('Mitarbeiter-Service passt nicht: ConcurrentEmploymentSet mit EmployeeId fehlt.'), { status: 502 });
  return true;
}

// Ermitteln und prüfen in einem: { sap } oder { choices }. Vollständige Werte werden nur geprüft.
async function resolve(session, current = {}, select = {}) {
  const found = missing(current).some(f => f !== 'origin') ? await discover(session, select) : { sap: {}, choices: [] };
  if (found.choices.length) return { choices: found.choices };
  await validate(session, { ...current, ...found.sap });
  return { sap: found.sap };
}

// Werte in Einstellungen übernehmen (neues Objekt). SAP: Systemwerte aus der Launchpad-Adresse plus ermittelte und
// geprüfte Dienstwerte, danach aktiv. SuccessFactors: Ursprung und Company ID aus der kopierten SF-Adresse, danach aktiv.
function apply(settings, { system, sap, sf } = {}) {
  const next = JSON.parse(JSON.stringify(settings));
  if (system || sap) {
    next.sap = { ...example.sap, ...next.sap, ...system, ...sap, enabled: true };
    if (missing(next.sap).length) throw Object.assign(Error('SAP-Werte unvollständig: ' + missing(next.sap).join(', ') + '.'), { status: 400 });
    require('./sap-edge').config(next.sap);
  }
  if (sf) next.successFactors = { ...example.successFactors, ...next.successFactors, origin: sf.origin, companyId: sf.companyId, enabled: true };
  return next;
}

module.exports = { discover, validate, resolve, apply, missing, hourTypes, partTime, servicePath, timesheetMetadata, employeeMetadata, STARTUP };
