import { createTransport } from 'nodemailer';
import { Environment } from '../config/env';
export function smtp(env: Environment) {
  if (!env.SMTP_URL) throw Error('SMTP is not configured');
  const url = new URL(env.SMTP_URL);
  const local = env.NODE_ENV === 'test' && url.hostname === '127.0.0.1';
  return createTransport({
    host: url.hostname,
    port: Number(url.port || (url.protocol === 'smtps:' ? 465 : 587)),
    secure: url.protocol === 'smtps:',
    requireTLS: !local && url.protocol === 'smtp:',
    auth: url.username
      ? {
          user: decodeURIComponent(url.username),
          pass: decodeURIComponent(url.password),
        }
      : undefined,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}
