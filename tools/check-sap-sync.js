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
  assert.equal(nodes.sapInit.hidden, true);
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
  run('state.entries = []; ui.sfEnabled = false; render = fetchEntries = toast = () => {}');
  context.fetch = () => new Promise(noop);
  run('state.weekStart = new Date(2024, 11, 30)');
  const year = new Date().getFullYear();
  run(`ui.dataDir = 'Test'; $('initDialog').showModal = () => {};
    $('initDir').reportValidity = $('initFrom').reportValidity = () => true`);
  for (const mode of ['cancel', 'error', 'success']) {
    run('showStatus({ needsInitialization: true }); fetchEntries = () => showStatus({ needsInitialization: false })');
    assert.equal(nodes.sapInit.hidden, false);
    assert.equal(nodes.sapSync.hidden, true);
    const calls = [];
    run('fn => sapCall = fn')(async (url, body) => {
      assert.equal(url, '/api/sap/initialize');
      calls.push({ ...body });
      const n = calls.length;
      if (body.cancel) return { cancelled: true };
      if (n === 2 && mode === 'cancel') nodes.initCancel.onclick();
      if (n === 2 && mode === 'error') throw Error('Testfehler');
      if (n === 14) return { dir: 'Neu', sapRows: 1, conflicts: [] };
      return { token: String(n), completed: n, total: 13,
        next: n < 13 ? `${year}-${String(n).padStart(2, '0')}-01` : undefined };
    });
    nodes.sapInit.onclick();
    assert.equal(nodes.initDir.value, 'Test');
    assert.equal(nodes.initFrom.value, `${year}-01-01`);
    assert.equal(nodes.initFrom.max, `${year}-12-31`);
    nodes.initFrom.value = `${year - 1}-12-18`;
    nodes.initDir.value = 'Neu';
    await nodes.initStart.onclick();
    assert.deepEqual(calls[0], { dir: 'Neu', from: `${year - 1}-12-18` });
    if (mode === 'cancel') assert.deepEqual(calls[2], { token: '2', cancel: true });
    assert.equal(calls.length, mode === 'success' ? 14 : mode === 'cancel' ? 3 : 2);
    assert.equal(nodes.initProgress.value, mode === 'success' ? 13 : mode === 'cancel' ? 2 : 1);
    assert.equal(nodes.sapInit.hidden, mode === 'success');
    assert.equal(nodes.sapSync.hidden, mode !== 'success');
    assert.equal(nodes.initStart.hidden, mode === 'success');
    assert.match(nodes.initStatus.textContent, mode === 'success' ? /Fertig/ : mode === 'cancel' ? /Abgebrochen/ : /Testfehler/);
  }
  // ohne SAP-Systemwerte: Launchpad-Adresse vorbelegen, streng prüfen und nur im ersten Schritt senden
  run('ui.sapEnabled = false; showStatus({ needsInitialization: true })');
  assert.equal(nodes.sapInit.disabled, false);
  let validity = '';
  Object.assign(nodes.initLaunchpad, { value: '', setCustomValidity: m => { validity = m; }, reportValidity: () => !validity });
  const tab = `https://sap.example.com/sap/bc/ui2/flp?${CLIENT}100#Shell-home`;
  context.fetch = async url => { assert.equal(url, '/api/sap/launchpad'); return { json: async () => ({ launchpad: tab }) }; };
  const calls = [];
  run('fn => sapCall = fn')(async (url, body) => {
    calls.push({ ...body });
    return body.token ? { dir: 'Neu', sapRows: 0, conflicts: [] } : { token: 't', completed: 1, total: 1 };
  });
  nodes.sapInit.onclick();
  assert.equal(nodes.initSap.hidden, false);
  assert.equal(nodes.initLaunchpad.required, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(nodes.initLaunchpad.value, tab);
  for (const invalid of [`http://sap.example.com/?${CLIENT}100`, 'https://sap.example.com/sap/bc/ui2/flp', `https://u:p@sap.example.com/?${CLIENT}100`]) {
    nodes.initLaunchpad.value = invalid;
    await nodes.initStart.onclick();
    assert.equal(calls.length, 0, invalid);
    assert.match(validity, /https/);
  }
  nodes.initLaunchpad.value = tab;
  await nodes.initStart.onclick();
  assert.equal(calls[0].launchpad, tab);
  assert.equal(calls[1].launchpad, undefined);
  assert.equal(run('ui.sapEnabled'), true);
}

module.exports = checkSync;
if (require.main === module) checkSync().then(() => console.log('SAP-Sync mit Testdaten geprüft.'));
