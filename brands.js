'use strict';

// Hintergrund, Schrift, Rand; unbekannte Namen erhalten eine stabile Farbe.
const palette = [
  ['#fff1ca', '#643d06', '#d78c05'],
  ['#e4f1ff', '#12437a', '#277ed1'],
  ['#ffe7df', '#772c22', '#d95d3d'],
  ['#dbf5ed', '#105141', '#119272'],
  ['#eee6fd', '#492975', '#8659cb'],
  ['#fbe2ee', '#74224b', '#ce4387'],
];
const demoColors = new Map(['Gräfin Goldquak', 'Wolkenwäscherei Flausch', 'Baron von Brösel',
  'Schneckenpost Eilig', 'Kicherbüro'].map((name, i) => [name, palette[i]]));

function brandColors(customer) {
  if (!customer) return ['#efeff3', '#464551', '#858594'];
  if (demoColors.has(customer)) return demoColors.get(customer);
  let hash = 0;
  for (const c of customer) hash = (hash * 31 + c.codePointAt(0)) >>> 0;
  return palette[hash % palette.length];
}
const brandMain = customer => brandColors(customer)[2];
function brandShade(hex, n) {
  if (!n) return hex;
  const amount = Math.min(0.7, Math.ceil(n / 2) * 0.22);
  return '#' + hex.slice(1).match(/../g).map(pair =>
    Math.round(parseInt(pair, 16) * (1 - amount) + (n % 2 ? 255 : 0) * amount).toString(16).padStart(2, '0')
  ).join('');
}
function brandDot(customer) {
  return `<span style="display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:5px;background:${brandMain(customer)}"></span>`;
}
