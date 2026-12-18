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

class SessionError extends Error {
  constructor(message) { super(message); this.name = 'SessionError'; this.status = 401; }
}

// Konfiguration prüfen – nur ein HTTPS-Ursprung, dreistelliger Mandant, relative Dienstpfade, lokaler Port
function config(sap = require('../lib/data').settings.sap) {
  const service = s => typeof s === 'string' && /^\/[\w/-]+\/$/.test(s);
  let origin;
  try { origin = new URL(sap.origin); } catch { origin = null; }
  if (!sap || !origin || origin.protocol !== 'https:' || origin.origin !== sap.origin || !/^\d{3}$/.test(sap.client || '') ||
      !/^[A-Z]{2}$/i.test(sap.language || '') || !service(sap.timesheetService) || !service(sap.employeeService) ||
      !sap.entityType || !sap.partTimeRole || !sap.kinds || !/^[\w.-]+$/.test(sap.appHash || '') ||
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

// Vorbelegung: offener Tab im YATS-Edge, der nach SAP Fiori Launchpad aussieht. Ohne Edge oder Treffer: null.
const FLP = /\/sap\/bc\/ui2\/flp\b|\/FioriLaunchpad\.html\b|\/sap\/bc\/ui5_ui5\/ui2\/ushell\//i;
async function findLaunchpad(port = (() => { try { return debugPort(); } catch { return defaultPort(); } })()) {
  let tabs;
  try { tabs = await devtools('/json/list', {}, port); } catch { return null; }
  for (const tab of Array.isArray(tabs) ? tabs : []) {
    if (tab.type !== 'page' || typeof tab.url !== 'string') continue;
    try { if (FLP.test(new URL(tab.url).pathname)) { fromLaunchpad(tab.url); return tab.url; } } catch { /* kein Launchpad */ }
  }
  return null;
}

async function devtools(pathname, options = {}, port = debugPort()) {
  const r = await fetch(`http://127.0.0.1:${port}${pathname}`, { ...options, signal: AbortSignal.timeout(2000) });
  return r.json();
}

// Läuft das eigene Edge mit DevTools-Port?
async function running(port = debugPort()) {
  try { await devtools('/json/version', {}, port); return true; } catch { return false; }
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

const NO_PORT = port => `Das YATS-Edge-Fenster läuft ohne DevTools-Port ${port}. Bitte alle YATS-Edge-Fenster schließen, ` +
  'YATS mit start.cmd erneut öffnen und es noch einmal versuchen.';

// Edge mit eigenem Profil starten (falls nicht schon offen). Das Fenster bleibt nach dem Skript offen.
async function ensureEdge(urls = [config().launchpad]) {
  try { return await devtools('/json/version'); } catch { /* läuft nicht */ }
  // Ein zweiter Start mit demselben Profil würde nur an das laufende Edge weitergeleitet; der Port käme nie.
  if (module.exports.profileRunning()) throw new Error(NO_PORT(debugPort()));
  const exe = EDGE();
  if (!exe) throw new Error('msedge.exe nicht gefunden');
  fs.mkdirSync(PROFILE, { recursive: true });
  // gespeicherte Tabs der letzten Sitzung verwerfen (sonst stellt Edge sie wieder her)
  fs.rmSync(path.join(PROFILE, 'Default', 'Sessions'), { recursive: true, force: true });
  spawn(exe, edgeArgs(urls), { detached: true, stdio: 'ignore' }).unref();
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try { const v = await devtools('/json/version'); v.started = true; return v; } catch { /* noch nicht */ }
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
async function cdp(method, params) {
  return send((await devtools('/json/version')).webSocketDebuggerUrl, method, params);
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
  if (res.status >= 300 && res.status < 400 || res.status === 401 || res.status === 403 && !headers['X-CSRF-Token'])
    throw new SessionError(`SAP-Sitzung abgelaufen (${res.status}) – im Edge-Fenster am Launchpad anmelden.`);
  return res;
}

// Sitzung prüfen: Dienst-Dokument des OData-Dienstes
async function check() {
  await loadCookies();
  try {
    const r = await request(config().timesheetService, '');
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
  const LOGIN = 'Keine SAP-Sitzung – bitte im Edge-Fenster (Tab mit dem Launchpad bzw. der Microsoft-Anmeldung) anmelden und dann erneut versuchen.';
  if (await check() === 'ok') return true;
  if (await state() === 'login') throw new SessionError(LOGIN);
  await openLaunchpad();
  for (let i = 0; i < 20; i++) {
    await sleep(1500);
    const s = await state();
    if (s === 'ok') return true;
    if (s === 'login') break;
  }
  throw new SessionError(LOGIN);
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

module.exports = { PROFILE, defaultPort, NO_PORT, profileRunning, fromLaunchpad, findLaunchpad, config, connect, get, batch, parseBatch, request, running, edgeArgs, closeEdge, forHost, SessionError,
  ensureEdge, devtools, send, cdp, pages, debugPort };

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
