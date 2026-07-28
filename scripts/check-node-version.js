const fs = require('node:fs');
const path = require('node:path');

const projectRoot = path.resolve(__dirname, '..');
const nvmrcPath = path.join(projectRoot, '.nvmrc');
const expected = fs.readFileSync(nvmrcPath, 'utf8').trim();
const actual = process.version.replace(/^v/, '');

if (actual !== expected) {
  console.error(`Shuck requires Node ${expected}. Current: ${process.version}`);
  console.error('Use `volta pin node@20.20.1` (recommended) or `nvm use` before running install, dev, test, or start.');
  process.exit(1);
}
