'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { setupState, initialize, chooseFolder, targetDir } = require('./tools/init-data');
const { create: createShortcuts, HINT } = require('./tools/shortcut');
const { randomUUID } = require('node:crypto');
let setup = setupState();
let data, api;
function openData() {
  data = require('./lib/data');
  data.revision();
  api = require('./lib/api');
  setup = null;
}
const port = Number(process.env.PORT || 4711);
const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
const publicDir = path.join(__dirname, 'public');
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.ico': 'image/x-icon' };
let busy = false;
let pendingImport;
// Startscreen statt App: vor der Einrichtung und solange SAP eingerichtet, aber noch nicht initialisiert ist
function pendingInit() {
  try { return !setup && data.sapEnabled && api.status().needsInitialization; } catch { return false; }
}
const startScreen = () => setup ? 'setup' : pendingInit() ? 'init' : null;

// Fehlende SAP-Werte (und SuccessFactors) aus dem angemeldeten Launchpad im YATS-Edge ermitteln und prüfen –
// nur lesende GETs. Ergebnis { sap, sf } oder { choices } bei mehrdeutigen Treffern.
async function discoverSap(current, select) {
  const { resolve } = require('./tools/sap-discover');
  try {
    const session = await require('./tools/sap-edge').session(current);
    return await resolve(session, current, select && typeof select === 'object' ? select : {});
  } catch (err) {
    if (err.status) throw err;
    throw Object.assign(Error(err.name === 'TimeoutError' ? 'SAP antwortet nicht (Zeitüberschreitung).'
      : 'SAP nicht erreichbar. Netzwerk bzw. VPN prüfen.'), { status: 502 });
  }
}
const choicesResponse = choices => ({ error: 'Mehrere passende SAP-Einträge gefunden. Bitte auswählen.', choices });

// Anmeldung bei Bedarf: Sitzung prüfen (nur GET) bzw. Anmeldeseite im YATS-Edge zeigen – für SAP (Launchpad) oder
// SuccessFactors. Cookies bleiben im Speicher dieses Prozesses; die App erfährt nur 'ok' oder 'login'.
async function login(kind, show) {
  const target = kind === 'sap' ? data.sapEnabled && require('./tools/sap-edge')
    : kind === 'sf' ? data.sfEnabled && require('./tools/sf-rollstunden') : null;
  if (!target) throw Object.assign(Error(kind === 'sf' ? 'SuccessFactors ist nicht eingerichtet.' : 'SAP ist nicht eingerichtet.'), { status: 400 });
  try { return show ? await (kind === 'sap' ? target.showLaunchpad() : target.showLogin()) : { state: await target.loginState() }; }
  catch (err) {
    if (err.status) throw err;
    const name = kind === 'sap' ? 'SAP' : 'SuccessFactors';
    throw Object.assign(Error(err.name === 'TimeoutError' ? `${name} antwortet nicht (Zeitüberschreitung).`
      : err instanceof TypeError ? `${name} nicht erreichbar. Netzwerk bzw. VPN prüfen.` : err.message), { status: 502 });
  }
}

// Verknüpfungen sind Komfort: ein Fehler ist nur ein Hinweis, die Einrichtung bleibt gültig
async function shortcutResult(choice) {
  const result = { shortcuts: [], hint: HINT };
  try { result.shortcuts = await createShortcuts({ startMenu: choice.startMenu === true, desktop: choice.desktop === true }); }
  catch { result.warning = 'Verknüpfung nicht angelegt. Später install-shortcut.ps1 ausführen.'; }
  return result;
}

async function importStep({ from, token, cancel, startMenu, desktop }) {
  let run = pendingImport;
  if (token === undefined) {
    if (run) throw Error('Initialisierung läuft bereits. Bitte kurz warten.');
    run = { revision: data.revision(), steps: require('./tools/sap').initializeRange(from), shortcuts: { startMenu, desktop } };
  } else if (!run || run.token !== token) {
    throw Error('Initialisierung abgelaufen. Zeitraum erneut einlesen.');
  }
  clearTimeout(run.timer);
  pendingImport = null;
  if (cancel) return { cancelled: true };
  data.assertCurrent(run.revision);
  try {
    const { value, done } = await run.steps.next();
    if (done) return { ...value, done: true, shortcuts: run.shortcuts };
    run.token = randomUUID();
    run.timer = setTimeout(() => { pendingImport = null; }, 60000);
    pendingImport = run;
    return { ...value, token: run.token };
  } catch (err) {
    if (err.status || err.code) throw err;
    throw Object.assign(Error('SAP-Daten fehlen oder sind unvollständig. Sitzung und Monat prüfen.'), { status: 502 });
  }
}

// Neu aufgetauchte Kunden bekommen ihre Farbe beim Lesen; gemerkt wird sie, sobald niemand sonst schreibt.
// Gelingt das nicht (Sperre, nur Lesen), zeigt die Oberfläche dieselbe Farbe und YATS merkt sie beim nächsten Laden.
async function persistColors() {
  const colors = require('./lib/colors');
  if (busy || data.status().readOnly || !colors.pending()) return;
  busy = true;
  try { await data.change(data.revision(), colors.persist); }
  catch (err) { console.error('Kundenfarben nicht gespeichert:', err.status || err.code); }
  finally { busy = false; }
}

function log() {
  return fs.existsSync(data.file('sap-log.json')) ? JSON.parse(data.read('sap-log.json')) : [];
}

async function modify(route, body) {
  if (route === 'POST /api/sap-log') {
    const runs = log();
    const index = runs.findIndex(r => r.id === body.id);
    if (index === -1) runs.push({ ...body, id: (runs.at(-1)?.id || 0) + 1 });
    else runs[index] = body;
    data.write('sap-log.json', JSON.stringify(runs));
    return { id: runs[index === -1 ? runs.length - 1 : index].id };
  }
  if (route === 'POST /api/sap/sync' || route === 'POST /api/sap/transfer') {
    if (!data.sapEnabled) throw Error('SAP ist nicht eingerichtet.');
    const sap = require('./tools/sap');
    try {
      const range = route.endsWith('/sync') ? sap.syncRequestRange(body.from, body.to) : null;
      await sap.connect();
      return await (range ? sap.sync(...range) : sap.transfer(body.submit === true));
    } catch (err) {
      console.error(new Date().toLocaleTimeString('de-DE'), route, err.status || 502);
      if (err.status || typeof err.code === 'string') throw err;
      throw Object.assign(Error(err.name === 'TimeoutError' ? 'SAP antwortet nicht (Zeitüberschreitung).' : err.message),
        { status: 502 });
    }
  }
  // genehmigte Rollstunden aus SuccessFactors lesen (nur GET dort) und rollstunden.csv abgleichen
  if (route === 'POST /api/sf/rollstunden') {
    if (!data.sfEnabled) throw Error('SuccessFactors ist nicht eingerichtet.');
    const sf = require('./tools/sf-rollstunden');
    try { return sf.apply(await sf.fetchRollstunden()); }
    catch (err) {
      console.error(new Date().toLocaleTimeString('de-DE'), route, err.status || 502);
      if (err.status || typeof err.code === 'string') throw err;
      throw Object.assign(Error(err.name === 'TimeoutError' ? 'SuccessFactors antwortet nicht (Zeitüberschreitung).' : err.message),
        { status: 502 });
    }
  }
  return api.update(route, body);
}

const server = http.createServer(async (req, res) => {
  function send(code, body, type = 'application/json; charset=utf-8') {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'none'" });
    res.end(Buffer.isBuffer(body) ? body : JSON.stringify(body));
  }
  try {
    if (!hosts.has(req.headers.host) || (req.headers.origin && req.headers.origin !== `http://${req.headers.host}`))
      return send(403, { error: 'Nur lokal in YATS.' });
    const url = new URL(req.url, `http://${req.headers.host}`);
    const route = `${req.method} ${url.pathname}`;
    if (route === 'GET /api/health') return send(200, { app: 'YATS', pid: process.pid, setup: !!setup });
    if (route === 'GET /api/setup') {
      if (!startScreen()) return send(404, { error: 'Bereits eingerichtet.' });
      // nach der Einrichtung sind Ordner und Launchpad-Adresse fest; offen ist nur noch die Initialisierung
      // CBS-Vorgabe (setup-defaults.json) zum Vorbelegen; andere Firmen überschreiben oder leeren die Felder
      const { launchpad: defaultLaunchpad, successFactors: defaultSf } = require('./setup-defaults.json');
      const defaults = { launchpad: defaultLaunchpad, successFactors: defaultSf };
      return send(200, setup ? { ...setup, configured: false, launchpad: '', defaults }
        : { dir: data.dir, fixed: true, configured: true, launchpad: require('./tools/sap-edge').config().launchpad, sfConfigured: data.sfEnabled, defaults });
    }
    // Vorbelegung: offener Launchpad-Tab im YATS-Edge, sonst null
    if (route === 'GET /api/setup/launchpad')
      return send(startScreen() ? 200 : 404, { launchpad: setup ? await require('./tools/sap-edge').findLaunchpad() : null });
    // Vorbelegung: offener SuccessFactors-Tab mit company=… im YATS-Edge, sonst null
    if (route === 'GET /api/setup/successfactors')
      return send(startScreen() ? 200 : 404, { address: startScreen() && !data?.sfEnabled ? await require('./tools/sap-edge').findSuccessFactors() : null });
    if (setup && !['GET /', 'GET /setup.js', 'GET /style.css', 'POST /api/setup', 'POST /api/setup/folder', 'POST /api/setup/open'].includes(route))
      return send(404, { error: 'Zuerst YATS einrichten.' });
    if (req.method === 'GET') {
      if (url.pathname === '/api/session') {
        // nicht während eines Laufs: die Prüfung lädt die Sitzung neu, die der Lauf gerade benutzt
        if (busy) return send(409, { error: 'Änderung läuft. Bitte kurz warten.' });
        return send(200, await login(url.searchParams.get('kind')));
      }
      if (url.pathname.startsWith('/api/')) {
        if (['/api/config/ui', '/api/entries'].includes(url.pathname)) await persistColors();
        const revision = data.revision();
        const result = url.pathname === '/api/sap-log' ? log() : api.get(url);
        if (data.revision() !== revision) return send(409, { error: 'Daten geändert. Neu laden.' });
        res.setHeader('ETag', `"${revision}"`);
        return send(200, result);
      }
      const name = url.pathname === '/' ? (startScreen() ? 'setup.html' : 'index.html') : url.pathname.slice(1);
      const type = types[path.extname(name)];
      const file = path.join(publicDir, name);
      if (!/^[\w-]+\.\w+$/.test(name) || !type || !fs.existsSync(file) || !fs.lstatSync(file).isFile())
        return send(404, { error: 'Nicht gefunden.' });
      return send(200, fs.readFileSync(file), type + (name.endsWith('.ico') ? '' : '; charset=utf-8'));
    }
    if (busy) return send(409, { error: 'Änderung läuft. Bitte neu laden.' });
    if (route === 'POST /api/shutdown' && req.headers['x-yats'] === 'shutdown') {
      server.close();
      send(200, { ok: true });
      // wie zuvor: das eigene SAP-Edge (mit dem Launchpad) mit schließen
      if (data.sapEnabled || data.sfEnabled) setTimeout(() => require('./tools/sap-edge').closeEdge().catch(() => null), 300);
      return;
    }
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(415, { error: 'JSON erwartet.' });
    let text = '';
    req.setEncoding('utf8');
    for await (const part of req) {
      text += part;
      if (text.length > 5e6) return send(413, { error: 'Eingabe zu groß.' });
    }
    const fromSetup = req.headers.origin === `http://${req.headers.host}` && req.headers['x-yats'] === 'setup';
    // Startscreen: Launchpad bzw. SuccessFactors zum Anmelden als neuen Tab im YATS-Edge öffnen (nur geprüfte https-Adressen)
    if (route === 'POST /api/setup/open') {
      if (!fromSetup) return send(403, { error: 'Nur lokal in YATS.' });
      if (!startScreen()) return send(409, { error: 'Bereits eingerichtet.' });
      const { kind, address } = JSON.parse(text);
      await require('./tools/sap-edge').openTab(kind, address);
      return send(200, { ok: true });
    }
    // Erstinitialisierung nur vom Startscreen und nur einmal: danach gilt nur noch der SAP-Sync
    if (route === 'POST /api/sap/initialize') {
      if (!fromSetup) return send(403, { error: 'Nur lokal in YATS.' });
      if (busy) return send(409, { error: 'Änderung läuft. Bitte kurz warten.' });
      if (startScreen() !== 'init') return send(409, { error: setup ? 'Zuerst YATS einrichten.' : 'SAP ist bereits initialisiert.' });
      busy = true;
      try {
        const { result, revision } = await data.change(data.revision(), () => importStep(JSON.parse(text)));
        res.setHeader('ETag', `"${revision}"`);
        if (result.done) Object.assign(result, await shortcutResult(result.shortcuts));
        return send(200, result);
      } finally { busy = false; }
    }
    // Startscreen nach der Einrichtung: fehlende oder fiktive SAP-Werte ermitteln, prüfen und nachschreiben,
    // vollständige nur prüfen – vor jeder Initialisierung
    if (route === 'POST /api/setup/sap') {
      if (!fromSetup) return send(403, { error: 'Nur lokal in YATS.' });
      if (startScreen() !== 'init') return send(409, { error: setup ? 'Zuerst YATS einrichten.' : 'SAP ist bereits initialisiert.' });
      busy = true;
      try {
        const body = JSON.parse(text);
        const sf = body.successFactors ? require('./tools/sap-edge').fromSuccessFactors(body.successFactors) : undefined;
        const found = await discoverSap(data.settings.sap, body.select);
        if (found.choices) return send(409, choicesResponse(found.choices));
        const next = require('./tools/sap-discover').apply(data.settings, { ...found, sf });
        if (JSON.stringify(next) !== JSON.stringify(data.settings)) {
          const { revision } = await data.change(data.revision(), () => data.updateSettings(next));
          res.setHeader('ETag', `"${revision}"`);
        }
        return send(200, { ok: true, successFactors: data.sfEnabled });
      } finally { busy = false; }
    }
    if (setup) {
      if (!fromSetup) return send(403, { error: 'Nur lokal in YATS.' });
      if (busy) return send(409, { error: 'Bereits eingerichtet.' });
      if (route === 'POST /api/setup/folder') {
        busy = true;
        try { return send(200, { dir: await chooseFolder() }); }
        catch { return send(503, { error: 'Ordnerdialog nicht verfügbar. Bitte Pfad eingeben.' }); }
        finally { busy = false; }
      }
      let body, sap, sf;
      try {
        body = JSON.parse(text);
        // SAP-Systemwerte aus einer gültigen Launchpad-Adresse, alles Übrige aus dem Launchpad ermittelt und geprüft;
        // ohne Adresse wird YATS ohne SAP eingerichtet. SuccessFactors nur mit gültiger Anmeldeadresse (company=…).
        // Ein vorhandener YATS-Ordner behält seine config.json.
        const dir = targetDir(setup.fixed ? setup.dir : body.dir);
        if (!fs.existsSync(dir) || !fs.readdirSync(dir).length) {
          if (body.launchpad) sap = { system: require('./tools/sap-edge').fromLaunchpad(body.launchpad) };
          if (body.successFactors) sf = require('./tools/sap-edge').fromSuccessFactors(body.successFactors);
        }
      } catch (err) {
        return send(400, { error: err.code || err instanceof SyntaxError || err instanceof TypeError
          ? 'Ordner, Zugriffsrechte und Konfiguration prüfen.' : err.message });
      }
      if (sap) {
        busy = true;
        try {
          const found = await discoverSap(sap.system, body.select);
          if (found.choices) return send(409, choicesResponse(found.choices));
          Object.assign(sap, found);
        } finally { busy = false; }
      }
      try {
        initialize({ dir: setup.fixed ? setup.dir : body.dir, link: !setup.fixed, sap: sap || sf ? { ...sap, sf } : undefined });
      } catch (err) {
        return send(400, { error: err.code || err instanceof SyntaxError || err instanceof TypeError
          ? 'Ordner, Zugriffsrechte und Konfiguration prüfen.' : err.message });
      }
      openData();
      // mit SAP folgt direkt die Initialisierung; die Verknüpfungen entstehen danach
      if (pendingInit()) return send(200, { ok: true, initialize: true });
      return send(200, { ok: true, ...await shortcutResult(body) });
    }
    if (route.startsWith('POST /api/setup')) return send(409, { error: 'Bereits eingerichtet.' });
    // Anmeldeseite (Launchpad bzw. SuccessFactors) im YATS-Edge zeigen; ändert keine Daten, daher ohne Revision
    if (route === 'POST /api/session/open') return send(200, await login(JSON.parse(text).kind, true));
    const expected = req.headers['if-match']?.match(/^"([a-f0-9]{64})"$/)?.[1];
    if (!expected) return send(409, { error: 'Revision fehlt. Neu laden.' });
    if (busy) return send(409, { error: 'Änderung läuft. Neu laden.' });
    busy = true;
    try {
      const { result, revision } = await data.change(expected, () => modify(route, JSON.parse(text)));
      res.setHeader('ETag', `"${revision}"`);
      return send(200, result);
    } finally { busy = false; }
  } catch (err) {
    const message = err.code ? 'Datei fehlt oder ist gesperrt. OneDrive und Excel prüfen.' : err.message;
    return send(err.status || (err.code ? 503 : 400), { error: message });
  }
});
if (!setup) openData();
server.listen(port, '127.0.0.1', () => console.log(`YATS läuft auf http://localhost:${port}`));
