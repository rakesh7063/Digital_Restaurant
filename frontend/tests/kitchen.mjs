import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export async function openKitchen(browser, base, seed, errors) {
  const chef = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  chef.setDefaultTimeout(12000);
  chef.on('pageerror', (error) => errors.push(error.message));
  const account = seed.accounts.find((a) => a.role === 'KITCHEN_STAFF');
  const button = (name) => chef.getByRole('button', { name, exact: true });
  const connected = () =>
    expect(chef.getByText('Connected', { exact: true })).toBeVisible({
      timeout: 15000,
    });
  await chef.goto(base + '/login');
  await chef.getByLabel('Email address').fill(account.email);
  await chef.locator('#password').fill(account.password);
  await chef.keyboard.press('Enter');
  await chef.waitForURL(base + '/kitchen');
  await connected();
  await button('Enable sound').click();
  await button('Navigation').click();
  await expect(chef.getByRole('navigation')).toBeVisible();
  await expect(chef.getByRole('link', { name: 'Billing' })).toHaveCount(0);
  await expect(chef.getByRole('button', { name: /console/i })).toHaveCount(0);
  await chef.keyboard.press('Escape');
  await expect(chef.getByText('No new tickets')).toBeVisible();
  const full = button('Full screen');
  if (await full.isVisible()) {
    await full.click();
    await button('Exit full screen').click();
  }
  const articles = chef.getByRole('article');
  return {
    async prepare(order) {
      await expect(articles).toHaveCount(1);
      await button('Notifications').click();
      await expect(chef.getByRole('dialog')).toContainText(
        'New kitchen ticket',
      );
      await expect(chef.getByRole('dialog')).not.toContainText('Waiter called');
      await button('Close notifications').click();
      await expect(articles).toContainText(order.tableName);
      await expect(articles).toContainText(order.number);
      await expect(articles).toContainText('Masala Dosa');
      await expect(articles).toContainText('Less spicy');
      await expect(articles).toContainText('2 ×');
      await expect(articles).not.toContainText('₹');
      const timer = chef.getByRole('timer');
      await expect(timer).toHaveText(/^\d+:\d{2}$/);
      const before = await timer.innerText();
      await expect(timer).not.toHaveText(before);
      for (const width of [360, 768, 1440]) {
        await chef.setViewportSize({ width, height: 860 });
        expect(
          await chef.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true);
        expect(
          await chef.getByRole('region', { name: /tickets$/ }).count(),
        ).toBe(width === 1440 ? 3 : 1);
        const box = await button('Start preparing').boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        if (width < 1024) {
          await button('Ready 0').click();
          await expect(chef.getByText('No ready tickets')).toBeVisible();
          await button('New 1').click();
        }
        if (process.env.SCREENSHOTS)
          await chef.screenshot({
            path: process.env.SCREENSHOTS + '/kitchen-' + width + '.png',
          });
      }
      await chef.context().setOffline(true);
      await expect(button('Start preparing')).toBeDisabled();
      await expect(button('Refresh')).toBeDisabled();
      await chef.context().setOffline(false);
      await connected();
      await expect(button('Start preparing')).toBeEnabled();
      let sent = 0;
      chef.on('request', (req) => {
        if (req.url().endsWith('/start')) sent++;
      });
      await button('Start preparing').evaluate((node) => {
        node.click();
        node.click();
      });
      await button('Mark ready').waitFor();
      expect(sent).toBe(1);
      await chef.reload();
      await button('Mark ready').waitFor();
      await connected();
    },
    async ready() {
      await button('Mark ready').click();
      await expect(chef.getByText('Awaiting service')).toBeVisible();
      await button('Refresh').click();
      await expect(articles).toHaveCount(1);
    },
    async served() {
      await expect(articles).toHaveCount(0, { timeout: 10000 });
    },
    async finish(staff, coffee) {
      const table = (await staff('tables', undefined, 'GET')).items.find(
        (t) => t.name === 'Window 2',
      );
      const extra = await staff('orders', {
        requestId: randomUUID(),
        sessionId: table.session.id,
        items: [{ menuItemId: coffee.id, quantity: 1, expectedPrice: '49.00' }],
        notes: 'No sugar',
      });
      await chef.route('**/socket.io/**', (r) => r.abort());
      await chef.reload();
      await expect(chef.getByText(/Checking tickets every/)).toBeVisible();
      await expect(chef.getByText('No new tickets')).toBeVisible();
      const ticket = await staff('orders/' + extra.id + '/confirm');
      await expect(articles).toContainText('No sugar', { timeout: 12000 });
      await chef.route(
        '**/kitchen/tickets/*/start',
        async (route) => {
          await staff('kitchen/tickets/' + ticket.id + '/start');
          await route.continue();
        },
        { times: 1 },
      );
      await button('Start preparing').click();
      await expect(chef.getByRole('alert')).toContainText('Ticket changed');
      await button('Mark ready').waitFor();
      await chef.unroute('**/socket.io/**');
      await connected();
      await expect(articles).toHaveCount(1);
      await chef.goto(base + '/guest/cart');
      await expect(
        chef.getByText('Scan the QR code at your table'),
      ).toBeVisible();
      for (const url of ['/staff/billing', '/admin/restaurants']) {
        await chef.goto(base + url);
        await expect(chef.getByRole('alert')).toContainText('403');
      }
      await chef.getByRole('link', { name: 'My workspace' }).click();
      await connected();
      await button('Sign out').click();
      const revoked = chef.waitForResponse((r) =>
        r.url().endsWith('/auth/logout'),
      );
      await button('Confirm sign out').click();
      expect((await revoked).status()).toBe(204);
      await chef.waitForURL(base + '/login');
      expect(
        await chef.evaluate(
          () => sessionStorage.getItem('staff-session') === null,
        ),
      ).toBe(true);
      await chef.close();
      await staff('kitchen/tickets/' + ticket.id + '/ready');
      await staff('orders/' + extra.id + '/serve');
      console.log(
        'KITCHEN_STAFF, responsive lanes, actions, notes, stale conflict, polling, reconnect and role guards passed',
      );
    },
  };
}
