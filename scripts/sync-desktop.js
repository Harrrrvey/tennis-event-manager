const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
fs.copyFileSync(path.join(root, 'index.html'), path.join(root, 'desktop', 'app', 'index.html'));
console.log('Desktop application copy synchronized from index.html.');
