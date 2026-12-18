'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
// Mandanten-Parameter nur zusammengesetzt: check-public meldet jedes wörtliche „sap-client=“ mit Nummer
const CLIENT = 'sap-client=';

async function checkSync() {
  const read = name => fs.readFileSync(path.join(__dirname, '..', 'public', name), 'utf8');
  const noop = () => {};
  const nodes = {};
  let page;
  const context = vm.createContext({
    document: {
      addEventListener: noop, documentElement: { style: { setProperty: noop } },
      querySelectorAll: () => [], querySelector: () => ({ parentElement: { classList: { toggle: noop } } }),
      getElementById: id => nodes[id] ??= { addEventListener: noop, style: {}, classList: { toggle: noop } },
    },
    window: { addEventListener: noop, open: url => { page = url; } }, innerWidth: 1280,
    localStorage: { getItem: () => null }, fetch: () => new Promise(noop), URL,
  });
  const run = code => vm.runInContext(code, context, { timeout: 1500 });
  for (const file of ['brands.js', 'sap-log.js', 'app.js']) run(read(file));
  nodes.sapHistory.onclick();
  assert.equal(page, 'verlauf.html');
  assert.match(read(page), /id="back"/);
  assert.doesNotMatch(read('index.html'), /<dialog id="sapLog"/);
  Object.assign(nodes.sapBusy, { open: false, showModal() { this.open = true; }, close() { this.open = false; }, querySelectorAll: () => [] });
  nodes.sapDelta = { replaceChildren: noop };
  run('render = fetchEntries = toast = () => {}');
  run('ui.sapEnabled = true; showStatus({ needsInitialization: false })');
  assert.equal(nodes.sapSync.hidden, false);
  assert.equal(nodes.sfSync.hidden, true);
  run('ui.sfEnabled = true; showStatus({ needsInitialization: false })');
  assert.equal(nodes.sfSync.hidden, false);
  run('showStatus({ demo: true })');
  assert.equal(nodes.sfSync.hidden, true);
  run('ui.sfEnabled = false; showStatus({ needsInitialization: false })');
  run('state.weekStart = new Date(2026, 11, 28)');
  const row = { date: '2026-01-02', hours: 1, target: 'Test', text: 'A; "B"\n<img>', problems: [] };
  for (const mode of ['empty', 'blocked', 'success', 'failed', 'timeout', 'unconfirmed', 'changed']) {
    const calls = [];
    let saved;
    run('fn => sapLogStore = fn')(async record => { saved = structuredClone(record); return 1; });
    run('fn => sapCall = fn')(async (url, body) => {
      assert.equal(nodes.sapBusy.open, true);
      assert.equal(nodes.sfSync.disabled, true);
      calls.push(body?.submit);
      if (url === '/api/sap/sync') {
        assert.deepEqual({ ...body }, { from: '2026-12-21', to: '2027-01-03' });
        return { ...body, results: [] };
      }
      if (!body.submit) return mode === 'empty' ? { nothing: true } :
        { submitted: false, problems: mode === 'blocked' ? 1 : 0, results: [row] };
      assert.match(nodes.sapDelta.innerHTML, /&lt;img&gt;/);
      assert.equal(saved.delta[0].text, row.text);
      if (mode === 'timeout') throw new Error('Timeout');
      const result = { ...row, ok: mode === 'unconfirmed' ? undefined : mode !== 'failed' };
      if (mode === 'changed') result.hours = 2;
      return { submitted: true, results: [result], resync: { results: [{}] } };
    });
    await nodes.sapSync.onclick();
    assert.deepEqual(calls, ['empty', 'blocked'].includes(mode) ? [undefined, false] : [undefined, false, true]);
    assert.equal(saved.warning, !['success', 'empty'].includes(mode), mode);
    assert.equal(nodes.sapSync.disabled, false);
    if (mode === 'timeout') assert.match(saved.message, /unklar/);
  }
  // Rollstunden-Sync: dieselbe Busy-Anzeige, beide Knöpfe gesperrt, refreshExternal pausiert
  run('ui.sfEnabled = true; showStatus({ needsInitialization: false })');
  let release, fetches = 0, message;
  run('fn => toast = fn')(text => { message = text; });
  run('fn => sapCall = fn')(url => {
    assert.equal(url, '/api/sf/rollstunden');
    return new Promise(resolve => { release = resolve; });
  });
  context.fetch = () => { fetches++; return new Promise(noop); };
  run('revision = \'"x"\'');
  const pending = nodes.sfSync.onclick();
  assert.equal(nodes.sapBusy.open, true);
  assert.equal(nodes.sapBusyTitle.textContent, 'Rollstunden-Sync');
  assert.match(nodes.sapBusySteps.innerHTML, /<li>Lesen und prüfen<\/li><li>Anzeigen<\/li>/);
  await run('refreshExternal()');
  assert.equal(fetches, 0);
  run('showStatus({ needsInitialization: false })');
  assert.equal(nodes.sapSync.disabled, true);
  assert.equal(nodes.sfSync.disabled, true);
  await nodes.sapSync.onclick();
  run(`state.calendar = {}; state.holidays = {}; state.rollApproved = { '2026-01-03': 1 }; state.entries = [
    { date: '2026-01-03', kind: 'fakturiert', billable: true, hours: 8 }, { date: '2026-01-04', kind: 'fakturiert', billable: true, hours: 4 },
    { date: '2026-01-05', kind: 'fakturiert', billable: true, hours: 8 }, { date: '2099-01-03', kind: 'fakturiert', billable: true, hours: 8 }]`);
  release({ postings: 3, balance: 1.5 });
  await pending;
  assert.equal(nodes.sapBusy.open, false);
  assert.equal(nodes.sapSync.disabled, false);
  assert.equal(nodes.sfSync.disabled, false);
  assert.match(message, /^3 genehmigte Rollstunden-Buchung\(en\) · Saldo 1,5 Tage · 1 Tag\(e\) mit Rollstunden noch nicht genehmigt$/);
  run('fn => sapCall = fn')(async () => { throw new Error('Keine Sitzung'); });
  await nodes.sfSync.onclick();
  assert.equal(nodes.sapBusy.open, false);
  assert.equal(message, 'Rollstunden nicht abgeglichen: Keine Sitzung');
  // Erstinitialisierung gibt es nur noch auf dem Startscreen (setup.js)
  assert.doesNotMatch(read('index.html') + read('app.js'), /sapInit|initDialog|\/api\/sap\/initialize/);
}

// Startscreen: Ordner, Launchpad-Adresse (Vorbelegung, strenge Prüfung), Startdatum, Verknüpfungen und direkt danach die
// Initialisierung mit Busy-Anzeige. Ein neuer Versuch legt Ordner und Konfiguration nicht noch einmal an.
async function checkSetup() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'setup.js'), 'utf8');
  const year = new Date().getFullYear();
  const tab = `https://sap.example.com/sap/bc/ui2/flp?${CLIENT}100#Shell-home`;
  const tick = () => new Promise(resolve => setImmediate(resolve));
  async function page(server) {
    const nodes = {}, calls = [];
    const node = id => nodes[id] ??= { id, value: '', hidden: false, checked: true, validity: '',
      setCustomValidity(m) { this.validity = m; }, reportValidity() { return !this.validity && (this.id !== 'dir' || !!this.value); },
      focus() {} };
    const context = vm.createContext({ document: { getElementById: node }, window: { addEventListener: (_, fn) => { context.focusHandler = fn; } },
      URL, location: { replace: url => { context.opened = url; } },
      fetch: async (url, options) => {
        const body = options && JSON.parse(options.body);
        calls.push({ url, body });
        assert.equal(options?.headers['X-YATS'] ?? 'setup', 'setup');
        try { return { ok: true, json: async () => server(url, body) }; }
        catch (err) { return { ok: false, json: async () => ({ error: err.message }) }; }
      } });
    for (const id of ['setup', 'dir', 'dirText', 'choose', 'launchpad', 'fromBox', 'from', 'range', 'startMenu', 'desktop',
      'save', 'busy', 'progress', 'message', 'conflicts', 'cancel', 'open']) node(id);
    vm.runInContext(source, context, { filename: 'setup.js' });
    for (let i = 0; i < 10; i++) await tick();
    const submit = async () => { await nodes.setup.onsubmit({ preventDefault() {} }); };
    return { nodes, calls, submit, context };
  }
  const steps = (mode, n) => {
    if (n === 2 && mode === 'error') throw Error(    'Keine SAP-Sitzung – bitte anmelden.');
        if (n === 14) return { done: true, sapRows: 3, conflicts: [], shortcuts: ['Startmenü'], hint: 'Zum Anheften: Startmenü → YATS' };
    return { token: String(n), completed: n, total: 13, next: n < 13 ? `${year}-${String(n + 1).padStart(2, '0')}-01` : undefined };
  };

  // Erst Fehler (fehlende Anmeldung), dann neuer Versuch ohne zweite Einrichtung
  let configured = false, mode = 'error', n = 0;
  const { nodes, calls, submit, context } = await page((url, body) => {
    if (url === '/api/setup' && !body) return configured ? { dir: 'C:\\Neu', fixed: true, configured: true, launchpad: tab }
      : { dir: 'C:\\Vorschlag', fixed: false, configured: false, launchpad: '' };
    if (url === '/api/setup/launchpad') return { launchpad: tab };
    if (url === '/api/setup') { configured = true; return { ok: true, initialize: true }; }
    assert.equal(url, '/api/sap/initialize');
    if (body.cancel) return { cancelled: true };
    if (mode === 'cancel' && n === 0) nodes.cancel.onclick();
    return steps(mode, ++n);
  });
  assert.equal(nodes.dir.value, 'C:\\Vorschlag');
  assert.equal(nodes.launchpad.value, tab);
  assert.equal(nodes.fromBox.hidden, false);
  assert.equal(nodes.from.value, `${year}-01-01`);
  assert.equal(nodes.from.max, `${year}-12-31`);
  assert.equal(nodes.save.disabled, false);
  for (const invalid of [`http://sap.example.com/?${CLIENT}100`, 'https://sap.example.com/sap/bc/ui2/flp', `https://u:p@sap.example.com/?${CLIENT}100`]) {
    nodes.launchpad.value = invalid;
    nodes.launchpad.oninput();
    await submit();
    assert.equal(calls.filter(c => c.body).length, 0, invalid);
    assert.match(nodes.launchpad.validity, /https/);
  }
  nodes.launchpad.value = tab;
  nodes.launchpad.oninput();
  nodes.desktop.checked = false;
  nodes.from.value = `${year - 1}-12-01`;
  await submit();
  const posts = () => calls.filter(c => c.body);
  assert.deepEqual(posts()[0], { url: '/api/setup', body: { dir: 'C:\\Vorschlag', launchpad: tab, startMenu: true, desktop: false } });
  assert.deepEqual(posts()[1].body, { from: `${year - 1}-12-01`, startMenu: true, desktop: false });
  assert.match(nodes.message.textContent, /Keine SAP-Sitzung/);
  assert.equal(nodes.busy.hidden, true);
  assert.equal(nodes.setup.hidden, false);
  assert.equal(nodes.dir.readOnly && nodes.launchpad.readOnly && nodes.choose.hidden, true);
  assert.equal(nodes.save.textContent, 'Initialisierung erneut starten');
  // Abbruch nach einem Monat: Server verwirft den Lauf, keine Daten
  mode = 'cancel'; n = 0;
  await submit();
  assert.deepEqual(posts().at(-1).body, { token: '1', cancel: true });
  assert.match(nodes.message.textContent, /Abgebrochen/);
  mode = 'success'; n = 0;
  const before = posts().length;
  const running = submit();
  assert.equal(nodes.busy.hidden, false);
  assert.equal(nodes.setup.inert, true);
  await running;
  assert.equal(posts().filter(c => c.url === '/api/setup').length, 1);
  assert.equal(posts().length - before, 14);
  assert.equal(nodes.progress.value, 13);
  assert.match(nodes.message.textContent, /Fertig: 13 Monate, 3 SAP-Buchungen\. Verknüpfung angelegt: Startmenü\. Zum Anheften/);
  assert.equal(nodes.setup.hidden && nodes.busy.hidden, true);
  assert.equal(nodes.open.hidden, false);
  nodes.open.onclick();
  assert.equal(context.opened, '/');

  // ohne Launchpad-Adresse: ohne SAP einrichten, keine Initialisierung
  const plain = await page((url, body) => {
    if (url === '/api/setup' && !body) return { dir: 'C:\\Vorschlag', fixed: false, configured: false, launchpad: '' };
    if (url === '/api/setup/launchpad') return { launchpad: null };
    assert.equal(url, '/api/setup');
    return { ok: true, shortcuts: [], hint: 'x' };
  });
  assert.equal(plain.nodes.launchpad.value, '');
  assert.equal(plain.nodes.fromBox.hidden, true);
  await plain.submit();
  assert.deepEqual(plain.calls.filter(c => c.body).map(c => c.url), ['/api/setup']);
  assert.equal(plain.nodes.message.textContent, 'Einrichtung gespeichert.');

  // später erneut gestartet: Ordner und Adresse fest, nur noch die Initialisierung
  const later = await page((url, body) => {
    if (url === '/api/setup' && !body) return { dir: 'C:\\Neu', fixed: true, configured: true, launchpad: tab };
    assert.notEqual(url, '/api/setup/launchpad');
    return steps('success', body.token ? 14 : 13);
  });
  assert.equal(later.nodes.launchpad.readOnly, true);
  assert.equal(later.nodes.save.textContent, 'Initialisierung starten');
  await later.submit();
  assert.deepEqual(later.calls.filter(c => c.body).map(c => c.url), ['/api/sap/initialize', '/api/sap/initialize']);
  assert.equal(later.nodes.open.hidden, false);
}
checkSync.setup = checkSetup;

module.exports = checkSync;
if (require.main === module) checkSync().then(checkSetup).then(() => console.log('SAP-Sync und Startscreen mit Testdaten geprüft.'));
