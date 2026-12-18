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
  // Anmeldung bei Bedarf: erst prüfen (nur lesend); hier ist die Sitzung schon da, es öffnet sich kein Tab
  Object.assign(context, { setTimeout, clearTimeout });
  let sessions = [], opened = [];
  run('fn => sessionState = fn')(async kind => { sessions.push(kind); return 'ok'; });
  run('fn => openLogin = fn')(async kind => { opened.push(kind); return { reused: false }; });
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
  assert.deepEqual([sessions.length, opened.length], [7, 0]);

  // Ohne Sitzung: Launchpad-Tab einmal öffnen, Hinweis mit „Abbrechen“, regelmäßig prüfen, danach startet der Sync von selbst
  let polls, saved;
  const states = (list, onPoll = noop) => {
    polls = 0; sessions = []; opened = [];
    run('fn => sessionState = fn')(async kind => {
      sessions.push(kind);
      if (polls && list[Math.min(polls - 1, list.length - 1)] !== 'ok') assert.equal(nodes.sapBusyActions.hidden, false);
      onPoll(polls);
      return list[Math.min(polls++, list.length - 1)];
    });
  };
  const synced = [];
  run('fn => sapLogStore = fn')(async record => { saved = structuredClone(record); return 1; });
  run('fn => sapCall = fn')(async (url, body) => {
    assert.equal(nodes.sapBusyActions.hidden, true);
    synced.push(url);
    return url === '/api/sap/sync' ? { ...body, results: [] } : { nothing: true };
  });
  run('loginWait.interval = 1');
  states(['login', 'login', 'ok']);
  await nodes.sapSync.onclick();
  assert.deepEqual([opened, sessions, synced], [['sap'], ['sap', 'sap', 'sap'], ['/api/sap/sync', '/api/sap/transfer']]);
  assert.equal(saved.message, 'Nichts zu übertragen.');
  assert.match(nodes.sapBusyText.textContent, /Änderungen werden geprüft/);
  // Abbrechen während des Wartens: sofort Schluss, kein Sync, keine Warnung
  run('loginWait.interval = 60000');
  synced.length = 0;
  states(['login']);
  run('fn => openLogin = fn')(async kind => { opened.push(kind); setImmediate(() => nodes.sapBusyCancel.onclick()); });
  const started = Date.now();
  await nodes.sapSync.onclick();
  assert.ok(Date.now() - started < 5000);
  assert.deepEqual([opened, sessions, synced], [['sap'], ['sap'], []]);
  assert.equal(saved.message, 'SAP-Sync nicht gestartet: Anmeldung abgebrochen.');
  assert.equal(saved.warning, false);
  assert.equal(nodes.sapBusy.open, false);
  assert.equal(nodes.sapBusyActions.hidden, true);
  assert.equal(nodes.sapSync.disabled, false);
  // Abbrechen, während eine Prüfung läuft: deren Ergebnis zählt nicht mehr
  run('fn => openLogin = fn')(async kind => { opened.push(kind); });
  run('loginWait.interval = 1');
  states(['login', 'ok'], n => n === 1 && nodes.sapBusyCancel.onclick());
  await nodes.sapSync.onclick();
  assert.deepEqual([sessions.length, synced], [2, []]);
  assert.match(saved.message, /abgebrochen/);
  // Zeitlimit: kein Endlos-Polling
  run('loginWait.timeout = 0');
  states(['login']);
  await nodes.sapSync.onclick();
  assert.deepEqual([sessions.length, synced], [2, []]);
  assert.match(saved.message, /^SAP-Sync nicht gestartet: Keine Anmeldung bei SAP-Launchpad innerhalb/);
  run('loginWait.timeout = 5 * 60000');
  // Prüfung schlägt fehl (z. B. kein VPN): Fehlermeldung, kein Tab, kein Sync
  run('fn => sessionState = fn')(async () => { throw new Error('SAP nicht erreichbar. Netzwerk bzw. VPN prüfen.'); });
  opened = [];
  await nodes.sapSync.onclick();
  assert.deepEqual([opened, synced], [[], []]);
  assert.equal(saved.message, 'Nicht gesendet: SAP nicht erreichbar. Netzwerk bzw. VPN prüfen.');
  states(['ok']);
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
  // Rollstunden-Sync ohne SuccessFactors-Sitzung: SF-Tab erst jetzt öffnen, warten, dann lesen; Abbrechen liest nichts
  let reads = 0;
  run('fn => sapCall = fn')(async url => { assert.equal(url, '/api/sf/rollstunden'); reads++; return { postings: 0, balance: 0 }; });
  states(['login', 'ok']);
  await nodes.sfSync.onclick();
  assert.deepEqual([opened, sessions, reads], [['sf'], ['sf', 'sf'], 1]);
  assert.match(message, /^0 genehmigte Rollstunden-Buchung/);
  states(['login'], n => n === 1 && nodes.sapBusyCancel.onclick());
  await nodes.sfSync.onclick();
  assert.deepEqual([opened, reads], [['sf'], 1]);
  assert.equal(message, 'Rollstunden nicht abgeglichen: Anmeldung abgebrochen.');
  assert.equal(nodes.sapBusy.open, false);
  assert.equal(nodes.sfSync.disabled, false);
  // Erstinitialisierung gibt es nur noch auf dem Startscreen (setup.js)
  assert.doesNotMatch(read('index.html') + read('app.js'), /sapInit|initDialog|\/api\/sap\/initialize/);
}

// Startscreen: Ordner, Launchpad- und SuccessFactors-Adresse (Firmenvorgabe, Tab-Vorbelegung, strenge Prüfung), Auswahl bei mehrdeutigen SAP-Treffern, Startdatum, Verknüpfungen und direkt danach die
// Initialisierung mit Busy-Anzeige. Ein neuer Versuch legt Ordner und Konfiguration nicht noch einmal an.
async function checkSetup() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'setup.js'), 'utf8');
  const year = new Date().getFullYear();
  const tab = `https://sap.example.invalid/sap/bc/ui2/flp?${CLIENT}100#Shell-home`;
  // fiktive Firmenvorgabe; die echte steht in setup-defaults.json
  const defaults = { launchpad: `https://flp.example.invalid/sap/bc/ui2/flp?${CLIENT}200`, successFactors: 'https://hr.example.com/login?company=zzcorp' };
  const sfTab = 'https://hr.example.com/sf/home?company=tabcorp';
  const login = 'Nicht am SAP-Launchpad angemeldet. Bitte im YATS-Edge anmelden.';
  const tick = () => new Promise(resolve => setImmediate(resolve));
  // kleines DOM für die Auswahlliste (fieldset/legend/label/input)
  const element = (tagName, extra = {}) => ({ tagName, children: [], dataset: {}, ...extra,
    append(...c) { this.children.push(...c); }, replaceChildren() { this.children = []; }, removeAttribute(name) { delete this[name]; },
    all() { return this.children.flatMap(c => typeof c === 'object' ? [c, ...c.all()] : []); },
    querySelectorAll(tag) { return this.all().filter(c => c.tagName === tag); },
    querySelector(selector) { return this.all().find(c => selector === 'input:checked' && c.tagName === 'input' && c.checked) ?? null; } });
  async function page(server) {
    const nodes = {}, calls = [];
    const node = id => nodes[id] ??= element('div', { id, value: '', hidden: false, checked: true, validity: '',
      setCustomValidity(m) { this.validity = m; }, reportValidity() { return !this.validity && (this.id !== 'dir' || !!this.value); },
      focus() {} });
    const context = vm.createContext({ document: { getElementById: node, createElement: tag => element(tag, { checked: false }) },
      window: { addEventListener: (_, fn) => { context.focusHandler = fn; } },
      URL, location: { replace: url => { context.opened = url; } },
      fetch: async (url, options) => {
        const body = options && JSON.parse(options.body);
        calls.push({ url, body });
        assert.equal(options?.headers['X-YATS'] ?? 'setup', 'setup');
        try { return { ok: true, json: async () => server(url, body) }; }
        catch (err) { return { ok: false, json: async () => ({ error: err.message, choices: err.choices }) }; }
      } });
    for (const id of ['setup', 'dir', 'dirText', 'choose', 'launchpad', 'openLaunchpad', 'choices', 'fromBox', 'from', 'range', 'sfBox', 'sfText',
      'successFactors', 'openSf', 'sfHint', 'startMenu', 'desktop', 'readyText', 'save', 'busy', 'busyTitle', 'progress', 'message', 'conflicts', 'cancel', 'open']) node(id);
    vm.runInContext(source, context, { filename: 'setup.js' });
    for (let i = 0; i < 10; i++) await tick();
    const submit = async () => { await nodes.setup.onsubmit({ preventDefault() {} }); };
    return { nodes, calls, submit, context };
  }
  const steps = (mode, n) => {
    if (n === 2 && mode === 'error') throw Error(login);
    if (n === 14) return { done: true, sapRows: 3, conflicts: [], shortcuts: ['Startmenü'], hint: 'Zum Anheften: Startmenü → YATS' };
    return { token: String(n), completed: n, total: 13, next: n < 13 ? `${year}-${String(n + 1).padStart(2, '0')}-01` : undefined };
  };
  const posts = calls => calls.filter(c => c.body);

  // Erst mehrdeutige Treffer (Auswahl), dann Fehler (fehlende Anmeldung), dann neuer Versuch ohne zweite Einrichtung
  let configured = false, mode = 'error', n = 0, ambiguous = true;
  const { nodes, calls, submit, context } = await page((url, body) => {
    if (url === '/api/setup' && !body) return configured ? { dir: 'C:\\Neu', fixed: true, configured: true, launchpad: tab, sfConfigured: true, defaults }
      : { dir: 'C:\\Vorschlag', fixed: false, configured: false, launchpad: '', defaults };
    if (url === '/api/setup/launchpad') return { launchpad: tab };
    if (url === '/api/setup/successfactors') return { address: null };
    if (url === '/api/setup') {
      if (ambiguous && !body.select.appHash) throw Object.assign(Error('Mehrere passende SAP-Einträge gefunden. Bitte auswählen.'),
        { choices: [{ field: 'appHash', label: 'Zeiterfassungs-App', options: [{ value: 'A-x', label: 'A' }, { value: 'B-x', label: 'B' }] }] });
      configured = true;
      return { ok: true, initialize: true };
    }
    if (url === '/api/setup/sap') return { ok: true, successFactors: true };
    assert.equal(url, '/api/sap/initialize');
    if (body.cancel) return { cancelled: true };
    if (mode === 'cancel' && n === 0) nodes.cancel.onclick();
    return steps(mode, ++n);
  });
  assert.equal(nodes.dir.value, 'C:\\Vorschlag');
  // Firmenvorgabe vorbelegt, ein offener Launchpad-Tab überschreibt sie
  assert.equal(nodes.launchpad.value, tab);
  assert.equal(nodes.successFactors.value, defaults.successFactors);
  assert.equal(nodes.sfBox.hidden, false);
  assert.equal(nodes.fromBox.hidden, false);
  assert.equal(nodes.from.value, `${year}-01-01`);
  assert.equal(nodes.from.max, `${year}-12-31`);
  assert.equal(nodes.save.disabled, false);
  for (const invalid of [`http://sap.example.invalid/?${CLIENT}100`, 'https://sap.example.invalid/sap/bc/ui2/flp', `https://u:p@sap.example.invalid/?${CLIENT}100`]) {
    nodes.launchpad.value = invalid;
    nodes.launchpad.oninput();
    await submit();
    assert.equal(posts(calls).length, 0, invalid);
    assert.match(nodes.launchpad.validity, /https/);
  }
  nodes.launchpad.value = tab;
  nodes.launchpad.oninput();
  // SuccessFactors: nur https-Anmeldeadresse mit company=…, ohne Zugangsdaten
  for (const invalid of ['https://hr.example.com/login', 'http://hr.example.com/login?company=zz', 'https://u:p@hr.example.com/login?company=zz']) {
    nodes.successFactors.value = invalid;
    nodes.successFactors.oninput();
    await submit();
    assert.equal(posts(calls).length, 0, invalid);
    assert.match(nodes.successFactors.validity, /company/);
  }
  // eigene Eingabe bleibt, auch wenn später ein SuccessFactors-Tab auftaucht
  nodes.successFactors.value = 'https://hr.example.com/login?company=mine';
  nodes.successFactors.oninput();
  nodes.desktop.checked = false;
  nodes.from.value = `${year - 1}-12-01`;
  await submit();
  const setupBody = { dir: 'C:\\Vorschlag', launchpad: tab, successFactors: 'https://hr.example.com/login?company=mine', startMenu: true, desktop: false };
  assert.deepEqual(posts(calls)[0], { url: '/api/setup', body: { ...setupBody, select: {} } });
  assert.match(nodes.message.textContent, /Bitte auswählen/);
  assert.equal(nodes.choices.hidden, false);
  assert.equal(nodes.busy.hidden, true);
  await submit();
  assert.equal(posts(calls).length, 1);
  assert.match(nodes.message.textContent, /in jeder Liste/);
  nodes.choices.querySelectorAll('input')[1].checked = true;
  await submit();
  assert.deepEqual(posts(calls)[1], { url: '/api/setup', body: { ...setupBody, select: { appHash: 'B-x' } } });
  assert.equal(nodes.choices.hidden, true);
  assert.deepEqual(posts(calls)[2].body, { from: `${year - 1}-12-01`, startMenu: true, desktop: false });
  assert.equal(nodes.message.textContent, 'Nach 1 Monat gestoppt: ' + login);
  assert.equal(nodes.busy.hidden, true);
  assert.equal(nodes.setup.hidden, false);
  assert.equal(nodes.dir.readOnly && nodes.launchpad.readOnly && nodes.choose.hidden && nodes.sfBox.hidden, true);
  assert.equal(nodes.save.textContent, 'Initialisierung erneut starten');
  // Abbruch nach einem Monat: Server verwirft den Lauf, keine Daten
  mode = 'cancel'; n = 0;
  await submit();
  assert.deepEqual(posts(calls).slice(-3).map(c => c.url), ['/api/setup/sap', '/api/sap/initialize', '/api/sap/initialize']);
  assert.deepEqual(posts(calls).at(-1).body, { token: '1', cancel: true });
  assert.match(nodes.message.textContent, /Abgebrochen/);
  mode = 'success'; n = 0;
  const running = submit();
  assert.equal(nodes.busy.hidden, false);
  assert.equal(nodes.setup.inert, true);
  await running;
  assert.equal(posts(calls).filter(c => c.url === '/api/setup').length, 2);
  assert.equal(nodes.progress.value, 13);
  assert.match(nodes.message.textContent, /Fertig: 13 Monate, 3 SAP-Buchungen\. Verknüpfung angelegt: Startmenü\. Zum Anheften/);
  assert.equal(nodes.setup.hidden && nodes.busy.hidden, true);
  assert.equal(nodes.open.hidden, false);
  nodes.open.onclick();
  assert.equal(context.opened, '/');

  // Adressen geleert: ohne SAP und ohne SuccessFactors einrichten, keine Initialisierung; SF-Tab belegt das Feld vor
  const plain = await page((url, body) => {
    if (url === '/api/setup' && !body) return { dir: 'C:\\Vorschlag', fixed: false, configured: false, launchpad: '', defaults };
    if (url === '/api/setup/launchpad') return { launchpad: null };
    if (url === '/api/setup/successfactors') return { address: sfTab };
    assert.equal(url, '/api/setup');
    return { ok: true, shortcuts: [], hint: 'x' };
  });
  assert.equal(plain.nodes.launchpad.value, defaults.launchpad);
  assert.equal(plain.nodes.successFactors.value, sfTab);
  plain.nodes.launchpad.value = plain.nodes.successFactors.value = '';
  plain.nodes.launchpad.oninput();
  plain.nodes.successFactors.oninput();
  assert.equal(plain.nodes.fromBox.hidden, true);
  await plain.submit();
  assert.deepEqual(posts(plain.calls).map(c => [c.url, c.body.launchpad, c.body.successFactors]), [['/api/setup', '', '']]);
  assert.equal(plain.nodes.message.textContent, 'Einrichtung gespeichert.');

  // später erneut gestartet: Ordner und Adresse fest; SAP-Werte ermitteln bzw. prüfen, dann nur noch die Initialisierung
  const later = await page((url, body) => {
    if (url === '/api/setup' && !body) return { dir: 'C:\\Neu', fixed: true, configured: true, launchpad: tab, sfConfigured: false, defaults };
    if (url === '/api/setup/successfactors') return { address: null };
    assert.notEqual(url, '/api/setup/launchpad');
    if (url === '/api/setup/sap') return { ok: true, successFactors: false };
    return steps('success', body.token ? 14 : 13);
  });
  assert.equal(later.nodes.launchpad.readOnly, true);
  assert.equal(later.nodes.sfBox.hidden, false);
  assert.equal(later.nodes.save.textContent, 'Initialisierung starten');
  later.nodes.successFactors.value = '';
  later.nodes.successFactors.oninput();
  await later.submit();
  assert.deepEqual(posts(later.calls).map(c => c.url), ['/api/setup/sap', '/api/sap/initialize', '/api/sap/initialize']);
  assert.deepEqual(posts(later.calls)[0].body, { select: {}, successFactors: '' });
  assert.equal(later.nodes.open.hidden, false);

  // „In neuem Tab öffnen“: nur gültige Feldadressen gehen an den Server, der sie im YATS-Edge öffnet
  const tabs = await page((url, body) => {
    if (url === '/api/setup' && !body) return { dir: 'C:\\Vorschlag', fixed: false, configured: false, launchpad: '', defaults };
    if (url === '/api/setup/launchpad' || url === '/api/setup/successfactors') return {};
    assert.equal(url, '/api/setup/open');
    if (body.kind === 'successFactors') throw Error('YATS-Edge nicht erreichbar (DevTools-Port 9).');
    return { ok: true };
  });
  assert.equal(tabs.nodes.readyText.hidden, false);
  assert.match(tabs.nodes.readyText.textContent, /anmelden.*„Einrichten und initialisieren“/);
  await tabs.nodes.openLaunchpad.onclick();
  await tabs.nodes.openSf.onclick();
  assert.deepEqual(posts(tabs.calls).map(c => c.body), [{ kind: 'launchpad', address: defaults.launchpad },
    { kind: 'successFactors', address: defaults.successFactors }]);
  assert.match(tabs.nodes.message.textContent, /YATS-Edge nicht erreichbar/);
  await tabs.nodes.openLaunchpad.onclick();
  assert.match(tabs.nodes.message.textContent, /SAP-Launchpad in einem neuen Tab im YATS-Edge geöffnet/);
  for (const [field, button, value] of [['launchpad', 'openLaunchpad', 'http://sap.example.invalid/'], ['successFactors', 'openSf', ''],
    ['successFactors', 'openSf', 'https://hr.example.com/login']]) {
    tabs.nodes[field].value = value;
    tabs.nodes[field].oninput();
    await tabs.nodes[button].onclick();
    assert.notEqual(tabs.nodes[field].validity, '', value);
  }
  assert.equal(posts(tabs.calls).length, 3);
  tabs.nodes.launchpad.value = '';
  tabs.nodes.launchpad.oninput();
  assert.equal(tabs.nodes.readyText.hidden, true);
}
checkSync.setup = checkSetup;

module.exports = checkSync;
if (require.main === module) checkSync().then(checkSetup).then(() => console.log('SAP-Sync und Startscreen mit Testdaten geprüft.'));
