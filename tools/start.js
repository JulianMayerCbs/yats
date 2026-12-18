'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const url = 'http://127.0.0.1:4711';
async function ready() {
  try {
    const res = await fetch(url + '/api/health', { signal: AbortSignal.timeout(1500) });
    const health = await res.json();
    if (!res.ok || health.app !== 'YATS') throw Error('Port 4711 ist anderweitig belegt.');
    return health;
  } catch (e) {
    if (e.cause?.code === 'ECONNREFUSED') return false;
    throw e;
  }
}
async function start() {
  let health = await ready();
  if (!health) {
    const server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      stdio: 'inherit', env: { ...process.env, PORT: '4711' },
    });
    for (let i = 0; !(health = await ready()); i++) {
      if (i >= 60 || server.exitCode !== null) throw Error('YATS nicht gestartet. Datenordner prüfen.');
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  }
  const exe = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean)
    .map(base => path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find(p => fs.existsSync(p));
  if (!exe) throw Error('Bitte http://localhost:4711/ im Browser öffnen.');
  const home = 'http://localhost:4711/';
  let args = health.setup ? [home] : [`--user-data-dir=${path.join(process.env.LOCALAPPDATA, 'yats', 'sap-edge')}`, '--no-first-run', home];
  // Mit SAP: eigenes Edge mit DevTools-Port (nur 127.0.0.1) und Launchpad; läuft es schon, nur YATS als Tab öffnen.
  if (!health.setup && require('../lib/data').sapEnabled) {
    const sap = require('./sap-edge');
    if (!await sap.running()) {
      fs.rmSync(path.join(sap.PROFILE, 'Default', 'Sessions'), { recursive: true, force: true });
      args = sap.edgeArgs([home, sap.config().launchpad]);
    }
  }
  spawn(exe, args, { stdio: 'ignore', detached: true }).unref();
}
start().catch(e => { console.error(e.message); process.exitCode = 1; });
