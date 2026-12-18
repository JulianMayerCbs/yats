'use strict';
// Runs locally. Report categories and line numbers only; never echo private matches.
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { parseCsv } = require('../lib/csv');
const data = require('../lib/data');
const git = (...args) => execFileSync('git', ['--no-pager', ...args], { encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 });
const lines = s => s.split(/\r?\n/).filter(Boolean);
const source = name => parseCsv(data.read(name + '.csv'), ';', true);
const phrases = new Map();
// Öffentliche Anmelde-Einstiegspunkte (setup-defaults.json), von Julian freigegeben: nur genau diese vollständigen
// Adressen sind erlaubt. Host, Mandant oder Company ID in jedem anderen Zusammenhang bleiben Treffer.
const APPROVED = ['https://flp.cbs-consulting.de/sap/bc/ui2/flp?sap-client=015&sap-language=DE#Shell-home',
  'https://hcm55.sapsf.eu/login?company=cbscorpora'];
const unapproved = text => APPROVED.reduce((t, url) => t.split(url).join(' '), text);
// SAP-/SSO-Sitzungswerte (Cookie-Paare, Cookie-Header mit Wert). Code wie `Cookie: cookieHeader()` bleibt frei.
const SESSION = /\b(?:MYSAPSSO2|SAP_SESSIONID\w*|sap-usercontext|SAP_SESSION|JSESSIONID|ESTSAUTH\w*|ajaxSecKey)\s*[=:]\s*["']?[^\s;"'`$<>{}(),]{8,}|^[\s"'>-]*(?:set-)?cookie\s*:\s*["']?[\w.-]+=[^\s;"'`$]{8,}/im;
function add(type, value, min = 3) {
  const word = String(value ?? '').trim().normalize('NFC');
  if (word.length < min || /^(?:cbs|sap|abwesenheit|not assigned)$/i.test(word)) return;
  if (!phrases.has(type)) phrases.set(type, new Set());
  phrases.get(type).add(word);
}

function rules() {
  data.revision();
  const { brands, sap, privateTerms = [] } = data.settings;
  const projects = source('projekte');
  const bookings = source('buchungen');
  if (!projects.length || !bookings.length || !brands.length || !sap?.origin || sap.origin.endsWith('.invalid'))
    throw Error('Kein vollständiges lokales Prüfprofil. Push gesperrt.');
  for (const b of brands) add('Marke', b.match, 2);
  for (const p of [...projects, ...bookings]) {
    add('Kunde', p.Kunde, 2);
    add('Projekt', p.Projekt, 6);
    add('Leitung', p.Projektleiter);
    add('Auftrag', p.Kundenauftrag, 5);
    add('Ziel', p.ProjektID || p.Ziel?.split('|')[0]);
    add('Buchung', p.SapNr);
    add('Rechnungstext', p.TextRechnung, 28);
    add('Interner Text', p.TextIntern, 28);
  }
  for (const b of source('budget'))
    for (const term of [b.Budget, b.Kunden, b.Suchbegriffe].join('|').split('|')) add('Budget', term, 2);
  for (const r of source('rollstunden')) {
    add('Rollstunden', r.Kommentar, 10);
    for (const match of r.Kommentar.matchAll(/\b[A-ZÄÖÜ]{2,}(?:[+&-][A-ZÄÖÜ]+)*\b/g))
      if (!/^(?:ID|HR|API|SF|FZA|FZV|CSV|IT|DE|EU|BW)$/.test(match[0])) add('Kurzname', match[0], 2);
  }
  for (const s of privateTerms) add('Privat', s, 2);
  for (const s of [new URL(sap.origin).hostname, sap.client, sap.tenant, sap.employeeId, sap.entityType,
    sap.timesheetService, sap.employeeService, sap.appHash]) add('SAP-Konfiguration', s);
  const sf = data.settings.successFactors;
  if (sf?.origin) {
    const host = new URL(sf.origin).hostname;
    for (const s of [host, host.split('.')[0], sf.companyId]) add('SuccessFactors-Konfiguration', s, 4);
  }
  const checks = [
    ['Kennung', /\b(?:(?:RC|C|I)-\d{5,}|(?:GR|INC)-\d+|(?=\d*[1-9])\d{12})\b/i],
    ['Personalnummer', /\b(?:pernr|employeeid|personalnummer|tenantid)["']?\s*[:=]\s*["']?(?!0+\b)\d{5,}/i],
    ['SAP-Ziel', /https?:\/\/(?:flp|sap)\.(?!example\.(?:invalid|com)\b)[\w.-]+|\bsap-client=\d{3}|\b(?!Z_(?:TIMESHEET|EMPLOYEE)_SRV\b)\w+_SRV\b/i],
    ['Sitzung', SESSION],
    ['Zugangsdaten', /-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|AKIA)[\w-]{15,}|\bBearer\s+[A-Za-z0-9._~-]{12,}|(?:password|passwd|cookie|authorization|api[_-]?key|access[_-]?token|secret)["']?\s*[:=]\s*["'][^"'$\s]{6,}["']/i],
  ];
  for (const [type, words] of phrases) {
    const alternatives = [...words].map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
    checks.push([type, new RegExp(`(?<![\\p{L}\\p{N}])(?:${alternatives.join('|')})(?![\\p{L}\\p{N}])`, type === 'Kurzname' ? 'u' : 'iu')]);
  }
  return checks;
}

function scan() {
  const checks = rules();
  let findings = 0;
  function inspect(label, text) {
    text = unapproved(text.normalize('NFC'));
    for (const [type, re] of checks) {
      const hit = re.exec(text);
      if (!hit) continue;
      if (++findings <= 24) console.error(`${label}:${text.slice(0, hit.index).split('\n').length} (${type})`);
    }
  }
  const seen = new Set();
  function pathCheck(name) {
    if (seen.has(name)) return;
    seen.add(name);
    inspect('Dateiname', name);
    if (/(^|\/)(?:config\.json|.*\.local\.json|\.env.*|sap-(?:sent|log)\.json|.*\.(?:bundle|tmp|mp4|alt|log))$/i.test(name) ||
      (/\.csv$/i.test(name) && !/^examples\/data\/(?:buchungen|budget|kalender|projekte|rollstunden)\.csv$/.test(name))) {
      findings++;
      console.error('Unzulässiger Dateityp.');
    }
  }
  const metadata = process.argv.indexOf('--metadata');
  if (metadata !== -1) inspect('PR', fs.readFileSync(process.argv[metadata + 1], 'utf8'));
  if (process.argv.includes('--hook')) {
    for (const line of lines(fs.readFileSync(0, 'utf8'))) {
      const [local, sha, remote] = line.split(' ');
      inspect('Push-Ziel', `${local}\n${remote}`);
      if (sha !== git('rev-parse', 'HEAD').trim() || !remote.startsWith('refs/heads/'))
        throw Error('Nur expliziten aktuellen Branch veröffentlichen.');
    }
  }
  inspect('Referenz', git('for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes', 'refs/tags'));
  inspect('Commit', git('log', '--all', '--format=%B'));
  git('rev-parse', '--verify', 'origin/gh-pages');
  for (const name of git('log', '--all', '-m', '--format=', '--name-only', '-z').split('\0').filter(Boolean)) pathCheck(name);
  const objects = new Set(lines(git('rev-list', '--objects', '--all')).map(l => l.split(' ')[0]));
  for (const row of git('ls-files', '--stage', '-z').split('\0').filter(Boolean)) {
    const [info, name] = row.split('\t');
    pathCheck(name);
    objects.add(info.split(' ')[1]);
  }
  const files = git('ls-files', '-co', '--exclude-standard', '-z').split('\0').filter(Boolean);
  if (fs.existsSync('dist')) files.push(...fs.readdirSync('dist').map(n => 'dist/' + n));
  for (const [index, name] of files.entries()) {
    pathCheck(name);
    if (!fs.lstatSync(name).isFile()) throw Error('Unerwarteter Dateityp.');
    inspect(`Datei ${index + 1}`, fs.readFileSync(name, 'utf8'));
  }
  const raw = execFileSync('git', ['cat-file', '--batch'], {
    input: [...objects].join('\n') + '\n', maxBuffer: 128 * 1024 * 1024,
  });
  let pos = 0, blobs = 0;
  while (pos < raw.length) {
    const end = raw.indexOf(10, pos);
    const [id, type, length] = raw.toString('ascii', pos, end).split(' ');
    if (end < 0 || !/^\d+$/.test(length)) throw Error('Git-Objekt nicht lesbar.');
    pos = end + 1;
    if (type === 'blob' || type === 'tag') {
      inspect('Git ' + id.slice(0, 8), raw.toString('utf8', pos, pos + Number(length)));
      blobs++;
    }
    pos += Number(length) + 1;
  }
  console.log(`Datenschutz: ${files.length} Dateien, ${blobs} Git-Inhalte, alle lokalen Referenzen inkl. origin/gh-pages, ${findings} Treffer.`);
  if (findings) process.exitCode = 1;
}
if (require.main === module) scan();
module.exports = { rules, SESSION, APPROVED, unapproved };
