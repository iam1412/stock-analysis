'use strict';

const { execFileSync } = require('node:child_process');
const { isDeepStrictEqual } = require('node:util');
const { STATE } = require('./price-cron-data.js');
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
const staged = (file) => JSON.parse(git('show', `:${file}`));
const head = (file) => JSON.parse(git('show', `HEAD:${file}`));
const analysis = ({ market, _sig, ...doc }) => doc;

function check() {
  for (const file of git('diff', '--cached', '--name-only', '--no-renames', '-z').split('\0').filter(Boolean)) {
    if (file === 'price-flags.json' || file === STATE || file === 'price-prev.json') continue;
    if (file === 'reports.json') {
      const original = head(file).map(({ symbol, updated, hash }) => ({ symbol, updated, hash }));
      const current = staged(file).map(({ symbol, updated, hash }) => ({ symbol, updated, hash }));
      if (!isDeepStrictEqual(original, current)) throw new Error('Price job changed the manifest analysis identity');
      continue;
    }
    if (!/^reports\/[A-Z0-9][A-Z0-9.-]*\.json$/.test(file) ||
        !isDeepStrictEqual(analysis(head(file)), analysis(staged(file)))) {
      throw new Error(`Price job attempted a change outside market data: ${file}`);
    }
  }
}

if (require.main === module) check();
module.exports = { check };
