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

async function startServer(t, args = ['server.js'], dir = tmp) {
  const listener = require('node:net').createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const server = spawn(process.execPath, args, { cwd: root, env: { ...process.env, YATS_DATA_DIR: dir, PORT: String(port) } });
  t.after(() => server.kill());
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Serverstart fehlgeschlagen.'); })]);
  return `http://127.0.0.1:${port}/api/`;
}

test('Erststart nur lokal, Festpfad beachten und bestehende Daten nur verknüpfen', async t => {
  const { initialize } = require('../tools/init-data');
  const dir = fs.mkdtempSync(path.join(tmp, 'setup-'));
  const base = fs.mkdtempSync(path.join(tmp, 'base-'));
  const url = await startServer(t, ['server.js'], dir);
  assert.deepEqual(await (await fetch(url + 'setup')).json(), { dir: fs.realpathSync(dir), fixed: true });
  const setup = (origin, sap) => fetch(url + 'setup', { method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-YATS': 'setup' },
    body: JSON.stringify({ dir: base, sap }) });
  const origin = new URL(url).origin;
  assert.equal((await setup('https://example.invalid')).status, 403);
  assert.equal((await setup(origin, { enabled: true })).status, 400);
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal((await setup(origin, require('../config.example.json').sap)).status, 200);
  assert.equal((await (await fetch(url + 'health')).json()).setup, false);
  assert.match(await (await fetch(origin)).text(), /id="sapInit"/);
  for (const route of ['entries', 'status'])
    assert.equal((await (await fetch(url + route)).json()).needsInitialization, true);
  for (const name of ['projekte.csv', 'buchungen.csv']) {
    const file = path.join(dir, name);
    const empty = fs.readFileSync(file);
    fs.copyFileSync(path.join(root, 'examples', 'data', name), file);
    for (const route of ['entries', 'status'])
      assert.equal((await (await fetch(url + route)).json()).needsInitialization, false, name);
    fs.writeFileSync(file, empty);
  }
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'config.json'))).sap.enabled, true);
  assert.deepEqual(fs.readdirSync(base), []);
  assert.throws(() => initialize({ dir }), /leeren Ordner/);
  assert.throws(() => initialize({ dir: base, link: true }, base), /außerhalb/);
  initialize({ dir, link: true }, base);
  assert.equal(resolveDir({}, null, base), fs.realpathSync(dir));
  fs.unlinkSync(path.join(dir, 'budget.csv'));
  assert.throws(() => initialize({ dir, link: true }, base), /vollständiger/);
  assert.equal(fs.existsSync(path.join(dir, 'budget.csv')), false);
});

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

test('Projektziele je Paket und Rolle, historische Ziele auch nach dem nächsten Refresh', async t => {
  const api = require('../tools/sap-api');
  const edge = require('../tools/sap-edge');
  const { parseCsv } = require('../lib/csv');
  api.begin();
  let month = 0;
  t.mock.method(edge, 'get', async resource => {
    if (resource === 'ConcurrentEmploymentSet') return { results: [{ EmployeeId: 'demo' }] };
    month++;
    return { results: [{ PspidEdit: 'DEMO', ToProjectLocations: { results: [] },
      ToProjectAssobj: { results: [{ AssgnObj: 'A' }, { AssgnObj: month === 1 ? 'A' : 'B' }] },
      ToProjectTeam: { results: [{ Lstar: 'M' }, { Lstar: month === 1 ? 'M' : 'N' }] } }] };
  });
  const rows = await api.projectRows(['2025-01-01', '2025-02-01']);
  assert.deepEqual(rows.map(r => r[7] + r[9]), ['AM', 'AN', 'BM', 'BN']);
  const old = data.read('projekte.csv').replace(';Buchbar', '').replace(/;(Ja|Nein)(?=\r?$)/gm, '');
  const csv = api.projectCsv(rows.slice(0, 1), old, rows);
  assert.equal(api.projectCsv(rows.slice(0, 1), csv), csv);
  assert.deepEqual(parseCsv(csv, ';', true).filter(p => p.Arbeitspaket === 'A').map(p => p.Buchbar), ['Ja', 'Nein']);
});

test('Jahresimport schützt offene Zeilen und wiederholt einen Schaltmonat ohne Transfer oder Duplikate', async t => {
  const edge = require('../tools/sap-edge');
  const api = require('../tools/sap-api');
  const sap = require('../tools/sap');
  t.mock.method(edge, 'connect', async () => {});
  t.mock.method(edge, 'batch', assert.fail);
  t.mock.method(api, 'projectRows', async () => []);
  const date = '2024-02-29';
  const open = ['lokal', 'ändern', 'löschen', 'übertragen'].map((status, i) => ({
    ...store.load()[0], id: `open-${i}`, date, status, sapNo: i === 1 || i === 2 ? `s${i}` : '',
    sapHours: i === 1 ? 2 : null, sapTexts: i === 1 ? ['Alt', ''] : null,
  }));
  await data.change(data.revision(), () => store.save(open));
  const before = store.load();
  const calendar = Array.from({ length: 29 }, (_, i) => [api.addDays('2024-02-01', i), 8, '']);
  t.mock.method(api, 'read', async (from, to) => {
    assert.deepEqual([from, to], ['2024-02-01', date]);
    return { calendar, rows: [['s3', date, 1, '9001', '20']] };
  });
  const run = () => data.change(data.revision(), () => sap.initializeMonth(2024, 2));
  const { result, revision } = await run();
  assert.equal(result.conflicts.length, 3);
  assert.equal(result.newSap, 1);
  assert.equal((await run()).revision, revision);
  assert.deepEqual(store.load().filter(b => b.status !== 'sap').map(b => ({ ...b, start: 0 })),
    before.map(b => ({ ...b, start: 0 })));
  assert.equal(edge.batch.mock.callCount(), 0);
  calendar.pop();
  await assert.rejects(run(), /unvollständig/);
  assert.equal(data.revision(), revision);
});
