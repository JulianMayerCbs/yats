'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { resolveDir, validateDir, json } = require('../lib/config');
const root = path.join(__dirname, '..');
const source = path.join(__dirname, '..', 'examples', 'data');
const tables = ['buchungen', 'projekte', 'kalender', 'rollstunden', 'budget'];

function setupState(env = process.env, base = root) {
  const fixed = env.YATS_DATA_DIR !== undefined || fs.existsSync(path.join(base, 'yats.local.json'));
  let dir;
  try { dir = resolveDir(env, undefined, base); }
  catch (err) {
    if (fixed) throw err;
    return { dir: '', fixed };
  }
  return fs.readdirSync(dir).length ? null : { dir, fixed };
}

function initialize({ dir, sap, demo = false, link = false }, base = root) {
  dir = validateDir(dir, base);
  const created = [];
  function create(file, text) {
    fs.writeFileSync(file, text, { flag: 'wx', flush: true });
    created.push(file);
  }
  try {
    if (fs.readdirSync(dir).length) {
      if (!link || sap) throw Error('Für neue Daten oder SAP-Einstellungen einen leeren Ordner wählen.');
      const { headers, validateSettings, validateHeader } = require('../lib/schema');
      for (const name of [...Object.keys(headers), 'config.json']) {
        const file = path.join(dir, name);
        const stat = fs.lstatSync(file, { throwIfNoEntry: false });
        if (!stat?.isFile() || stat.nlink !== 1) throw Error('Kein vollständiger YATS-Datenordner.');
        if (name === 'config.json') validateSettings(json(file));
        else validateHeader(name, fs.readFileSync(file, 'utf8'));
      }
    } else {
      const settings = json(path.join(root, 'config.example.json'));
      if (sap) {
        const allowed = Object.keys(settings.sap);
        if (Object.keys(sap).some(k => !allowed.includes(k)) ||
            allowed.some(k => typeof settings.sap[k] === 'string' && (typeof sap[k] !== 'string' || !sap[k].trim())) ||
            !Object.keys(sap.kinds || {}).length || Object.entries(sap.kinds).some(([k, v]) =>
              !/^\d{4}$/.test(k) || typeof v !== 'string' || !v.trim()))
          throw Error('Nur SAP-Einstellungen gemäß config.example.json angeben.');
        require('./sap-edge').config(sap);
        settings.sap = { ...sap, enabled: true };
      }
      for (const name of tables) {
        const csv = fs.readFileSync(path.join(source, name + '.csv'), 'utf8').trimEnd().split(/\r?\n/);
        create(path.join(dir, name + '.csv'), '\uFEFF' + (demo ? csv.join('\r\n') : csv[0]) + '\r\n');
      }
      create(path.join(dir, 'config.json'), JSON.stringify(settings, null, 2) + '\n');
    }
    if (link) create(path.join(base, 'yats.local.json'), JSON.stringify({ dataDir: dir }) + '\n');
  } catch (err) {
    for (const file of created.reverse()) fs.unlinkSync(file);
    throw err;
  }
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
module.exports = { setupState, initialize, chooseFolder };
