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

async function importStep({ dir, from, token, cancel }) {
  let run = pendingImport;
  if (token === undefined) {
    if (run) throw Error('Initialisierung läuft bereits. Bitte kurz warten.');
    dir = targetDir(dir);
    if (dir !== data.dir) {
      if (data.fixedDir) throw Error('YATS_DATA_DIR gibt den Ordner vor.');
      if (!api.status().needsInitialization)
        throw Error('Ordnerwechsel nur vor der ersten Buchung oder dem ersten Projekt möglich.');
      if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw Error('Einen leeren Datenordner wählen.');
    }
    run = { revision: data.revision(), steps: require('./tools/sap').initializeRange(from, dir) };
  } else if (!run || run.token !== token) {
    throw Error('Initialisierung abgelaufen. Zeitraum erneut einlesen.');
  }
  clearTimeout(run.timer);
  pendingImport = null;
  if (cancel) return { cancelled: true };
  data.assertCurrent(run.revision);
  try {
    const { value, done } = await run.steps.next();
    if (done) return { ...value, dir: data.dir };
    run.token = randomUUID();
    run.timer = setTimeout(() => { pendingImport = null; }, 60000);
    pendingImport = run;
    return { ...value, token: run.token };
  } catch (err) {
    if (err.status || err.code) throw err;
    throw Object.assign(Error('SAP-Daten fehlen oder sind unvollständig. Sitzung und Monat prüfen.'), { status: 502 });
  }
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
  if (route === 'POST /api/sap/initialize') {
    // Systemwerte erst hier: die Launchpad-Adresse aktiviert SAP in der config.json des Datenordners
    if (body.token === undefined && !data.sapEnabled && body.launchpad)
      data.saveSap(require('./tools/sap-edge').fromLaunchpad(body.launchpad));
    if (!data.sapEnabled) throw Error('SAP-Launchpad-Adresse angeben.');
    return importStep(body);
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
    if (setup && route === 'GET /api/setup') return send(200, setup);
    if (setup && !['GET /', 'GET /setup.js', 'GET /style.css', 'POST /api/setup', 'POST /api/setup/folder'].includes(route))
      return send(404, { error: 'Zuerst YATS einrichten.' });
    if (req.method === 'GET') {
      // Vorbelegung für „SAP initialisieren …“: Launchpad-Tab im YATS-Edge, sonst null
      if (route === 'GET /api/sap/launchpad')
        return send(200, { launchpad: data.sapEnabled ? null : await require('./tools/sap-edge').findLaunchpad() });
      if (url.pathname.startsWith('/api/')) {
        const revision = data.revision();
        const result = url.pathname === '/api/sap-log' ? log() : api.get(url);
        if (data.revision() !== revision) return send(409, { error: 'Daten geändert. Neu laden.' });
        res.setHeader('ETag', `"${revision}"`);
        return send(200, result);
      }
      const name = url.pathname === '/' ? (setup ? 'setup.html' : 'index.html') : url.pathname.slice(1);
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
    if (setup) {
      if (req.headers.origin !== `http://${req.headers.host}` || req.headers['x-yats'] !== 'setup')
        return send(403, { error: 'Nur lokal in YATS.' });
      if (busy) return send(409, { error: 'Bereits eingerichtet.' });
      if (route === 'POST /api/setup/folder') {
        busy = true;
        try { return send(200, { dir: await chooseFolder() }); }
        catch { return send(503, { error: 'Ordnerdialog nicht verfügbar. Bitte Pfad eingeben.' }); }
        finally { busy = false; }
      }
      let shortcuts;
      try {
        const { dir, startMenu, desktop } = JSON.parse(text);
        shortcuts = { startMenu: startMenu === true, desktop: desktop === true };
        // config.json aus config.example.json, SAP aus; die Systemwerte erfasst erst „SAP initialisieren …“
        initialize({ dir: setup.fixed ? setup.dir : dir, link: !setup.fixed });
      } catch (err) {
        return send(400, { error: err.code || err instanceof SyntaxError || err instanceof TypeError
          ? 'Ordner, Zugriffsrechte und Konfiguration prüfen.' : err.message });
      }
      openData();
      // Verknüpfungen sind Komfort: ein Fehler ist nur ein Hinweis, die Einrichtung bleibt gültig
      const result = { ok: true, shortcuts: [], hint: HINT };
      try { result.shortcuts = await createShortcuts(shortcuts); }
      catch { result.warning = 'Verknüpfung nicht angelegt. Später install-shortcut.ps1 ausführen.'; }
      return send(200, result);
    }
    if (route.startsWith('POST /api/setup')) return send(409, { error: 'Bereits eingerichtet.' });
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
