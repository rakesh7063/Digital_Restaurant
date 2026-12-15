import { validate } from '../src/config/env';
import { fixture } from './fixture';

test('defaults to 8080', () => expect(validate(fixture).PORT).toBe(8080));
test.each([
  { PORT: '0' },
  { DATABASE_URL: 'file:test' },
  { JWT_ACCESS_SECRET: 'short' },
  { JWT_REFRESH_SECRET: fixture.JWT_ACCESS_SECRET },
  { CORS_ORIGIN: '*' },
  { JWT_ACCESS_EXPIRY: 'never' },
  { NODE_ENV: 'debug' },
])('reject invalid settings %#', (bad) => {
  expect(() => validate({ ...fixture, ...bad })).toThrow(
    'Invalid configuration',
  );
});
