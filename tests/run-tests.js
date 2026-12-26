const { spawnSync } = require('child_process');
const path = require('path');

const tests = [
  'e2e.test.js',
  'ui.test.js',
  'regression-v10.test.js',
  'regression-v11.test.js',
  'regression-v12.test.js',
  'regression-v13.test.js',
  'regression-v15.test.js',
  'fixes.test.js',
  'doubles.test.js',
  'persistence.test.js',
  'rescue.test.js',
  'test-data.test.js',
  'review-probe.test.js',
  'review-probe-2.test.js',
];

for (const test of tests) {
  console.log(`\n===== ${test} =====`);
  const result = spawnSync(process.execPath, [path.join(__dirname, test)], {
    cwd: path.resolve(__dirname, '..'),
    stdio: 'inherit',
    timeout: 120000,
  });
  if (result.error || result.status !== 0) {
    if (result.error) console.error(result.error.message);
    console.error(`\nTest suite stopped: ${test}`);
    process.exit(result.status || 1);
  }
}

console.log(`\nAll ${tests.length} test scripts passed.`);
