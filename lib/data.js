'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { hostname } = require('node:os');
const { randomUUID, createHash } = require('node:crypto');
const { AsyncLocalStorage } = require('node:async_hooks');
const { resolveDir, json } = require('./config');
let root = resolveDir();
const context = new AsyncLocalStorage();
const { headers, validateSettings, validateHeader } = require('./schema');
const fail = (message, status = 503) => { throw Object.assign(Error(message), { status }); };
function file(name) {
  if (!name || name !== path.basename(name) || /[:\\/]|\.\./.test(name)) fail('Ungültiger Dateiname.');
  const p = path.join(root, name);
  const stat = fs.lstatSync(p, { throwIfNoEntry: false });
  if (fs.realpathSync(root) !== root || (stat && (!stat.isFile() || stat.nlink !== 1)))
    fail('Datenordner oder Datei ist kein reguläres Ziel.');
  return p;
}
const settings = json(file('config.json'));
validateSettings(settings);
let configText = fs.readFileSync(file('config.json'), 'utf8');
function read(name) {
  const text = context.getStore()?.pending?.get(name) ?? fs.readFileSync(file(name), 'utf8');
  if (headers[name]) validateHeader(name, text);
  return text;
}
function revision() {
  if (read('config.json') !== configText) fail('Konfiguration geändert. YATS neu starten.');
  const hash = createHash('sha256');
  for (const name of Object.keys(headers)) hash.update(read(name)).update('\0');
  return hash.digest('hex');
}
const lock = '.yats.lock';
function status() {
  const names = fs.readdirSync(root);
  const foreign = names.includes(lock) && json(file(lock)).host !== hostname();
  const conflict = names.some(n => /^(buchungen|projekte|rollstunden|kalender|budget|config|sap-log)[- .(].*\.(csv|json)$/i.test(n));
  return { readOnly: Boolean(foreign), warning: foreign ? 'Anderes Gerät hält die Sperre. Nur Lesen.' :
    conflict ? 'OneDrive-Konfliktkopie gefunden. Bitte manuell prüfen.' : '' };
}
function atomic(name, text, check) {
  const dest = file(name);
  const tmp = file(`~$${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(tmp, text, { flag: 'wx', flush: true });
    for (let i = 0; ; i++) {
      check();
      try { fs.renameSync(tmp, dest); return; }
      catch (e) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || i >= 5) throw e;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30 * (i + 1));
      }
    }
  } finally {
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}
function assertCurrent(expected) {
  if (status().readOnly) fail('Anderes Gerät schreibt.', 423);
  if (expected !== revision()) fail('Daten geändert. Bitte neu laden.', 409);
}
function write(name, text) {
  const tx = context.getStore();
  if (!tx?.active) fail('Schreibvorgang ohne Sperre.');
  if (tx.pending) {
    validateHeader(name, text);
    tx.pending.set(name, text);
    return;
  }
  atomic(name, text, () => {
    if (!tx.owns()) fail('Sperre verloren.', 423);
    assertCurrent(tx.expected);
  });
  tx.expected = revision();
}

// Erst alle CSVs im Speicher aufbauen. Bei einem Schreibfehler bereits ersetzte Dateien zurücksetzen.
function applyImport(dir, build) {
  const tx = context.getStore();
  if (!tx?.active || !tx.owns()) fail('Schreibsperre fehlt.', 423);
  assertCurrent(tx.expected);
  const pending = new Map();
  const result = context.run({ ...tx, pending }, build);
  if (dir !== root) {
    const snapshot = new Map();
    for (const name of [...Object.keys(headers), 'config.json'])
      snapshot.set(name, pending.get(name) ?? read(name));
    if (fs.existsSync(file('sap-log.json'))) snapshot.set('sap-log.json', read('sap-log.json'));
    assertCurrent(tx.expected);
    root = require('../tools/init-data').initialize({ dir, link: true, snapshot, previousDir: root });
    tx.expected = revision();
  } else {
    const undo = [];
    try {
      for (const [name, text] of pending) {
        const old = read(name);
        if (old === text) continue;
        write(name, text);
        undo.unshift([name, old]);
      }
    } catch (err) {
      for (const [name, old] of undo) write(name, old);
      throw err;
    }
  }
  return result;
}

// Exklusiv je Änderung, auch für den CLI-Helper. OneDrive ist keine verteilte Sperre.
async function change(expected, operation) {
  const owner = { host: hostname(), pid: process.pid, id: randomUUID() };
  const stamp = () => JSON.stringify({ ...owner, heartbeat: Date.now() });
  const p = file(lock);
  try { fs.writeFileSync(p, stamp(), { flag: 'wx' }); }
  catch (e) {
    if (e.code === 'EEXIST') fail('Schreibsperre aktiv. Gerät und OneDrive prüfen.', 423);
    throw e;
  }
  const tx = { expected, active: true };
  const owns = () => fs.existsSync(p) && json(p).id === owner.id;
  tx.owns = owns;
  const timer = setInterval(() => {
    try { atomic(lock, stamp(), () => { if (!owns()) fail('Sperre verloren.'); }); }
    catch (e) { tx.active = false; console.error('Schreibsperre nicht erneuert:', e.code || e.status); }
  }, 30000);
  try {
    assertCurrent(expected);
    const result = await context.run(tx, operation);
    assertCurrent(tx.expected);
    return { result, revision: tx.expected };
  } finally {
    tx.active = false;
    clearInterval(timer);
    if (owns()) fs.unlinkSync(p);
  }
}
const updated = () => fs.statSync(file('buchungen.csv')).mtime.toISOString();
// SAP-Systemwerte (origin, client, language) aus „SAP initialisieren …“ in config.json übernehmen und SAP aktivieren.
// Übrige Werte bleiben, fehlende kommen aus config.example.json. Nur unter der Schreibsperre.
function saveSap(values) {
  const tx = context.getStore();
  if (!tx?.active || !tx.owns()) fail('Schreibsperre fehlt.', 423);
  const sap = { ...require('../config.example.json').sap, ...settings.sap, ...values, enabled: true };
  require('../tools/sap-edge').config(sap);
  const text = JSON.stringify({ ...settings, sap }, null, 2) + '\n';
  atomic('config.json', text, () => {
    if (!tx.owns()) fail('Sperre verloren.', 423);
    assertCurrent(tx.expected);
  });
  configText = text;
  settings.sap = sap;
}
// SAP-Sync über die eigene Edge-Sitzung (tools/sap-edge.js); Einzelwerte prüft sap-edge.config() beim Aufruf.
// sapEnabled ist ein Getter, weil „SAP initialisieren …“ SAP zur Laufzeit aktivieren kann (saveSap).
// Genehmigte Rollstunden aus SuccessFactors über dieselbe Edge-Sitzung (tools/sf-rollstunden.js prüft die Einzelwerte beim Aufruf)
const sfEnabled = settings.successFactors?.enabled === true;
module.exports = { file, read, write, change, applyImport, revision, status, settings, assertCurrent, updated, saveSap, sfEnabled,
  get sapEnabled() { return settings.sap?.enabled === true; },
  get dir() { return root; }, fixedDir: process.env.YATS_DATA_DIR !== undefined };
