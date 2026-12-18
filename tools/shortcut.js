// Verknüpfung „YATS“ nach der Einrichtung anlegen – dieselbe Logik wie install-shortcut.ps1 (das Skript selbst).
// Die Taskleiste lässt sich unter Windows nicht programmatisch anheften; dafür gibt es nur den Hinweis HINT.
// YATS_SHORTCUT_DIR lenkt die Zielordner um (Tests), sonst Startmenü und Desktop des Benutzers.
'use strict';
const path = require('node:path');
const { promisify } = require('node:util');
const execFile = promisify(require('node:child_process').execFile);

const HINT = 'Zum Anheften: Startmenü → YATS → Rechtsklick → An Taskleiste anheften';
const SCRIPT = path.join(__dirname, '..', 'install-shortcut.ps1');

async function create({ startMenu = false, desktop = false } = {}, dir = process.env.YATS_SHORTCUT_DIR) {
  if (!startMenu && !desktop) return [];
  if (process.platform !== 'win32') throw Error('Verknüpfungen nur unter Windows.');
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT];
  if (startMenu) args.push('-StartMenu');
  if (desktop) args.push('-Desktop');
  if (dir) args.push('-StartMenuDir', path.join(dir, 'Startmenü'), '-DesktopDir', path.join(dir, 'Desktop'));
  await execFile('powershell.exe', args, { windowsHide: true, timeout: 30000 });
  return [startMenu && 'Startmenü', desktop && 'Desktop'].filter(Boolean);
}

module.exports = { create, HINT };
