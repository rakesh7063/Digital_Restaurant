import { expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
// The login form remains mounted while React loads the recovery route.
async function requestRecovery(page, email, expectedStatus) {
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  const form = page
    .locator('form')
    .filter({ has: page.getByRole('button', { name: 'Email me a link' }) });
  const field = form.getByLabel('Email address');
  await field.fill(email);
  await expect(field).toHaveValue(email);
  const response = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' &&
      r.url().endsWith('/api/v1/auth/forgot-password'),
  );
  await form.getByRole('button', { name: 'Email me a link' }).click();
  const result = await response;
  expect(result.request().postDataJSON()).toEqual({ email });
  expect(result.status()).toBe(expectedStatus);
}
export async function verifyPlatform(page, browser, base, seeds, mail) {
  const button = (name) => page.getByRole('button', { name, exact: true });
  const combo = (name) => page.getByRole('combobox', { name, exact: true });
  const field = (name) => page.getByLabel(name, { exact: true });
  const token = randomUUID(),
    slug = 'garden-' + token,
    email = token + '@example.com',
    password = randomUUID(),
    name = 'Garden ' + token.slice(0, 8);
  const total = page
    .getByRole('heading', { name: 'Total', exact: true })
    .locator('..')
    .locator('p');
  await total.waitFor();
  const initial = Number(await total.innerText());
  expect(
    await page.evaluate(
      () =>
        !!sessionStorage.getItem('platform-session') &&
        !sessionStorage.getItem('staff-session'),
    ),
  ).toBe(true);
  await expect(page.getByRole('link', { name: 'Orders' })).toHaveCount(0);
  await button('New restaurant').click();
  await field('Restaurant name').fill(name);
  await field('Restaurant slug').fill('Invalid slug');
  await field('Owner email').fill(email);
  await field('Restaurant address').fill('Garden Road');
  await field('Owner full name').fill('Test Owner');
  await field('Owner mobile').fill('9876543210');
  await expect(field('Owner password')).toHaveCount(0);
  const logo = 'https://assets.example.test/logo.svg';
  await page.route(logo, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"><circle cx="18" cy="18" r="12"/></svg>',
    }),
  );
  await field('Logo URL (optional)').fill(logo);
  await button('Create restaurant').click();
  expect(
    await field('Restaurant slug').evaluate((el) => el.validity.valid),
  ).toBe(false);
  await field('Restaurant slug').fill('admin');
  await button('Create restaurant').click();
  await expect(page.getByText(/slug is reserved/)).toBeVisible();
  await field('Restaurant slug').fill(slug);
  const created = page.waitForResponse(
    (r) =>
      r.request().method() === 'POST' && r.url().endsWith('/admin/restaurants'),
  );
  await button('Create restaurant').click();
  const response = await created;
  expect(response.status()).toBe(201);
  seeds.push({ restaurantId: (await response.json()).id });
  expect((await response.json()).invitationSent).toBe(!!mail);
  if (mail) {
    const setup = await browser.newPage();
    try {
      const save = async (pw) => {
        await setup.goto(base + '/reset-password#' + (await mail.next(email)));
        await setup.waitForURL(base + '/reset-password');
        await setup.getByLabel('New password').fill(pw);
        await setup.getByLabel('Confirm password').fill(pw);
        await setup.getByRole('button', { name: 'Save password' }).click();
        await expect(
          setup.getByRole('heading', { name: 'Password saved' }),
        ).toBeVisible();
      };
      await save(randomUUID());
      await setup.getByText('Back to sign in').click();
      await requestRecovery(setup, email, 202);
      await expect(setup.getByText('Check your inbox')).toBeVisible();
      await save(password);
    } finally {
      await setup.close();
    }
  }
  await expect(total).toHaveText(String(initial + 1));
  const search = page.getByRole('searchbox');
  await search.fill(slug);
  await combo('Sort by').selectOption('name');
  const card = page.getByRole('article').filter({ hasText: slug });
  await expect(card).toHaveCount(1);
  await expect(card.getByAltText('Restaurant logo')).toBeVisible();
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: process.env.SCREENSHOTS + '/platform-' + width + '.png',
        mask: [page.locator('main header')],
      });
  }
  await page.setViewportSize({ width: 360, height: 900 });
  const manage = button('Manage ' + name);
  await manage.click();
  await expect(page.getByRole('dialog')).toContainText(email);
  await field('Plan name').fill('Starter');
  await combo('Subscription').selectOption('TRIAL');
  await field('Trial ends (IST, inclusive)').fill('2099-01-01');
  await combo('Restaurant access').selectOption('suspended');
  page.once('dialog', (d) => d.dismiss());
  await button('Save changes').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await button('Save changes').click();
  await expect(card).toContainText('Suspended');
  await expect(card).toContainText('2099-01-01');
  await page.reload();
  await combo('Filter status').selectOption('enabled');
  await expect(card).toHaveCount(0);
  await combo('Filter status').selectOption('suspended');
  await manage.click();
  await expect(page.getByRole('dialog')).toContainText('SUSPENDED');
  await expect(field('Plan name')).toHaveValue('Starter');
  await combo('Restaurant access').selectOption('enabled');
  await combo('Subscription').selectOption('ACTIVE');
  page.once('dialog', (d) => d.accept());
  await button('Save changes').click();
  await expect(card).toContainText('Active');
  await expect(card).toContainText('ACTIVE');
  const owner = await browser.newPage();
  try {
    await owner.goto(base + '/login');
    if (!mail) {
      await requestRecovery(owner, email, 503);
      await expect(owner.getByRole('alert')).toContainText('unavailable');
      console.log('Platform checks passed with email disabled');
      return;
    }
    await owner.getByLabel('Email address').fill(email);
    await owner.locator('#password').fill(password);
    await owner.keyboard.press('Enter');
    await owner.waitForURL(base + '/owner/dashboard', { timeout: 12000 });
    await expect(
      owner.locator('main header').getByText(name, { exact: true }),
    ).toBeVisible();
    await expect(
      owner.locator('#guest-feedback').getByText(name, { exact: true }),
    ).toBeVisible();
    await expect(
      owner.getByText('No recorded sales for these dates.'),
    ).toBeVisible();
    await owner.goto(base + '/admin/restaurants');
    await expect(owner.getByRole('alert')).toContainText('403');
  } finally {
    await owner.close();
  }
  console.log(
    'Platform counts, isolated provisioning, slug validation, search, trial, activation, audit and owner login passed',
  );
}
