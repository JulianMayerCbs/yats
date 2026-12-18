'use strict';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sapH = h => String(h).replace('.', ',') + ' h';

function sapList(rows, submitted = false) {
  return '<ul class="sap-list">' + rows.map(r => {
    const action = r.delete ? 'Löschen' : r.update ? 'Ändern' : 'Anlegen';
    const hours = (r.sapHours != null && r.sapHours !== r.hours ? sapH(r.sapHours) + ' → ' : '') + sapH(r.hours);
    const details = [r.sap || r.label || r.target, r.text, r.internal && 'Intern: ' + r.internal,
      r.before && `Vorher: „${r.before[0]}“ · intern „${r.before[1]}“`].filter(Boolean).join('\n');
    const problem = r.problems?.join(' · ') || r.errorMsg ||
      (submitted && r.ok !== true ? 'Keine positive SAP-Bestätigung' : '');
    const number = r.counter || r.sapNo;
    return `<li><b>${action}</b> · ${esc(r.date)} · ${esc(hours)}${number ? ' · SAP-Nr. ' + esc(number) : ''}
${esc(details)}${problem ? `<div class="sap-bad">${esc(problem)}</div>` : r.ok ? '<div class="sap-ok">✓ Bestätigt</div>' : ''}</li>`;
  }).join('') + '</ul>';
}

async function sapLogStore(run) {
  const response = run ? await change('/api/sap-log', { method: 'POST', body: JSON.stringify(run) })
    : await fetch('/api/sap-log');
  const result = await response.json();
  if (!response.ok) throw Error(result.error);
  return run ? result.id : result;
}
