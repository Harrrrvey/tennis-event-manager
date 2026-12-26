const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const web = fs.readFileSync(path.join(root, 'index.html'));
const desktop = fs.readFileSync(path.join(root, 'desktop', 'app', 'index.html'));

if (!web.equals(desktop)) {
  console.error('Web and desktop application copies differ. Run `npm run sync:desktop`.');
  process.exit(1);
}
console.log('Web and desktop application copies are identical.');
