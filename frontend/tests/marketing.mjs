import { expect } from '@playwright/test';

export async function verifyMarketing(browser, base, db, expectMail) {
  for (const width of [360, 768, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const issues = [];
    page.on('pageerror', (e) => issues.push(e.message));
    page.on('request', (r) => {
      if (
        r.url().includes('/api/') &&
        !r.url().endsWith('/api/v1/public/demo-requests')
      )
        issues.push('Unexpected API call');
    });
    const fits = async () =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
    page.setDefaultTimeout(8000);
    await page.goto(base + '/');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Run your restaurant',
    );
    await expect(
      page.getByRole('heading', { name: 'Free pilot program' }),
    ).toBeVisible();
    await expect(
      page.locator('main').getByRole('link', { name: 'Request Demo' }).first(),
    ).toHaveAttribute('href', '/book-demo');
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.supper-photo').evaluate((img) => img.decode());
    const sample = page.getByRole('complementary', { name: 'Sample order' });
    await expect(sample).toContainText('Order received');
    for (const stage of [
      'In the kitchen',
      'Ready to serve',
      'Payment recorded',
    ]) {
      await sample.getByRole('button', { name: 'Next order stage' }).click();
      await expect(sample).toContainText(stage);
      await fits();
    }
    await sample.getByRole('button', { name: 'Replay order' }).click();
    await expect(sample).toContainText('Order received');
    await fits();
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: process.env.SCREENSHOTS + '/home-' + width + '.png',
      });
    const menu = page.getByRole('button', { name: 'Menu' });
    if (width < 1024) {
      await menu.press('Enter');
      await expect(menu).toHaveAttribute('aria-expanded', 'true');
      await page.keyboard.press('Escape');
      await expect(menu).toBeFocused();
    }
    await page.getByRole('link', { name: 'Explore features' }).click();
    await expect(page.locator('#features')).toBeFocused();
    for (const id of ['how-it-works', 'pricing', 'faq']) {
      if (width < 1024) await menu.click();
      await page.locator('header a[href="/#' + id + '"]').click();
      await expect(page.locator('#' + id)).toBeFocused();
    }
    await page.locator('summary').first().press('Enter');
    await expect(page.locator('details[open]')).toHaveCount(1);
    const titles = new Set([await page.title()]);
    for (const path of ['privacy', 'terms', 'book-demo']) {
      if (path === 'book-demo')
        await page.getByRole('link', { name: 'Back to home' }).click();
      await page
        .locator(
          path === 'book-demo'
            ? 'main a[href="/book-demo"]'
            : 'footer a[href="/' + path + '"]',
        )
        .first()
        .click();
      await page.waitForURL(base + '/' + path);
      await expect(page.locator('main h1')).toBeVisible();
      await expect(page.locator('meta[name=description]')).toHaveAttribute(
        'content',
        /.+/,
      );
      const expected = {
        privacy: 'Privacy notice',
        terms: 'Demo terms',
        'book-demo': 'Book a free demo',
      };
      await expect(page).toHaveTitle(new RegExp(expected[path]));
      titles.add(await page.title());
      await fits();
    }
    expect(titles.size).toBe(4);
    const address = await page
      .locator('footer a[href^="mailto:"]')
      .getAttribute('href');
    expect(address).toMatch(/^mailto:.+@.+/);
    const submit = page.getByRole('button', { name: 'Request demo' });
    await submit.click();
    await expect(
      page.getByText('Please agree to be contacted about the demo.'),
    ).toBeVisible();
    await page.getByLabel('Your name').fill('Test owner');
    await page.getByLabel('Restaurant name').fill('Rice & Spice');
    await page.getByLabel('City').fill('Kolkata');
    await page.getByLabel('Phone or email').fill('invalid');
    await page.getByRole('checkbox').check();
    await submit.click();
    await expect(
      page.getByText('Enter a valid email address or phone number.'),
    ).toBeVisible();
    await page
      .getByLabel('Phone or email')
      .fill(width === 360 ? '+91 99999 99999' : 'demo@example.com');
    let first;
    if (width === 360) {
      await page.route(
        '**/public/demo-requests',
        async (route) => {
          first = route.request().postDataJSON().requestId;
          await route.fetch();
          await route.abort('failed');
        },
        { times: 1 },
      );
      await submit.click();
      await expect(page.getByText(/could not confirm receipt/)).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Open email draft instead' }),
      ).toBeVisible();
    }
    await submit.click();
    await expect(page.getByRole('status')).toContainText(
      'Demo request received',
    );
    const id = await page.locator('main .font-mono').innerText();
    if (width === 360) expect(id).toBe(first);
    const row = await db.demoEnquiry.findUniqueOrThrow({ where: { id } });
    expect(row.restaurantName).toBe('Rice & Spice');
    if (expectMail)
      await expect
        .poll(
          async () =>
            (await db.demoEnquiry.findUniqueOrThrow({ where: { id } }))
              .notifiedAt,
        )
        .not.toBeNull();
    await db.demoEnquiry.delete({ where: { id } });
    await fits();
    expect(issues).toEqual([]);
    await page.close();
    console.log('Marketing', width, 'passed');
  }
}
