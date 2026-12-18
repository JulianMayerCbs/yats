'use strict';
// Kundenfarben: eine Farbe je Kunde, automatisch vergeben und in kundenfarben.json im Datenordner gemerkt.
// Vorrang in der Oberfläche: manuell gewählt > Marke aus config.json (brands) > automatisch > grau.
const data = require('./data');
const store = require('./store');

const FILE = 'kundenfarben.json';
// gut unterscheidbare, mittlere Töne: als Punkt/Rand auf hellem Grund und als Grundton für Text-/Flächenfarben brauchbar
const PALETTE = ['#2f7fc1', '#d1495b', '#2a9d6f', '#e08a1e', '#7b52ae', '#1a9bad', '#c2569b', '#8c6d46',
  '#5f8f2a', '#4c5fd5', '#b8892c', '#5b7083'];
const HEX = /^#[0-9a-f]{6}$/;
const GOLDEN_ANGLE = 137.508;

const norm = name => String(name ?? '').trim();
const brandFor = (name, brands = data.settings.brands || []) =>
  brands.find(b => name.toLowerCase().includes(String(b.match).toLowerCase()));

function hsl(h, s, l) {
  const f = n => {
    const k = (n + h / 30) % 12;
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
// nach der festen Palette weitere Töne im Goldenen Winkel, mittlere Sättigung und Helligkeit
const extra = k => hsl((200 + k * GOLDEN_ANGLE) % 360, 0.55, 0.45);

// frei = nicht vergeben und keiner Markenfarbe aus config.json zum Verwechseln ähnlich
const rgb = hex => hex.slice(1).match(/../g).map(p => parseInt(p, 16));
const near = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i])) < 48;
function nextColor(used, avoid = []) {
  const free = c => !used.has(c) && !avoid.some(a => near(a, c));
  const fromPalette = PALETTE.find(free);
  if (fromPalette) return fromPalette;
  for (let k = 0; ; k++) if (free(extra(k)) || k > 360) return extra(k);
}

function mix(hex, target, share) {
  return '#' + hex.slice(1).match(/../g)
    .map(p => Math.round(parseInt(p, 16) + (target - parseInt(p, 16)) * share).toString(16).padStart(2, '0')).join('');
}
// vier Farben wie bei brands: Fläche, Schrift, Hauptfarbe, Streifen
const derive = main => [mix(main, 255, 0.86), mix(main, 0, 0.55), main, mix(main, 255, 0.35)];

// gespeicherte Zuordnung; ungültige Datei: nichts gespeichert und nichts überschreiben
function load() {
  let text;
  try { text = data.read(FILE); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (text === undefined) return { customers: {}, valid: true };
  try {
    const parsed = JSON.parse(text);
    const customers = {};
    for (const [name, entry] of Object.entries(parsed.customers)) {
      const color = String(entry?.color || '').toLowerCase();
      if (!norm(name) || !HEX.test(color)) throw Error();
      customers[norm(name)] = entry.manual === true ? { color, manual: true } : { color };
    }
    return { customers, valid: true };
  } catch { return { customers: {}, valid: false }; }
}

// Kunden in der Reihenfolge ihres ersten Auftretens: erst Projekte, dann Buchungen
function customerNames(projects = store.loadProjects(), bookings = store.load()) {
  const names = [...projects, ...bookings].map(x => norm(x.customer)).filter(n => n && !n.startsWith('('));
  return [...new Set(names)];
}

// neuen Kunden die nächste freie Farbe geben; vorhandene Einträge bleiben unverändert
function assign(saved, names, brands) {
  const customers = { ...saved };
  const used = new Set(Object.values(customers).map(e => e.color));
  const avoid = (brands || []).map(b => String(b.colors?.[2] || '').toLowerCase()).filter(c => HEX.test(c));
  let added = false;
  for (const name of names) {
    if (customers[name] || brandFor(name, brands)) continue;
    customers[name] = { color: nextColor(used, avoid) };
    used.add(customers[name].color);
    added = true;
  }
  return { customers, added };
}

function current(names = customerNames()) {
  const saved = load();
  return { ...assign(saved.customers, names, data.settings.brands || []), valid: saved.valid };
}
const text = customers => JSON.stringify({ customers }, null, 2) + '\n';

// innerhalb von data.change(): neu aufgetauchte Kunden dauerhaft merken
function persist() {
  const { customers, added, valid } = current();
  if (valid && added) data.write(FILE, text(customers));
  return added && valid;
}
const pending = () => { const c = current(); return c.added && c.valid; };

// innerhalb von data.change(): Farbe manuell setzen (#rrggbb) oder mit null wieder automatisch vergeben
function setColor(customer, color) {
  const name = norm(customer);
  if (!name) throw Object.assign(Error('Kunde fehlt.'), { status: 400 });
  if (color !== null && !HEX.test(String(color).toLowerCase())) throw Object.assign(Error('Farbe ungültig.'), { status: 400 });
  const saved = load();
  if (!saved.valid) throw Object.assign(Error(`${FILE} ungültig. Datei prüfen oder löschen.`), { status: 503 });
  const customers = { ...saved.customers };
  if (color === null) {
    delete customers[name];
  } else {
    customers[name] = { color: String(color).toLowerCase(), manual: true };
  }
  const names = customerNames();
  if (!names.includes(name)) names.push(name);
  data.write(FILE, text(assign(customers, names, data.settings.brands || []).customers));
  return { customerColors: forUi() };
}

// für die Oberfläche: Name → { colors: [Fläche, Schrift, Haupt, Streifen], manual }
function forUi(customers = current().customers) {
  return Object.fromEntries(Object.entries(customers)
    .map(([name, e]) => [name, { colors: derive(e.color), ...(e.manual ? { manual: true } : {}) }]));
}

module.exports = { FILE, PALETTE, extra, nextColor, derive, load, customerNames, assign, current, persist, pending, setColor, forUi };
