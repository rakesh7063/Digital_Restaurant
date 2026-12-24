import { Buffer } from 'node:buffer';
import {
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
  PDFName,
} from 'pdf-lib';
import { readFile } from 'node:fs/promises';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { verifyOwner } from './owner.mjs';
import { openCashier } from './billing.mjs';
import { openKitchen } from './kitchen.mjs';
import { expect } from '@playwright/test';
import { URL } from 'node:url';
export async function verifyDining(browser, base, seed, foreign, db) {
  const page = await browser.newPage({ viewport: { width: 360, height: 850 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (req) => {
    if (req.url().includes('/auth/') || req.url().includes(seed.qrCode))
      errors.push(
        'Private data in a guest request URL or staff endpoint called',
      );
  });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const fits = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  const owner = seed.accounts.find((a) => a.role === 'RESTAURANT_OWNER');
  const auth = await page.request.post(base + '/api/v1/auth/login', {
    data: { email: owner.email, password: owner.password },
  });
  expect(auth.ok()).toBeTruthy();
  const credentials = await auth.json();
  const { accessToken } = credentials;
  async function staff(path, data, method = 'POST') {
    const response = await page.request.fetch(base + '/api/v1/' + path, {
      method,
      data,
      headers: { Authorization: 'Bearer ' + accessToken },
    });
    if (!response.ok()) throw Error(path + ' failed ' + response.status());
    return response.status() === 204 ? null : response.json();
  }
  await staff(
    'restaurant/billing',
    { waterPrice: '12.50', taxBps: 0, discountBps: 0 },
    'PATCH',
  );
  const category = await db.menuCategory.findFirstOrThrow({
    where: { restaurantId: seed.restaurantId, name: 'Lunch' },
  });
  await staff('menu/items', {
    categoryId: category.id,
    name: 'Chicken curry',
    price: '201.00',
    dietary: 'NON_VEGETARIAN',
  });
  await staff('menu/items', {
    categoryId: category.id,
    name: 'Garden Pizza',
    price: '199.00',
    description: 'Roasted peppers, tomato and fresh basil',
    dietary: 'VEGETARIAN',
    sizes: [
      { name: 'Small', price: '0' },
      { name: 'Medium', price: '50' },
      { name: 'Large', price: '100' },
    ],
    extras: [
      { name: 'Extra cheese', price: '30' },
      { name: 'Onion', price: '15' },
    ],
  });
  const table = (await staff('tables', undefined, 'GET')).items.find(
    (i) => i.name === 'Garden 1',
  );
  const url = new URL(
    (await staff('tables/' + table.id + '/qr', undefined, 'GET')).url,
  );
  if (base.startsWith('https:')) expect(url.origin).toBe(base);
  const image = await page.request.get(
    base + '/api/v1/tables/' + table.id + '/qr.png',
    {
      headers: { Authorization: 'Bearer ' + accessToken },
    },
  );
  expect(image.ok()).toBe(true);
  const { data, width, height } = PNG.sync.read(await image.body());
  const decoded = jsQR(data, width, height);
  if (decoded?.data !== url.href)
    throw Error('Printed QR does not match the table link');
  const scan =
    url.origin === base ? decoded.data : base + url.pathname + url.hash;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 100,
    downloadThroughput: 500000,
    uploadThroughput: 125000,
    connectionType: 'cellular4g',
  });
  const start = Date.now();
  await db.restaurant.update({
    where: { id: seed.restaurantId },
    data: {
      address: '17 Demo Street',
      googleReviewUrl: 'https://g.page/r/DemoListing/review',
      minRatings: 1,
      logoUrl: 'https://brand.invalid/logo.png',
    },
  });
  await page.route('https://brand.invalid/logo.png', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10"/></svg>',
    }),
  );
  await page.goto(scan);
  await button('Start dining').waitFor();
  for (const width of [320, 360, 390, 430, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    await fits();
    for (const label of ['Best Sellers', 'Top Rated', 'All', 'Drinks']) {
      const box = await button(label).boundingBox();
      expect(box.height).toBeLessThan(58);
      expect(
        await button(label).evaluate((b) => b.scrollWidth <= b.clientWidth + 1),
      ).toBe(true);
    }
  }
  await page.setViewportSize({ width: 360, height: 850 });
  console.log(
    'Guest cold menu ms (simulated 4 Mbps down, 1 Mbps up, 100 ms latency)',
    Date.now() - start,
  );
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  expect(page.url()).toBe(base + '/guest/menu');
  await fits();
  await page.context().setOffline(true);
  await expect(page.getByText(/Offline. Reconnect/)).toBeVisible();
  await page.context().setOffline(false);
  await expect(page.getByText(/Offline. Reconnect/)).toHaveCount(0);
  await button('Drinks').click();
  await expect(page.getByText('Masala Dosa')).toHaveCount(0);
  await button('All').click();
  await expect(page.getByText('Sold out')).toBeVisible();
  await page.getByRole('searchbox').fill('missing');
  await expect(page.getByText(/No dishes match/)).toBeVisible();
  await page.getByRole('searchbox').clear();
  await page.route(
    '**/api/v1/dining/drafts',
    (route) => route.fulfill({ status: 404, json: {} }),
    { times: 1 },
  );
  await button('Start dining').click();
  await expect(
    page.getByText(/Ordering is unavailable for this QR code/),
  ).toBeVisible();
  await button('Start dining').click();
  await button('Add Masala Dosa').waitFor();
  await expect(page.getByText('Live updates')).toBeVisible({ timeout: 10000 });
  await fits();
  if (process.env.SCREENSHOTS)
    await page.screenshot({
      path: process.env.SCREENSHOTS + '/guest-menu.png',
    });
  for (const width of [768, 1440, 360]) {
    await page.setViewportSize({ width, height: 850 });
    await fits();
  }
  await expect(
    page.getByText('Vegetarian', { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText('Chicken curry').locator('..')).toContainText(
    'Non-vegetarian',
  );
  await expect(page.getByText('Idli Sambar').locator('..')).toContainText(
    'Diet not specified',
  );
  await page.getByRole('searchbox').fill('Pizza');
  await expect(page.locator('.pizza-face')).toHaveCSS('scale', '0.75');
  await button('Add Garden Pizza Small').click();
  await page.getByRole('button', { name: /^Large/ }).click();
  await page.getByRole('button', { name: /Extra cheese/ }).click();
  await page.getByRole('button', { name: /Onion/ }).click();
  await expect(page.getByText(/344[.]00/)).toBeVisible();
  await expect(page.locator('.onion-layer')).toHaveCSS('opacity', '1');
  await expect(page.locator('.cheese-layer')).toHaveCSS('opacity', '1');
  await fits();
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: process.env.SCREENSHOTS + '/pizza.png' });
  await button('Add Garden Pizza Large Extra cheese Onion').click();
  await page.getByRole('link', { name: /View cart.*543[.]00/ }).click();
  await page.reload();
  await button('Decrease Garden Pizza / Small').click();
  await expect(
    page.getByText('Subtotal', { exact: true }).locator('..'),
  ).toContainText('344.00');
  const onion = page.getByRole('button', { name: /Onion.*each/ });
  await onion.click();
  await expect(
    page.getByText('Subtotal', { exact: true }).locator('..'),
  ).toContainText('329.00');
  await page.reload();
  await expect(onion).toHaveAttribute('aria-pressed', 'false');
  await onion.click();
  await expect(
    page.getByText('Subtotal', { exact: true }).locator('..'),
  ).toContainText('344.00');
  await button(
    'Decrease Garden Pizza / Large / + Extra cheese / + Onion',
  ).click();
  await expect(page.getByText(/Your cart is empty/)).toBeVisible();
  await page.getByText('Back to menu').click();
  await button('Add Masala Dosa').click();
  await button('Increase Masala Dosa').click();
  await page.getByRole('link', { name: /View cart.*251.00/ }).click();
  await page.reload();
  await expect(
    page.getByText('Subtotal', { exact: true }).locator('..'),
  ).toContainText('251.00');
  const item = await db.menuItem.findFirstOrThrow({
    where: { restaurantId: seed.restaurantId, name: 'Masala Dosa' },
  });
  const update = (data) => staff('menu/items/' + item.id, data, 'PATCH');
  // Change the menu after the guest submits the quote, before the API receives it.
  // A background cart refresh cannot then race the button click.
  async function submitStale(change) {
    const url = '**/api/v1/dining/drafts/submit';
    const intercept = async (route) => {
      if (route.request().method() === 'POST') await update(change);
      await route.continue();
    };
    await page.route(url, intercept);
    try {
      const conflict = page.waitForResponse(
        (r) =>
          r.url().endsWith('/api/v1/dining/drafts/submit') &&
          r.request().method() === 'POST',
      );
      await button('Place order').click();
      expect((await conflict).status()).toBe(409);
    } finally {
      await page.unroute(url, intercept);
    }
  }
  await submitStale({ price: '130.00' });
  await expect(
    page.getByText('Subtotal', { exact: true }).locator('..'),
  ).toContainText('260.00');
  expect(await staff('orders', undefined, 'GET')).toHaveLength(0);
  await submitStale({ available: false });
  await button('Remove').click();
  await expect(page.getByText(/Your cart is empty/)).toBeVisible();
  await update({ available: true, price: '125.50' });
  await page.getByText('Back to menu').click();
  await page.reload();
  await button('Add Masala Dosa').click();
  await button('Increase Masala Dosa').click();
  await page.getByRole('link', { name: /View cart.*251.00/ }).click();
  const waiter = await browser.newPage({
    viewport: { width: 1440, height: 950 },
  });
  const account = seed.accounts.find((a) => a.role === 'WAITER');
  waiter.on('pageerror', (e) => errors.push(e.message));
  waiter.setDefaultTimeout(12000);
  const action = (name) => waiter.getByRole('button', { name, exact: true });
  await waiter.addInitScript(() => {
    window.played = [];
    const start = window.OscillatorNode.prototype.start;
    window.OscillatorNode.prototype.start = function (...args) {
      window.played.push(this.frequency.value);
      return start.apply(this, args);
    };
  });
  const played = () => waiter.evaluate(() => window.played);
  await waiter.goto(base + '/login');
  await waiter.getByLabel('Email address').fill(account.email);
  await waiter.locator('#password').fill(account.password);
  await waiter.keyboard.press('Enter');
  await waiter.waitForURL(base + '/staff/tables');
  await expect(waiter.getByText('Live updates')).toBeVisible();
  await expect(waiter.getByRole('link', { name: 'Billing' })).toHaveCount(0);
  await action('Enable sound').click();
  await expect(action('Mute sound')).toBeVisible();
  await expect.poll(played).toEqual([659, 880]);
  const kitchen = await openKitchen(browser, base, seed, errors);
  const notes = page.getByLabel('Kitchen notes (optional)');
  await notes.fill('  Less spicy  ');
  await fits();
  const ids = [];
  await page.route('**/api/v1/dining/drafts/submit', async (route) => {
    const req = route.request();
    if (req.method() !== 'POST') return route.continue();
    ids.push(req.postDataJSON().requestId);
    if (ids.length === 1) {
      await route.fetch();
      return route.abort('failed');
    }
    await route.continue();
  });
  await button('Place order').evaluate((node) => {
    node.click();
    node.click();
  });
  await button('Retry same order').waitFor();
  await page.reload();
  await expect(notes).toHaveValue('Less spicy');
  await expect(notes).not.toBeEditable();
  await button('Retry same order').click();
  const status = (title) =>
    expect(page.locator('[aria-current="step"]')).toContainText(title, {
      timeout: 12000,
    });
  await expect(page.getByText(/Order request sent/)).toBeVisible();
  await expect(action('Accept Order')).toBeDisabled();
  await expect.poll(played).toEqual([659, 880, 523, 784, 1047]);
  expect(await staff('orders', undefined, 'GET')).toHaveLength(0);
  expect(
    await db.tableSession.count({
      where: { restaurantId: seed.restaurantId, closedAt: null },
    }),
  ).toBe(0);
  await page.reload();
  await expect(page.getByText(/Order request sent/)).toBeVisible();
  await waiter.getByLabel(/Guest present/).check();
  await action('Accept Order').click();
  await status('Confirmed');
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  const orders = await staff('orders', undefined, 'GET');
  expect(orders).toHaveLength(1);
  const [order] = orders;
  expect(order.notes).toBe('Less spicy');
  await expect(page.getByText(/Notes.*Less spicy/)).toBeVisible();
  expect(page.url()).toBe(base + '/guest/orders/' + order.id);
  await fits();
  const other = await browser.newPage();
  const restaurant = await db.restaurant.findUniqueOrThrow({
    where: { id: foreign.restaurantId },
    select: { slug: true },
  });
  await other.goto(base + '/r/' + restaurant.slug + '/table/' + seed.qrCode);
  await other.waitForURL(base + '/guest/rescan');
  await other.goto(base + '/r/' + restaurant.slug + '/table/' + foreign.qrCode);
  await other.getByRole('button', { name: 'Start dining' }).click();
  await other.getByRole('button', { name: 'Add Masala Dosa' }).waitFor();
  await other.goto(page.url());
  await expect(other.getByText('Order unavailable')).toBeVisible();
  await expect(other.getByText('#' + order.number)).toHaveCount(0);
  await db.pendingOrderRequest.updateMany({
    where: { restaurantId: foreign.restaurantId },
    data: { expiresAt: new Date(0) },
  });
  await other.reload();
  await expect(other.getByText('Request expired')).toBeVisible();
  await other.close();
  await button('Call waiter').click();
  await expect(page.getByText('Call waiter · Sent')).toBeVisible();
  await action('Acknowledge').waitFor();
  await expect.poll(played).toEqual([659, 880, 523, 784, 1047, 880, 660]);
  await action('Notifications').click();
  const alerts = waiter.getByRole('dialog', { name: 'Notifications' });
  await expect(alerts).toContainText('Waiter called');
  await expect(alerts).toContainText('Garden 1');
  await alerts.getByText('Preview alert sounds').click();
  await alerts.getByRole('button', { name: 'Preview Water requested' }).click();
  await expect
    .poll(played)
    .toEqual([659, 880, 523, 784, 1047, 880, 660, 587, 784, 988]);
  await expect(
    alerts.getByRole('button', { name: 'Preview New kitchen ticket' }),
  ).toHaveCount(0);
  await alerts.getByRole('button', { name: 'Close notifications' }).click();
  await action('Active 1').click();
  if (process.env.SCREENSHOTS)
    await waiter.screenshot({
      path: process.env.SCREENSHOTS + '/phase4.png',
      mask: [waiter.locator('header p.truncate')],
      maskColor: '#ffffff',
    });
  await action('Acknowledge').click();
  await expect(page.getByText('Call waiter · Acknowledged')).toBeVisible();
  await action('Resolve').click();
  await expect(button('Call waiter')).toBeVisible();
  for (const width of [360, 768, 1440]) {
    await waiter.setViewportSize({ width, height: 900 });
    expect(
      await waiter.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await action('Details').click();
    await expect(waiter.getByRole('dialog')).toContainText(order.number);
    await waiter.keyboard.press('Escape');
  }
  await page.route('**/socket.io/**', (r) => r.abort());
  await page.reload();
  await status('Confirmed');
  await expect(
    page.getByText('Checking for updates every 6 seconds'),
  ).toBeVisible();
  await waiter.route('**/socket.io/**', (r) => r.abort());
  await waiter.reload();
  await expect(waiter.getByText('Polling every 6 seconds')).toBeVisible();
  expect(await played()).toEqual([]);
  await expect(action('Confirm')).toHaveCount(0);
  await action('Active 1').click();
  await expect(action('Mute sound')).toBeVisible();

  await status('Confirmed');
  await page.unroute('**/socket.io/**');
  await expect(page.getByText('Live updates')).toBeVisible({ timeout: 14000 });
  await kitchen.prepare(order);
  await status('Preparing');
  await expect(page.locator('[data-stage=PREPARING] .saute')).toBeVisible();
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: process.env.SCREENSHOTS + '/preparing.png' });
  await expect(waiter.getByText('Preparing', { exact: true })).toBeVisible({
    timeout: 10000,
  });
  await waiter.unroute('**/socket.io/**');
  await expect(waiter.getByText('Live updates')).toBeVisible({
    timeout: 15000,
  });
  await kitchen.ready();
  await status('Ready');
  await expect(page.locator('[data-stage=READY] .tray')).toBeVisible();
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: process.env.SCREENSHOTS + '/ready.png' });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.tray-lid')).toHaveCSS('animation-name', 'none');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(played, { timeout: 10000 }).toEqual([784, 988, 1175, 1568]);
  await action('Mark served').click();
  await expect.poll(played).toEqual([784, 988, 1175, 1568, 784, 523]);
  await action('Served 1').click();
  await status('Served');
  await kitchen.served();
  await button('Request bill').click();
  await expect(page.getByText('Request bill · Sent')).toBeVisible();
  await expect(waiter.getByText('Garden 1 · Bill requested')).toBeVisible();
  await expect
    .poll(played)
    .toEqual([784, 988, 1175, 1568, 784, 523, 1047, 1047, 784]);
  await action('Mute sound').click();
  const denied = await waiter.evaluate(async (sessionId) => {
    const token = JSON.parse(
      sessionStorage.getItem('staff-session'),
    ).accessToken;
    return (
      await window.fetch('/api/v1/bills', {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ sessionId }),
      })
    ).status;
  }, order.sessionId);
  expect(denied).toBe(403);
  await page.getByText('Back to menu').click();
  await button('Add Garden Pizza Small').click();
  await page.getByRole('link', { name: /View cart.*199[.]00/ }).click();
  await page.getByRole('button', { name: /Onion.*each/ }).click();
  await expect(
    page.getByText('Subtotal', { exact: true }).locator('..'),
  ).toContainText('214.00');
  await button('Place order').click();
  const stages = page.locator('[aria-current="step"]');
  await expect(stages).toHaveCount(2);
  await page.reload();
  await expect(stages).toContainText(['Awaiting confirmation', 'Served']);
  const next = (await staff('orders', undefined, 'GET')).find(
    (o) => o.sessionId === order.sessionId && o.id !== order.id,
  );
  expect(next.items[0].name).toBe('Garden Pizza / Small / + Onion');
  const ticket = await staff('orders/' + next.id + '/confirm', {});
  await staff('kitchen/tickets/' + ticket.id + '/start', {});
  await expect(stages).toContainText(['Preparing', 'Served']);
  const extraOrders = [];
  const summary = page.getByRole('navigation', {
    name: 'All orders this visit',
  });
  for (const count of [3, 4]) {
    await page.getByText('Back to menu').click();
    await button('Add Garden Pizza Small').click();
    await page.getByRole('link', { name: /View cart.*199[.]00/ }).click();
    await button('Place order').click();
    await expect(stages).toHaveCount(count);
    await page.reload();
    await expect(summary.getByRole('link')).toHaveCount(count);
    await expect(
      summary.getByRole('link').filter({ hasText: next.number }),
    ).toContainText('Preparing');
    await expect(
      summary.getByRole('link').filter({ hasText: order.number }),
    ).toContainText('Served');
    const current = (await staff('orders', undefined, 'GET')).find(
      (o) => o.id === page.url().split('/').pop(),
    );
    expect(current.sessionId).toBe(order.sessionId);
    expect(current.status).toBe('PENDING');
    extraOrders.push(current);
  }
  await staff('kitchen/tickets/' + ticket.id + '/ready', {});
  await expect(
    summary.getByRole('link').filter({ hasText: next.number }),
  ).toContainText('Ready');
  for (const row of extraOrders) {
    const more = await staff('orders/' + row.id + '/confirm', {});
    await staff('kitchen/tickets/' + more.id + '/start', {});
    await staff('kitchen/tickets/' + more.id + '/ready', {});
    await staff('orders/' + row.id + '/serve', {});
  }
  await staff('orders/' + next.id + '/serve', {});
  await expect(stages).toHaveText(Array(4).fill(/Served/));
  await page.getByRole('button', { name: /Water please.*12[.]50/ }).click();
  await waiter
    .getByRole('button', { name: /Delivered - charge.*12[.]50/ })
    .click();
  await expect(stages).toHaveCount(5);
  await expect(page.getByText('Visit subtotal').locator('..')).toContainText(
    '875.50',
  );
  const cashier = await openCashier(browser, base, seed, errors);
  await cashier.issue('Garden 1');
  await expect(page.getByText('Pay at the counter')).toBeVisible();
  const bills = await staff(
    'bills/session/' + order.sessionId,
    undefined,
    'GET',
  );
  expect(bills).toHaveLength(1);
  expect(bills[0].items).toHaveLength(5);
  expect(bills[0].total).toBe('875.50');
  await expect(button('Print bill')).toHaveCount(0);
  await expect(button('Download bill PDF')).toHaveCount(0);
  await cashier.pay('UPI');
  await expect(page.getByText('Paid by UPI')).toBeVisible();
  const billDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download bill' }).click();
  const file = await billDownload;
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  const bytes = await readFile(await file.path());
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  const pdf = await PDFDocument.load(bytes);
  expect(pdf.getPageCount()).toBe(1);
  const objects = pdf.context.enumerateIndirectObjects().map(([, obj]) => obj);
  const commands = objects
    .filter(
      (obj) =>
        obj instanceof PDFRawStream && !obj.dict.get(PDFName.of('Subtype')),
    )
    .map((obj) =>
      Buffer.from(decodePDFRawStream(obj).decode()).toString('latin1'),
    )
    .join(' ');
  const contents =
    Array.from(commands.matchAll(/<([A-F0-9]+)> Tj/gi), (m) =>
      Buffer.from(m[1], 'hex').toString('latin1'),
    ).join(' ') +
    objects.filter((obj) => obj.toString().includes('/URI')).join(' ');
  await expect(button('Print bill')).toHaveCount(0);
  await expect(page.locator('iframe[title="Printable receipt"]')).toHaveCount(
    0,
  );
  expect(contents).toContain('Paid by UPI');
  expect(contents).not.toContain('Review on Google');
  expect(contents).not.toContain('https://g.page/r/DemoListing/review');
  await expect(page.getByText('Payment successful')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Share on Google' })).toHaveCount(
    0,
  );
  expect(contents).toContain('875.50');
  expect(contents).toContain('Garden 1');
  expect(contents).toContain('17 Demo Street');
  expect(contents).toContain('Total paid (INR)');
  await expect(page.locator('header')).toContainText('17 Demo Street');
  await expect(
    page.locator('header img[src="https://brand.invalid/logo.png"]'),
  ).toBeVisible();
  await page.reload();
  await expect(summary).toHaveCount(0);
  await expect(page.getByText('Paid by UPI')).toBeVisible();
  const day = new Date().toISOString().slice(0, 10);
  expect(
    (await staff('reports/sales?from=' + day + '&to=' + day, undefined, 'GET'))
      .revenue,
  ).toBe('875.50');
  await expect(
    waiter.getByRole('button', { name: /Garden 1.*Occupied/ }),
  ).toHaveCount(0);
  await cashier.release();
  await expect(
    waiter.getByRole('button', { name: /Garden 1.*Available/ }),
  ).toBeVisible();
  await page.reload();
  await page.waitForURL(base + '/guest/rescan');
  await expect(page.getByText('Payment successful')).toBeVisible();
  await expect(button('Download bill PDF')).toBeVisible();
  await expect(button('Print bill')).toHaveCount(0);
  await button('2 stars').click();
  await page
    .getByLabel('Note to the owner (optional)')
    .fill('Please serve the coffee hotter.');
  await button('Submit Rating').click();
  await page
    .getByRole('group', { name: /Rate Garden Pizza/ })
    .getByRole('button', { name: '5 stars' })
    .click();
  await expect(
    page.getByRole('group', { name: /Rate Garden Pizza/ }),
  ).toHaveCount(0);
  await button('Done').click();
  await expect(page.getByText(/We’d love to welcome you back/)).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Share on Google' }),
  ).toHaveAttribute('href', 'https://g.page/r/DemoListing/review');
  const consent = page.getByLabel('Copy my note when I share');
  await expect(consent).not.toBeChecked();
  await consent.check();
  await expect(page.getByLabel('Your note', { exact: true })).toHaveValue(
    'Please serve the coffee hotter.',
  );
  await page.evaluate(() =>
    Object.defineProperty(window.navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => {
          throw Error('Permission denied');
        },
      },
    }),
  );
  const share = page.getByRole('link', { name: 'Share on Google' });
  await share.click();
  await expect(page.getByText(/Copying was blocked/)).toBeVisible();
  await expect(share).toHaveAttribute(
    'href',
    'https://g.page/r/DemoListing/review',
  );
  await page.reload();
  await expect(share).toBeVisible();
  await expect(consent).toHaveCount(0);
  await expect(page.getByLabel('Your note', { exact: true })).toHaveCount(0);
  await waiter.getByRole('button', { name: /Window 2.*Available/ }).click();
  await action('Start session').click();
  await waiter.getByRole('button', { name: /Window 2.*Occupied/ }).click();
  await waiter
    .getByRole('dialog')
    .getByRole('button', { name: 'New manual order' })
    .click();
  await waiter.getByLabel('Find dishes').fill('Coffee');
  await action('Add Filter Coffee').click();
  await waiter.getByLabel('Kitchen notes (optional)').fill('No sugar');
  const coffee = await db.menuItem.findFirstOrThrow({
    where: { restaurantId: seed.restaurantId, name: 'Filter Coffee' },
  });
  await staff('menu/items/' + coffee.id, { price: '49.00' }, 'PATCH');
  await action('Submit manual order').click();
  await expect(waiter.getByRole('dialog')).toContainText('Details changed.');
  await expect(waiter.getByRole('dialog')).toContainText('49.00');
  await action('Submit manual order').click();
  await expect(waiter.getByRole('dialog')).toHaveCount(0);
  await waiter.getByRole('link', { name: 'Orders' }).click();
  await expect(waiter.getByText('Notes · No sugar')).toBeVisible();
  await action('Reject').click();
  await waiter.getByLabel('Reason shown to guest').fill('Sold out');
  await action('Reject order').click();
  await expect(waiter.getByText('No new orders.')).toBeVisible();
  await kitchen.finish(staff, coffee);
  await cashier.issue('Window 2');
  await cashier.pay('CASH');
  await cashier.release();
  await cashier.close();
  expect(
    (await staff('reports/sales?from=' + day + '&to=' + day, undefined, 'GET'))
      .revenue,
  ).toBe('924.50');
  expect(await played()).toEqual([
    784, 988, 1175, 1568, 784, 523, 1047, 1047, 784,
  ]);
  await waiter.close();
  await verifyOwner(browser, base, credentials, errors);
  const importedMenu = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  const localRestaurant = await db.restaurant.findUniqueOrThrow({
    where: { id: seed.restaurantId },
    select: { slug: true },
  });
  await importedMenu.goto(base + '/menu/' + localRestaurant.slug);
  await expect(
    importedMenu.getByText('Mint Lime Soda', { exact: true }),
  ).toBeVisible();
  await expect(
    importedMenu.getByRole('button', { name: /^Add|Start dining|Place order/ }),
  ).toHaveCount(0);
  await importedMenu.goto(scan);
  await expect(
    importedMenu.getByText('Mint Lime Soda', { exact: true }),
  ).toBeVisible();
  await expect(
    importedMenu.getByRole('button', { name: 'Start dining' }),
  ).toBeVisible();
  await importedMenu.close();
  console.log(
    'Waiter dashboard, real-time service, session, manual order, reject and role restrictions passed',
  );
  await page.reload();
  await page.waitForURL(base + '/guest/rescan');
  expect(
    await page.evaluate(() => sessionStorage.getItem('dining:active')),
  ).toBeNull();
  await page.goto(base + '/api/v1/dining/scan#invalid');
  await expect(page.getByText('Scan the QR code at your table')).toBeVisible();
  expect(errors).toEqual([]);
  await page.close();
  console.log(
    'React guest QR, cart conflicts, lost response replay, tenant isolation, expiry, kitchen, bill, payment and report passed',
  );
}
