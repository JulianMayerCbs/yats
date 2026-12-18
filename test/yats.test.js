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
// Mandanten-Parameter nur zusammengesetzt: check-public meldet jedes wörtliche „sap-client=“ mit Nummer
const CLIENT = 'sap-client=';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yats-test-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
process.env.YATS_DATA_DIR = tmp;
// Verknüpfungen der Einrichtung nie im echten Startmenü oder Desktop anlegen
process.env.YATS_SHORTCUT_DIR = path.join(os.tmpdir(), path.basename(tmp) + '-shortcuts');
test.after(() => fs.rmSync(process.env.YATS_SHORTCUT_DIR, { recursive: true, force: true }));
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

async function startServer(t, args = ['server.js'], dir = tmp, cwd = root) {
  const listener = require('node:net').createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise(resolve => listener.close(resolve));
  const server = spawn(process.execPath, args, { cwd, env: { ...process.env, YATS_DATA_DIR: dir, PORT: String(port) } });
  t.after(() => server.kill());
  await Promise.race([once(server.stdout, 'data'), once(server, 'exit').then(() => { throw Error('Serverstart fehlgeschlagen.'); })]);
  return `http://127.0.0.1:${port}/api/`;
}

test('Erststart nur lokal, Festpfad beachten und bestehende Daten nur verknüpfen', async t => {
  const { initialize } = require('../tools/init-data');
  const dir = fs.mkdtempSync(path.join(tmp, 'setup-'));
  const base = fs.mkdtempSync(path.join(tmp, 'base-'));
  const url = await startServer(t, ['server.js'], dir);
  assert.deepEqual(await (await fetch(url + 'setup')).json(), { dir: fs.realpathSync(dir), fixed: true, configured: false, launchpad: '',
    defaults: { launchpad: require('../setup-defaults.json').launchpad, successFactors: require('../setup-defaults.json').successFactors } });
  const setup = (origin, extra = {}) => fetch(url + 'setup', { method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-YATS': 'setup' },
    body: JSON.stringify({ dir: base, startMenu: true, desktop: false, ...extra }) });
  const origin = new URL(url).origin;
  assert.equal((await setup('https://example.invalid')).status, 403);
  assert.equal((await setup(origin, { launchpad: 'https://sap.example.invalid/flp' })).status, 400);
  assert.deepEqual(fs.readdirSync(dir), []);
  // ohne Launchpad-Adresse: ohne SAP einrichten, keine Initialisierung, Verknüpfungen sofort
  const done = await setup(origin, { launchpad: '' });
  assert.equal(done.status, 200);
  const result = await done.json();
  assert.match(result.hint, /Startmenü → YATS → Rechtsklick → An Taskleiste anheften/);
  // Verknüpfung nur im injizierten Testordner (YATS_SHORTCUT_DIR), nie im echten Startmenü
  if (process.platform === 'win32') {
    assert.deepEqual(result.shortcuts, ['Startmenü'], result.warning);
    assert.equal(fs.existsSync(path.join(process.env.YATS_SHORTCUT_DIR, 'Startmenü', 'YATS.lnk')), true);
    assert.equal(fs.existsSync(path.join(process.env.YATS_SHORTCUT_DIR, 'Desktop')), false);
  } else assert.match(result.warning, /Verknüpfung/);
  assert.equal((await (await fetch(url + 'health')).json()).setup, false);
  assert.match(await (await fetch(origin)).text(), /id="sapSync"/);
  assert.equal((await fetch(url + 'setup')).status, 404);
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
  // ohne Adresse schreibt die Einrichtung nur die Vorgaben aus config.example.json: SAP aus
  const written = JSON.parse(fs.readFileSync(path.join(dir, 'config.json')));
  assert.deepEqual(written.sap, require('../config.example.json').sap);
  assert.equal(written.sap.enabled, false);
  assert.deepEqual(fs.readdirSync(base), []);
  assert.throws(() => initialize({ dir }), /leeren Ordner/);
  assert.throws(() => initialize({ dir: base, link: true }, base), /außerhalb/);
  initialize({ dir, link: true }, base);
  assert.equal(resolveDir({}, null, base), fs.realpathSync(dir));
  fs.unlinkSync(path.join(dir, 'budget.csv'));
  assert.throws(() => initialize({ dir, link: true }, base), /vollständiger/);
  assert.equal(fs.existsSync(path.join(dir, 'budget.csv')), false);
});

test('Startscreen: Einrichtung mit Launchpad-Adresse, dann einmalige Initialisierung mit Abbruch und Wiederholung', async t => {
  const { setupState } = require('../tools/init-data');
  const base = fs.mkdtempSync(path.join(tmp, 'app-'));
  fs.writeFileSync(path.join(base, 'yats.json'), JSON.stringify({ oneDriveAccount: 'Test', folder: 'Neu' }));
  assert.equal(setupState({}, base, () => [{ DisplayName: 'Test', UserFolder: tmp }]).dir, path.join(tmp, 'Neu'));
  assert.equal(setupState({}, base, () => []).dir, path.join(os.homedir(), 'Zeiterfassung'));
  const dir = fs.mkdtempSync(path.join(tmp, 'init-'));
  const tab = `https://sap.example.invalid/sap/bc/ui2/flp?${CLIENT}100`;
  const opened = path.join(fs.mkdtempSync(path.join(tmp, 'open-')), 'tabs.txt');
  const url = await startServer(t, ['-e', `
    const edge = require('./tools/sap-edge');
    edge.connect = async () => {};
    edge.findLaunchpad = async () => '${tab}';
    edge.findSuccessFactors = async () => null;
    // neue Tabs im YATS-Edge nur protokollieren
    edge.cdp = async (method, params) => {
      if (params.url.includes('unreachable')) throw Error('kein Edge');
      require('fs').appendFileSync(${JSON.stringify(opened)}, JSON.stringify([method, params.url]) + '\\n');
    };
    // fiktives angemeldetes Launchpad statt YATS-Edge
    edge.session = async () => require('./examples/sap-launchpad').session();
    // sap-api lädt die Daten; vor der Einrichtung gibt es sie noch nicht, daher erst beim ersten Laden ersetzen
    const Module = require('node:module');
    const load = Module._load;
    Module._load = function (request, ...rest) {
      const api = load.call(this, request, ...rest);
      if (!/sap-api$/.test(request) || api.mocked) return api;
      api.mocked = true;
      api.projectRows = async () => [];
      api.read = async (a,b) => {
        const calendar = [];
        for (let d = a; d <= b; d = api.addDays(d, 1)) calendar.push([d, 8, '']);
        return { calendar, rows: [[a, a, 1, '9001', '20']] };
      };
      return api;
    };
    require('./server');
  `], dir);
  const origin = new URL(url).origin;
  const post = async (route, body, status = 200, headers = { Origin: origin, 'X-YATS': 'setup' }) => {
    const r = await fetch(url + route, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body) });
    const result = await r.json();
    assert.equal(r.status, status, result.error);
    return result;
  };
  const year = new Date().getFullYear();
  const from = `${year}-11-29`;
  assert.equal((await (await fetch(url + 'setup/launchpad')).json()).launchpad, tab);
  // „In neuem Tab öffnen“: nur geprüfte https-Adressen aus dem Startscreen, als neuer Tab im YATS-Edge samt #-Teil
  const sfLogin = 'https://hr.example.com/login?company=zzcorp';
  await post('setup/open', { kind: 'launchpad', address: ` ${tab}#Shell-home ` });
  await post('setup/open', { kind: 'successFactors', address: sfLogin });
  for (const [kind, address] of [['launchpad', `http://sap.example.invalid/?${CLIENT}100`], ['launchpad', 'https://sap.example.invalid/flp'],
    ['launchpad', `https://u:p@sap.example.invalid/?${CLIENT}100`], ['successFactors', 'https://hr.example.com/login'],
    ['successFactors', 'javascript:alert(1)//?company=x'], ['other', sfLogin], ['__proto__', sfLogin]])
    await post('setup/open', { kind, address }, 400);
  await post('setup/open', { kind: 'launchpad', address: tab }, 403, {});
  assert.match((await post('setup/open', { kind: 'successFactors', address: 'https://unreachable.example.invalid/login?company=zz' }, 503)).error,
    /YATS-Edge nicht erreichbar/);
  const tabs = () => fs.readFileSync(opened, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(tabs(), [['Target.createTarget', tab + '#Shell-home'], ['Target.createTarget', sfLogin]]);
  // nur https mit dreistelligem sap-client; ungültige Adressen legen nichts an
  for (const launchpad of [`http://sap.example.invalid/?${CLIENT}100`, 'https://sap.example.invalid/flp', `https://sap.example.invalid/?${CLIENT}1`,
    `https://u:p@sap.example.invalid/?${CLIENT}100`, `https://sap.example.invalid/?${CLIENT}100&sap-language=Deutsch`, 'kein Link'])
    await post('setup', { dir, launchpad, startMenu: true, desktop: false }, 400);
  assert.deepEqual(fs.readdirSync(dir), []);
  // SuccessFactors nur mit https-Anmeldeadresse samt company=…; ungültig legt nichts an
  for (const successFactors of ['https://hr.example.com/login', 'http://hr.example.com/login?company=zzcorp', 'https://u:p@hr.example.com/login?company=zzcorp'])
    await post('setup', { dir, launchpad: tab, successFactors, startMenu: true, desktop: false }, 400);
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.deepEqual(await post('setup', { dir, launchpad: tab + '#Shell-home', successFactors: 'https://hr.example.com/login?company=zzcorp',
    startMenu: true, desktop: false }), { ok: true, initialize: true });
  const example = require('../config.example.json');
  const written = JSON.parse(fs.readFileSync(path.join(dir, 'config.json')));
  // Systemwerte aus der Adresse, Dienstwerte aus dem (fiktiven) Launchpad ermittelt und geprüft – nie Beispielwerte
  assert.deepEqual(written.sap, { ...example.sap, enabled: true, origin: 'https://sap.example.invalid', client: '100',
    language: example.sap.language, ...require('../examples/sap-launchpad').expected });
  assert.deepEqual(written.successFactors, { ...example.successFactors, enabled: true, origin: 'https://hr.example.com', companyId: 'zzcorp' });
  // bis zur Initialisierung zeigt YATS den Startscreen mit festem Ordner und fester Adresse
  assert.match(await (await fetch(origin)).text(), /id="launchpad"/);
  const state = await (await fetch(url + 'setup')).json();
  assert.equal(state.configured && state.fixed, true);
  assert.equal(state.dir, fs.realpathSync(dir));
  assert.match(state.launchpad, /^https:\/\/sap\.example\.invalid\/sap\/bc\/ui2\/flp\?/);
  assert.equal((await (await fetch(url + 'setup/launchpad')).json()).launchpad, null);
  await post('setup', { dir, launchpad: tab }, 409);
  // vollständige Werte werden vor der Initialisierung nur geprüft, nicht neu geschrieben
  const config = fs.readFileSync(path.join(dir, 'config.json'), 'utf8');
  assert.deepEqual(await post('setup/sap', { select: {} }), { ok: true, successFactors: true });
  assert.equal(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'), config);
  assert.equal(state.sfConfigured, true);
  await post('sap/initialize', { from }, 403, {});
  for (const invalid of ['', `${year}-02-31`, `${year + 1}-01-01`]) await post('sap/initialize', { from: invalid }, 400);
  const bookings = () => fs.readFileSync(path.join(dir, 'buchungen.csv'), 'utf8');
  const empty = bookings();
  const first = await post('sap/initialize', { from, startMenu: true, desktop: false });
  assert.equal(first.total, 2);
  assert.equal(first.next, `${year}-12-01`);
  await post('sap/initialize', { token: first.token, cancel: true });
  assert.equal(bookings(), empty);
  await post('sap/initialize', { token: first.token }, 400);
  const second = await post('sap/initialize', { token: (await post('sap/initialize', { from, startMenu: true, desktop: false })).token });
  assert.equal(bookings(), empty);
  const done = await post('sap/initialize', { token: second.token });
  assert.equal(done.sapRows, 2);
  assert.match(done.hint, /Startmenü → YATS → Rechtsklick → An Taskleiste anheften/);
  // Verknüpfung erst nach der Initialisierung, nur im injizierten Testordner (YATS_SHORTCUT_DIR)
  if (process.platform === 'win32') assert.deepEqual(done.shortcuts, ['Startmenü'], done.warning);
  else assert.match(done.warning, /Verknüpfung/);
  assert.deepEqual((await (await fetch(url + 'entries')).json()).entries.map(b => b.date), [from, `${year}-12-01`]);
  // danach nie wieder: kein Startscreen, keine zweite Initialisierung
  assert.match(await (await fetch(origin)).text(), /id="sapSync"/);
  assert.equal((await fetch(url + 'setup')).status, 404);
  assert.match((await post('sap/initialize', { from }, 409)).error, /bereits initialisiert/);
  await post('setup/open', { kind: 'launchpad', address: tab }, 409);
  assert.equal(tabs().length, 2);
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

test('Kundenfarben: feste Palette, dann Goldener Winkel; vorhandene und Marken-Kunden bleiben unverändert', () => {
  const colors = require('../lib/colors');
  const brands = [{ match: 'Marke', colors: ['#ffffff', '#000000', '#123456', '#abcdef'] }];
  const names = Array.from({ length: colors.PALETTE.length + 3 }, (_, i) => `Fantasie ${i}`);
  const first = colors.assign({}, ['Fantasie Marke AG', ...names], brands);
  assert.equal(first.added, true);
  assert.equal(first.customers['Fantasie Marke AG'], undefined);
  assert.deepEqual(names.slice(0, colors.PALETTE.length).map(n => first.customers[n].color), colors.PALETTE);
  const extras = names.slice(colors.PALETTE.length).map(n => first.customers[n].color);
  assert.equal(new Set(extras).size, 3);
  assert.deepEqual(extras, [0, 1, 2].map(colors.extra));
  for (const c of extras) assert.match(c, /^#[0-9a-f]{6}$/);
  // stabil: neue Kunden davor ändern nichts an bestehenden Zuordnungen, freie Palettenfarben werden zuerst vergeben
  const saved = { ...first.customers };
  delete saved['Fantasie 1'];
  const again = colors.assign(saved, ['Neu davor', ...names], brands);
  for (const n of names) if (n !== 'Fantasie 1') assert.equal(again.customers[n].color, first.customers[n].color);
  assert.equal(again.customers['Neu davor'].color, colors.PALETTE[1]);
  assert.equal(colors.assign(again.customers, names, brands).added, false);
  const similar = [{ match: 'Marke', colors: ['#ffffff', '#000000', colors.PALETTE[0], '#abcdef'] }];
  assert.equal(colors.assign({}, ['Fantasie'], similar).customers.Fantasie.color, colors.PALETTE[1]);
  const [bg, fg, main, stripe] = colors.derive('#2f7fc1');
  assert.equal(main, '#2f7fc1');
  for (const c of [bg, fg, stripe]) assert.match(c, /^#[0-9a-f]{6}$/);
  // auch knallige, helle Töne (Gelb) bleiben als Schrift auf der Fläche lesbar
  for (const c of [...colors.PALETTE, colors.extra(0), '#ffff00']) { const [b, f] = colors.derive(c); assert.ok(colors.contrast(f, b) >= 4.5, c); }
});

test('Kundenfarben: automatische Farben der alten Palette wandern auf die neue, manuelle bleiben', () => {
  const colors = require('../lib/colors');
  const old = colors.OLD_PALETTE;
  const saved = { 'Fantasie A': { color: old[0] }, 'Fantasie B': { color: old[6] }, 'Fantasie C': { color: old[2], manual: true },
    'Fantasie D': { color: '#123456' }, 'Fantasie E': { color: colors.PALETTE[4], manual: true }, 'Fantasie F': { color: old[4] } };
  const { customers, added } = colors.assign(saved, Object.keys(saved), []);
  assert.equal(added, true);
  assert.deepEqual(customers['Fantasie A'], { color: colors.PALETTE[0] });
  assert.deepEqual(customers['Fantasie B'], { color: colors.PALETTE[6] });
  assert.deepEqual(customers['Fantasie C'], { color: old[2], manual: true });
  assert.deepEqual(customers['Fantasie D'], { color: '#123456' });
  // Zielfarbe schon manuell vergeben: nächste freie statt doppelt
  assert.deepEqual(customers['Fantasie F'], { color: colors.PALETTE[1] });
  assert.equal(colors.assign(customers, Object.keys(saved), []).added, false);
});

test('Buchungsfarben: FZA, Teilzeit und Abwesenheiten neutral grau, Arbeit in Kundenfarbe', () => {
  const vm = require('node:vm');
  const ctx = { fetch: () => new Promise(() => {}) };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'public', 'brands.js'), 'utf8') +
    ';ui.customerColors = { "Fantasie": { colors: ["#a", "#b", "#c", "#d"] } }; ui.partTimeRole = "TZ"; this.bc = bookingColors; this.gray = NEUTRAL_COLORS;', ctx);
  const c = e => ctx.bc({ customer: 'Fantasie', ...e })[2];
  assert.equal(c({ kind: 'fakturiert', billable: true }), '#c');
  assert.equal(c({ kind: 'nicht fakturiert', descInvoice: 'Konzept' }), '#c');
  assert.equal(c({ kind: 'Reise' }), '#c');
  assert.equal(c({ billable: true }), '#c');
  for (const e of [{ kind: 'nicht fakturiert', descInvoice: 'FZA Brückentag' }, { billable: false, descInvoice: ' fza' },
    { kind: 'Teilzeit' }, { kind: 'Urlaub' }, { kind: 'Krankheit' }, { kind: 'nicht fakturiert', target: 'I-1|TZ' }])
    assert.equal(c(e), ctx.gray[2], JSON.stringify(e));
});

test('Kundenfarben werden im Datenordner gemerkt und lassen sich manuell ändern und zurücksetzen', async t => {
  const colors = require('../lib/colors');
  const file = data.file(colors.FILE);
  t.after(() => fs.rmSync(file, { force: true }));
  fs.rmSync(file, { force: true });
  // Demo-Werkstatt hat keine Marke in config.json; die erste Palettenfarbe ähnelt dem Marken-Blau und wird übersprungen
  const url = await startServer(t);
  const config = await (await fetch(url + 'config/ui')).json();
  const auto = config.customerColors['Demo-Werkstatt'];
  assert.equal(auto.colors[2], colors.PALETTE[1]);
  assert.equal(auto.manual, undefined);
  const stored = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(stored.customers['Demo-Werkstatt'], { color: colors.PALETTE[1] });
  assert.equal(Object.keys(stored.customers).some(n => /Wolkenwäscherei/.test(n)), false);

  const entries = await fetch(url + 'entries');
  assert.deepEqual((await entries.json()).customerColors, config.customerColors);
  const post = (etag, body) => fetch(url + 'customer-color', { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'If-Match': etag }, body: JSON.stringify(body) });
  const etag = entries.headers.get('etag');
  assert.equal((await post(etag, { customer: 'Demo-Werkstatt', color: 'rot' })).status, 400);
  const manual = await post(etag, { customer: 'Demo-Werkstatt', color: '#AA2200' });
  assert.equal(manual.status, 200);
  assert.deepEqual((await manual.json()).customerColors['Demo-Werkstatt'], { colors: colors.derive('#aa2200'), manual: true });
  // manuelle Farbe hat Vorrang auch vor einer Marke
  const branded = await post(manual.headers.get('etag'), { customer: 'Wolkenwäscherei Flausch', color: '#00aa55' });
  assert.equal((await branded.json()).customerColors['Wolkenwäscherei Flausch'].manual, true);
  const again = await (await fetch(url + 'config/ui')).json();
  assert.equal(again.customerColors['Demo-Werkstatt'].colors[2], '#aa2200');
  assert.deepEqual(colors.load().customers['Demo-Werkstatt'], { color: '#aa2200', manual: true });

  const reset = await post(branded.headers.get('etag'), { customer: 'Demo-Werkstatt', color: null });
  const afterReset = (await reset.json()).customerColors;
  assert.deepEqual(afterReset['Demo-Werkstatt'], { colors: colors.derive(colors.PALETTE[1]) });
  const resetBrand = await post(reset.headers.get('etag'), { customer: 'Wolkenwäscherei Flausch', color: null });
  assert.equal((await resetBrand.json()).customerColors['Wolkenwäscherei Flausch'], undefined);

  // Vorschläge für den Farbwähler; alte automatische Farbe wird beim Laden umgestellt und gemerkt
  assert.deepEqual(config.colorPalette, colors.PALETTE);
  fs.writeFileSync(file, JSON.stringify({ customers: { 'Demo-Werkstatt': { color: colors.OLD_PALETTE[1] } } }));
  assert.equal((await (await fetch(url + 'config/ui')).json()).customerColors['Demo-Werkstatt'].colors[2], colors.PALETTE[1]);
  assert.deepEqual(colors.load().customers['Demo-Werkstatt'], { color: colors.PALETTE[1] });

  // beschädigte Datei wird nie überschrieben; manuelle Änderung meldet den Fehler
  fs.writeFileSync(file, '{kaputt');
  assert.equal((await fetch(url + 'config/ui')).status, 200);
  assert.equal(fs.readFileSync(file, 'utf8'), '{kaputt');
  assert.equal((await post(resetBrand.headers.get('etag'), { customer: 'Demo-Werkstatt', color: '#112233' })).status, 503);
  assert.equal(fs.readFileSync(file, 'utf8'), '{kaputt');
});

test('SAP-Lese-API übernimmt den Zeitraum und lehnt ungültige Daten vor der Verbindung ab', async t => {
  const url = await startServer(t, ['-e', `
    require('./lib/data').settings.sap.enabled = true;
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
  const cookies = ['.sap.example.invalid', 'sap.example.invalid', 'example.com.evil.test', 'ample.com', ''].map(domain => ({ domain }));
  assert.deepEqual(forHost(cookies, 'sap.example.invalid').map(c => c.domain), ['.sap.example.invalid', 'sap.example.invalid']);
});

test('Datenschutzscan erkennt Sitzungswerte, aber keinen Code', () => {
  const { SESSION } = require('../tools/check-public');
  const value = 'x'.repeat(12);
  for (const leak of [`MYSAP${'SSO2'}=${value}`, `SAP_SESSIONID_ABC_100=${value}`, `Cookie: a=${value}`, `set-cookie: sid=${value}; Path=/`,
    `ajax${'SecKey'}="${value}"`])
    assert.match(leak, SESSION);
});

// Fiktive SuccessFactors-Kontobuchungen (Antwortformat von TimeAccountPostings)
const sfPosting = (bookingDate, raw, before, comment = null, type = 'Manual Adjustment') => ({
  bookingDate, rawPostingAmount: String(raw), postingTypeString: type,
  balanceBefore: `${before} days`, balanceAfter: `${before + raw} ${Math.abs(before + raw) === 1 ? 'day' : 'days'}`,
  commentForManualAdjustment: comment,
});
const sfResult = () => {
  const postings = [sfPosting('2030-02-03', -1, 1.5, null, 'Leave Booking'),
    sfPosting('2030-01-20', 0.5, 1, 'Mehrarbeit 13.01.2030 Beispielkunde Request ID: 4711'),
    sfPosting('2030-01-10', 1, 0, ' Mehrarbeit 04.01.2030; "Wochenende" ')];
  return { account: { timeAccountBalance: '0.5', timeAccountTypeExternalCode: 'XX' }, postings, count: postings.length };
};

test('Rollstunden aus SuccessFactors: Buchungen wie beim Dateiimport abbilden, Fehler vor dem Schreiben erkennen', () => {
  const sf = require('../tools/sf-rollstunden');
  const { rows, balance } = sf.toRows(sfResult());
  assert.equal(balance, 0.5);
  assert.deepEqual(rows[0], { Datum: '', Tage: '-1', Art: 'Leave Booking', Gebucht: '2030-02-03', SaldoNach: '0,5',
    RequestId: '', Kommentar: '' });
  assert.deepEqual(rows[1], { Datum: '2030-01-13', Tage: '0,5', Art: 'Manual Adjustment', Gebucht: '2030-01-20',
    SaldoNach: '1,5', RequestId: '4711', Kommentar: 'Mehrarbeit 13.01.2030 Beispielkunde Request ID: 4711' });
  const { fromSf } = require('../tools/import-rollstunden');
  assert.deepEqual(fromSf('2030-01-20,Manual Adjustment,0.5 days,1 day,1.5 days,X,2030-01-20,' +
    'Mehrarbeit 13.01.2030 Beispielkunde Request ID: 4711'), rows[1]);

  const broken = (change, pattern) => { const r = sfResult(); change(r); assert.throws(() => sf.toRows(r), pattern); };
  broken(r => { r.account = null; }, /Kein passendes Zeitkonto/);
  broken(r => { r.count = 4; }, /Unvollständige Antwort/);
  broken(r => { r.postings[1].balanceAfter = '2 days'; }, /Ungültige Buchung/);
  broken(r => { r.postings[2].bookingDate = '10.01.2030'; }, /Ungültige Buchung/);
  broken(r => { r.account.timeAccountBalance = '3'; }, /passen nicht zusammen/);

  const legacy = { Datum: '2029-12-01', Tage: '1', Art: 'Altes Tool', Gebucht: '2029-12-05', SaldoNach: '', RequestId: '1', Kommentar: '' };
  const merged = sf.mergeRows([legacy, { ...rows[2], SaldoNach: '9' }], rows);
  assert.equal(merged.legacy, 1);
  assert.deepEqual(merged.rows, [legacy, ...rows]);
});

test('Rollstunden-Abgleich ersetzt SuccessFactors-Zeilen atomar und lässt die Datei bei Fehlern unverändert', async () => {
  const sf = require('../tools/sf-rollstunden');
  const file = data.file('rollstunden.csv');
  const original = fs.readFileSync(file, 'utf8');
  try {
    await assert.rejects(sf.sync(async () => ({ ...sfResult(), count: 9 })), /Unvollständige Antwort/);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    const legacy = require('../lib/csv').parseCsv(original, ';', true).filter(r => !r.SaldoNach).length;
    const r = await sf.sync(async () => sfResult());
    assert.deepEqual(r, { postings: 3, kept: legacy, balance: 0.5 });
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text, /^\uFEFFDatum;Tage;Art;Gebucht;SaldoNach;RequestId;Kommentar\r\n/);
    assert.match(text, /"Mehrarbeit 04\.01\.2030; ""Wochenende"""/);
    assert.equal(require('../lib/analysis').analyse({ until: '2030-12-31' }).roll.balance, 0.5);
    await sf.sync(async () => sfResult());
    assert.equal(fs.readFileSync(file, 'utf8'), text);
  } finally { fs.writeFileSync(file, original); }
});

test('SuccessFactors: Konfiguration und Seitenwerte prüfen, ohne Netzzugriff', () => {
  const sf = require('../tools/sf-rollstunden');
  const example = require('../config.example.json').successFactors;
  assert.equal(example.enabled, false);
  assert.match(sf.config(example).page, /^https:\/\/sf\.example\.com\/sf\/intent\/TimeWorkbench-manage\?company=examplecorp#/);
  for (const invalid of [null, { ...example, origin: 'http://sf.example.com' }, { ...example, origin: 'https://sf.example.com/x' },
    { ...example, companyId: 'a b' }, { ...example, accountType: ' ' }])
    assert.throws(() => sf.config(invalid), /SuccessFactors-Konfiguration/);
  assert.deepEqual(sf.pageInfo('<meta name="userId" content="u1"><script>var x={ajaxSecKey:"t1"};</script>'), { token: 't1', userId: 'u1' });
  assert.equal(sf.pageInfo('<html>Anmeldung</html>'), null);
  const { debugPort } = require('../tools/sap-edge');
  assert.equal(debugPort({ successFactors: { enabled: true, edgeDebugPort: 9444 } }), 9444);
  assert.equal(debugPort({ sap: { edgeDebugPort: 9333 }, successFactors: { edgeDebugPort: 9444 } }), 9333);
  assert.throws(() => debugPort({ successFactors: { enabled: true } }), /DevTools-Port/);
});

test('start.js öffnet immer das YATS-Edge-Profil, schon in der Einrichtung mit Standard-DevTools-Port', async t => {
  const { launchArgs } = require('../tools/start');
  const edge = require('../tools/sap-edge');
  const profile = `--user-data-dir=${edge.PROFILE}`;
  const port = `--remote-debugging-port=${edge.defaultPort()}`;
  const home = 'http://localhost:4711/';
  const setup = launchArgs({ setup: true });
  assert.ok(setup.includes(profile) && setup.includes(port) && setup.includes('--remote-debugging-address=127.0.0.1'));
  assert.equal(setup.at(-1), home);
  for (const options of [{ setup: true, running: true }, {}, { sapEnabled: true, running: true }])
    assert.deepEqual(launchArgs(options), [profile, '--no-first-run', home]);
  t.mock.method(edge, 'config', assert.fail);
  const sap = launchArgs({ sapEnabled: true, port: 9333, launchpad: 'https://sap.example.invalid/flp' });
  assert.ok(sap.includes(profile) && sap.includes('--remote-debugging-port=9333'));
  assert.deepEqual(sap.slice(-2), [home, 'https://sap.example.invalid/flp']);
  assert.equal(launchArgs({ sfEnabled: true, port: 9333 }).at(-1), home);
  for (const options of [{ setup: true }, {}, { sapEnabled: true, port: 9333, launchpad: 'https://sap.example.invalid/flp' }, { sfEnabled: true, port: 9333 }, { setup: true, running: true }])
    assert.ok(launchArgs(options).every(a => !a.startsWith('--user-data-dir=') || a === profile));
});

test('Launchpad-Adresse: Vorbelegung nur aus dem YATS-Edge-Port, Systemwerte streng geprüft', async t => {
  const edge = require('../tools/sap-edge');
  const language = require('../config.example.json').sap.language;
  assert.deepEqual(edge.fromLaunchpad(` https://sap.example.invalid/sap/bc/ui2/flp?${CLIENT}100&sap-language=en#Shell-home `),
    { origin: 'https://sap.example.invalid', client: '100', language: 'EN' });
  assert.equal(edge.fromLaunchpad(`https://sap.example.invalid:8443/x?${CLIENT}001`).language, language);
  for (const invalid of [`http://sap.example.invalid/?${CLIENT}100`, `https://sap.example.invalid/?${CLIENT}10`, 'https://sap.example.invalid/',
    `https://u:p@sap.example.invalid/?${CLIENT}100`, `https://sap.example.invalid/?${CLIENT}100&sap-language=D`, '', null, 'sap.example.invalid'])
    assert.throws(() => edge.fromLaunchpad(invalid), /SAP-Launchpad-Adresse ungültig/, String(invalid));
  const urls = [];
  let tabs = [
    { type: 'page', url: 'http://localhost:4711/' },
    { type: 'service_worker', url: `https://sap.example.invalid/sap/bc/ui2/flp?${CLIENT}100` },
    { type: 'page', url: `http://sap.example.invalid/sap/bc/ui2/flp?${CLIENT}100` },
    { type: 'page', url: 'https://sap.example.invalid/sap/bc/ui2/flp' },
    { type: 'page', url: `https://sap.example.invalid/sap/bc/ui2/flp?${CLIENT}200&sap-language=DE#Shell-home` }];
  // Ein echtes YATS-Edge meldet sich unter /json/version als „Edg/…“ mit WebSocket auf genau diesem Port
  const edgeVersion = port => ({ ok: true, json: async () => ({ Browser: 'Edg/1.0.0.0',
    webSocketDebuggerUrl: `ws://127.0.0.1:${port}/devtools/browser/fiktiv` }) });
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.endsWith('/json/version')) return edgeVersion(9333);
    urls.push(url); return { json: async () => tabs };
  });
  assert.equal(await edge.findLaunchpad(9333), tabs.at(-1).url);
  assert.equal(urls[0], 'http://127.0.0.1:9333/json/list');
  tabs = tabs.slice(0, -1);
  assert.equal(await edge.findLaunchpad(9333), null);
  globalThis.fetch.mock.mockImplementation(async () => { throw new TypeError('fetch failed'); });
  assert.equal(await edge.findLaunchpad(9333), null);
});

test('DevTools-Port: Vorgabe 4712 neben YATS; ein fremder Prozess dort wird klar gemeldet, nicht angesprochen', async t => {
  const edge = require('../tools/sap-edge');
  const { launchArgs } = require('../tools/start');
  assert.equal(edge.defaultPort(), 4712);
  assert.ok(edge.edgeArgs([], 4712).includes('--remote-debugging-address=127.0.0.1'));
  const asked = [];
  const answer = body => async url => { asked.push(url); return { ok: true, json: async () => body } };
  const foreign = [{ name: 'anderer Dienst' }, { Browser: 'Chrome/1.0', webSocketDebuggerUrl: 'ws://127.0.0.1:4712/devtools/browser/x' },
    { Browser: 'Edg/1.0', webSocketDebuggerUrl: 'ws://127.0.0.1:9999/devtools/browser/x' }, null];
  for (const body of foreign) {
    t.mock.method(globalThis, 'fetch', answer(body));
    await assert.rejects(edge.running(4712), e => e.foreign && e.status === 503 && /127\.0\.0\.1:4712 lauscht ein anderer Prozess/.test(e.message));
    await assert.rejects(edge.devtools('/json/list', {}, 4712), /anderer Prozess/);
    await assert.rejects(edge.cdp('Target.createTarget', { url: 'https://sap.example.invalid/' }, 4712), /anderer Prozess/);
    globalThis.fetch.mock.restore();
  }
  // nur /json/version wurde gefragt, nie Tabs, nie WebSocket
  assert.ok(asked.length && asked.every(url => url === 'http://127.0.0.1:4712/json/version'));
  t.mock.method(globalThis, 'fetch', answer({ Browser: 'Edg/1.0', webSocketDebuggerUrl: 'ws://127.0.0.1:4712/devtools/browser/x' }));
  assert.equal(await edge.running(4712), true);
  globalThis.fetch.mock.mockImplementation(async () => { throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } }); });
  assert.equal(await edge.running(4712), false);
  // ensureEdge startet bei fremdem Prozess kein zweites Edge
  globalThis.fetch.mock.mockImplementation(answer({ name: 'anderer Dienst' }));
  t.mock.method(edge, 'profileRunning', assert.fail);
  await assert.rejects(edge.ensureEdge(['https://sap.example.invalid/']), /anderer Prozess/);
  // start.js öffnet YATS trotzdem, aber ohne DevTools-Port
  const profile = `--user-data-dir=${edge.PROFILE}`;
  for (const options of [{ setup: true, foreign: true }, { sapEnabled: true, foreign: true, port: 4712, launchpad: 'https://sap.example.invalid/flp' }])
    assert.deepEqual(launchArgs(options), [profile, '--no-first-run', 'http://localhost:4711/']);
});

test('Alte Tabs des YATS-Profils verwerfen; Anmelde-Tab wiederverwenden statt verdoppeln', async t => {
  const edge = require('../tools/sap-edge');
  const sf = require('../tools/sf-rollstunden');
  const dir = fs.mkdtempSync(path.join(tmp, 'profile-'));
  for (const name of ['Sessions', 'Sessions_Encrypted', 'Cookies-Ordner']) fs.mkdirSync(path.join(dir, 'Default', name), { recursive: true });
  edge.forgetTabs(dir);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'Default')), ['Cookies-Ordner']);
  edge.forgetTabs(path.join(dir, 'fehlt'));

  const calls = [];
  let tabs = [];
  t.mock.method(edge, 'running', async () => true);
  t.mock.method(edge, 'pages', async () => tabs);
  t.mock.method(edge, 'cdp', async (method, params) => { calls.push([method, params]); return {}; });
  t.mock.method(edge, 'send', async (ws, method, params) => { calls.push([ws, method, params]); return {}; });
  t.mock.method(edge, 'ensureEdge', async urls => { calls.push(['ensureEdge', urls]); return {}; });
  const target = 'https://sap.example.invalid/sap/bc/ui2/flp#Shell-home';
  const matches = [url => url.origin === 'https://sap.example.invalid', url => url.hostname === 'login.example.invalid'];
  // kein passender Tab: neuer Tab
  tabs = [{ id: 'y', url: 'http://localhost:4711/', webSocketDebuggerUrl: 'ws://y' }];
  assert.deepEqual(await edge.showTab(target, matches), { reused: false });
  assert.deepEqual(calls.splice(0), [['Target.createTarget', { url: target }]]);
  // offene Anmeldeseite: nur nach vorne holen, nicht neu laden
  tabs.push({ id: 'l', url: 'https://login.example.invalid/x', webSocketDebuggerUrl: 'ws://l' });
  assert.deepEqual(await edge.showTab(target, matches), { reused: true });
  assert.deepEqual(calls.splice(0), [['Target.activateTarget', { targetId: 'l' }]]);
  // Tab auf dem Ziel hat Vorrang: neu laden (stilles Single Sign-on) und nach vorne holen, kein zweiter Tab
  tabs.push({ id: 's', url: 'https://sap.example.invalid/sap/bc/ui2/flp', webSocketDebuggerUrl: 'ws://s' });
  assert.deepEqual(await edge.showTab(target, matches), { reused: true });
  assert.deepEqual(calls.splice(0), [['ws://s', 'Page.navigate', { url: target }], ['Target.activateTarget', { targetId: 's' }]]);
  // YATS-Edge läuft nicht: mit genau dieser Seite starten
  edge.running.mock.mockImplementation(async () => false);
  assert.deepEqual(await edge.showTab(target, matches), { reused: false });
  assert.deepEqual(calls.splice(0), [['ensureEdge', [target]]]);
  assert.equal(await edge.loginState(), 'login');
  assert.equal(await sf.loginState(sf.config({ ...require('../config.example.json').successFactors, enabled: true })), 'login');

  // SuccessFactors: Anmeldeseite derselben Company wiederverwenden, fremde Company nicht
  edge.running.mock.mockImplementation(async () => true);
  const cfg = sf.config({ ...require('../config.example.json').successFactors, enabled: true });
  tabs = [{ id: 'f', url: 'https://login.example.com/login?company=anderefirma', webSocketDebuggerUrl: 'ws://f' },
    { id: 'o', url: 'https://login.example.com/login?company=examplecorp', webSocketDebuggerUrl: 'ws://o' }];
  assert.deepEqual(await sf.showLogin(cfg), { reused: true });
  assert.deepEqual(calls.splice(0), [['Target.activateTarget', { targetId: 'o' }]]);
  tabs.push({ id: 's', url: 'https://sf.example.com/sf/home', webSocketDebuggerUrl: 'ws://s' });
  assert.deepEqual(await sf.showLogin(cfg), { reused: true });
  assert.deepEqual(calls.splice(0), [['ws://s', 'Page.navigate', { url: cfg.page }], ['Target.activateTarget', { targetId: 's' }]]);
});

test('Sitzungs-API: nur eingerichtete Systeme, nicht während eines Syncs', async t => {
  const url = await startServer(t, ['-e', `
    const data = require('./lib/data');
    data.settings.sap = { ...data.settings.sap, enabled: true }; data.sfEnabled = false;
    const edge = require('./tools/sap-edge');
    let state = 'login';
    edge.loginState = async () => state;
    edge.showLaunchpad = async () => { state = 'ok'; return { reused: false }; };
    require('./server');
  `]);
  assert.deepEqual(await (await fetch(url + 'session?kind=sap')).json(), { state: 'login' });
  const opened = await fetch(url + 'session/open', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'sap' }) });
  assert.deepEqual([opened.status, await opened.json()], [200, { reused: false }]);
  assert.deepEqual(await (await fetch(url + 'session?kind=sap')).json(), { state: 'ok' });
  for (const kind of ['sf', 'x']) {
    const response = await fetch(url + 'session?kind=' + kind);
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /nicht eingerichtet/);
  }
});

test('ensureEdge meldet ein laufendes YATS-Profil ohne erreichbaren Port, statt Edge erneut zu starten', async t => {
  const edge = require('../tools/sap-edge');
  const lockDir = fs.mkdtempSync(path.join(tmp, 'edge-'));
  assert.equal(edge.profileRunning(lockDir), false);
  fs.writeFileSync(path.join(lockDir, 'lockfile'), '');
  assert.equal(edge.profileRunning(lockDir), false);
  t.mock.method(edge, 'profileRunning', () => true);
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('fetch failed'); });
  await assert.rejects(edge.ensureEdge(['https://sap.example.invalid/']), /alle YATS-Edge-Fenster schließen/);
});

test('Rollstunden-API nur mit eingerichtetem SuccessFactors; Sitzungsfehler verständlich', async t => {
  const url = await startServer(t, ['-e', `
    require('./lib/data').sfEnabled = true;
    const sf = require('./tools/sf-rollstunden');
    const edge = require('./tools/sap-edge');
    sf.fetchRollstunden = async () => { throw new edge.SessionError(sf.LOGIN); };
    require('./server');
  `]);
  assert.equal((await (await fetch(url + 'config/ui')).json()).sfEnabled, true);
  const entries = await fetch(url + 'entries');
  await entries.json();
  const response = await fetch(url + 'sf/rollstunden', { method: 'POST', headers: {
    'Content-Type': 'application/json', 'If-Match': entries.headers.get('etag') }, body: '{}' });
  assert.equal(response.status, 401);
  assert.match((await response.json()).error, /YATS-Edge bei SuccessFactors anmelden/);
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

test('Zeitraumimport schützt offene Zeilen und wiederholt einen Schaltmonat ohne Transfer oder Duplikate', async t => {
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
  let incomplete = false;
  const ranges = [];
  t.mock.method(api, 'read', async (from, to) => {
    ranges.push([from, to]);
    const calendar = [];
    for (let d = from; d <= to; d = api.addDays(d, 1)) calendar.push([d, 8, '']);
    if (incomplete && from === '2024-03-01') calendar.pop();
    return { calendar, rows: to === date ? [['s3', date, 1, '9001', '20']] : [] };
  });
  const run = async () => {
    const steps = sap.initializeRange('2024-02-17');
    const initial = data.revision();
    for (;;) {
      const { result, revision } = await data.change(initial, () => steps.next());
      if (result.done) return { result: result.value, revision };
      assert.equal(revision, initial);
    }
  };
  const { result, revision } = await run();
  assert.deepEqual(ranges[0], ['2024-02-17', date]);
  assert.deepEqual(ranges.at(-1), [`${new Date().getFullYear()}-12-01`, `${new Date().getFullYear()}-12-31`]);
  assert.equal(result.conflicts.length, 3);
  assert.equal(result.newSap, 1);
  assert.equal((await run()).revision, revision);
  assert.deepEqual(store.load().filter(b => b.status !== 'sap').map(b => ({ ...b, start: 0 })),
    before.map(b => ({ ...b, start: 0 })));
  assert.equal(edge.batch.mock.callCount(), 0);
  incomplete = true;
  await assert.rejects(run(), /unvollständig/);
  assert.equal(data.revision(), revision);
});

test('Schreibfehler beim Import setzt bereits ersetzte Tabellen zurück', async t => {
  const revision = data.revision();
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (src, dest) => {
    if (dest === data.file('kalender.csv')) throw Error('Testfehler');
    rename(src, dest);
  });
  await assert.rejects(data.change(revision, () => data.applyImport(() => {
    data.write('projekte.csv', data.read('projekte.csv') + '\r\n');
    data.write('kalender.csv', data.read('kalender.csv') + '\r\n');
  })), /Testfehler/);
  assert.equal(data.revision(), revision);
});

test('SAP-Ermittlung: fiktives Launchpad, Auswahl statt Raten, präzise Fehler', async () => {
  const { resolve, missing, apply } = require('../tools/sap-discover');
  const { SessionError, ServiceError } = require('../tools/sap-edge');
  const launchpad = require('../examples/sap-launchpad');
  const example = require('../config.example.json');
  const system = { origin: 'https://sap.example.invalid', client: '100', language: 'DE' };
  // Beispielwerte aus config.example.json gelten nie als gültig
  assert.deepEqual(missing({ ...example.sap, ...system }), ['timesheetService', 'employeeService', 'entityType', 'appHash', 'partTimeRole', 'kinds']);
  assert.deepEqual(missing({ ...example.sap }).slice(0, 1), ['origin']);
  assert.deepEqual(missing({ ...system, ...launchpad.expected, partTimeRole: null }), []);
  const session = launchpad.session();
  assert.deepEqual(await resolve(session, { ...example.sap, ...system }), { sap: launchpad.expected });
  assert.equal(session.requests.some(p => !p.startsWith('/sap/')), false);
  // vollständige Werte: nur die beiden $metadata prüfen
  const check = launchpad.session();
  assert.deepEqual(await resolve(check, { ...system, ...launchpad.expected }), { sap: {} });
  assert.deepEqual(check.requests, [launchpad.TIME + '$metadata', launchpad.EMPLOYEE + '$metadata']);
  // mehrdeutig: Auswahl anbieten, gewählte Werte übernehmen, unbekannte Auswahl ablehnen
  const apps = await resolve(launchpad.session({ twoApps: true, twoEmployees: true }), system);
  assert.deepEqual(apps.choices.map(c => [c.field, c.options.map(o => o.value)]), [['appHash', ['Zeitbuchung-erfassen', 'Zeitbuchung-pflegen']]]);
  const employees = await resolve(launchpad.session({ twoApps: true, twoEmployees: true }), system, { appHash: 'Zeitbuchung-pflegen' });
  assert.deepEqual(employees.choices.map(c => [c.field, c.options.map(o => o.value)]), [['employeeService', [launchpad.EMPLOYEE, launchpad.OTHER_EMPLOYEE]]]);
  const chosen = await resolve(launchpad.session({ twoApps: true, twoEmployees: true }), system,
    { appHash: 'Zeitbuchung-pflegen', employeeService: launchpad.OTHER_EMPLOYEE });
  assert.deepEqual([chosen.sap.appHash, chosen.sap.employeeService], ['Zeitbuchung-pflegen', launchpad.OTHER_EMPLOYEE]);
  await assert.rejects(resolve(launchpad.session({ twoApps: true }), system, { appHash: 'Fremd-app' }), { status: 400 });
  // nicht angemeldet ≠ Service nicht gefunden bzw. keine Berechtigung
  await assert.rejects(resolve(launchpad.session({ loggedIn: false }), system), err => err instanceof SessionError && /Nicht am SAP-Launchpad angemeldet/.test(err.message));
  await assert.rejects(resolve(launchpad.session({ noAccess: true }), system), err => err instanceof ServiceError && /nicht gefunden oder keine Berechtigung/.test(err.message));
  await assert.rejects(resolve(launchpad.session({ noAccess: true }), { ...system, ...launchpad.expected }), err => err instanceof ServiceError && /HTTP 403/.test(err.message));
  // übernehmen: SAP aktiv mit geprüften Werten, SuccessFactors nur mit Adresse
  const next = apply(example, { system, sap: launchpad.expected, sf: { origin: 'https://hr.example.com', companyId: 'zzcorp' } });
  assert.deepEqual(next.sap, { ...example.sap, ...system, ...launchpad.expected, enabled: true });
  assert.equal(next.successFactors.enabled && next.successFactors.companyId, 'zzcorp');
  assert.equal(apply(example, { system, sap: launchpad.expected }).successFactors.enabled, false);
  assert.throws(() => apply(example, { system }), /unvollständig/);
});

test('SuccessFactors-Adresse streng prüfen; Datenschutz-Scan gibt nur die freigegebenen Einstiegsadressen frei', () => {
  const { fromSuccessFactors } = require('../tools/sap-edge');
  assert.deepEqual(fromSuccessFactors(' https://hr.example.com/login?company=zz.corp-1 '), { origin: 'https://hr.example.com', companyId: 'zz.corp-1' });
  for (const invalid of ['https://hr.example.com/login', 'http://hr.example.com/login?company=zz', 'https://u:p@hr.example.com/login?company=zz',
    'https://hr.example.com/login?company=a&company=b', 'https://hr.example.com/login?company=<x>', 'keine Adresse'])
    assert.throws(() => fromSuccessFactors(invalid), { status: 400 }, invalid);
  const { APPROVED, unapproved } = require('../tools/check-public');
  const defaults = require('../setup-defaults.json');
  assert.deepEqual(APPROVED, [defaults.launchpad, defaults.successFactors]);
  assert.equal(unapproved(`"${defaults.launchpad}"`), '" "');
  // nur die vollständigen Adressen: Host oder Mandant in anderem Zusammenhang bleiben Treffer
  const host = new URL(defaults.launchpad).origin;
  assert.equal(unapproved(host + '/sap/opu/odata/'), host + '/sap/opu/odata/');
});
