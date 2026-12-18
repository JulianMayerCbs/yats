'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

// Nur die lokale, geprüfte Oberfläche mit fiktiven Buchungen ausführen, ohne Server.
function check(dir) {
  const read = name => fs.readFileSync(path.join(dir, name), 'utf8');
  for (const file of fs.readdirSync(dir).filter(name => name.endsWith('.js'))) {
    new vm.Script(read(file), { filename: file });
  }
  const html = read('index.html');
  for (const id of ['fzaBalance', 'fzaPeriod', 'fzaValue', 'sapSync', 'sapHistory', 'openAnalysis']) {
    assert.equal(html.split(`id="${id}"`).length, 2, `Genau ein Element #${id} erwartet`);
  }
  const setup = read('setup.html');
  for (const id of ['setup', 'dir', 'launchpad', 'openLaunchpad', 'choices', 'from', 'sfBox', 'successFactors', 'openSf', 'startMenu', 'desktop',
    'readyText', 'save', 'busy', 'busyTitle', 'progress', 'cancel', 'open']) {
    assert.equal(setup.split(`id="${id}"`).length, 2, `Genau ein Element #${id} im Startscreen erwartet`);
  }
  assert.doesNotMatch(read('auswertung.html') + read('auswertung.js'), /\bfz[av]\b/i);
  const nodes = {};
  const noop = () => {};
  const document = {
    addEventListener: noop, documentElement: { style: { setProperty: noop } },
    querySelectorAll: () => [], querySelector: () => ({ parentElement: { classList: { toggle: noop } } }),
    getElementById: id => nodes[id] ??= { addEventListener: noop, style: {}, classList: { toggle: noop } },
  };
  let show = true;
  const context = vm.createContext({
    document, window: { addEventListener: noop }, innerWidth: 1280,
    localStorage: { getItem: key => key === 'mts.showPrev' ? JSON.stringify(show) : null },
    fetch: () => new Promise(noop),
  });
  const run = code => vm.runInContext(code, context, { timeout: 1500 });
  run(read('brands.js'));
  run(read('sap-log.js'));
  run(read('app.js'));
  const state = run('state');
  state.weekStart = new Date(2026, 11, 28);
  state.calendar = { '2026-12-24': { soll: 4 }, '2026-12-25': { soll: 0 } };
  state.entries = [
    ['2026-12-18', 14], ['2026-12-21', 10], ['2026-12-24', 5], ['2026-12-25', 9],
    ['2026-12-28', 1.25, false, 'FZA Test'], ['2026-12-29', 10, true, 'FORECAST'],
    ['2026-12-30', 7], ['2026-12-30', 2, false, 'Reise', 'Reise'], ['2027-01-04', 8],
  ].map(([date, hours, billable = true, descInvoice = 'Test', kind], id) =>
    ({ id, date, hours, billable, descInvoice, kind, status: 'lokal', target: 'C-TEST', start: 0 }));
  for (show of [true, false]) {
    run('renderGrid()');
    assert.equal(Boolean(nodes.gridPrev.innerHTML), show);
    assert.equal(nodes.fzaPeriod.textContent, '21.12.2026 – 03.01.2027');
    assert.equal(nodes.fzaValue.textContent, '+2,75 h');
    assert.doesNotMatch(nodes.prevHeads.innerHTML + nodes.dayHeads.innerHTML, /\bfz[av]\b/i);
  }
  run('goWeek(1)');
  assert.equal(nodes.fzaPeriod.textContent, '28.12.2026 – 10.01.2027');
  assert.equal(nodes.fzaValue.textContent, '−0,25 h');
  run('goWeek(1)');
  assert.equal(nodes.fzaValue.textContent, '0 h');
}

module.exports = check;
if (require.main === module) {
  check(path.join(__dirname, '..', 'public'));
  require('./check-sap-sync')().then(require('./check-sap-sync').setup).then(() =>
    console.log('UI: Syntax, Zwei-Wochen-FZA, Auswertung, SAP-Sync und Startscreen mit Testdaten geprüft.'));
}
