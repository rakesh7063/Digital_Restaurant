export const fixture = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://localhost/unused',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  JWT_ACCESS_EXPIRY: '10m',
  JWT_REFRESH_EXPIRY: '1d',
  APP_BASE_URL: 'http://localhost:8080',
  CORS_ORIGIN: 'http://localhost:3000',
  LOG_LEVEL: 'silent',
};
