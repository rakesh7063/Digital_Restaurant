import { createHash, X509Certificate } from 'node:crypto';
import { readFileSync } from 'node:fs';
/* global fetch */
import { expect } from '@playwright/test';

export function launchArgs() {
  const cert = new X509Certificate(
    readFileSync(process.env.NODE_EXTRA_CA_CERTS),
  );
  const pin = createHash('sha256')
    .update(cert.publicKey.export({ type: 'spki', format: 'der' }))
    .digest('base64');
  return ['--ignore-certificate-errors-spki-list=' + pin];
}

export async function checkRelease(browser, base, violations) {
  browser.on('context', (context) => {
    context.on('console', (message) => {
      if (
        message.type() === 'error' &&
        /content security policy/i.test(message.text())
      )
        violations.push('CSP violation');
    });
  });
  const get = async (path, status = 200) => {
    const response = await fetch(base + path);
    expect(response.status, path).toBe(status);
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(response.headers.get('referrer-policy')).toContain('no-referrer');
    expect(response.headers.get('content-security-policy')).toContain(
      "frame-ancestors 'none'",
    );
    return response;
  };
  const html = await (await get('/')).text();
  expect(html).toContain('id="root"');
  for (const path of [
    '/login',
    '/owner/dashboard',
    '/admin/restaurants',
    '/staff/tables',
    '/staff/billing',
    '/kitchen',
    '/guest/menu',
    '/api/v1/dining/scan?probe=phase9private',
  ]) {
    const response = await get(path);
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(await response.text()).toBe(html);
  }
  for (const file of [
    '',
    '/app.js',
    '/manage.js',
    '/ui.js',
    '/operations.js',
    '/staff.css',
  ]) {
    const response = await get('/staff' + file);
    expect(await response.text()).not.toBe(html);
  }
  await get('/assets/absent.js', 404);
  await get('/api/docs-json', 404);
  await get('/api/v1/dining/scan/unknown', 404);
  await get('/api/v1/health/ready?probe=phase9private');
  for (const [, path] of html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g)) {
    const asset = await get(path);
    expect(asset.headers.get('cache-control')).toContain('immutable');
    if (path.endsWith('.js') || path.endsWith('.css'))
      expect(asset.headers.get('content-encoding')).toBe('gzip');
    const content = await asset.text();
    for (const name of [
      'JWT_ACCESS_SECRET',
      'JWT_REFRESH_SECRET',
      'POSTGRES_PASSWORD',
    ])
      expect(content.includes(process.env[name])).toBe(false);
  }
  console.log('HTTPS, headers, route precedence and asset checks passed');
}
