import { inbox } from '../../backend/test/inbox.ts';
import { checkRelease, launchArgs } from './release.mjs';
import { chromium, expect } from '@playwright/test';
import { verifyPlatform } from './platform.mjs';
import { verifyDining } from './dining.mjs';
import { verifyMarketing } from './marketing.mjs';
import { preview } from 'vite';
import { createApp } from '../../backend/dist/app.js';
import { validate } from '../../backend/dist/config/env.js';
import { Database } from '../../backend/dist/database/database.module.js';
import { demo } from '../../backend/dist/database/demo.js';
import { URL } from 'node:url';

if (
  process.env.NODE_ENV !== 'test' ||
  !['localhost', '127.0.0.1'].includes(
    new URL(process.env.DATABASE_URL).hostname,
  )
)
  throw Error('Use NODE_ENV=test and a dedicated local migrated database.');
const release = process.argv.includes('--release');
if (
  release &&
  (process.env.APP_BASE_URL !== 'https://127.0.0.1:8443' ||
    new URL(process.env.DATABASE_URL).host !== '127.0.0.1:55439')
)
  throw Error('Release fixtures require the isolated rehearsal stack.');
const mail = release ? null : await inbox();
const app = release
  ? null
  : await createApp(
      validate({
        ...process.env,
        ...mail.settings,
        APP_BASE_URL: 'http://127.0.0.1:5173',
        LOG_LEVEL: 'silent',
      }),
    );
const db = app ? app.get(Database) : new Database();
const seeds = [];
let browser, server;
try {
  if (app) {
    await app.listen(0, '127.0.0.1');
    process.env.API_ORIGIN = await app.getUrl();
    server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  }
  const base = release
    ? process.env.APP_BASE_URL
    : server.resolvedUrls.local[0].replace(/\/$/, '');
  seeds.push(await demo(db));
  seeds.push(await demo(db, true));
  browser = await chromium.launch({
    args: release ? launchArgs() : [],
    channel: process.env.BROWSER_CHANNEL || 'msedge',
  });
  seeds.push(await demo(db));
  seeds.push(await demo(db));
  const violations = [];
  if (release) await checkRelease(browser, base, violations);
  await verifyDining(browser, base, seeds[2], seeds[3], db);
  await verifyMarketing(browser, base, db, !!mail);
  const errors = [];
  const landing = {
    RESTAURANT_OWNER: '/owner/dashboard',
    MANAGER: '/owner/dashboard',
    WAITER: '/staff/tables',
    KITCHEN_STAFF: '/kitchen',
    CASHIER: '/staff/billing',
    SUPER_ADMIN: '/admin/restaurants',
  };
  for (const [index, user] of seeds
    .slice(0, 2)
    .flatMap((s) => s.accounts)
    .entries()) {
    // Kitchen login, authorization and logout run in the multi-role service test.
    if (user.role === 'KITCHEN_STAFF') continue;
    const width = [1440, 768, 360][index % 3];
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(10000);
    page.on('pageerror', (e) => errors.push(e.message));
    const fits = async () =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    let me = 0,
      refresh = 0;
    page.on('request', (req) => {
      if (req.url().endsWith('/auth/me')) me++;
      if (req.url().endsWith('/auth/refresh')) refresh++;
    });
    await page.goto(base + '/');
    if (width < 1024) await page.getByRole('button', { name: 'Menu' }).click();
    await page.getByRole('link', { name: 'Staff sign in' }).click();
    await page.getByLabel('Email address').waitFor();
    expect(me).toBe(0);
    await fits();
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: process.env.SCREENSHOTS + '/login-' + width + '.png',
      });
    if (index === 0) {
      await page.getByLabel('Email address').fill(user.email);
      await page.locator('#password').fill('invalid');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('alert')).toContainText('incorrect');
    }
    await page.getByLabel('Email address').fill(user.email);
    await page.locator('#password').fill(user.password);
    await page.keyboard.press('Enter');
    await page.waitForURL(base + landing[user.role]);
    const workspaceReady = async () => {
      await page.locator('main h1').waitFor();
      await expect(page.getByRole('button', { name: /^Open / })).toHaveCount(0);
      await expect(page.locator('a[href^="/staff#"]')).toHaveCount(0);
    };
    await workspaceReady();
    await fits();
    expect(me).toBeGreaterThan(0);
    if (width < 1024)
      await page.getByRole('button', { name: 'Navigation' }).click();
    await expect(page.getByRole('navigation')).toBeVisible();
    await fits();
    if (user.role === 'MANAGER') {
      await expect(page.getByRole('link', { name: 'Settings' })).toHaveCount(0);
      await page.getByRole('link', { name: 'Team' }).click();
      await page.getByRole('button', { name: 'Add staff' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.locator('select[name=role] option')).toHaveText([
        'Waiter',
        'Cashier',
        'Kitchen staff',
      ]);
      await expect(dialog.locator('input[type=password]')).toHaveCount(0);
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(
        page.getByRole('button', { name: 'Edit Manager' }),
      ).toHaveCount(0);
    }
    if (user.role === 'CASHIER') {
      await page.getByRole('link', { name: 'Dining room' }).click();
      await expect(
        page.getByRole('button', { name: 'New manual order' }),
      ).toHaveCount(0);
      await expect(page.getByRole('link', { name: 'Orders' })).toHaveCount(0);
      await expect(page.getByText('Garden 1')).toBeVisible();
      await expect(page.getByText('Live updates')).toBeVisible();
      await page.getByRole('button', { name: /Garden 1.*Available/ }).click();
      await expect(page.getByRole('dialog')).toContainText('Available');
      await expect(
        page.getByRole('button', { name: 'Start session' }),
      ).toHaveCount(0);
      await page.keyboard.press('Escape');
      await fits();
    }
    if (user.role === 'WAITER') {
      await expect(page.getByText('Garden 1')).toBeVisible();
      await page.getByRole('searchbox').fill('absent');
      await expect(page.getByText('No matching tables.')).toBeVisible();
      await page.evaluate(() => {
        const key = 'staff-session';
        const saved = JSON.parse(sessionStorage.getItem(key));
        sessionStorage.setItem(
          key,
          JSON.stringify({ ...saved, accessToken: 'expired' }),
        );
      });
      await page.reload();
      await expect(page.getByText('Garden 1')).toBeVisible();
      expect(refresh).toBe(1);
      await expect(page.getByText('Live updates')).toBeVisible();
      await workspaceReady();
      if (width < 1024)
        await page.getByRole('button', { name: 'Navigation' }).click();
      await page.getByRole('link', { name: 'Orders' }).click();
      await page.waitForURL(base + '/staff/orders');
      await expect(
        page.getByRole('heading', { name: 'Orders', level: 1 }),
      ).toBeVisible();
    }
    if (user.role === 'SUPER_ADMIN')
      await verifyPlatform(page, browser, base, seeds, mail);
    const before = me;
    await page.goto(base + '/guest/cart');
    await page.getByText('Scan the QR code at your table').waitFor();
    expect(me).toBe(before);
    await page.goto(
      base +
        (user.role === 'SUPER_ADMIN'
          ? '/owner/dashboard'
          : '/admin/restaurants'),
    );
    await expect(page.getByRole('alert')).toContainText('403');
    await page.getByRole('link', { name: 'My workspace' }).click();
    await workspaceReady();
    await page.getByRole('button', { name: 'Sign out' }).click();
    const revoked = page.waitForResponse((r) =>
      r.url().endsWith('/auth/logout'),
    );
    await page.getByRole('button', { name: 'Confirm sign out' }).click();
    expect((await revoked).status()).toBe(204);
    await page.waitForURL(base + '/login');
    expect(
      await page.evaluate(
        () =>
          sessionStorage.getItem('staff-session') === null &&
          sessionStorage.getItem('platform-session') === null,
      ),
    ).toBe(true);
    if (
      user.role === 'RESTAURANT_OWNER' &&
      user === seeds[0].accounts.find((a) => a.role === 'RESTAURANT_OWNER')
    ) {
      const next = seeds[0].accounts.find((a) => a.role === 'WAITER');
      await page.getByLabel('Email address').fill(next.email);
      await page.locator('#password').fill(next.password);
      await page.keyboard.press('Enter');
      await page.waitForURL(base + landing.WAITER);
      await workspaceReady();
    }
    if (user.role === 'MANAGER') {
      await page.goto(base + '/owner/menu');
      await page.waitForURL(base + '/login');
      await page.getByLabel('Email address').fill(user.email);
      await page.locator('#password').fill(user.password);
      await page.keyboard.press('Enter');
      await page.waitForURL(base + '/owner/menu');
      await workspaceReady();
      await page.evaluate(() =>
        sessionStorage.setItem(
          'staff-session',
          JSON.stringify({
            accessToken: 'expired',
            refreshToken: 'x'.repeat(43),
          }),
        ),
      );
      await page.reload();
      await page.waitForURL(base + '/login');
      expect(refresh).toBe(1);
      expect(
        await page.evaluate(
          () =>
            sessionStorage.getItem('staff-session') === null &&
            sessionStorage.getItem('platform-session') === null,
        ),
      ).toBe(true);
    }
    await page.close();
    console.log(user.role, width, 'passed');
  }
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
} finally {
  await browser?.close();
  await server?.close();
  for (const { restaurantId } of seeds) {
    const where = { restaurantId };
    await db.$transaction([
      db.auditLog.deleteMany({ where }),
      db.notification.deleteMany({ where }),
      db.serviceRequest.deleteMany({ where }),
      db.payment.deleteMany({ where }),
      db.bill.deleteMany({ where }),
      db.kitchenTicket.deleteMany({ where }),
      db.pendingOrderRequest.deleteMany({ where }),
      db.order.deleteMany({ where }),
      db.tableSession.deleteMany({ where }),
      db.restaurantTable.deleteMany({ where }),
      db.menuItem.deleteMany({ where }),
      db.menuCategory.deleteMany({ where }),
      db.user.deleteMany({ where }),
      db.restaurantSettings.deleteMany({ where }),
      db.restaurant.delete({ where: { id: restaurantId } }),
    ]);
  }
  await mail?.close();
  if (app) await app.close();
  else await db.$disconnect();
}
