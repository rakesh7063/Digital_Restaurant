const fs = require('node:fs');
const secret = () => require('node:crypto').randomBytes(32).toString('hex');
const password = secret();
fs.writeFileSync('.env', fs.readFileSync('.env.example','utf8')
  .replace('POSTGRES_PASSWORD=', 'POSTGRES_PASSWORD='+password)
  .replace('REPLACE', password).replace('localhost:5432','127.0.0.1:55438')
  .replace('JWT_ACCESS_SECRET=', 'JWT_ACCESS_SECRET='+secret())
  .replace('JWT_REFRESH_SECRET=', 'JWT_REFRESH_SECRET='+secret()), {flag:'wx',mode:0o600});
