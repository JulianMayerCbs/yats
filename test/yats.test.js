'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { resolveDir } = require('../lib/config');
const root = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yats-test-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
process.env.YATS_DATA_DIR = tmp;
execFileSync(process.execPath, [path.join(root, 'tools', 'init-data.js'), '--demo']);
const data = require('../lib/data');
const store = require('../lib/store');

test('Env > Pointer > eindeutiges Konto, kein Fallback bei Fehlern', () => {
  const base = path.join(tmp, 'repo');
  fs.mkdirSync(base);
  fs.writeFileSync(path.join(base, 'yats.json'), JSON.stringify({ oneDriveAccount: 'Team', folder: path.basename(tmp) }));
  const account = { DisplayName: 'Team', UserFolder: path.dirname(tmp) };
  assert.equal(resolveDir({}, () => [account], base), fs.realpathSync(tmp));
  assert.throws(() => resolveDir({}, () => [account, account], base), /nicht eindeutig/);
  fs.writeFileSync(path.join(base, 'yats.local.json'), JSON.stringify({ dataDir: tmp }));
  assert.equal(resolveDir({}, () => [], base), fs.realpathSync(tmp));
  assert.throws(() => resolveDir({ YATS_DATA_DIR: path.join(tmp, 'missing') }, null, base), /fehlt/);
  assert.throws(() => resolveDir({ YATS_DATA_DIR: base }, null, base), /außerhalb/);
});

test('Fremdsperre und Konfliktkopien werden erkannt; fehlende Tabelle wird nicht erzeugt', async () => {
  const lock = data.file('.yats.lock');
  const rev = data.revision();
  fs.writeFileSync(lock, JSON.stringify({ host: 'external.example.invalid' }));
  assert.equal(data.status().readOnly, true);
  await assert.rejects(data.change(rev, () => store.saveLocal([])), { status: 423 });
  fs.unlinkSync(lock);
  const copy = data.file('buchungen (1).csv');
  fs.writeFileSync(copy, '');
  assert.match(data.status().warning, /Konflikt/);
  fs.unlinkSync(copy);
  const file = data.file('buchungen.csv');
  fs.renameSync(file, copy);
  await assert.rejects(data.change(rev, () => store.saveLocal([])), { code: 'ENOENT' });
  assert.equal(fs.existsSync(file), false);
  fs.renameSync(copy, file);
});

test('Sperre bei Umbenennung erneut versuchen, konkurrierende Änderung erhalten', async () => {
  const original = fs.renameSync;
  let attempts = 0;
  try {
    fs.renameSync = (...args) => {
      if (!attempts++) throw Object.assign(Error('busy'), { code: 'EBUSY' });
      return original(...args);
    };
    await data.change(data.revision(), () => store.saveLocal(store.load()));
    assert.equal(attempts, 2);
  } finally { fs.renameSync = original; }
  const before = data.revision();
  const text = data.read('buchungen.csv').replace('Wolken sortieren', 'Sonnenlicht');
  fs.writeFileSync(data.file('buchungen.csv'), text);
  await assert.rejects(data.change(before, () => store.saveLocal([])), { status: 409 });
  assert.equal(data.read('buchungen.csv'), text);
  assert.equal(fs.existsSync(data.file('.yats.lock')), false);
});

async function startServer(t, args = ['server.js']) {
  const listener = require('node:net').createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const server = spawn(process.execPath, args, { cwd: root, env: { ...process.env, PORT: String(port) } });
  t.after(() => server.kill());
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Serverstart fehlgeschlagen.'); })]);
  return `http://127.0.0.1:${port}/api/`;
}

test('UI-API speichert mit Revision und lehnt veraltetes PUT ab', async t => {
  const url = await startServer(t);
  const config = await (await fetch(url + 'config/ui')).json();
  assert.equal(config.sapEnabled, false);
  assert.equal(config.origin, undefined);
  const first = await fetch(url + 'entries');
  const { entries } = await first.json();
  const put = (etag, items) => fetch(url + 'entries', { method: 'PUT', headers: {
    'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(items) });
  const added = await put(first.headers.get('etag'), [...entries, { ...entries[0], id: 'demo-add' }]);
  assert.equal(added.status, 200);
  assert.equal((await put(first.headers.get('etag'), [])).status, 409);
  assert.equal(store.load().length, entries.length + 1);
  assert.equal((await put(added.headers.get('etag'), entries)).status, 200);
  assert.equal(store.load().length, entries.length);
});

test('SAP-Lese-API übernimmt den Zeitraum und lehnt ungültige Daten vor der Verbindung ab', async t => {
  const url = await startServer(t, ['-e', `
    require('./lib/data').sapEnabled = true;
    const sap = require('./tools/sap');
    let connections = 0;
    sap.connect = async () => { connections++; };
    sap.sync = async (from, to) => ({ from, to, connections });
    require('./server');
  `]);
  const entries = await fetch(url + 'entries');
  const etag = entries.headers.get('etag');
  await entries.json();
  const sync = body => fetch(url + 'sap/sync', { method: 'POST', headers: {
    'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(body) });

  const visible = { from: '2000-12-25', to: '2001-01-07' };
  for (const invalid of [{ from: visible.from }, { to: visible.to }, { from: null, to: null },
    { ...visible, from: '2000-12-1' }, { ...visible, from: '2000-11-31' },
    { ...visible, from: '2001-01-08' }, { ...visible, to: '2001-01-15' }]) {
    const response = await sync(invalid);
    assert.equal(response.status, 400, JSON.stringify(invalid));
    assert.match((await response.json()).error, /SAP-Lesezeitraum/);
  }
  const response = await sync(visible);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ...visible, connections: 1 });
  const [from, to] = require('../tools/sap').defaultRange();
  const fallback = await sync({});
  assert.equal(fallback.status, 200);
  assert.deepEqual(await fallback.json(), { from, to, connections: 2 });
});

test('SAP-Antworten nur mit expliziter Bestätigung auswerten, ohne Netzzugriff', () => {
  const { parseBatch, forHost } = require('../tools/sap-edge');
  assert.throws(() => parseBatch('<html></html>'), /Bestätigung/);
  const response = '--mock\r\nHTTP/1.1 201 Created\r\nContent-Type: application/json\r\n\r\n{"d":{"RecRowNo":"1"}}\r\n--mock--';
  assert.equal(parseBatch(response)[0].data.RecRowNo, '1');
  const cookies = ['.sap.example.com', 'sap.example.com', 'example.com.evil.test', 'ample.com', ''].map(domain => ({ domain }));
  assert.deepEqual(forHost(cookies, 'sap.example.com').map(c => c.domain), ['.sap.example.com', 'sap.example.com']);
});

test('Datenschutzscan erkennt Sitzungswerte, aber keinen Code', () => {
  const { SESSION } = require('../tools/check-public');
  const value = 'x'.repeat(12);
  for (const leak of [`MYSAP${'SSO2'}=${value}`, `SAP_SESSIONID_ABC_100=${value}`, `Cookie: a=${value}`, `set-cookie: sid=${value}; Path=/`])
    assert.match(leak, SESSION);
  for (const code of ['Cookie: cookieHeader(),', 'map(([k, v]) => `${k}=${v}`)', 'MYSAPSSO2 im Speicher', `Cookie: \${jar}`])
    assert.doesNotMatch(code, SESSION);
});
