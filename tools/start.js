'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const url = 'http://127.0.0.1:4711';
async function ready() {
  try {
    const res = await fetch(url + '/api/health', { signal: AbortSignal.timeout(1500) });
    if (!res.ok || (await res.json()).app !== 'YATS') throw Error('Port 4711 ist anderweitig belegt.');
    return true;
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return false;
    throw e;
  }
}
async function start() {
  if (!await ready()) {
    const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      stdio: 'inherit', env: { ...process.env, PORT: '4711' },
    });
    for (let i = 0; !await ready(); i++) {
      if (i >= 60 || server.exitCode !== null) throw Error('YATS nicht gestartet. Datenordner prüfen.');
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  const exe = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)
    .map(base => path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(p => fs.existsSync(p));
  if (!exe) throw Error('Bitte http://localhost:4711/ im Browser öffnen.');
  const edge = spawn(exe, [`--user-data-dir=${path.join(process.env.LOCALAPPDATA, 'yats', 'sap-edge')}`,
    '--no-first-run', 'http://localhost:4711/'], { stdio: 'ignore', detached: true });
  edge.unref();
}
start().catch(e => { console.error(e.message); process.exitCode = 1; });
