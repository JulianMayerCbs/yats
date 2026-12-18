'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { resolveDir, suggestedDir, validateDir, externalDir, json } = require('../lib/config');
const root = path.join(__dirname, '..');
const source = path.join(__dirname, '..', 'examples', 'data');
const tables = ['buchungen', 'projekte', 'kalender', 'rollstunden', 'budget'];

function setupState(env = process.env, base = root, lookup) {
  const fixed = env.YATS_DATA_DIR !== undefined || fs.existsSync(path.join(base, 'yats.local.json'));
  let dir;
  try {
    dir = fixed ? resolveDir(env, lookup, base) : suggestedDir(lookup, base);
    if (!fs.existsSync(dir)) return { dir, fixed };
    dir = validateDir(dir, base);
  } catch (err) {
    if (fixed) throw err;
    return { dir: path.join(require('node:os').homedir(), 'Zeiterfassung'), fixed };
  }
  return fs.readdirSync(dir).length ? null : { dir, fixed };
}

function targetDir(dir, base = root) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir) ||
      (process.platform === 'win32' && !/^(?:[a-z]:[\\/]|\\\\)/i.test(dir)))
    throw Error('Absoluten Ordnerpfad angeben.');
  dir = path.resolve(dir);
  if (fs.existsSync(dir)) return validateDir(dir, base);
  const parent = fs.realpathSync(path.dirname(dir));
  return externalDir(path.join(parent, path.basename(dir)), base);
}

function initialize({ dir, sap, demo = false, link = false, snapshot, previousDir }, base = root) {
  dir = targetDir(dir, base);
  const missing = !fs.existsSync(dir);
  if (missing) fs.mkdirSync(dir);
  const created = [];
  function create(file, text) {
    const fd = fs.openSync(file, 'wx');
    created.push(file);
    try {
      fs.writeFileSync(fd, text);
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
  }
  try {
    dir = validateDir(dir, base);
    if (fs.readdirSync(dir).length) {
      if (!link || sap || snapshot) throw Error('Für neue Daten oder SAP-Einstellungen einen leeren Ordner wählen.');
      const { headers, validateSettings, validateHeader } = require('../lib/schema');
      for (const name of [...Object.keys(headers), 'config.json']) {
        const file = path.join(dir, name);
        const stat = fs.lstatSync(file, { throwIfNoEntry: false });
        if (!stat?.isFile() || stat.nlink !== 1) throw Error('Kein vollständiger YATS-Datenordner.');
        if (name === 'config.json') validateSettings(json(file));
        else validateHeader(name, fs.readFileSync(file, 'utf8'));
      }
    } else if (snapshot) {
      for (const [name, text] of snapshot) create(path.join(dir, name), text);
    } else {
      const settings = json(path.join(root, 'config.example.json'));
      if (sap) {
        const allowed = Object.keys(settings.sap);
        if (Object.keys(sap).some(k => !allowed.includes(k)) ||
            allowed.some(k => typeof settings.sap[k] === 'string' && (typeof sap[k] !== 'string' || !sap[k].trim())) ||
            !Object.keys(sap.kinds || {}).length || Object.entries(sap.kinds).some(([k, v]) =>
              !/^\d{4}$/.test(k) || typeof v !== 'string' || !v.trim()))
          throw Error('Nur SAP-Einstellungen gemäß config.example.json angeben.');
        require('./sap-edge').config(sap = { edgeDebugPort: settings.sap.edgeDebugPort, ...sap });
        settings.sap = { ...sap, enabled: true };
      }
      for (const name of tables) {
        const csv = fs.readFileSync(path.join(source, name + '.csv'), 'utf8').trimEnd().split(/\r?\n/);
        create(path.join(dir, name + '.csv'), '\uFEFF' + (demo ? csv.join('\r\n') : csv[0]) + '\r\n');
      }
      create(path.join(dir, 'config.json'), JSON.stringify(settings, null, 2) + '\n');
    }
    if (link) {
      const pointer = path.join(base, 'yats.local.json');
      const text = JSON.stringify({ dataDir: dir }) + '\n';
      if (snapshot && fs.existsSync(pointer)) {
        if (resolveDir({}, undefined, base) !== previousDir)
          throw Object.assign(Error('Datenordner geändert. YATS neu starten.'), { status: 409 });
        const tmp = pointer + '.tmp';
        create(tmp, text);
        fs.renameSync(tmp, pointer);
      } else create(pointer, text);
    }
  } catch (err) {
    for (const file of created.reverse()) fs.unlinkSync(file);
    if (missing && !fs.readdirSync(dir).length) fs.rmdirSync(dir);
    throw err;
  }
  return dir;
}

async function chooseFolder() {
  const exec = require('node:util').promisify(require('node:child_process').execFile);
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Windows.Forms
    [Console]::OutputEncoding = [Text.UTF8Encoding]::new()
    $dialog = New-Object System.Windows.Forms.FolderBrowserDialog
    $dialog.Description = 'Privaten YATS-Datenordner auswählen'
    if ($dialog.ShowDialog() -eq 'OK') { $dialog.SelectedPath }`;
  const result = await exec('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { windowsHide: true });
  return result.stdout.trim();
}

if (require.main === module) initialize({ dir: resolveDir(), demo: process.argv.includes('--demo') });
module.exports = { setupState, initialize, chooseFolder, targetDir };
