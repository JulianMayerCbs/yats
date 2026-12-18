'use strict';
const $ = id => document.getElementById(id);
const year = new Date().getFullYear();
let state = {}, running = false, stop = false;
async function request(path, body) {
  const response = await fetch(path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-YATS': 'setup' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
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
const withSap = () => !!$('launchpad').value.trim();
function update() {
  $('fromBox').hidden = !withSap();
  $('save').textContent = state.configured ? 'Initialisierung starten' : withSap() ? 'Einrichten und initialisieren' : 'Einrichten';
}
// Vorbelegung aus einem offenen Launchpad-Tab im YATS-Edge; kein Treffer lässt das Feld leer
async function prefill() {
  if (state.configured || running || withSap()) return;
  try {
    const { launchpad } = await request('/api/setup/launchpad');
    if (launchpad && !withSap() && !state.configured) { $('launchpad').value = launchpad; update(); }
  } catch { /* ohne Vorbelegung */ }
}
function show(next) {
  state = next;
  $('dir').value = state.dir;
  $('dir').readOnly = $('choose').hidden = state.fixed || state.configured;
  $('launchpad').value = state.launchpad || $('launchpad').value;
  $('launchpad').readOnly = state.configured;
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
$('launchpad').oninput = () => { $('launchpad').setCustomValidity(''); update(); };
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
  if (!$('dir').reportValidity() || !$('launchpad').reportValidity() || (withSap() && !$('from').reportValidity())) return;
  running = $('save').disabled = $('setup').inert = true;
  $('conflicts').textContent = '';
  try {
    if (!state.configured) {
      $('message').textContent = 'Ordner und Konfiguration anlegen …';
      const result = await request('/api/setup', { dir: $('dir').value.trim(), launchpad: $('launchpad').value.trim(),
        startMenu: $('startMenu').checked, desktop: $('desktop').checked });
      if (!result.initialize) return finish(result, 'Einrichtung gespeichert.');
      // ab hier gibt es Ordner und config.json: ein neuer Versuch startet nur die Initialisierung
      show(await request('/api/setup'));
    }
    await initialize();
  } catch (err) {
    $('message').textContent = err.message;
    if (state.configured) $('save').textContent = 'Initialisierung erneut starten';
  } finally {
    running = $('setup').inert = false;
    $('save').disabled = false;
  }
};
$('open').onclick = () => location.replace('/');
