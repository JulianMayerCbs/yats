'use strict';
const $ = id => document.getElementById(id);
async function request(path, body) {
  const response = await fetch('/api/setup' + path, body && {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-YATS': 'setup' }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return result;
}
request('').then(({ dir, fixed }) => {
  $('dir').value = dir;
  $('dir').readOnly = $('choose').hidden = fixed;
  $('save').disabled = false;
}).catch(err => { $('message').textContent = err.message; });
$('choose').onclick = async () => {
  $('choose').disabled = $('save').disabled = true;
  try {
    const { dir } = await request('/folder', {});
    if (dir) $('dir').value = dir;
  } catch (err) { $('message').textContent = err.message; }
  finally { $('choose').disabled = $('save').disabled = false; }
};
$('setup').onsubmit = async event => {
  event.preventDefault();
  $('save').disabled = true;
  try {
    const text = $('sap').value.trim();
    const config = text ? JSON.parse(text) : null;
    if (text && (!config || typeof config !== 'object')) throw Error('SAP-Objekt erwartet.');
    await request('', { dir: $('dir').value.trim(), sap: config?.sap ?? config });
    $('sap').value = '';
    $('setup').hidden = true;
    $('message').textContent = 'Gespeichert. Dieses Fenster schließen und start.cmd erneut öffnen. Bei aktivem SAP anmelden und „SAP initialisieren“ wählen.';
  } catch (err) {
    $('message').textContent = err instanceof SyntaxError ? 'Ungültiges JSON. Bitte Vorlage prüfen.' : err.message;
    $('save').disabled = false;
  }
};
