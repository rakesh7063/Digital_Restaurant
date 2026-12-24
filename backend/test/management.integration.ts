import sharp from 'sharp';
import { workbook, samples } from '../src/modules/menu/workbook';
import { readWorkbook } from '../src/modules/menu/read-workbook';
import { Prisma } from '@prisma/client';
import { inbox } from './inbox';
let mail: Awaited<ReturnType<typeof inbox>>;
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { hash } from 'argon2';
import request from 'supertest';
import { createApp } from '../src/app';
import { AuthRepository } from '../src/modules/auth/repository';
import { Database } from '../src/database/database.module';
import { validate } from '../src/config/env';
import { fixture } from './fixture';

jest.setTimeout(30000);
let app: INestApplication;
let db: Database;
const a = randomUUID(),
  b = randomUUID(),
  password = randomUUID();
const email = () => randomUUID() + '@example.com';
let owner: string, foreign: string, manager: string, waiter: string;
const api = () => request(app.getHttpServer());
const login = (email: string, secret = password) =>
  api().post('/api/v1/auth/login').send({ email, password: secret });
function as(token: string) {
  const call = (method: 'get' | 'patch' | 'post' | 'delete', path: string) =>
    api()
      [method]('/api/v1/' + path)
      .auth(token, { type: 'bearer' });
  return {
    get: (path: string) => call('get', path),
    post: (path: string) => call('post', path),
    patch: (path: string) => call('patch', path),
    delete: (path: string) => call('delete', path),
  };
}
const employee = (role = 'WAITER') => ({
  email: email(),
  mobile: '9876543210',
  role,
  displayName: 'Anjana',
});
async function category(token: string, name: string = randomUUID()) {
  return (await as(token).post('menu/categories').send({ name }).expect(201))
    .body.id as string;
}
beforeAll(async () => {
  mail = await inbox();
  app = await createApp(
    validate({
      ...fixture,
      ...mail.settings,
      DATABASE_URL: process.env.DATABASE_URL,
    }),
  );
  await app.init();
  db = app.get(Database);
  const passwordHash = await hash(password);
  async function setup(id: string) {
    const address = email();
    await db.restaurant.create({
      data: {
        id,
        name: 'Original',
        users: {
          create: {
            email: address,
            passwordHash,
            roles: {
              create: { role: { connect: { name: 'RESTAURANT_OWNER' } } },
            },
          },
        },
      },
    });
    return (await login(address).expect(200)).body.accessToken;
  }
  owner = await setup(a);
  foreign = await setup(b);
  async function staff(role: string) {
    const input = employee(role);
    await as(owner).post('staff').send(input).expect(201);
    await api()
      .post('/api/v1/auth/reset-password')
      .send({ token: await mail.next(input.email), password })
      .expect(204);
    return (await login(input.email).expect(200)).body.accessToken;
  }
  await as(owner).post('staff').send(employee('CASHIER')).expect(201);
  manager = await staff('MANAGER');
  waiter = await staff('WAITER');
});
afterAll(async () => {
  await mail?.close();
  const where = { restaurantId: { in: [a, b] } };
  if (db)
    await db.$transaction([
      db.auditLog.deleteMany({ where }),
      db.menuItem.deleteMany({ where }),
      db.menuCategory.deleteMany({ where }),
      db.user.deleteMany({ where }),
      db.restaurantSettings.deleteMany({ where }),
      db.restaurant.deleteMany({ where: { id: { in: [a, b] } } }),
    ]);
  await app?.close();
});
test('only owners edit their own restaurant and settings', async () => {
  await api().get('/api/v1/restaurant').expect(401);
  await as(waiter)
    .get('restaurant')
    .expect(200, { id: a, name: 'Original', timeZone: 'Asia/Kolkata' });
  await as(manager).patch('restaurant').send({ name: 'Denied' }).expect(403);
  await as(owner)
    .patch('restaurant')
    .send({ restaurantId: b, name: 'Denied' })
    .expect(400);
  await as(owner).patch('restaurant').send({ timeZone: 'invalid' }).expect(400);
  await as(owner)
    .patch('restaurant')
    .send({ name: '  Birch  ', timeZone: 'Asia/Kolkata' })
    .expect(200, { id: a, name: 'Birch', timeZone: 'Asia/Kolkata' });
  await as(owner)
    .patch('restaurant')
    .send({ timeZone: 'UTC' })
    .expect(200, { id: a, name: 'Birch', timeZone: 'UTC' });
  await as(foreign)
    .get('restaurant')
    .expect(200, { id: b, name: 'Original', timeZone: 'Asia/Kolkata' });
});
test('owner profile and menu images remain scoped', async () => {
  const profile = {
    logoUrl: 'https://example.org/logo.png',
    address: 'Garden Road',
  };
  await as(owner)
    .patch('restaurant')
    .send({ logoUrl: 'javascript:alert(1)' })
    .expect(400);
  await as(owner).patch('restaurant').send(profile).expect(200);
  expect((await as(owner).get('restaurant')).body).toMatchObject(profile);
  expect((await as(foreign).get('restaurant')).body.address).toBeUndefined();
  const cat = await category(owner);
  const data = {
    name: 'Soup',
    categoryId: cat,
    price: '20.00',
    imageUrl: profile.logoUrl,
  };
  const dish = (await as(manager).post('menu/items').send(data).expect(201))
    .body;
  expect(dish.imageUrl).toBe(profile.logoUrl);
  const route = 'menu/items/' + dish.id;
  await as(manager).patch(route).send({ dietary: 'VEG' }).expect(400);
  await as(foreign).patch(route).send({ dietary: 'VEGETARIAN' }).expect(404);
  for (const dietary of ['VEGETARIAN', 'NON_VEGETARIAN', 'UNKNOWN']) {
    await as(manager).patch(route).send({ dietary }).expect(200);
    expect((await as(owner).get(route)).body.dietary).toBe(dietary);
  }
  await as(foreign)
    .get('menu/items/' + dish.id)
    .expect(404);
  await as(owner)
    .patch('menu/items/' + dish.id)
    .send({ imageUrl: 'file:///private' })
    .expect(400);
  await as(owner)
    .delete('menu/items/' + dish.id)
    .expect(204);
  await as(owner)
    .delete('menu/categories/' + cat)
    .expect(204);
});
test('staff roster is paginated, scoped and owner managed', async () => {
  const page = await as(manager).get('staff?limit=1').expect(200);
  expect(page.body.hasMore).toBe(true);
  expect(page.body.items).toHaveLength(1);
  const id = page.body.items[0].id;
  await as(waiter).get('staff').expect(403);
  await as(manager).post('staff').send(employee('MANAGER')).expect(403);
  const other = (await as(owner).get('staff')).body.items.find(
    (x: { roles: string[] }) => x.roles.includes('MANAGER'),
  );
  await as(manager)
    .get('staff/' + other.id)
    .expect(404);
  await as(manager)
    .patch('staff/' + other.id)
    .send({ active: false })
    .expect(403);
  const person = (await as(manager).post('staff').send(employee()).expect(201))
    .body;
  await as(manager)
    .patch('staff/' + person.id)
    .send({ active: false })
    .expect(200);
  await as(manager)
    .patch('staff/' + id)
    .send({ role: 'MANAGER' })
    .expect(403);
  await as(waiter).get('staff/me').expect(200);
  await as(owner)
    .patch('staff/me')
    .send({ fullName: 'Test Owner', mobile: '9876543210' })
    .expect(200);
  const history = await as(manager).get('reports/audit').expect(200);
  expect(history.body).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        action: 'OWNER_CONTACT_UPDATED',
        actor: { email: 'Restaurant team' },
      }),
    ]),
  );
  expect(JSON.stringify(history.body)).not.toContain('@');
  await as(manager)
    .patch('staff/me')
    .send({ fullName: 'Wrong', mobile: '9876543210' })
    .expect(403);

  await as(manager)
    .patch('staff/' + id)
    .send({ active: true })
    .expect(200);
  await as(foreign)
    .get('staff/' + id)
    .expect(404);
  await as(foreign)
    .patch('staff/' + id)
    .send({ active: false })
    .expect(404);
  expect((await as(foreign).get('staff').expect(200)).body.items).toEqual([]);
  await expect(
    db.staffProfile.create({
      data: { userId: id, restaurantId: b, displayName: 'Bad' },
    }),
  ).rejects.toMatchObject({ code: 'P2003' });
});
test('owner can change role but cannot set passwords, disabling revokes sessions permanently', async () => {
  const input = employee();
  const { body } = await as(owner).post('staff').send(input).expect(201);
  const path = 'staff/' + body.id;
  expect(body).toEqual({
    id: expect.any(String),
    email: input.email,
    mobile: input.mobile,
    joinedAt: expect.any(String),
    invitationSent: true,
    roles: ['WAITER'],
    displayName: 'Anjana',
    active: true,
  });
  await as(owner).post('staff').send(input).expect(409);
  await login(input.email).expect(401);
  const token = await mail.next(input.email);
  await api()
    .post('/api/v1/auth/reset-password')
    .send({ token, password })
    .expect(204);
  await api()
    .post('/api/v1/auth/reset-password')
    .send({ token, password })
    .expect(400);
  const initial = (await login(input.email).expect(200)).body;
  await as(owner)
    .patch(path)
    .send({ role: 'MANAGER', displayName: 'Asha' })
    .expect(200);
  await as(initial.accessToken).get('staff').expect(200);
  const next = password;
  await as(owner).patch(path).send({ password: next }).expect(400);
  await as(initial.accessToken).get('auth/me').expect(200);
  const session = (await login(input.email, next).expect(200)).body;
  await as(owner).patch(path).send({ active: false }).expect(200);
  await login(input.email, next).expect(401);
  await as(owner).patch(path).send({ active: true }).expect(200);
  await as(session.accessToken).get('auth/me').expect(401);
  await api()
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: session.refreshToken })
    .expect(401);
  await login(input.email, next).expect(200);
  expect((await as(owner).get(path).expect(200)).body.displayName).toBe('Asha');
});
test('staff creation rejects privilege escalation and weak passwords', async () => {
  for (const role of ['SUPER_ADMIN', 'RESTAURANT_OWNER', 'CUSTOMER'])
    await as(owner).post('staff').send(employee(role)).expect(400);
  await as(owner)
    .post('staff')
    .send({ ...employee(), password: 'short' })
    .expect(400);
  const id = (await as(owner).get('auth/me')).body.id;
  await as(owner)
    .patch('staff/' + id)
    .send({ active: false })
    .expect(403);
});
test('managers maintain categories and exact decimal menu prices', async () => {
  const admin = as(manager);
  const categoryId = await category(manager, 'Soup');
  const path = 'menu/categories/' + categoryId;
  await admin.post('menu/categories').send({ name: 'Soup' }).expect(409);
  await admin
    .patch(path)
    .send({ name: 'Soups' })
    .expect(200, { id: categoryId, name: 'Soups' });
  const payload = { categoryId, name: 'Tomato', price: '120.1' };
  const { body } = await admin.post('menu/items').send(payload).expect(201);
  expect(body).toEqual({
    ...payload,
    price: '120.10',
    available: true,
    dietary: 'UNKNOWN',
    description: '',
    id: expect.any(String),
  });
  const item = 'menu/items/' + body.id;
  await admin.delete(path).expect(409);
  await admin
    .patch(item)
    .send({ price: '9999999999.99', available: false })
    .expect(200);
  const list = await as(waiter)
    .get('menu/items?categoryId=' + categoryId)
    .expect(200);
  expect(list.body.items).toEqual([
    { ...body, price: '9999999999.99', available: false },
  ]);
  await as(waiter).patch(item).send({ price: '1' }).expect(403);
  await as(waiter).delete(item).expect(403);
  await admin
    .patch(item)
    .send({ categoryId: await category(owner) })
    .expect(200);
  await admin.delete(path).expect(204);
  await admin.delete(item).expect(204);
  await admin.get(item).expect(404);
});
test('category and item identifiers cannot cross restaurants', async () => {
  const categoryId = await category(owner, 'Tea'),
    other = await category(foreign, 'Tea');
  const data = { categoryId, name: 'Chai', price: '0.01' };
  const path =
    'menu/items/' +
    (await as(owner).post('menu/items').send(data).expect(201)).body.id;
  const outside = as(foreign);
  for (const target of [path, 'menu/categories/' + categoryId]) {
    await outside.get(target).expect(404);
    await outside.patch(target).send({ name: 'Changed' }).expect(404);
    await outside.delete(target).expect(404);
  }
  await outside.post('menu/items').send(data).expect(404);
  await as(owner).patch(path).send({ categoryId: other }).expect(404);
  expect((await as(owner).get(path)).body.categoryId).toBe(categoryId);
  expect((await outside.get('menu/items')).body.items).toEqual([]);
  await expect(
    db.menuItem.create({ data: { ...data, restaurantId: b } }),
  ).rejects.toMatchObject({ code: 'P2003' });
});
test('input validation rejects imprecise prices, empty edits and invalid paging', async () => {
  const admin = as(owner);
  const categoryId = await category(owner);
  for (const price of [
    0.1,
    '-1',
    '0',
    '0.00',
    '1.234',
    '1e2',
    '10000000000',
    null,
  ]) {
    await admin
      .post('menu/items')
      .send({ categoryId, name: 'Invalid', price })
      .expect(400);
  }
  await admin.patch('restaurant').send({}).expect(400);
  await admin.patch('restaurant').send({ name: null }).expect(400);
  await admin.get('menu/items?limit=101').expect(400);
  await admin.get('menu/categories?page=0').expect(400);
  await admin.post('menu/categories').send({ name: '   ' }).expect(400);
});

test('a password change between verification and session creation rejects the stale login', async () => {
  const input = employee('CASHIER');
  const created = await as(owner).post('staff').send(input).expect(201);
  const repo = app.get(AuthRepository);
  const prior = await repo.credentials(input.email);
  await db.user.updateMany({
    where: { restaurantId: a, id: created.body.id },
    data: { passwordHash: await hash(randomUUID()) },
  });
  await expect(
    repo.create(
      a,
      created.body.id,
      prior!.passwordHash,
      randomUUID(),
      new Date(Date.now() + 60000),
    ),
  ).rejects.toMatchObject({ status: 401 });
});

const previewFile = (file: Buffer, who = owner) =>
  as(who).post('menu/excel/preview').attach('file', file, 'menu.xlsx');
const approve = (file: Buffer, token: string, who = owner, create = true) =>
  as(who)
    .post('menu/excel/confirm')
    .field('confirmed', 'true')
    .field('token', token)
    .field('createCategories', String(create))
    .attach('file', file, 'menu.xlsx');
test('Excel validates rows, duplicates, file types and role access without writing', async () => {
  const file = await workbook([
    ['A', 'Dessert', 'Sweet', '', -5, 'VEG', 'Y', 'http://insecure', -1, 0],
    ['a', 'dessert', 'Sweet', '', 1.234, 'UNKNOWN', 'YES', '', 2, 2],
  ]);
  const { body } = await previewFile(file).expect(201);
  expect(body.token).toBeNull();
  expect(body.rows.map((r: { status: string }) => r.status)).toEqual([
    'invalid',
    'invalid',
  ]);
  for (const error of [
    'Duplicate item code',
    'Duplicate dish',
    'Price',
    'Dietary',
    'Available',
    'Image URL',
    'Preparation',
  ])
    expect(body.rows[0].errors.join(' ')).toContain(error);
  expect(body.rows[1].line).toBe(3);
  await previewFile(file, manager).expect(403);
  await as(waiter).get('menu/excel/template').expect(403);
  await previewFile(Buffer.from('invalid')).expect(400);
  await as(owner)
    .post('menu/excel/preview')
    .attach('file', file, 'menu.xlsm')
    .expect(400);
  await previewFile(Buffer.alloc(2100000)).expect(413);
});
test('Excel confirmation is tenant bound, atomic, replay safe and round trips by stable code', async () => {
  const file = await workbook(samples);
  const { body } = await previewFile(file).expect(201);
  expect(body.missing).toContain('Breakfast');
  const { token } = body;
  const where = { restaurantId: a, itemCode: 'BRK-01' };
  await approve(file, token, foreign).expect(403);
  await approve(await workbook([samples[0]]), token).expect(403);
  await approve(file, token, owner, false).expect(400);
  expect(await db.menuItem.count({ where })).toBe(0);
  const transaction = db.$transaction.bind(db);
  const failCommit = jest
    .spyOn(db, '$transaction')
    .mockImplementationOnce((work) =>
      transaction(async (tx: Prisma.TransactionClient) => {
        await work(tx);
        throw new Error('Simulate commit failure');
      }),
    );
  try {
    await approve(file, token).expect(500);
  } finally {
    failCommit.mockRestore();
  }
  expect(await db.menuItem.count({ where })).toBe(0);
  expect(
    await db.menuCategory.count({
      where: { restaurantId: a, name: 'Breakfast' },
    }),
  ).toBe(0);
  const results = await Promise.all([
    approve(file, token),
    approve(file, token),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  await approve(file, token).expect(409);
  const original = await db.menuItem.findFirstOrThrow({ where });
  const extras = [{ name: 'Onion', price: '10.00' }];
  await db.menuItem.updateMany({ where, data: { extras } });
  const changed = await workbook([
    ['BRK-01', 'Breakfast', 'Dosa', '=1+1', 100, 'VEGETARIAN', 'NO', '', 9, 3],
  ]);
  const update = await previewFile(changed).expect(201);
  expect(update.body.rows[0].status).toBe('update');
  await approve(changed, update.body.token).expect(201);
  const dish = await db.menuItem.findFirstOrThrow({ where });
  expect(dish).toMatchObject({
    id: original.id,
    extras,
    name: 'Dosa',
    displayOrder: 3,
    preparationMinutes: 9,
    available: false,
  });
  expect(dish.price.toFixed(2)).toBe('100.00');
  expect(
    await db.auditLog.count({
      where: {
        restaurantId: a,
        resourceId: dish.id,
        action: 'MENU_ITEM_UPDATED',
      },
    }),
  ).toBe(1);
  const selection = { categoryIds: [dish.categoryId] };
  await as(foreign).post('menu/excel/export').send(selection).expect(400);
  const result = await as(owner)
    .post('menu/excel/export')
    .send(selection)
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    })
    .expect(201);
  const exported = await readWorkbook(result.body);
  expect(exported).toHaveLength(1);
  expect(exported[0].values[3]).toBe('=1+1');
  const repeat = await previewFile(result.body).expect(201);
  expect(repeat.body.rows[0].status).toBe('unchanged');
  expect(repeat.body.token).toBeNull();
});

test('500-row file rejects stale previews and preserves another restaurant with the same code', async () => {
  const rows = Array.from({ length: 500 }, (_, i) => [
    i === 0 ? 'BRK-01' : 'TEA-' + i,
    'Pilot teas',
    'Tea ' + i,
    '',
    25.5,
    'VEGETARIAN',
    'YES',
    '',
    3,
    i,
  ]);
  const file = await workbook(rows);
  const stale = await previewFile(file, foreign).expect(201);
  expect(stale.body.rows).toHaveLength(500);
  expect(stale.body.rows[0].status).toBe('new');
  await category(foreign);
  await approve(file, stale.body.token, foreign).expect(409);
  const current = await previewFile(file, foreign).expect(201);
  const created = await approve(file, current.body.token, foreign).expect(201);
  expect(created.body).toMatchObject({
    created: 500,
    categories: 1,
    updated: 0,
  });
  expect(
    await db.menuItem.count({
      where: { restaurantId: b, category: { name: 'Pilot teas' } },
    }),
  ).toBe(500);
  expect(
    await db.menuItem.count({
      where: { restaurantId: a, category: { name: 'Pilot teas' } },
    }),
  ).toBe(0);
  const exportAll = await as(foreign)
    .post('menu/excel/export')
    .send({ categoryIds: [] })
    .buffer(true)
    .parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    })
    .expect(201);
  const preview = await previewFile(exportAll.body, foreign).expect(201);
  expect(preview.body.rows).toHaveLength(500);
  expect(
    preview.body.rows.every(
      (r: { status: string }) => r.status === 'unchanged',
    ),
  ).toBe(true);
}, 30000);

test('owner AI scan uses signed workbook approval and generated photos stay tenant scoped until published', async () => {
  const oldImages = process.env.ENABLE_DISH_IMAGE_GENERATION;
  const old = process.env.OPENROUTER_API_KEY;
  const fetchMock = jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(new Error('unexpected provider request'));
  const png = await sharp({
    create: { width: 32, height: 32, channels: 3, background: 'orange' },
  })
    .png()
    .toBuffer();
  const scan = () =>
    as(owner).post('menu/ai/scan').attach('photos', png, 'menu.png');
  const input = { name: 'Scan special', description: 'Rice and lentils' };
  const row = {
    ...input,
    price: '122.50',
    category: 'Scanned plates',
    dietary: 'UNKNOWN',
  };
  const response = (message: object) =>
    new Response(
      JSON.stringify({ choices: [{ finish_reason: 'stop', message }] }),
    );
  try {
    delete process.env.OPENROUTER_API_KEY;
    await scan().expect(503);
    process.env.OPENROUTER_API_KEY = 'test-only';
    delete process.env.ENABLE_DISH_IMAGE_GENERATION;
    await as(owner).post('menu/ai/image').send(input).expect(503);
    process.env.ENABLE_DISH_IMAGE_GENERATION = '1';
    await as(manager)
      .post('menu/ai/scan')
      .attach('photos', png, 'menu.png')
      .expect(403);
    await as(waiter).post('menu/ai/image').send(input).expect(403);
    await as(owner)
      .post('menu/ai/scan')
      .attach('photos', Buffer.from('bad'), 'menu.png')
      .expect(400);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValueOnce(
      response({
        content: JSON.stringify({
          pages: [{ sourcePage: 1, complete: true, dishes: [row, row] }],
        }),
      }),
    );
    const { body } = await scan().expect(201);
    expect(body.dishes).toEqual([
      { ...row, sourcePage: 1 },
      { ...row, sourcePage: 1 },
    ]);
    expect(
      JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).max_tokens,
    ).toBe(8192);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).model).toBe(
      'openai/gpt-4.1-mini',
    );
    const { body: file } = await as(owner)
      .post('menu/ai/workbook')
      .field(
        'rows',
        JSON.stringify({
          dishes: [
            {
              ...row,
              sizes: [
                { name: 'Half', price: '122.50' },
                { name: 'Full', price: '200' },
              ],
            },
          ],
        }),
      )
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      })
      .expect(201);
    const { body: preview } = await previewFile(file).expect(201);
    expect(preview.rows[0].status).toBe('new');
    expect(
      await db.menuItem.count({ where: { restaurantId: a, name: row.name } }),
    ).toBe(0);
    await approve(file, preview.token, foreign).expect(403);
    await approve(file, preview.token).expect(201);
    await approve(file, preview.token).expect(409);
    const dish = await db.menuItem.findFirstOrThrow({
      where: { restaurantId: a, name: row.name },
    });
    fetchMock.mockResolvedValueOnce(
      response({
        images: [
          {
            image_url: {
              url: 'data:image/png;base64,' + png.toString('base64'),
            },
          },
        ],
      }),
    );
    const { body: photo } = await as(owner)
      .post('menu/ai/image')
      .send(input)
      .expect(201);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).model).toBe(
      'openai/gpt-5.4-image-2',
    );
    expect(dish.sizes).toEqual([
      { name: 'Half', price: '0.00' },
      { name: 'Full', price: '77.50' },
    ]);
    expect(photo.preview).toMatch(/^data:image\/webp/);
    await api().get(photo.imageUrl).expect(404);
    await as(foreign)
      .post('menu/items')
      .send({
        ...input,
        price: '25',
        imageUrl: photo.imageUrl,
        categoryId: await category(foreign),
      })
      .expect(400);
    await as(owner)
      .patch('menu/items/' + dish.id)
      .send({ imageUrl: photo.imageUrl })
      .expect(200);
    await api()
      .get(photo.imageUrl)
      .expect('Content-Type', /image\/webp/)
      .expect(200);
    fetchMock.mockResolvedValueOnce(response({ content: 'not JSON' }));
    await scan().expect(502);
    fetchMock.mockResolvedValueOnce(
      new Response('private detail', { status: 404 }),
    );
    const denied = await scan().expect(424);
    expect(denied.body.message).toContain('allowed models');
    expect(denied.body.message).not.toContain('private detail');
    await as(owner)
      .post('menu/ai/workbook')
      .field('rows', JSON.stringify({ dishes: [{ ...row, price: '' }] }))
      .expect(400);
    fetchMock.mockResolvedValueOnce(
      response({
        content: JSON.stringify({
          pages: [{ sourcePage: 2, complete: true, dishes: [row] }],
        }),
      }),
    );
    const partial = await scan()
      .attach('photos', png, 'second.png')
      .expect(201);
    expect(partial.body.incompletePages).toEqual([1]);
    expect(partial.body.dishes[0].sourcePage).toBe(2);
    fetchMock.mockResolvedValueOnce(
      response({ content: JSON.stringify({ dishes: [row] }) }),
    );
    await scan().expect(502);
    for (const key of ['AI_GLOBAL_DAILY_CENTS', 'AI_RESTAURANT_DAILY_CENTS']) {
      const prior = process.env[key];
      process.env[key] = '0';
      try {
        await scan().expect(429);
      } finally {
        if (prior === undefined) delete process.env[key];
        else process.env[key] = prior;
      }
    }
    const oldDate = new Date(Date.now() - 9 * 86400000);
    await db.dishPhoto.updateMany({
      where: { restaurantId: a },
      data: { createdAt: oldDate },
    });
    const orphan = await db.dishPhoto.create({
      data: { restaurantId: a, bytes: new Uint8Array(png), createdAt: oldDate },
    });
    await as(manager).post('menu/photos/cleanup').expect(403);
    await as(foreign).post('menu/photos/cleanup').expect(201);
    expect(await db.dishPhoto.count({ where: { id: orphan.id } })).toBe(1);
    await as(owner).post('menu/photos/cleanup').expect(201, { removed: 1 });
    await api().get(photo.imageUrl).expect(200);
  } finally {
    fetchMock.mockRestore();
    if (oldImages === undefined)
      delete process.env.ENABLE_DISH_IMAGE_GENERATION;
    else process.env.ENABLE_DISH_IMAGE_GENERATION = oldImages;
    if (old === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = old;
  }
});
