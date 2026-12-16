// Run from the repository root. Only the isolated local stack may receive fixtures.
const { execFileSync, spawnSync } = require('node:child_process');
const { resolve } = require('node:path');
const { readFileSync } = require('node:fs');
const { parseEnv } = require('node:util');
const dir = resolve('.local/rehearsal');
const envFile = resolve(dir, 'stack.env');
const settings = parseEnv(readFileSync(envFile, 'utf8'));
const started = new Date().toISOString();
const result = spawnSync(process.execPath, ['tests/browser.mjs', '--release'], {
  cwd: 'frontend',
  stdio: 'inherit',
  env: {
    ...process.env,
    ...settings,
    NODE_EXTRA_CA_CERTS: resolve(dir, 'tls/fullchain.pem'),
  },
});
if (result.status !== 0) process.exit(result.status || 1);
const logs = execFileSync(
  'docker',
  [
    'compose',
    '--env-file',
    envFile,
    '-p',
    'restaurantphase9verify',
    '-f',
    'compose.release.yml',
    '-f',
    'infrastructure/staging.yml',
    'logs',
    '--no-color',
    '--since',
    started,
    'web',
    'api',
  ],
  { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
);
if (!logs.includes('GET 101 ') || !logs.includes('/api/v1/health/ready'))
  throw Error('Missing WebSocket upgrade or API readiness evidence');
for (const value of [
  'phase9private',
  settings.POSTGRES_PASSWORD,
  settings.JWT_ACCESS_SECRET,
  settings.JWT_REFRESH_SECRET,
]) {
  if (logs.includes(value)) throw Error('Private value in release logs');
}
console.log('WebSocket upgrade and release log checks passed');
