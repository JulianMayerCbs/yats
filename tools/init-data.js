'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { resolveDir } = require('../lib/config');
const dir = resolveDir();
if (fs.readdirSync(dir).length) throw Error('Einrichtung nur in einem bestehenden leeren Datenordner.');
const source = path.join(__dirname, '..', 'examples', 'data');
const mock = process.argv.includes('--demo');
for (const name of ['buchungen', 'projekte', 'kalender', 'rollstunden', 'budget']) {
  const csv = fs.readFileSync(path.join(source, name + '.csv'), 'utf8').trimEnd().split(/\r?\n/);
  fs.writeFileSync(path.join(dir, name + '.csv'), '\uFEFF' + (mock ? csv.join('\r\n') : csv[0]) + '\r\n', { flag: 'wx' });
}
fs.copyFileSync(path.join(__dirname, '..', 'config.example.json'), path.join(dir, 'config.json'), fs.constants.COPYFILE_EXCL);
