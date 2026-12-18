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
  const sap = require('./sap-edge');
  const options = { setup: health.setup };
  if (!health.setup) {
    const data = require('../lib/data');
    Object.assign(options, { sapEnabled: data.sapEnabled, sfEnabled: data.sfEnabled });
  }
  const port = options.setup ? sap.defaultPort() : options.sapEnabled || options.sfEnabled ? sap.debugPort() : null;
  if (port) {
    options.port = port;
    if (options.sapEnabled) options.launchpad = sap.config().launchpad;
    try { options.running = await sap.running(port); }
    catch (e) { if (!e.foreign) throw e; console.warn(e.message); options.foreign = true; } // YATS trotzdem öffnen, ohne Port
    if (!options.running && !options.foreign && sap.profileRunning()) {
      console.warn(sap.NO_PORT(port));
      options.running = true; // nur als Tab an das offene YATS-Edge weiterreichen
    } else if (!options.running && !options.foreign) sap.forgetTabs(); // nur YATS und Launchpad, keine alten Tabs (z. B. SuccessFactors)
  }
  spawn(exe, launchArgs(options), { stdio: 'ignore', detached: true }).unref();
}

// Edge-Argumente: immer das eigene YATS-Profil, nie das normale Edge-Profil des Nutzers. Schon die Einrichtung
// startet es mit dem Standard-DevTools-Port (nur 127.0.0.1), damit „SAP initialisieren“ danach im selben Fenster
// ohne Neustart läuft. Läuft das Profil schon, leitet Edge den Aufruf als neuen Tab an das offene Fenster weiter.
function launchArgs({ setup = false, sapEnabled = false, sfEnabled = false, running = false, foreign = false, port, launchpad }) {
  const sap = require('./sap-edge');
  const home = 'http://localhost:4711/';
  if (setup && !running && !foreign) return sap.edgeArgs([home], sap.defaultPort());
  // fremder Prozess auf dem DevTools-Port: YATS ohne Port öffnen, die Meldung kommt beim Sync
  if (running || foreign || !sapEnabled && !sfEnabled) return [`--user-data-dir=${sap.PROFILE}`, '--no-first-run', home];
  return sap.edgeArgs(sapEnabled ? [home, launchpad] : [home], port);
}

module.exports = { launchArgs };
if (require.main === module) start().catch(e => { console.error(e.message); process.exitCode = 1; });
