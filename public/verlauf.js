'use strict';

const localTime = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  second: '2-digit', fractionalSecondDigits: 3, timeZoneName: 'short',
});

function historyRow(run, open) {
  const count = run.delta?.length || 0;
  const status = run.warning ? 'Prüfen' : count ? 'Übertragen' : 'Kein Delta';
  return `<details data-id="${esc(run.id)}" ${open ? 'open' : ''}>
    <summary>
      <span class="run-status ${run.warning ? 'issue' : count ? 'success' : ''}">${status}</span>
      <time>${localTime.format(run.started)}</time>
      <span>${esc(run.message)}</span>
    </summary>
    <div class="run-body">
      ${run.sync ? `<p>${esc(run.sync)}</p>` : ''}
      <div class="run-times muted">
        ${run.sending ? `<span>Versand: ${localTime.format(run.sending)}</span>` : ''}
        ${run.response ? `<span>Antwort: ${localTime.format(run.response)}</span>` : ''}
        ${run.finished ? `<span>Ende: ${localTime.format(run.finished)}</span>` : ''}
      </div>
      <div class="run-columns">
        ${count ? `<section><b>Erkanntes Delta · ${count}</b>${sapList(run.delta)}</section>` : ''}
        ${run.response ? `<section><b>Serverantwort · ${run.results.length}</b>${sapList(run.results, run.submitted)}</section>` : ''}
      </div>
    </div>
  </details>`;
}

async function loadHistory() {
  const list = document.getElementById('runs');
  try {
    const runs = await sapLogStore();
    const open = new Set(Array.from(list.querySelectorAll('details[open]'), el => el.dataset.id));
    const first = !list.querySelector('details');
    list.innerHTML = runs.reverse().map((run, i) => historyRow(run, first ? i === 0 : open.has(String(run.id)))).join('')
      || '<p>Noch keine Synchronisation in diesem Datenordner.</p>';
  } catch (err) {
    list.textContent = 'Verlauf nicht lesbar: ' + err.message;
  }
}

window.addEventListener('focus', loadHistory);
loadHistory();
