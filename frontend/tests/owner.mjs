import { Buffer } from 'node:buffer';
import { URL } from 'node:url';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
export async function verifyOwner(browser, base, credentials, errors) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  p.on('pageerror', (e) => errors.push(e.message));
  p.setDefaultTimeout(12000);
  const btn = (name) => p.getByRole('button', { name, exact: true });
  const field = (name) => p.getByLabel(name, { exact: true });
  const link = (name) => p.getByRole('link', { name, exact: true }).click();
  const dialog = p.getByRole('dialog');
  const save = async () => {
    await btn('Save').click();
    await expect(dialog).toHaveCount(0);
  };
  await p.goto(base + '/login');
  await p.evaluate(
    (c) => sessionStorage.setItem('staff-session', JSON.stringify(c)),
    credentials,
  );
  await p.goto(base + '/owner/dashboard');
  await expect(p.getByText('Recorded sales')).toBeVisible({ timeout: 12000 });
  const main = p.locator('main');
  for (const label of [
    '₹924.50',
    '₹462.25',
    '₹875.50',
    '₹49.00',
    'Masala Dosa',
    'Filter Coffee',
  ])
    await expect(main).toContainText(label);
  await p.locator('.recharts-surface').first().waitFor();
  async function fits(section) {
    for (const width of [360, 768, 1440]) {
      await p.setViewportSize({ width, height: 950 });
      await expect
        .poll(() =>
          p.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          ),
        )
        .toBe(0);
      if (process.env.SCREENSHOTS)
        await p.screenshot({
          path:
            process.env.SCREENSHOTS +
            '/owner-' +
            section +
            '-' +
            width +
            '.png',
          mask: [p.locator('main header')],
        });
    }
  }
  await fits('dashboard');
  const qrImage = await p
    .getByRole('img', { name: 'Public menu QR' })
    .getAttribute('src');
  const png = PNG.sync.read(Buffer.from(qrImage.split(',')[1], 'base64'));
  const path = new URL(
    jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data,
  ).pathname;
  expect(path).toMatch(/^\/menu\//);
  const visitor = await browser.newPage({
    viewport: { width: 360, height: 800 },
  });
  await visitor.goto(base + path);
  await expect(
    visitor.getByText('Garden Pizza', { exact: true }),
  ).toBeVisible();
  await visitor.getByRole('button', { name: 'Top Rated', exact: true }).click();
  await expect(
    visitor.getByText('Garden Pizza', { exact: true }),
  ).toBeVisible();
  await expect(
    visitor.getByRole('button', {
      name: /^Add|Place order|Request bill|Start dining|Call waiter/i,
    }),
  ).toHaveCount(0);
  await visitor.close();
  await expect(p.getByText('Please serve the coffee hotter.')).toBeVisible();
  for (const step of ['Acknowledge', 'Investigate', 'Resolve'])
    await btn(step).click();
  await expect(main).toContainText('RESOLVED');
  await link('Sales reports');
  await expect(p.getByRole('table', { name: 'Order history' })).toContainText(
    'Garden 1',
  );
  const trending = p.getByRole('table', { name: 'Trending dishes' });
  await expect(trending.getByRole('columnheader')).toHaveText([
    'Rank',
    'Dish name',
    'Quantity sold',
    'Unit price',
    'Total sales',
  ]);
  await expect(trending).toContainText('🥇');
  await expect(
    trending
      .getByRole('row')
      .filter({ hasText: 'Filter Coffee' })
      .locator('td')
      .nth(2),
  ).toContainText('₹');
  await fits('reports');
  await expect(main).toContainText('Trending dishes');
  const csvDownload = p.waitForEvent('download');
  await btn('Download dish CSV').click();
  const csv = await readFile(await (await csvDownload).path(), 'utf8');
  expect(csv).toContain('Placed at,Time zone');
  expect(csv).toContain('Garden 1');
  expect(csv).toContain('Paid at');
  expect((await csvDownload).suggestedFilename()).toMatch(/^paid-dishes-/);
  await p.getByLabel('CSV date basis').selectOption('placed');
  const placed = p.waitForEvent('download');
  await btn('Download dish CSV').click();
  expect((await placed).suggestedFilename()).toMatch(/^dish-orders-/);
  expect(csv).toMatch(/\d{2}:\d{2}:\d{2}/);
  await btn('Yesterday').click();
  await expect(main).toContainText('No recorded sales for these dates.');
  await btn('Today').click();
  await expect(main).toContainText('₹924.50');
  await field('From').fill('2020-01-01');
  await field('To').fill('2020-01-02');
  await btn('Apply dates').click();
  await expect(p.getByText('No recorded sales for these dates.')).toBeVisible();
  await btn('Today').click();
  await expect(main).toContainText('₹924.50');
  await expect(trending).toContainText('Garden Pizza / Small / + Onion');
  await expect(trending).not.toContainText('Avg.');
  await link('Menu');
  await btn('Edit Filter Coffee').click();
  await expect(field('Dish name')).toHaveValue('Filter Coffee');
  await expect(btn('Use pizza options')).toHaveCount(0);
  await btn('Cancel').click();
  await btn('Add category').click();
  await field('Category name').fill('Specials');
  await save();
  await btn('Specials').click();
  await btn('Add dish').click();
  await field('Dish name').fill('Ginger pizza');
  await btn('Use pizza options').click();
  await field('Extra 2 surcharge').fill('12');
  await p.getByLabel('Dietary classification').selectOption('VEGETARIAN');
  await field('Price (₹)').fill('25');
  await save();
  await btn('Edit Ginger pizza').click();
  await expect(field('Extra 2 surcharge')).toHaveValue('12.00');
  await expect(p.getByLabel('Dietary classification')).toHaveValue(
    'VEGETARIAN',
  );
  await p.getByLabel('Dietary classification').selectOption('UNKNOWN');
  await field('Price (₹)').fill('27.50');
  await save();
  await expect(main).toContainText('₹27.50');
  await btn('Mark sold out').click();
  await btn('Make available').waitFor();
  await p.reload();
  await field('Find dishes').fill('Ginger');
  await btn('Make available').waitFor();
  await fits('menu');
  const template = p.waitForEvent('download');
  await btn('Download Template').click();
  const xlsx = await template;
  expect(xlsx.suggestedFilename()).toBe('menu-template.xlsx');
  async function previewMenu(download) {
    await btn('Import Excel').click();
    await field('Menu workbook').setInputFiles({
      name: download.suggestedFilename(),
      mimeType:
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await readFile(await download.path()),
    });
    await btn('Preview import').click();
    await expect(dialog).toHaveAccessibleName('Import preview');
  }
  await previewMenu(xlsx);
  await expect(dialog).toContainText('Ghee Roast Dosa');
  await btn('Review changes').click();
  await expect(btn('Confirm import')).toBeDisabled();
  await dialog
    .getByRole('checkbox', { name: /Create missing categories/ })
    .check();
  await btn('Confirm import').click();
  await expect(dialog).toContainText('2 dishes created');
  await btn('Done').click();
  await field('Find dishes').fill('Mint Lime Soda');
  await expect(btn('Edit Mint Lime Soda')).toBeVisible();
  await btn('Export Excel').click();
  await dialog.getByRole('checkbox', { name: 'Coolers' }).check();
  await expect(dialog).toContainText('1 dish selected');
  const exportedMenu = p.waitForEvent('download');
  await btn('Download Excel').click();
  await btn('Cancel').click();
  await previewMenu(await exportedMenu);
  await expect(dialog).toContainText('All dishes are unchanged.');
  await expect(dialog).toContainText('Mint Lime Soda');
  await expect(dialog).not.toContainText('Ghee Roast Dosa');
  await btn('Cancel').click();
  // Exercise actual browser OCR. No API key or provider call is needed.
  const localPage = await p.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 350;
    const c = canvas.getContext('2d');
    c.fillStyle = 'white';
    c.fillRect(0, 0, 900, 350);
    c.fillStyle = 'black';
    c.font = '42px Arial';
    [
      'Specials',
      'Masala Dosa 125',
      'Filter Coffee 45',
      'Filter Coffee 45',
    ].forEach((line, i) => c.fillText(line, 40, 65 + i * 75));
    return canvas.toDataURL().split(',')[1];
  });
  let uploads = 0;
  const block = (route) => {
    uploads++;
    return route.abort();
  };
  await p.route('**/api/v1/menu/ai/scan', block);
  await btn('Scan menu photos').click();
  await expect(dialog).not.toContainText(
    /OpenRouter|API key|credits|free menu|paid scanning/i,
  );
  await field('Menu photos').setInputFiles({
    name: 'menu.png',
    mimeType: 'image/png',
    buffer: Buffer.from(localPage, 'base64'),
  });
  await btn('Scan & preview').click();
  await expect(dialog.locator('input[value="125"]')).toBeVisible({
    timeout: 30000,
  });
  await btn('Resolve duplicates (1)').click();
  await btn('Preview import').click();
  await expect(dialog).toContainText('Filter Coffee');
  expect(uploads).toBe(0);
  await expect(dialog).not.toContainText('AI-');
  await p.unroute('**/api/v1/menu/ai/scan', block);
  await btn('Review changes').click();
  await btn('Confirm import').click();
  await btn('Done').click();
  await btn('Scan menu photos').click();
  const requests = [];
  await p.route('**/api/v1/menu/ai/scan', (route) => {
    requests.push(route.request().postDataBuffer().toString('latin1'));
    return route.fulfill({
      json: {
        incompletePages: [],
        dishes: [
          {
            sourcePage: 1,
            category: 'Drinks',
            name: 'Fallback tea',
            price: '50',
            description: '',
            dietary: 'UNKNOWN',
          },
        ],
      },
    });
  });
  await field('Menu photos').setInputFiles([
    {
      name: 'readable.png',
      mimeType: 'image/png',
      buffer: Buffer.from(localPage, 'base64'),
    },
    {
      name: 'blank.png',
      mimeType: 'image/png',
      buffer: PNG.sync.write(new PNG({ width: 200, height: 150, fill: true })),
    },
  ]);
  await btn('Scan & preview').click();
  await expect(dialog.locator('input[value="Fallback tea"]')).toBeVisible({
    timeout: 30000,
  });
  await expect(dialog.locator('input[value="125"]')).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(requests[0]).toContain('page-2.jpg');
  expect(requests[0]).not.toContain('page-1.jpg');
  await btn('Cancel').click();
  await field('Find dishes').fill('Filter Coffee');
  await btn('Specials').click();
  await btn('Edit Filter Coffee').click();
  await expect(btn('Generate dish image')).toHaveCount(0);
  await btn('Cancel').click();
  await link('Tables & QR');
  await btn('Add table').click();
  await field('Table name').fill('Roof');
  await save();
  await btn('Edit Roof').click();
  await field('Seats').fill('8');
  await save();
  await expect(main).toContainText('8 seats');
  await btn('QR for Roof').click();
  const img = dialog.getByRole('img');
  await img.waitFor();
  if (base.startsWith('https:')) {
    await expect(dialog.getByText(base, { exact: true })).toBeVisible();
    await expect(dialog.getByRole('alert')).toContainText(
      'only works on this device',
    );
  }
  const old = await img.getAttribute('src');
  const download = p.waitForEvent('download');
  await btn('Download PNG').click();
  expect((await download).suggestedFilename()).toMatch(/\.png$/);
  await p.evaluate(() => (window.print = () => (window.printed = true)));
  await btn('Print QR').click();
  expect(await p.evaluate(() => window.printed)).toBe(true);
  await p.emulateMedia({ media: 'print' });
  await expect(img).toBeVisible();
  await p.emulateMedia({ media: 'screen' });
  p.once('dialog', (d) => d.accept());
  await btn('Replace QR').click();
  await expect
    .poll(async () => (await img.getAttribute('src')) !== old)
    .toBe(true);
  await btn('Cancel').click();
  await link('Team');
  await btn('Add staff').click();
  await field('Display name').fill('Evening shift');
  await field('Email').fill(randomUUID() + '@example.com');
  await expect(dialog.locator('input[type=password]')).toHaveCount(0);
  await field('Mobile number').fill('9876543210');
  await dialog.getByRole('combobox', { name: 'Role' }).selectOption('CASHIER');
  await save();
  await btn('Edit Evening shift').click();
  await dialog
    .getByRole('combobox', { name: 'Role' })
    .selectOption('KITCHEN_STAFF');
  await field('Active').uncheck();
  await save();
  const updated = btn('Edit Evening shift').locator('..');
  await expect(updated).toContainText('Kitchen staff');
  await expect(updated).toContainText('Inactive');
  await link('Edit address');
  await expect(field('Time zone')).toHaveValue('Asia/Kolkata');
  await field('Address').fill('Garden Road\nKolkata 700001');
  await field('Restaurant name').fill('Garden Cafe');
  await field('Time zone').fill('UTC');
  await btn('Save profile').click();
  await expect(
    p.getByText('Restaurant profile saved successfully.'),
  ).toBeVisible();
  await field('Owner full name').fill('Test Owner');
  await field('Mobile number').fill('9876543210');
  await btn('Save contact').click();
  await expect(p.getByText('Private contact saved.')).toBeVisible();
  await field('Water per request (INR)').fill('18.25');
  await field('Tax (%)').fill('5.25');
  await field('Discount (%)').fill('2');
  await btn('Save rates').click();
  await expect(p.getByText('Billing rates saved successfully.')).toBeVisible();
  await p.reload();
  await expect(field('Mobile number')).toHaveValue('9876543210');
  await expect(field('Water per request (INR)')).toHaveValue('18.25');
  await expect(field('Tax (%)')).toHaveValue('5.25');
  await expect(field('Discount (%)')).toHaveValue('2');
  await expect(p.locator('main header')).toContainText('Garden Road');
  await expect(field('Address')).toHaveValue('Garden Road\nKolkata 700001');
  await expect(field('Restaurant name')).toHaveValue('Garden Cafe');
  await expect(field('Time zone')).toHaveValue('UTC');
  await p.close();
  console.log('Owner sales, history, menu, QR, staff and settings passed');
}
