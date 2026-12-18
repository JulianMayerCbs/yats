'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');

function json(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
}

function accounts() {
  const script = String.raw`
    $ErrorActionPreference='Stop'
    [Console]::OutputEncoding=[Text.UTF8Encoding]::new()
    $items = Get-ItemProperty 'HKCU:\Software\Microsoft\OneDrive\Accounts\Business*' |
      Select-Object DisplayName, UserFolder
    ConvertTo-Json -InputObject @($items) -Compress`;
  return JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { encoding: 'utf8', windowsHide: true }));
}

function resolveDir(env = process.env, lookup = accounts, base = root) {
  const pointer = path.join(base, 'yats.local.json');
  let dir;
  if (env.YATS_DATA_DIR !== undefined) dir = env.YATS_DATA_DIR;
  else if (fs.existsSync(pointer)) dir = json(pointer).dataDir;
  else {
    const { oneDriveAccount, folder } = json(path.join(base, 'yats.json'));
    const hits = lookup().filter(a => a.DisplayName === oneDriveAccount);
    if (hits.length !== 1 || !hits[0].UserFolder || !folder || /[\\/:]|\.\./.test(folder))
      throw Error('OneDrive-Konto oder Unterordner nicht eindeutig. YATS_DATA_DIR oder yats.local.json setzen.');
    dir = path.join(hits[0].UserFolder, folder);
  }
  return validateDir(dir, base);
}

function validateDir(dir, base = root) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir) || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory())
    throw Error('Externer Datenordner fehlt. YATS_DATA_DIR, yats.local.json und OneDrive prüfen.');
  dir = fs.realpathSync(dir);
  const rel = path.relative(fs.realpathSync(base), dir);
  if (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep))
    throw Error('Datenordner muss außerhalb des Repositories liegen.');
  return dir;
}

module.exports = { resolveDir, validateDir, json };
