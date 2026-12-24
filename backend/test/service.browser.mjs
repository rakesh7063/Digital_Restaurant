// Run after build against a migrated, disposable PostgreSQL database.
import { chromium } from 'playwright-core';
import { createApp } from '../dist/app.js';
import { validate } from '../dist/config/env.js';
import { Database } from '../dist/database/database.module.js';
import { demo } from '../dist/database/demo.js';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
async function main() {
  if (process.env.NODE_ENV !== 'test')
    throw Error('Set NODE_ENV=test for the browser test');
  const app = await createApp(
    validate({ ...process.env, LOG_LEVEL: 'silent' }),
  );
  await app.listen(0, '127.0.0.1');
  const db = app.get(Database);
  const base = await app.getUrl();
  let browser, restaurantId;
  try {
    const seed = await demo(db);
    restaurantId = seed.restaurantId;
    browser = await chromium.launch({
      headless: true,
      channel: process.env.BROWSER_CHANNEL || 'msedge',
    });
    const errors = [];
    async function page(width = 1280) {
      const p = await browser.newPage({ viewport: { width, height: 850 } });
      p.setDefaultTimeout(16000);
      p.on('pageerror', (e) => errors.push(e.message));
      return p;
    }
    const click = (p, name) =>
      p.getByRole('button', { name, exact: true }).click();
    const shot = async (p, name) => {
      if (process.env.SCREENSHOTS)
        await p.screenshot({
          path: resolve(process.env.SCREENSHOTS, name + '.png'),
          mask: [p.locator('#account')],
          maskColor: '#153e34',
        });
    };
    async function login(role, width) {
      const p = await page(width);
      const user = seed.accounts.find((a) => a.role === role);
      await p.goto(base + '/staff');
      if (role === 'RESTAURANT_OWNER') await shot(p, 'sign-in');
      await p.locator('input[name=email]').fill(user.email);
      await p.locator('input[name=password]').fill(user.password);
      await p.locator('#signin button').click();
      await p.getByText('Live', { exact: true }).waitFor();
      return p;
    }
    const manager = await login('RESTAURANT_OWNER');
    await click(manager, 'Settings');
    await click(manager, 'Edit restaurant');
    await manager.locator('#fields input[name=name]').fill('Birch Café');
    await click(manager, 'Save');
    await manager.locator('dialog').waitFor({ state: 'hidden' });
    await click(manager, 'Team');
    await click(manager, '+ New staff');
    await manager
      .locator('#fields input[name=displayName]')
      .fill('Test Waiter');
    await manager
      .locator('#fields input[name=email]')
      .fill('test-' + randomUUID() + '@example.com');
    await manager.locator('#fields input[name=mobile]').fill('9876543210');
    await click(manager, 'Save account');
    await manager.getByText('Test Waiter', { exact: true }).waitFor();
    await click(manager, 'Menu');
    await click(manager, '+ Category');
    await manager.locator('#fields input[name=name]').fill('Desserts');
    await click(manager, 'Save category');
    await manager.getByText('Desserts', { exact: true }).waitFor();
    await click(manager, '+ New dish');
    await manager.locator('#fields input[name=name]').fill('Kulfi');
    await manager
      .locator('select[name=categoryId]')
      .selectOption({ label: 'Desserts' });
    await manager.locator('#fields input[name=price]').fill('115.50');
    await click(manager, 'Save dish');
    await manager.getByText(/Kulfi/).waitFor();
    await click(manager, 'Tables');
    await click(manager, '+ New table');
    await manager.locator('#fields input[name=name]').fill('Corner');
    await click(manager, 'Save table');
    await manager.getByText('Corner').waitFor();
    await manager.getByText('Garden 1').waitFor();
    await manager
      .locator('.card')
      .filter({ hasText: 'Garden 1' })
      .getByText('QR code')
      .click();
    const link = await manager.getByText('Open menu').getAttribute('href');
    assert.equal(new URL(link).hash, '#' + seed.qrCode);
    await click(manager, 'Close');
    const waiter = await login('WAITER', 390);
    const kitchen = await login('KITCHEN_STAFF');
    const cashier = await login('CASHIER');
    const diner = await page(390);
    await diner.goto(base + '/api/v1/dining/scan#' + seed.qrCode);
    await click(diner, 'Drinks');
    await diner.getByText('Filter Coffee').waitFor();
    await click(diner, 'All');
    await click(diner, 'Start dining');
    await click(diner, 'Add Masala Dosa');
    await click(diner, 'Increase Masala Dosa');
    await diner.getByText(/View cart.*251.00/).waitFor();
    await diner.reload();
    await diner.getByText(/View cart.*251.00/).click();
    await click(diner, 'Place order');
    await diner.getByText(/Order request sent/).waitFor();
    waiter.once('dialog', (dialog) => dialog.accept());
    await click(waiter, 'Accept Order');
    await diner.getByText(/Confirmed/).waitFor();
    await click(diner, 'Call waiter');
    await click(waiter, 'Resolve');
    await click(manager, 'Floor');
    await manager.getByText('In kitchen', { exact: true }).waitFor();
    await shot(manager, 'floor');
    await kitchen.getByText('Start cooking', { exact: true }).waitFor();
    await click(kitchen, 'Start cooking');
    await diner.getByText(/In the kitchen/).waitFor();
    await diner.locator('#alert').waitFor({ state: 'hidden' });
    await shot(diner, 'customer-order');
    await click(kitchen, 'Mark ready');
    await click(waiter, 'Mark served');
    await click(diner, 'Request bill');
    await click(cashier, 'Issue bill');
    await cashier
      .locator('dialog')
      .getByText('Issue bill', { exact: true })
      .last()
      .click();
    await click(cashier, 'Record payment');
    await cashier.locator('select').selectOption('UPI');
    await shot(cashier, 'counter');
    await click(cashier, 'Confirm ₹251.00 received');
    await diner.getByText(/Paid by UPI/).waitFor();
    await click(manager, 'Reports');
    await manager.getByText('₹251.00', { exact: true }).first().waitFor();
    await click(manager, 'Tables');
    assert.equal(
      await manager.getByRole('button', { name: 'Close session' }).count(),
      0,
    );
    await manager
      .locator('.card')
      .filter({ hasText: 'Garden 1' })
      .getByText('Available')
      .waitFor();
    await diner.reload();
    await diner.getByText('Start dining', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log(
      'Staff, QR, cart, request, order, kitchen, service, bill, payment, report and table turnover passed.',
    );
  } finally {
    await browser?.close();
    if (restaurantId) {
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
    await app.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
