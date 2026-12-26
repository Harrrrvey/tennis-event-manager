const fs = require('fs');
const f = process.argv[2];
const txt = fs.readFileSync(f).toString('latin1');
const counts = [...txt.matchAll(/\/Count\s+(\d+)/g)].map(m => parseInt(m[1], 10));
console.log('页数候选：' + counts.join(', '));
