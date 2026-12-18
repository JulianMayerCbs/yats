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
    settings: ${JSON.stringify({ brands, travelKeywords, adminProject })}, sapEnabled: false,
    read: name => tables[name], write(name, text) { tables[name] = text; version++; },
    updated: () => new Date(version).toISOString(), status: () => ({ warning: 'Demo · erfundene Daten im Arbeitsspeicher' }),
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
      if (method !== 'GET' && options.headers?.['If-Match'] !== String(version)) throw Error('Neu laden.');
      const body = method === 'GET' ? api.get(url) : api.update(method + ' ' + url.pathname, JSON.parse(options.body));
      return Response.json(body, { headers: { ETag: String(version) } });
    } catch (e) { return Response.json({ error: e.message }, { status: 400 }); }
  };
  document.addEventListener('DOMContentLoaded', () => {
    for (const id of ['sapSync', 'sapHistory', 'powerOff']) {
      const button = document.getElementById(id);
      if (button) button.hidden = true;
    }
  });
})();`;
const out = path.join(root, 'dist');
fs.mkdirSync(out, { recursive: true });
if (!fs.lstatSync(out).isDirectory()) throw Error('Ungültiger Ausgabeordner.');
for (const name of ['index.html', 'app.js', 'style.css', 'brands.js', 'back.js', 'sap-log.js',
  'analytics.html', 'analytics.js', 'analytics.css', 'budget.html', 'budget.js', 'budget.css',
  'auswertung.html', 'auswertung.js', 'auswertung.css']) {
  let text = read('public', name);
  if (name.endsWith('.html')) text = text.replace('<head>', `<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'">
  <script src="runtime.js"></script>`);
  fs.writeFileSync(path.join(out, name), text);
}
fs.writeFileSync(path.join(out, 'runtime.js'), runtime);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
