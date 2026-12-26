const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const APP_PATH = path.join(ROOT, 'index.html');
const TEST_DATA_PATH = path.join(ROOT, 'test-data', 'synthetic-players.xlsx');
const XLSX = require(path.join(ROOT, 'desktop', 'app', 'xlsx.full.min.js'));

module.exports = {
  ROOT,
  APP_PATH,
  TEST_DATA_PATH,
  XLSX,
  readApp: () => fs.readFileSync(APP_PATH, 'utf8'),
  readTestData: () => fs.readFileSync(TEST_DATA_PATH),
};
