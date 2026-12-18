'use strict';
let ui = { brands: [], travelKeywords: [] };
const uiReady = fetch('/api/config/ui').then(async response => {
  if (!response.ok) throw Error('Lokale Einstellungen nicht verfügbar.');
  ui = await response.json();
});
function brandColors(customer) {
  const name = String(customer || '').toLowerCase();
  return ui.brands.find(b => name.includes(b.match.toLowerCase()))?.colors ||
    ['#F1EFE8', '#444441', '#9A9A96', '#5F5E5A'];
}
const brandMain = customer => brandColors(customer)[2];
function brandShade(hex, n) {
  const k = [0, 0.4, -0.35, 0.65, -0.55, 0.25, -0.2][n % 7];
  return '#' + hex.slice(1).match(/../g).map(pair => {
    const c = parseInt(pair, 16);
    return Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k)).toString(16).padStart(2, '0');
  }).join('');
}
function brandDot(customer) {
  const [, , main, stripe] = brandColors(customer);
  return `<i class="bdot" style="background:${main};border-color:${stripe}"></i>`;
}
