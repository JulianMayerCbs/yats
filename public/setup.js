'use strict';
const $ = id => document.getElementById(id);
const year = new Date().getFullYear();
let state = {}, running = false, stop = false;
async function request(path, body) {
  const response = await fetch(path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-YATS': 'setup' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(Error(result.error), { choices: result.choices });
  return result;
}
// Mehrdeutige Treffer aus dem Launchpad: der Nutzer wählt, YATS rät nicht
function showChoices(choices) {
  const box = $('choices');
  box.replaceChildren();
  for (const { field, label, options } of choices) {
    const set = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = label;
    set.append(legend);
    for (const option of options) {
      const row = document.createElement('label');
      row.className = 'check';
      const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'choice-' + field, value: option.value });
      input.dataset.field = field;
      row.append(input, ' ' + option.label);
      set.append(row);
    }
    box.append(set);
  }
  box.hidden = !choices.length;
}
// Antworten auf offene Auswahlen; null, solange eine Gruppe ohne Auswahl ist
function selection() {
  const select = {};
  for (const set of $('choices').querySelectorAll('fieldset')) {
    const checked = set.querySelector('input:checked');
    if (!checked) return null;
    select[checked.dataset.field] = checked.value;
  }
  return select;
}
function discovering(on) {
  $('busyTitle').textContent = on ? 'SAP-Werte aus dem Launchpad ermitteln und prüfen …' : 'SAP wird initialisiert …';
  if (on) $('progress').removeAttribute('value');
  $('busy').hidden = !on;
}
// gleiche Regeln wie tools/sap-edge.js fromLaunchpad: nur https ohne Zugangsdaten, dreistelliger sap-client
function launchpadError(value) {
  try {
    const url = new URL(value.trim());
    const language = url.searchParams.get('sap-language');
    if (url.protocol === 'https:' && !url.username && !url.password && /^\d{3}$/.test(url.searchParams.get('sap-client') || '') &&
        (language === null || /^[A-Z]{2}$/i.test(language))) return '';
  } catch { /* ungültig */ }
  return 'Vollständige https-Adresse des SAP-Launchpads mit sap-client aus der Adresszeile kopieren.';
}
// gleiche Regeln wie tools/sap-edge.js fromSuccessFactors: nur https ohne Zugangsdaten, mit company=…
function sfError(value) {
  try {
    const url = new URL(value.trim());
    const company = url.searchParams.get('company') || url.searchParams.get('bplte_company') || '';
    if (url.protocol === 'https:' && !url.username && !url.password && /^[\w.-]+$/.test(company)) return '';
  } catch { /* ungültig */ }
  return 'Vollständige https-Anmeldeadresse von SuccessFactors mit company=… einfügen.';
}
const withSap = () => !!$('launchpad').value.trim();
const edited = {};
function update() {
  $('fromBox').hidden = !withSap();
  $('save').textContent = state.configured ? 'Initialisierung starten' : withSap() ? 'Einrichten und initialisieren' : 'Einrichten';
  $('readyText').hidden = !withSap();
  $('readyText').textContent = `Erst in den geöffneten Tabs anmelden (SAP-Launchpad und gegebenenfalls SuccessFactors), dann „${$('save').textContent}“.`;
}
// Vorbelegung aus offenen Tabs im YATS-Edge; überschreibt die Vorgabe, nie eine eigene Eingabe. Kein Treffer ändert nichts.
async function prefill() {
  if (running) return;
  try {
    if (!state.configured && !edited.launchpad) {
      const { launchpad } = await request('/api/setup/launchpad');
      if (launchpad && !edited.launchpad && !state.configured) { $('launchpad').value = launchpad; update(); }
    }
    if (!state.sfConfigured && !edited.successFactors) {
      const { address } = await request('/api/setup/successfactors');
      if (address && !edited.successFactors) $('successFactors').value = address;
    }
  } catch { /* ohne Vorbelegung */ }
}
function show(next) {
  state = next;
  const defaults = state.defaults || {};
  $('dir').value = state.dir;
  $('dir').readOnly = $('choose').hidden = state.fixed || state.configured;
  $('launchpad').value = state.launchpad || (edited.launchpad ? $('launchpad').value : defaults.launchpad || '');
  $('launchpad').readOnly = state.configured;
  if (!edited.successFactors) $('successFactors').value = state.sfConfigured ? '' : defaults.successFactors || '';
  $('sfBox').hidden = !!state.sfConfigured;
  if (state.configured) $('dirText').textContent = 'Ordner und SAP sind eingerichtet. Es fehlt noch die einmalige Initialisierung aus SAP.';
  update();
}
request('/api/setup').then(next => {
  $('from').value = `${year}-01-01`;
  $('from').max = `${year}-12-31`;
  $('range').textContent = `Bis 31.12.${year} werden Buchungen, Kalender und Projekte einmalig aus SAP gelesen. Keine Übertragung an SAP.`;
  show(next);
  $('save').disabled = false;
  prefill();
}).catch(err => { $('message').textContent = err.message; });
$('launchpad').oninput = () => { edited.launchpad = true; $('launchpad').setCustomValidity(''); showChoices([]); update(); };
$('successFactors').oninput = () => { edited.successFactors = true; $('successFactors').setCustomValidity(''); };
// Adresse aus dem Feld als neuen Tab im YATS-Edge öffnen, damit die Anmeldung dort entsteht, wo YATS sie liest
async function openTab(kind, field, check, name) {
  const input = $(field);
  const address = input.value.trim();
  input.setCustomValidity(address ? check(address) : 'Zuerst eine Adresse eintragen.');
  if (!input.reportValidity()) return;
  try {
    await request('/api/setup/open', { kind, address });
    $('message').textContent = `${name} in einem neuen Tab im YATS-Edge geöffnet. Dort anmelden und danach hier weitermachen.`;
  } catch (err) { $('message').textContent = err.message; }
}
$('openLaunchpad').onclick = () => openTab('launchpad', 'launchpad', launchpadError, 'SAP-Launchpad');
$('openSf').onclick = () => openTab('successFactors', 'successFactors', sfError, 'SuccessFactors');
window.addEventListener('focus', prefill);
$('choose').onclick = async () => {
  $('choose').disabled = $('save').disabled = true;
  try {
    const { dir } = await request('/api/setup/folder', {});
    if (dir) $('dir').value = dir;
  } catch (err) { $('message').textContent = err.message; }
  finally { $('choose').disabled = $('save').disabled = false; }
};
$('cancel').onclick = () => {
  stop = true;
  $('cancel').disabled = true;
  $('cancel').textContent = 'Abbruch vorgemerkt …';
};
function finish(result, text) {
  $('setup').hidden = $('busy').hidden = $('cancel').hidden = true;
  $('message').textContent = [text,
    result.shortcuts.length ? `Verknüpfung angelegt: ${result.shortcuts.join(', ')}.` : '',
    result.warning || '', result.shortcuts.includes('Startmenü') ? result.hint + '.' : ''].filter(Boolean).join(' ');
  $('open').hidden = false;
  $('open').focus();
}
// Monat für Monat aus SAP lesen; gespeichert wird erst nach dem letzten Monat (alles oder nichts)
async function initialize() {
  const step = body => request('/api/sap/initialize', body);
  const progress = $('progress');
  let next = $('from').value, token, completed = 0;
  stop = false;
  progress.value = 0;
  progress.max = (year - Number(next.slice(0, 4))) * 12 + 13 - Number(next.slice(5, 7));
  Object.assign($('cancel'), { hidden: false, disabled: false, textContent: 'Nach diesem Monat abbrechen' });
  $('busy').hidden = false;
  try {
    while (next && !stop) {
      $('message').textContent = `${next.slice(5, 7)}/${next.slice(0, 4)} wird geladen (${completed + 1}/${progress.max}) …`;
      const part = await step(token ? { token } : { from: $('from').value,
        startMenu: $('startMenu').checked, desktop: $('desktop').checked });
      token = part.token;
      next = part.next;
      progress.max = part.total;
      progress.value = completed = part.completed;
    }
    if (stop) {
      if (token) await step({ token, cancel: true });
      throw Error('Abgebrochen. Keine Daten übernommen.');
    }
    $('cancel').disabled = true;
    $('message').textContent = 'Daten lokal speichern …';
    const result = await step({ token });
    const conflicts = result.conflicts.map(c => `${c.date} (${c.status})`);
    if (conflicts.length) $('conflicts').textContent = `${conflicts.length} Konflikt(e) – SAP-Gegenstück fehlt, lokal erhalten: ${conflicts.join(', ')}`;
    finish(result, `Fertig: ${completed} ${completed === 1 ? 'Monat' : 'Monate'}, ${result.sapRows} SAP-Buchungen.`);
  } catch (err) {
    throw Error(completed && !stop ? `Nach ${completed} ${completed === 1 ? 'Monat' : 'Monaten'} gestoppt: ${err.message}` : err.message);
  } finally {
    $('busy').hidden = $('cancel').hidden = true;
  }
}
$('setup').onsubmit = async event => {
  event.preventDefault();
  if (running) return;
  $('launchpad').setCustomValidity(withSap() && !state.configured ? launchpadError($('launchpad').value) : '');
  const sf = state.sfConfigured ? '' : $('successFactors').value.trim();
  $('successFactors').setCustomValidity(sf ? sfError(sf) : '');
  if (!$('dir').reportValidity() || !$('launchpad').reportValidity() || !$('successFactors').reportValidity() ||
      (withSap() && !$('from').reportValidity())) return;
  const select = selection();
  if (!select) { $('message').textContent = 'Bitte in jeder Liste einen Eintrag auswählen.'; return; }
  running = $('save').disabled = $('setup').inert = true;
  $('conflicts').textContent = '';
  try {
    if (!state.configured) {
      $('message').textContent = withSap() ? 'SAP-Werte ermitteln, Ordner und Konfiguration anlegen …' : 'Ordner und Konfiguration anlegen …';
      discovering(withSap());
      const result = await request('/api/setup', { dir: $('dir').value.trim(), launchpad: $('launchpad').value.trim(),
        successFactors: sf, select, startMenu: $('startMenu').checked, desktop: $('desktop').checked }).finally(() => discovering(false));
      showChoices([]);
      if (!result.initialize) return finish(result, 'Einrichtung gespeichert.');
      // ab hier gibt es Ordner und config.json: ein neuer Versuch startet nur die Initialisierung
      show(await request('/api/setup'));
    } else {
      // fehlende oder fiktive SAP-Werte nachtragen bzw. vorhandene prüfen, bevor initialisiert wird
      $('message').textContent = 'SAP-Werte aus dem Launchpad prüfen …';
      discovering(true);
      await request('/api/setup/sap', { select, successFactors: sf }).finally(() => discovering(false));
      showChoices([]);
      if (sf) show(await request('/api/setup'));
    }
    await initialize();
  } catch (err) {
    if (err.choices) showChoices(err.choices);
    $('message').textContent = err.message;
    if (state.configured) $('save').textContent = 'Initialisierung erneut starten';
  } finally {
    running = $('setup').inert = false;
    $('save').disabled = false;
  }
};
$('open').onclick = () => location.replace('/');
