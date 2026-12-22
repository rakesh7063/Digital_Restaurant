import { expect } from '@playwright/test';
export async function openCashier(browser, base, seed, errors) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errors.push(e.message));
  const account = seed.accounts.find((a) => a.role === 'CASHIER');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.goto(base + '/login');
  await page.getByLabel('Email address').fill(account.email);
  await page.locator('#password').fill(account.password);
  await page.keyboard.press('Enter');
  await page.waitForURL(base + '/staff/billing');
  let bills = 0,
    payments = 0;
  page.on('request', (req) => {
    if (req.method() !== 'POST') return;
    if (req.url().endsWith('/payments')) payments++;
    if (req.url().endsWith('/bills')) bills++;
  });
  const double = (locator) =>
    locator.evaluate((el) => {
      el.click();
      el.click();
    });
  return {
    async issue(name) {
      await page.getByRole('link', { name: new RegExp(name) }).click();
      const before = bills;
      await expect(button('Generate bill')).toBeEnabled();
      await double(button('Generate bill'));
      await expect(button('Confirm payment')).toBeDisabled();
      expect(bills).toBe(before + 1);
      for (const width of [360, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        ).toBe(true);
        if (process.env.SCREENSHOTS)
          await page.screenshot({
            path: process.env.SCREENSHOTS + '/billing-' + width + '.png',
            fullPage: true,
          });
      }
    },
    async pay(method) {
      const before = payments;
      if (method === 'UPI') {
        await button('External UPI').click();
        await page.getByLabel('Reference (optional)').fill('UPI-123');
        await page.route(
          '**/api/v1/payments',
          async (r) => {
            const res = await r.fetch();
            expect(res.ok()).toBe(true);
            await r.abort();
          },
          { times: 1 },
        );
      }
      await page.getByRole('checkbox').check();
      await double(button('Confirm payment'));
      await button('Print receipt').waitFor();
      expect(payments).toBe(before + 1);
      await page.reload();
      await button('Print receipt').waitFor();
      await expect(page.locator('main')).toContainText('Paid by ' + method);
      if (method === 'UPI')
        await expect(page.locator('main')).toContainText('UPI-123');
      await page.evaluate(() => {
        window.print = () => (window.printRequested = true);
      });
      await button('Print receipt').click();
      expect(await page.evaluate(() => window.printRequested)).toBe(true);
      await page.emulateMedia({ media: 'print' });
      await expect(page.locator('main')).toBeHidden();
      await expect(page.locator('.receipt-print')).toBeVisible();
      await expect(page.locator('.receipt-print')).toContainText(
        'DEMO RECEIPT',
      );
      await expect(page.locator('.receipt-print')).toContainText(
        'Paid by ' + method,
      );
      if (method === 'UPI') {
        await expect(page.locator('.receipt-print')).toContainText('Water');
        await expect(page.locator('.receipt-print')).toContainText(
          'Garden Pizza / Small / + Onion',
        );
        await expect(page.locator('.receipt-print')).toContainText('875.50');
      }
      await page.emulateMedia({ media: 'screen' });
    },
    async release() {
      await expect(button('Close session')).toHaveCount(0);
      await expect(page.getByText(/Session closed/)).toBeVisible();
      await page.getByRole('link', { name: 'All sessions' }).click();
    },
    async close() {
      await page.close();
      console.log(
        'Cashier duplicate prevention, lost response, UPI, cash, print and closure passed',
      );
    },
  };
}
