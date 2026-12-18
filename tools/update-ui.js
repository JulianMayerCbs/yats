'use strict';
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { createHash } = require('node:crypto');
const check = require('./check-ui');

const root = path.resolve(__dirname, '..');
const live = path.join(root, 'public');
const files = ['analytics.css', 'analytics.html', 'analytics.js', 'app.js', 'auswertung.css',
  'auswertung.html', 'auswertung.js', 'back.js', 'brands.js', 'budget.css', 'budget.html',
  'budget.js', 'favicon.ico', 'index.html', 'sap-log.js', 'setup.html', 'setup.js', 'style.css', 'verlauf.html', 'verlauf.js'];
const runtime = ['server.js', 'lib/store.js', 'lib/csv.js', 'lib/calendar.js',
  'lib/analysis.js', 'lib/budget.js', 'lib/forecast.js', 'lib/data.js', 'lib/config.js', 'lib/api.js',
  'lib/schema.js', 'tools/init-data.js', 'tools/sap.js', 'tools/sap-api.js', 'tools/sap-edge.js', 'tools/shortcut.js',
  'install-shortcut.ps1'];

function hash(dir, names) {
  if (!fs.lstatSync(dir).isDirectory()) throw Error('Kein regulärer Ordner.');
  if (names === files && fs.readdirSync(dir).length !== files.length) throw Error('Unerwarteter UI-Dateisatz.');
  const sum = createHash('sha256');
  for (const name of names) {
    const file = path.join(dir, name);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.nlink !== 1) throw Error(`Keine reguläre Einzeldatei: ${name}`);
    sum.update(`${name}:${stat.size}:`).update(fs.readFileSync(file));
  }
  return sum.digest('hex');
}

async function offline(change) {
  const locks = [];
  try {
    for (const port of [4711, 4878]) {
      const listener = net.createServer(socket => socket.destroy());
      await new Promise((resolve, reject) => {
        listener.once('error', reject);
        listener.listen(port, '127.0.0.1', resolve);
      });
      locks.push(listener);
    }
    change();
  } finally {
    for (const listener of locks) listener.close();
  }
}

async function update(mode, name, approved) {
  if (!['prepare', 'check', 'install', 'undo'].includes(mode) || !/^[a-z0-9-]{1,48}$/.test(name || '')) {
    throw Error('Erwartet: prepare|check|install|undo name [Prüfsumme]');
  }
  const dir = path.join(root, `.ui-${name}`);
  const next = path.join(dir, 'next'), previous = path.join(dir, 'previous');
  const base = path.join(dir, 'base.json'), receipt = path.join(dir, 'installed.txt');
  const backend = hash(root, runtime);
  const current = hash(live, files);
  if (mode === 'prepare') {
    fs.mkdirSync(dir);
    fs.mkdirSync(next);
    for (const file of files) fs.copyFileSync(path.join(live, file), path.join(next, file), fs.constants.COPYFILE_EXCL);
    fs.writeFileSync(base, JSON.stringify({ current, backend }), { flag: 'wx' });
    console.log('Nur hier bearbeiten:', next);
    return;
  }
  if (!fs.lstatSync(dir).isDirectory()) throw Error('Kein regulärer Updateordner.');
  const original = JSON.parse(fs.readFileSync(base, 'utf8'));
  const undo = mode === 'undo';
  const source = undo ? previous : next, target = undo ? next : previous;
  const candidate = hash(source, files);
  if (backend !== original.backend || (undo
    ? current !== fs.readFileSync(receipt, 'utf8') || candidate !== original.current
    : current !== original.current)) throw Error('Lokaler Stand abweichend. Änderungen zuerst vergleichen.');
  if (mode === 'install' && approved !== candidate) throw Error('Geprüfte Version fehlt oder wurde verändert.');
  check(source);
  if (mode === 'check') {
    console.log(`Prüfung erfolgreich. Nach Durchsicht: node tools\\update-ui.js install ${name} ${candidate}`);
    return;
  }
  await offline(() => {
    if (fs.lstatSync(target, { throwIfNoEntry: false }) || hash(live, files) !== current ||
        hash(source, files) !== candidate || hash(root, runtime) !== backend) throw Error('Stand inzwischen geändert.');
    if (!undo) fs.writeFileSync(receipt, candidate, { flag: 'wx' });
    try {
      fs.renameSync(live, target);
      try { fs.renameSync(source, live); }
      catch (error) { fs.renameSync(target, live); throw error; }
    } catch (error) {
      if (!undo) fs.unlinkSync(receipt);
      throw error;
    }
    if (undo) fs.unlinkSync(receipt);
    console.log(undo ? 'Vorige Oberfläche aktiv.' : `Neue Oberfläche aktiv. Rückweg: node tools\\update-ui.js undo ${name}`);
  });
}

update(...process.argv.slice(2)).catch(error => {
  console.error('Abbruch:', error.code === 'EADDRINUSE' ? 'Uhr oder YATS läuft noch.' : error.message);
  process.exitCode = 1;
});
