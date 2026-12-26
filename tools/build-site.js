'use strict';

const { spawnSync } = require('node:child_process');
const cloudflare = process.env.WORKERS_CI === '1';
const command = cloudflare ? 'npm' : process.execPath;
// The verify chain runs build.js directly, so the Cloudflare gate builds once.
const args = cloudflare ? ['run', 'verify'] : ['build.js'];
const result = spawnSync(command, args, { stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
