// SAP-Zugang über ein eigenes Edge-Fenster: der Nutzer meldet sich dort selbst am Launchpad an, die Skripte holen
// die Sitzung dieses Fensters über das DevTools-Protokoll (nur 127.0.0.1) zur Laufzeit in den Speicher und rufen den
// OData-Dienst direkt aus Node auf – kein JavaScript in der SAP-Seite, keine Abschrift.
// Sitzungswerte werden nie protokolliert, ausgegeben oder in Dateien geschrieben.
//
// node tools/sap-edge.js [--wait SEKUNDEN]
//   Startet bei Bedarf Edge (eigenes Profil, bleibt offen) und prüft die Sitzung:
//   { state: 'ok' | 'login' | 'expired', ... }. Bei 'expired' lädt es das Launchpad im Edge-Fenster neu
//   (Single Sign-on meldet meist still an). 'login' = Anmeldung im Edge-Fenster nötig.
//   --wait N: bis zu N Sekunden warten, bis die Sitzung steht (z. B. während der Anmeldung).
//
// Als Modul: const sap = require('./sap-edge'); await sap.connect(); await sap.get(resource) / sap.batch(...)
// Ziel, Mandant, Dienste und DevTools-Port stehen im externen config.json unter „sap“.
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const PROFILE = path.join(process.env.LOCALAPPDATA || '.', 'yats', 'sap-edge');
// Standard-Port aus der Vorlage: damit startet schon die Einrichtung, und die Einrichtung übernimmt ihn als Vorgabe
const defaultPort = () => require('../config.example.json').sap.edgeDebugPort;
const LOGIN_PAGE = /^https:\/\/login\.microsoftonline\.com\//;
const EDGE = () => ['ProgramFiles(x86)', 'ProgramFiles']
  .map(v => process.env[v] && path.join(process.env[v], 'Microsoft', 'Edge', 'Application', 'msedge.exe'))
  .find(p => p && fs.existsSync(p));

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Nicht angemeldet (Umleitung zur Anmeldung, 401) – getrennt von „Service fehlt bzw. keine Berechtigung“ (ServiceError)
const LOGIN = 'Nicht am SAP-Launchpad angemeldet. Bitte im YATS-Edge-Fenster am Launchpad anmelden und erneut versuchen.';
class SessionError extends Error {
  constructor(message = LOGIN) { super(message); this.name = 'SessionError'; this.status = 401; }
}
class ServiceError extends Error {
  constructor(what, status) {
    super(`${what} nicht gefunden oder keine Berechtigung (HTTP ${status}).`);
    this.name = 'ServiceError'; this.status = 502;
  }
}
const KINDS = ['fakturiert', 'nicht fakturiert', 'Reise', 'Teilzeit'];

// Konfiguration prüfen – nur ein HTTPS-Ursprung, dreistelliger Mandant, relative Dienstpfade, lokaler Port.
// Ob die Werte zum System passen (statt Beispielwerte), prüft tools/sap-discover.js.
function config(sap = require('../lib/data').settings.sap) {
  const service = s => typeof s === 'string' && /^\/[\w/-]+\/$/.test(s);
  const kinds = sap?.kinds && typeof sap.kinds === 'object' ? Object.entries(sap.kinds) : [];
  let origin;
  try { origin = new URL(sap.origin); } catch { origin = null; }
  if (!sap || !origin || origin.protocol !== 'https:' || origin.origin !== sap.origin || !/^\d{3}$/.test(sap.client || '') ||
      !/^[A-Z]{2}$/i.test(sap.language || '') || !service(sap.timesheetService) || !service(sap.employeeService) ||
      !/^[\w.]+\.\w+$/.test(sap.entityType || '') || !(sap.partTimeRole === null || /^\w+$/.test(sap.partTimeRole || '')) ||
      !kinds.length || kinds.some(([code, kind]) => !/^\w+$/.test(code) || !KINDS.includes(kind)) ||
      !/^[\w.-]+$/.test(sap.appHash || '') ||
      !Number.isInteger(sap.edgeDebugPort) || sap.edgeDebugPort < 1024 || sap.edgeDebugPort > 65535)
    throw Error('SAP-Konfiguration unvollständig. config.json mit config.example.json vergleichen.');
  return { ...sap, host: origin.hostname,
    launchpad: `${sap.origin}/sap/bc/ui2/flp?sap-client=${sap.client}&sap-language=${sap.language}` };
}

// DevTools-Port des eigenen Edge-Profils: aus „sap“, sonst aus „successFactors“ (ein Profil, ein Port)
function debugPort(settings = require('../lib/data').settings) {
  const port = settings.sap?.edgeDebugPort ?? settings.successFactors?.edgeDebugPort;
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error('DevTools-Port des Edge-Profils fehlt. config.json mit config.example.json vergleichen.');
  return port;
}

// Systemwerte aus der Launchpad-Adresse (Browser-Adresszeile): Ursprung, Mandant und Sprache.
// Nur https ohne Zugangsdaten; sap-client ist Pflicht, sap-language optional (Vorgabe aus config.example.json).
function fromLaunchpad(address) {
  const invalid = Error('SAP-Launchpad-Adresse ungültig: die vollständige https-Adresse mit sap-client aus der Adresszeile kopieren.');
  let url;
  try { url = new URL(String(address ?? '').trim()); } catch { throw invalid; }
  const client = url.searchParams.get('sap-client');
  const language = url.searchParams.get('sap-language') ?? require('../config.example.json').sap.language;
  if (url.protocol !== 'https:' || url.username || url.password || !/^\d{3}$/.test(client || '') || !/^[A-Z]{2}$/i.test(language))
    throw invalid;
  return { origin: url.origin, client, language: language.toUpperCase() };
}

// SuccessFactors-Anmeldeadresse der Firma (z. B. https://<host>/login?company=<id>): Ursprung und Company ID, nichts geraten
function fromSuccessFactors(address) {
  let url;
  try { url = new URL(String(address ?? '').trim()); } catch { url = null; }
  if (!url || url.protocol !== 'https:' || url.username || url.password)
    throw Object.assign(Error('SuccessFactors-Adresse ungültig: die vollständige https-Adresse aus der Adresszeile kopieren.'), { status: 400 });
  const ids = new Set(['company', 'bplte_company'].flatMap(p => url.searchParams.getAll(p)).filter(Boolean));
  if (ids.size !== 1 || !/^[\w.-]+$/.test([...ids][0]))
    throw Object.assign(Error('Company-ID fehlt in der SuccessFactors-Adresse (company=…). Die Anmeldeadresse eurer Firma vollständig einfügen, z. B. https://<host>/login?company=<id>.'), { status: 400 });
  return { origin: url.origin, companyId: [...ids][0] };
}

// Vorbelegung: offener Tab im YATS-Edge, der nach SAP Fiori Launchpad bzw. SuccessFactors aussieht. Ohne Edge oder Treffer: null.
const FLP = /\/sap\/bc\/ui2\/flp\b|\/FioriLaunchpad\.html\b|\/sap\/bc\/ui5_ui5\/ui2\/ushell\//i;
// Port des YATS-Edge auch vor der Einrichtung: aus config.json, sonst der Standard-Port der Vorlage
const edgePort = () => { try { return debugPort(); } catch { return defaultPort(); } };
async function findTab(match, port) {
  let tabs;
  try { tabs = await devtools('/json/list', {}, port); } catch { return null; }
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (tab.type !== 'page' || typeof tab.url !== 'string') continue;
    try { if (match(new URL(tab.url))) return tab.url; } catch { /* kein Treffer */ }
  }
  return null;
}
const findLaunchpad = (port = edgePort()) => findTab(url => FLP.test(url.pathname) && !!fromLaunchpad(url.href), port);
// angemeldete SuccessFactors-Seite bzw. Anmeldeadresse mit eindeutiger Company ID (company=…)
const findSuccessFactors = (port = edgePort()) => findTab(url => !!fromSuccessFactors(url.href), port);

// Auf dem DevTools-Port lauscht ein anderer Prozess als Edge: nicht mit ihm sprechen, klar melden.
const FOREIGN = port => Object.assign(Error(`Auf 127.0.0.1:${port} lauscht ein anderer Prozess, nicht das YATS-Edge. ` +
  'Diesen Prozess beenden oder in config.json unter „sap“ einen anderen „edgeDebugPort“ eintragen, dann YATS mit ' +
  'start.cmd neu öffnen.'), { status: 503, foreign: true });

// Kennung des DevTools-Endpunkts; nur ein Edge (Browser „Edg/…“, WebSocket auf genau diesem Port) zählt.
async function version(port = debugPort()) {
  let res;
  try { res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) }); }
  catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') throw Error(`Auf 127.0.0.1:${port} läuft kein YATS-Edge.`);
    throw e; // z. B. Zeitüberschreitung: wie bisher „läuft nicht“
  }
  const v = await res.json().catch(() => null);
  const ws = typeof v?.webSocketDebuggerUrl === 'string' ? v.webSocketDebuggerUrl : '';
  if (!res.ok || !/^(Headless)?Edg\//.test(v?.Browser) || !ws.startsWith(`ws://127.0.0.1:${port}/devtools/browser/`))
    throw FOREIGN(port);
  return v;
}

// Weitere DevTools-Pfade erst, wenn dort wirklich Edge antwortet
async function devtools(pathname, options = {}, port = debugPort()) {
  const v = await module.exports.version(port);
  if (pathname === '/json/version') return v;
  const r = await fetch(`http://127.0.0.1:${port}${pathname}`, { ...options, signal: AbortSignal.timeout(2000) });
  return r.json();
}

// Läuft das eigene Edge mit DevTools-Port? Ein fremder Prozess auf dem Port ist ein Fehler, kein „läuft nicht“.
async function running(port = debugPort()) {
  try { await devtools('/json/version', {}, port); return true; } catch (e) { if (e.foreign) throw e; return false; }
}

// Läuft irgendein Edge mit dem YATS-Profil? Edge hält „lockfile“ im Profil exklusiv offen (nur Lesen geteilt).
// Nur das YATS-Profil wird geprüft, nie das normale Edge-Profil.
function profileRunning(dir = PROFILE) {
  let fd;
  try { fd = fs.openSync(path.join(dir, 'lockfile'), 'r+'); } catch (e) { return e.code === 'EBUSY'; }
  fs.closeSync(fd);
  return false;
}

// Argumente für ein neues Edge mit eigenem Profil und DevTools-Port (nur 127.0.0.1)
function edgeArgs(urls, port = debugPort()) {
  return [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${PROFILE}`, '--no-first-run', '--no-default-browser-check', ...urls];
}

// Gespeicherte Tabs der letzten Sitzung verwerfen, sonst stellt Edge sie beim Start wieder her (z. B. SuccessFactors).
// Neuere Edge-Versionen speichern sie zusätzlich verschlüsselt in „Sessions_Encrypted“. Nur das YATS-Profil.
function forgetTabs(dir = PROFILE) {
  for (const name of ['Sessions', 'Sessions_Encrypted'])
    fs.rmSync(path.join(dir, 'Default', name), { recursive: true, force: true });
}

const NO_PORT = port => `Das YATS-Edge-Fenster läuft ohne DevTools-Port ${port}. Bitte alle YATS-Edge-Fenster schließen, ` +
  'YATS mit start.cmd erneut öffnen und es noch einmal versuchen.';

// Edge mit eigenem Profil starten (falls nicht schon offen). Das Fenster bleibt nach dem Skript offen.
async function ensureEdge(urls = [config().launchpad]) {
  try { return await devtools('/json/version'); } catch (e) { if (e.foreign) throw e; /* läuft nicht */ }
  // Ein zweiter Start mit demselben Profil würde nur an das laufende Edge weitergeleitet; der Port käme nie.
  if (module.exports.profileRunning()) throw new Error(NO_PORT(debugPort()));
  const exe = EDGE();
  if (!exe) throw new Error('msedge.exe nicht gefunden');
  fs.mkdirSync(PROFILE, { recursive: true });
  forgetTabs();
  spawn(exe, edgeArgs(urls), { detached: true, stdio: 'ignore' }).unref();
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try { const v = await devtools('/json/version'); v.started = true; return v; }
    catch (e) { if (e.foreign) throw e; /* noch nicht */ }
  }
  throw new Error('Edge startet nicht (DevTools-Port ' + debugPort() + ')');
}

// Ein Befehl über das DevTools-Protokoll an ein Ziel (Browser oder Tab)
function send(wsUrl, method, params = {}) {
  const ws = new WebSocket(wsUrl);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => { ws.close(); reject(new Error('DevTools antwortet nicht: ' + method)); }, 10000);
    ws.onopen = () => ws.send(JSON.stringify({ id: 1, method, params }));
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id !== 1) return;
      clearTimeout(t); ws.close();
      m.error ? reject(new Error(method + ': ' + m.error.message)) : resolve(m.result);
    };
    ws.onerror = () => { clearTimeout(t); reject(new Error('DevTools-Verbindung fehlgeschlagen')); };
  });
}
async function cdp(method, params, port = debugPort()) {
  return send((await devtools('/json/version', {}, port)).webSocketDebuggerUrl, method, params);
}

// Tabs des Edge-Fensters
async function pages() { return (await devtools('/json/list')).filter(t => t.type === 'page'); }

// Launchpad im Edge-Fenster laden (bestehender SAP-Tab oder neuer Tab) – nur Navigation, kein Skript in der Seite
async function openLaunchpad() {
  const { origin, launchpad } = config();
  const sapTab = (await pages()).find(t => t.url.startsWith(origin + '/') || LOGIN_PAGE.test(t.url));
  if (sapTab) await send(sapTab.webSocketDebuggerUrl, 'Page.navigate', { url: launchpad });
  else await devtools('/json/new?' + encodeURI(launchpad), { method: 'PUT' });
}

// Startscreen: geprüfte Launchpad- bzw. SuccessFactors-Adresse als neuen Tab im YATS-Edge öffnen, damit die Anmeldung
// dort entsteht, wo YATS sie später liest. Nur Navigation; Target.createTarget behält auch den #-Teil der Adresse.
const OPEN = { launchpad: fromLaunchpad, successFactors: fromSuccessFactors };
async function openTab(kind, address) {
  if (!Object.hasOwn(OPEN, kind)) throw Object.assign(Error('Unbekannte Adresse.'), { status: 400 });
  OPEN[kind](address);
  const url = new URL(String(address).trim()).href;
  const port = edgePort();
  try { await module.exports.cdp('Target.createTarget', { url }, port); }
  catch (e) {
    if (e.foreign) throw e;
    throw Object.assign(Error(`YATS-Edge nicht erreichbar (DevTools-Port ${port}). YATS mit start.cmd öffnen und erneut versuchen.`),
      { status: 503 });
  }
}

// Anmeldung bei Bedarf (SAP-Sync, Rollstunden-Sync): passenden Tab im YATS-Edge nach vorne holen statt einen zweiten zu
// öffnen, sonst neuer Tab; läuft das YATS-Edge nicht, startet es mit genau dieser Seite. matches: Prüfungen in Rangfolge.
// Ein Tab auf dem Zielursprung wird neu geladen (Single Sign-on meldet oft still an), eine offene Anmeldeseite bleibt.
// Nur Navigation, kein Skript in der Seite. Ergebnis: { reused }
async function showTab(url, matches) {
  const edge = module.exports;
  if (!await edge.running()) { await edge.ensureEdge([url]); return { reused: false }; }
  const tabs = await edge.pages();
  const tab = matches.map(match => tabs.find(t => { try { return match(new URL(t.url)); } catch { return false; } })).find(Boolean);
  if (!tab) { await edge.cdp('Target.createTarget', { url }); return { reused: false }; }
  const target = new URL(url), current = new URL(tab.url);
  if (current.origin === target.origin && !/\/login\b/i.test(current.pathname))
    await edge.send(tab.webSocketDebuggerUrl, 'Page.navigate', { url });
  await edge.cdp('Target.activateTarget', { targetId: tab.id });
  return { reused: true };
}

// SAP-Sitzung ohne Nebenwirkung prüfen (nur GET): 'ok' oder 'login'. Fehlender Dienst bleibt ein ServiceError.
async function loginState() {
  if (!await module.exports.running()) return 'login';
  return await check() === 'ok' ? 'ok' : 'login';
}
// Launchpad zum Anmelden zeigen: vorhandener SAP-Tab, sonst offene Microsoft-Anmeldung, sonst neuer Tab
function showLaunchpad() {
  const { origin, launchpad } = config();
  return showTab(launchpad, [url => url.origin === origin, url => LOGIN_PAGE.test(url.href)]);
}

// Cookie-Krug nur im Speicher: Cookies des SAP-Hosts aus Edge plus alles, was SAP in diesem Lauf neu setzt
const jar = new Map();
const forHost = (cookies, host) => cookies.filter(c => {
  const domain = String(c.domain || '').replace(/^\./, '').toLowerCase();
  return domain && (host === domain || host.endsWith('.' + domain));
});
async function loadCookies() {
  const { cookies } = await cdp('Storage.getCookies');
  jar.clear();
  for (const c of forHost(cookies, config().host)) jar.set(c.name, c.value);
  return jar.size;
}
const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
function keepCookies(res) {
  for (const sc of res.headers.getSetCookie ? res.headers.getSetCookie() : []) {
    const [pair] = sc.split(';');
    const i = pair.indexOf('=');
    if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
}

async function request(service, resource, { method = 'GET', headers = {}, body } = {}) {
  const { origin, client } = config();
  // Abfrage unverändert lassen (OData-Filter wie in der App kodiert), nur den Mandanten anhängen
  const url = origin + service + resource + (resource.includes('?') ? '&' : '?') + 'sap-client=' + client;
  if (new URL(url).origin !== origin) throw Error('Ungültiger SAP-Ursprung.');
  const res = await fetch(url, {
    method, body, redirect: 'manual', signal: AbortSignal.timeout(120000),
    headers: { Accept: 'application/json', 'sap-client': client, ...headers, Cookie: cookieHeader() },
  });
  keepCookies(res);
  if (res.status >= 300 && res.status < 400 || res.status === 401) throw new SessionError();
  if (res.status === 403 && !headers['X-CSRF-Token']) throw new ServiceError('SAP-Service', 403);
  return res;
}

// Sitzung prüfen: Dienst-Dokument des OData-Dienstes. Ein fehlender Dienst ist kein Anmeldeproblem.
async function check() {
  await loadCookies();
  try {
    const r = await request(config().timesheetService, '');
    if (r.status === 404) throw new ServiceError('Zeiterfassungs-Service', 404);
    return r.status === 200 ? 'ok' : 'expired';
  } catch (e) { if (e instanceof SessionError) return 'expired'; throw e; }
}

async function state() {
  if ((await pages()).some(t => LOGIN_PAGE.test(t.url))) return 'login';
  return check();
}

// Für die anderen Skripte: Edge sicherstellen, Sitzung prüfen, einmal still erneuern
async function connect() {
  await ensureEdge();
  if (await check() === 'ok') return true;
  if (await state() === 'login') throw new SessionError();
  await openLaunchpad();
  for (let i = 0; i < 20; i++) {
    await sleep(1500);
    const s = await state();
    if (s === 'ok') return true;
    if (s === 'login') break;
  }
  throw new SessionError();
}

// Nur lesende Sitzung für die Ermittlung (tools/sap-discover.js), noch ohne vollständige Konfiguration:
// Cookies des Launchpad-Hosts aus dem YATS-Edge, GET auf Pfade dieses Ursprungs, Mandant angehängt.
async function session({ origin, client }, port = edgePort()) {
  let tabs, cookies;
  try {
    tabs = (await devtools('/json/list', {}, port)).filter(t => t.type === 'page').map(t => t.url);
    ({ cookies } = await cdp('Storage.getCookies', {}, port));
  } catch (e) {
    if (e.foreign) throw e;
    throw Object.assign(Error(`YATS-Edge nicht erreichbar (DevTools-Port ${port}). YATS mit start.cmd öffnen und erneut versuchen.`),
      { status: 503 });
  }
  const own = new Map(forHost(cookies, new URL(origin).hostname).map(c => [c.name, c.value]));
  async function get(pathname, accept = 'application/json') {
    const url = new URL(pathname, origin);
    if (url.origin !== origin || !pathname.startsWith('/')) throw Error('Ungültiger SAP-Pfad.');
    if (!url.searchParams.has('sap-client')) url.searchParams.set('sap-client', client);
    const res = await fetch(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(30000),
      headers: { Accept: accept, Cookie: [...own].map(([k, v]) => `${k}=${v}`).join('; ') } });
    return { status: res.status, text: res.status === 200 ? await res.text() : '' };
  }
  return { get, tabs, cookies: host => forHost(cookies, host) };
}

// GET als JSON (OData V2: .d)
async function get(resource, service = config().timesheetService) {
  const res = await request(service, resource + (resource.includes('$format') ? '' : (resource.includes('?') ? '&' : '?') + '$format=json'));
  if (!res.ok) throw new Error(`SAP antwortet ${res.status} für ${resource.split('?')[0].slice(0, 80)}: ${(await res.text()).slice(0, 300)}`);
  const { d } = await res.json();
  if (!d || d.__next) throw Error('Unvollständige SAP-Antwort.');
  return d;
}

// $batch-Antwort zerlegen: jede eingebettete HTTP-Antwort mit Status, JSON (.d) und Rohtext
function parseBatch(text) {
  const parts = text.split(/^HTTP\/1\.[01] /m).slice(1).map(part => {
    const status = Number(part.slice(0, 3));
    const raw = part.split(/\r?\n--/)[0].split(/\r?\n\r?\n/).slice(1).join('\n\n').trim();
    if (!Number.isInteger(status) || status < 200) throw Error('Ungültige SAP-Antwort.');
    let json = null;
    try { json = raw ? JSON.parse(raw) : null; } catch { /* kein JSON */ }
    return { status, data: status < 300 && json ? json.d || json : null, raw };
  });
  if (!parts.length) throw Error('Keine SAP-Bestätigung.');
  return parts;
}

// CSRF-Token holen
async function csrf() {
  const res = await request(config().timesheetService, '', { headers: { 'X-CSRF-Token': 'Fetch' } });
  const t = res.headers.get('x-csrf-token');
  if (!t || t === 'Required') throw new SessionError('Kein CSRF-Token');
  return t;
}

// $batch mit einem Changeset aus POSTs (OData V2). ops: [{ path, body }] → [{ status, data, raw }]
async function batch(ops) {
  const { client, timesheetService } = config();
  const token = await csrf();
  const b = 'batch_' + randomUUID(), cs = 'changeset_' + randomUUID();
  let s = `--${b}\r\nContent-Type: multipart/mixed; boundary=${cs}\r\n\r\n`;
  for (const op of ops) {
    const json = JSON.stringify(op.body);
    s += `--${cs}\r\nContent-Type: application/http\r\nContent-Transfer-Encoding: binary\r\n\r\n`
      + `POST ${op.path}?sap-client=${client} HTTP/1.1\r\nsap-contextid-accept: header\r\nAccept: application/json\r\n`
      + `Content-Type: application/json\r\nContent-Length: ${Buffer.byteLength(json)}\r\n\r\n${json}\r\n`;
  }
  s += `--${cs}--\r\n--${b}--\r\n`;
  const res = await request(timesheetService, '$batch', {
    method: 'POST', body: s,
    headers: { 'Content-Type': `multipart/mixed; boundary=${b}`, 'X-CSRF-Token': token, Accept: 'multipart/mixed',
      DataServiceVersion: '2.0', MaxDataServiceVersion: '2.0' },
  });
  const text = await res.text();
  if (res.status !== 202 && res.status !== 200) throw new Error(`$batch ${res.status}: ${text.slice(0, 500)}`);
  return parseBatch(text);
}

// Das eigene Edge-Fenster (Profil yats\sap-edge) ganz schließen – nur wenn es läuft
async function closeEdge() {
  if (!await running()) return false;
  await cdp('Browser.close').catch(() => null); // Edge beendet sich, die Antwort kommt evtl. nicht mehr
  return true;
}

module.exports = { PROFILE, defaultPort, NO_PORT, profileRunning, forgetTabs, fromLaunchpad, findLaunchpad, config, connect, get, batch, parseBatch, request, running, edgeArgs, closeEdge, forHost, SessionError,
  ServiceError, LOGIN, KINDS, session, edgePort, ensureEdge, devtools, send, cdp, pages, debugPort, fromSuccessFactors, findSuccessFactors, openTab,
  showTab, loginState, showLaunchpad, version, FOREIGN };

if (require.main === module) {
  (async () => {
    const i = process.argv.indexOf('--wait');
    const wait = i > 0 ? Number(process.argv[i + 1]) : 0;
    const v = await ensureEdge();
    let s = await state();
    if (s === 'expired') { await openLaunchpad(); await sleep(4000); s = await state(); }
    const until = Date.now() + wait * 1000;
    while (s !== 'ok' && Date.now() < until) { await sleep(3000); s = await state(); }
    console.log(JSON.stringify({ state: s, edgeStarted: !!v.started, profile: PROFILE,
      hint: s === 'ok' ? undefined : 'Im Edge-Fenster (eigenes Profil) am Launchpad anmelden' }));
  })().catch(e => { console.error(e.message); process.exit(1); });
}
