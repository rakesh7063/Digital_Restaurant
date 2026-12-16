const fs = require('node:fs');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const dir = '.local/rehearsal';
const secret = () => randomBytes(32).toString('hex');
const password = secret();
fs.mkdirSync('.local', { recursive: true });
fs.mkdirSync(dir, { mode: 0o700 });
fs.mkdirSync(dir + '/tls');
fs.writeFileSync(
  dir + '/stack.env',
  [
    'APP_BASE_URL=https://127.0.0.1:8443',
    'TLS_DIR=./' + dir + '/tls',
    'POSTGRES_PASSWORD=' + password,
    'JWT_ACCESS_SECRET=' + secret(),
    'JWT_REFRESH_SECRET=' + secret(),
    'VITE_DEMO_EMAIL=qa@example.com',
    'NODE_ENV=test',
    'DATABASE_URL=postgresql://restaurant:' +
      password +
      '@127.0.0.1:55439/restaurant',
  ].join('\n'),
  { flag: 'wx', mode: 0o600 },
);
const gitSSL = 'C:/Program Files/Git/usr/bin/openssl.exe';
execFileSync(
  fs.existsSync(gitSSL) ? gitSSL : 'openssl',
  [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '7',
    '-subj',
    '/CN=127.0.0.1',
    '-addext',
    'subjectAltName=IP:127.0.0.1',
    '-keyout',
    dir + '/tls/privkey.pem',
    '-out',
    dir + '/tls/fullchain.pem',
  ],
  { stdio: 'pipe' },
);
