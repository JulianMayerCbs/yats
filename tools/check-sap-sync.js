'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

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
    localStorage: { getItem: () => null }, fetch: () => new Promise(noop),
  });
  const run = code => vm.runInContext(code, context, { timeout: 1500 });
  for (const file of ['brands.js', 'sap-log.js', 'app.js']) run(read(file));
  nodes.sapHistory.onclick();
  assert.equal(page, 'verlauf.html');
  assert.match(read(page), /id="back"/);
  assert.doesNotMatch(read('index.html'), /<dialog id="sapLog"/);
  Object.assign(nodes.sapBusy, { showModal: noop, close: noop, querySelectorAll: () => [] });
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
  run('state.weekStart = new Date(2024, 11, 30)');
  assert.equal(run('initWeek().year'), 2024);
  context.localStorage.getItem = () => 'false';
  assert.equal(run('initWeek().year'), 2025);
  for (const n of [2, 12]) {
    run('showStatus({ needsInitialization: true }); fetchEntries = () => showStatus({ needsInitialization: false })');
    assert.equal(nodes.sapInit.hidden, false);
    assert.equal(nodes.sapSync.hidden, true);
    const calls = [];
    run('fn => sapCall = fn')(async (url, body) => {
      assert.equal(url, '/api/sap/initialize');
      assert.equal(body.year, 2025);
      calls.push(body.month);
      if (n === 2 && body.month === n) nodes.initCancel.onclick();
      return { sapRows: 0, conflicts: [] };
    });
    run(`$('initDialog').showModal = () => {}`);
    nodes.sapInit.onclick();
    await nodes.initStart.onclick();
    assert.deepEqual(calls, Array.from({ length: n }, (_, i) => i + 1));
    assert.equal(nodes.initProgress.value, n);
    assert.equal(nodes.sapInit.hidden, true);
    assert.equal(nodes.sapSync.hidden, false);
    assert.equal(nodes.initStart.hidden, n === 12);
    assert.match(nodes.initStatus.textContent, n === 2 ? /Abgebrochen/ : /Fertig/);
  }
}

module.exports = checkSync;
if (require.main === module) checkSync().then(() => console.log('SAP-Sync mit Testdaten geprüft.'));
