'use strict';
const { randomUUID } = require('node:crypto');
const { sapEnabled, settings: { sap } } = require('../lib/data');

// Ausschließlich ein für diesen HTTPS-Ursprung autorisierter API-Zugang, keine Browserprofile.
async function request(service, resource, options = {}) {
  if (!sapEnabled || !/^\/[\w/-]+\/$/.test(service) || !/^\d{3}$/.test(sap.client) ||
      !sap.entityType || !sap.kinds || !sap.partTimeRole) throw Error('SAP-Konfiguration unvollständig.');
  const url = new URL(service + resource, sap.origin);
  if (url.protocol !== 'https:' || url.origin !== sap.origin) throw Error('Ungültiger SAP-Ursprung.');
  url.searchParams.set('sap-client', sap.client);
  url.searchParams.set('sap-language', sap.language);
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(60000),
    headers: { Accept: 'application/json', ...options.headers, Authorization: `Bearer ${process.env.YATS_SAP_ACCESS_TOKEN}` } });
  if (!response.ok) throw Error(`SAP-Anfrage fehlgeschlagen (HTTP ${response.status}).`);
  return response;
}

async function get(resource, service = sap.timesheetService) {
  const response = await request(service, resource);
  const { d } = await response.json();
  if (!d || d.__next) throw Error('Unvollständige SAP-Antwort.');
  return d;
}

function parseBatch(text) {
  const parts = text.split(/^HTTP\/1\.[01] /m).slice(1).map(part => {
    const status = Number(part.slice(0, 3));
    const raw = part.split(/\r?\n--/)[0].split(/\r?\n\r?\n/).slice(1).join('\n\n').trim();
    if (!Number.isInteger(status) || status < 200) throw Error('Ungültige SAP-Antwort.');
    return { status, data: status < 300 && raw ? JSON.parse(raw).d : null };
  });
  if (!parts.length) throw Error('Keine SAP-Bestätigung.');
  return parts;
}

async function batch(operations) {
  const init = await request(sap.timesheetService, '', { headers: { 'X-CSRF-Token': 'Fetch' } });
  const csrf = init.headers.get('x-csrf-token');
  if (!csrf || csrf === 'Required') throw Error('SAP-Schreibfreigabe fehlt.');
  const outer = `batch_${randomUUID()}`, inner = `changeset_${randomUUID()}`;
  const lines = [`--${outer}`, `Content-Type: multipart/mixed; boundary=${inner}`, ''];
  for (const op of operations) lines.push(`--${inner}`, 'Content-Type: application/http',
    'Content-Transfer-Encoding: binary', '', `POST ${op.path}?sap-client=${sap.client} HTTP/1.1`,
    'Accept: application/json', 'Content-Type: application/json', '', JSON.stringify(op.body));
  lines.push(`--${inner}--`, `--${outer}--`, '');
  const res = await request(sap.timesheetService, '$batch', {
    method: 'POST', body: lines.join('\r\n'), headers: {
      'X-CSRF-Token': csrf, 'Content-Type': `multipart/mixed; boundary=${outer}`, Accept: 'multipart/mixed',
    },
  });
  return parseBatch(await res.text());
}
module.exports = { get, batch, parseBatch };
