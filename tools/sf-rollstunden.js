// Genehmigte Rollstunden (Zeitkonto für Wochenend-/Feiertagsarbeit) direkt aus SAP SuccessFactors lesen und rollstunden.csv abgleichen – nur lesend.
// Transport wie beim SAP-Sync: die eigene SSO-Sitzung im YATS-Edge-Profil (tools/sap-edge.js, DevTools nur 127.0.0.1).
// Cookies und Token liegen nur zur Laufzeit im Speicher; sie werden nie ausgegeben, protokolliert oder gespeichert.
//
// Benutzt die Schnittstellen, die auch die Seite „Time Information“ → „Time Accounts“ aufruft (OData v2, nur GET):
//   TimeAccountBalancesForEmployment (Konten + Saldo) und TimeAccountPostings (Kontobuchungen).
// Abgleich: alle aus SuccessFactors stammenden Zeilen (mit SaldoNach) werden durch den aktuellen Stand ersetzt;
// Altzeilen ohne SaldoNach (Roll-Stunden-Tool) bleiben. Erst prüfen, dann atomar schreiben – sonst bleibt die Datei.
//
// node tools/sf-rollstunden.js          Abgleich (wie der Knopf „Rollstunden-Sync“)
// node tools/sf-rollstunden.js --check  nur lesen und prüfen, nichts schreiben (gibt nur Anzahl und Prüfergebnis aus)
'use strict';
const edge = require('./sap-edge');
const roll = require('./import-rollstunden');

const PAGE_SIZE = 100;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = () => new Date().toLocaleDateString('sv');
const LOGIN = 'Keine SuccessFactors-Sitzung – bitte im YATS-Edge bei SuccessFactors anmelden und dann erneut versuchen.';

// Konfiguration „successFactors“: HTTPS-Ursprung, Company ID, Kontotyp (Code oder Name, z. B. „Rolling Days“)
function config(sf = require('../lib/data').settings.successFactors) {
  let origin;
  try { origin = new URL(sf.origin); } catch { origin = null; }
  if (!sf || !origin || origin.protocol !== 'https:' || origin.origin !== sf.origin ||
      !/^[\w.-]+$/.test(sf.companyId || '') || typeof sf.accountType !== 'string' || !sf.accountType.trim())
    throw Error('SuccessFactors-Konfiguration unvollständig. config.json mit config.example.json vergleichen.');
  return { ...sf, host: origin.hostname,
    page: `${sf.origin}/sf/intent/TimeWorkbench-manage?company=${encodeURIComponent(sf.companyId)}#/section/timeaccounts` };
}

// Aus dem HTML der Seite: Sicherheits-Token für Abfragen und eigene Benutzer-ID (fehlt beides → nicht angemeldet)
function pageInfo(html) {
  const token = String(html).match(/ajaxSecKey["']?\s*[:=]\s*["']([^"']+)/)?.[1];
  const userId = String(html).match(/<meta\s+name=["']userId["']\s+content=["']([^"']+)["']/i)?.[1];
  return token && userId ? { token, userId } : null;
}

const amount = s => roll.days(s);
const near = (a, b) => Math.abs(a - b) < 0.001;

// Kontobuchung aus TimeAccountPostings → Rollstunden-Zeile (gleiches Format wie der Dateiimport)
function mapPosting(p) {
  return roll.toRow({ posted: p.bookingDate, type: p.postingTypeString || p.postingType || '',
    amount: Number(p.rawPostingAmount), after: amount(p.balanceAfter), comment: p.commentForManualAdjustment });
}

// SuccessFactors-Antwort prüfen und in Zeilen übersetzen; jeder Widerspruch bricht ab
function toRows({ account, postings, count }) {
  if (!account) throw Error('Kein passendes Zeitkonto in SuccessFactors gefunden (accountType in config.json prüfen).');
  if (postings.length !== count) throw Error(`Unvollständige Antwort von SuccessFactors (${postings.length} von ${count} Buchungen).`);
  for (const p of postings) {
    const raw = Number(p.rawPostingAmount), before = amount(p.balanceBefore), after = amount(p.balanceAfter);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.bookingDate || '') || ![raw, before, after].every(Number.isFinite) ||
        !near(before + raw, after))
      throw Error('Ungültige Buchung in SuccessFactors-Antwort – rollstunden.csv bleibt unverändert.');
  }
  const balance = Number(account.timeAccountBalance);
  if (!Number.isFinite(balance)) throw Error('Kein Saldo in SuccessFactors-Antwort.');
  const last = postings.map(p => p.bookingDate).sort().pop();
  if (last && !postings.some(p => p.bookingDate === last && near(amount(p.balanceAfter), balance)))
    throw Error('Saldo und Buchungen aus SuccessFactors passen nicht zusammen – rollstunden.csv bleibt unverändert.');
  return { rows: postings.map(mapPosting), balance };
}

// Altzeilen ohne Saldo (nicht aus SuccessFactors) behalten, alle übrigen durch den SuccessFactors-Stand ersetzen
function mergeRows(existing, rows) {
  const legacy = existing.filter(r => String(r.SaldoNach ?? '').trim() === '');
  return { rows: [...legacy, ...rows], legacy: legacy.length };
}

// --- Netzwerk (nur GET) ----------------------------------------------------------------------------------------
async function session(cfg) {
  const { cookies } = await edge.cdp('Storage.getCookies');
  const cookie = edge.forHost(cookies, cfg.host).map(c => `${c.name}=${c.value}`).join('; ');
  if (!cookie) return null;
  const res = await fetch(cfg.page.split('#')[0], { redirect: 'manual', signal: AbortSignal.timeout(30000),
    headers: { Cookie: cookie, Accept: 'text/html' } });
  if (res.status !== 200) return null;
  const info = pageInfo(await res.text());
  return info && { ...info, cookie };
}

// SuccessFactors-Seite im YATS-Edge laden (bestehender Tab oder neuer Tab) – nur Navigation, kein Skript in der Seite
async function openPage(cfg) {
  const tab = (await edge.pages()).find(t => t.url.startsWith(cfg.origin + '/'));
  if (tab) await edge.send(tab.webSocketDebuggerUrl, 'Page.navigate', { url: cfg.page });
  else await edge.devtools('/json/new?' + encodeURI(cfg.page), { method: 'PUT' });
}

async function connect(cfg) {
  await edge.ensureEdge([cfg.page]);
  let s = await session(cfg);
  if (s) return s;
  await openPage(cfg); // Single Sign-on meldet meist still an
  for (let i = 0; i < 20 && !s; i++) { await sleep(1500); s = await session(cfg); }
  if (!s) throw new edge.SessionError(LOGIN);
  return s;
}

// SuccessFactors-Sitzung ohne Nebenwirkung prüfen (nur GET): 'ok' oder 'login'
async function loginState(cfg = config()) {
  if (!await edge.running()) return 'login';
  return await module.exports.session(cfg) ? 'ok' : 'login';
}
// SuccessFactors zum Anmelden zeigen: vorhandener SF-Tab, sonst Anmeldeseite mit derselben Company ID, sonst neuer Tab
function showLogin(cfg = config()) {
  return edge.showTab(cfg.page, [url => url.origin === cfg.origin,
    url => ['company', 'bplte_company'].some(p => url.searchParams.get(p) === cfg.companyId)]);
}

async function odata(cfg, s, resource) {
  const url = new URL(`${cfg.origin}/odata/v2/restricted/${resource}&$format=json`);
  if (url.origin !== cfg.origin) throw Error('Ungültiger SuccessFactors-Ursprung.');
  const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(60000),
    headers: { Accept: 'application/json', Cookie: s.cookie, 'X-CSRF-Token': s.token, 'X-Ajax-Token': s.token } });
  if (res.status >= 300 && res.status < 400 || res.status === 401 || res.status === 403) throw new edge.SessionError(LOGIN);
  if (!res.ok) throw Error(`SuccessFactors antwortet ${res.status} für ${resource.split('?')[0]}.`);
  const { d } = await res.json();
  if (!d) throw Error('Unvollständige Antwort von SuccessFactors.');
  return d;
}
const q = v => `'${String(v).replace(/'/g, "''")}'`;

async function fetchRollstunden(cfg = config()) {
  const s = await connect(cfg);
  const accounts = await odata(cfg, s, 'TimeAccountBalancesForEmployment/TimeAccountBalancesForEmployment?$filter=' +
    encodeURIComponent(`showAllTimeAccounts eq 'true' and targetDate eq ${q(today())} and userId eq ${q(s.userId)}`));
  const want = cfg.accountType.trim().toLowerCase();
  const matches = (accounts.results || []).filter(a => !a.closed &&
    [a.timeAccountTypeExternalCode, a.timeAccountTypeExternalName].some(v => String(v || '').toLowerCase() === want));
  if (matches.length > 1) throw Error('Mehrere offene Zeitkonten passen zu accountType – config.json präzisieren.');
  const account = matches[0];
  if (!account) return { account: null, postings: [], count: 0 };
  const postings = [];
  let count = 0;
  do {
    const d = await odata(cfg, s, `TimeAccountPostings/TimeAccountPostings?$skip=${postings.length}&$top=${PAGE_SIZE}` +
      '&$inlinecount=allpages&$filter=' + encodeURIComponent(`targetDate eq ${q(today())} and previousBalance eq ${q("'null'")}` +
      ` and timeAccountExternalCode eq ${q(account.timeAccountExternalCode)} and selectFuturePostings eq 'false'`));
    count = Number(d.__count);
    const page = d.results || [];
    postings.push(...page);
    if (!page.length) break;
  } while (postings.length < count);
  return { account, postings, count };
}

// Abgleich in einer laufenden Schreibtransaktion (data.change): erst alles prüfen, dann einmal atomar schreiben
function apply(result) {
  const { rows, balance } = toRows(result);
  const merged = mergeRows(roll.load(), rows);
  roll.save(merged.rows);
  return { postings: rows.length, kept: merged.legacy, balance };
}

async function sync(fetchImpl = fetchRollstunden) {
  const data = require('../lib/data');
  const result = await fetchImpl();
  toRows(result); // vor der Sperre prüfen
  return (await data.change(data.revision(), () => apply(result))).result;
}

module.exports = { config, pageInfo, mapPosting, toRows, mergeRows, apply, sync, fetchRollstunden, LOGIN, session, loginState, showLogin };

if (require.main === module) {
  (async () => {
    if (process.argv.includes('--check')) {
      const { rows } = toRows(await fetchRollstunden());
      console.log(`${rows.length} Rollstunden-Buchungen aus SuccessFactors gelesen und geprüft (nichts geschrieben).`);
    } else {
      const r = await sync();
      console.log(`${r.postings} Rollstunden-Buchungen aus SuccessFactors → rollstunden.csv (${r.kept} Altzeilen behalten)`);
    }
  })().catch(e => { console.error(e.message); process.exit(1); });
}
