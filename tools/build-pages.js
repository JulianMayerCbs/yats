'use strict';
// Statische Demo: nur freigegebene Module und erfundene Beispieldaten; keine lokale Konfiguration.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const tables = {};
for (const name of ['buchungen', 'projekte', 'kalender', 'rollstunden', 'budget']) {
  tables[name + '.csv'] = read('examples', 'data', name + '.csv');
}
const { brands, travelKeywords, adminProject } = JSON.parse(read('config.example.json'));
const modules = ['csv', 'forecast', 'store', 'calendar', 'analysis', 'budget', 'api']
  .map(name => `  './${name}': (module, require) => {\n${read('lib', name + '.js')}\n}`).join(',\n');
const runtime = `(() => {
  const tables = ${JSON.stringify(tables)};
  let version = Date.now();
  const modules = {${modules}};
  const cache = { './data': {
    settings: ${JSON.stringify({ brands, travelKeywords, adminProject })}, sapEnabled: false, sfEnabled: false,
    read: name => tables[name], write(name, text) { tables[name] = text; version++; },
    updated: () => new Date(version).toISOString(), status: () => ({ demo: true, warning: 'Demo · erfundene Daten im Arbeitsspeicher' }),
  }};
  function require(name) {
    if (!cache[name]) {
      const module = { exports: {} };
      modules[name](module, require);
      cache[name] = module.exports;
    }
    return cache[name];
  }
  const api = require('./api');
  window.fetch = async (path, options = {}) => {
    const url = new URL(path, location.href);
    const method = options.method || 'GET';
    try {
      if (method === 'GET' && url.pathname === '/api/sap-log') {
        const entry = { date: '2026-12-15', hours: 2.25, label: 'Himmelsfarben', text: 'Wolken sortieren' };
        return Response.json([{
          id: 'demo', started: Date.UTC(2026, 11, 15, 12), message: 'Demo · keine Verbindung zu SAP',
          delta: [entry], response: Date.UTC(2026, 11, 15, 12, 0, 1), results: [{ ...entry, ok: true }],
        }]);
      }
      if (method !== 'GET' && options.headers?.['If-Match'] !== String(version)) throw Error('Neu laden.');
      const body = method === 'GET' ? api.get(url) : api.update(method + ' ' + url.pathname, JSON.parse(options.body));
      return Response.json(body, { headers: { ETag: String(version) } });
    } catch (e) { return Response.json({ error: e.message }, { status: 400 }); }
  };
  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['sapInit', 'sapSync', 'sfSync', 'powerOff']) {
      const button = document.getElementById(id);
      if (button) button.hidden = true;
    }
  });
})();`;
const out = path.join(root, 'dist');
fs.mkdirSync(out, { recursive: true });
if (!fs.lstatSync(out).isDirectory()) throw Error('Ungültiger Ausgabeordner.');
fs.copyFileSync(path.join(root, 'public', 'favicon.ico'), path.join(out, 'favicon.ico'));
for (const name of ['index.html', 'app.js', 'style.css', 'brands.js', 'back.js', 'sap-log.js',
  'verlauf.html', 'verlauf.js', 'analytics.html', 'analytics.js', 'analytics.css', 'budget.html', 'budget.js', 'budget.css',
  'auswertung.html', 'auswertung.js', 'auswertung.css']) {
  let text = read('public', name);
  if (name === 'back.js') text = text.replace("location.href = '/'", "location.href = './'");
  if (name === 'index.html') text = text.replaceAll('SAP-Sync-Verlauf', 'SAP-Sync-Verlauf (Demo)');
  if (name === 'verlauf.html') text = text.replace('Nur in diesem Browserprofil', 'Demo · erfundene Daten, kein SAP-Sync');
  if (name.endsWith('.html')) text = text.replace('<head>', `<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
  <link rel="icon" href="favicon.ico">
  <script src="runtime.js"></script>`).replace('<header class="bar">', `<header class="bar">
    <img src="favicon.ico" alt="YATS" width="28" height="28">`);
  fs.writeFileSync(path.join(out, name), text);
}
fs.writeFileSync(path.join(out, 'runtime.js'), runtime);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
