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
    const result = await request('', { dir: $('dir').value.trim(), startMenu: $('startMenu').checked, desktop: $('desktop').checked });
    $('setup').hidden = true;
    $('message').textContent = ['Einrichtung gespeichert.',
      result.shortcuts.length ? `Verknüpfung angelegt: ${result.shortcuts.join(', ')}.` : '',
      result.warning || '', result.shortcuts.includes('Startmenü') ? result.hint + '.' : ''].filter(Boolean).join(' ');
    $('open').hidden = false;
    $('open').focus();
  } catch (err) {
    $('message').textContent = err.message;
    $('save').disabled = false;
  }
};
$('open').onclick = () => location.replace('/');
