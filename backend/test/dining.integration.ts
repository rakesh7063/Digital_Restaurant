import { activeVisit } from './active-visit';
import { INestApplication } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app';
import { Database } from '../src/database/database.module';
import { validate } from '../src/config/env';
import { fixture } from './fixture';

jest.setTimeout(30000);
let app: INestApplication;
let db: Database;
const api = () => request(app.getHttpServer());
const a = randomUUID(),
  b = randomUUID();
const code = () => randomBytes(32).toString('base64url');
const qr = code(),
  foreign = code();
const browse = (code: string) =>
  api().post('/api/v1/dining/menu').send({ code });
const path = '/api/v1/dining/cart';
const cart = (token: string) => api().get(path).auth(token, { type: 'bearer' });
const put = (token: string, id: string, quantity: unknown) =>
  api()
    .put(path + '/items/' + id)
    .auth(token, { type: 'bearer' })
    .send({ quantity });
async function session(restaurantId = a) {
  const qrCode = code();
  await db.restaurantTable.create({
    data: { restaurantId, qrCode, name: randomUUID(), capacity: 4 },
  });
  const body = await activeVisit(app, qrCode);
  return body as { token: string; sessionId: string };
}
async function dish(price: string, restaurantId = a, available = true) {
  return db.menuItem.create({
    data: {
      restaurantId,
      price,
      available,
      name: randomUUID(),
      categoryId: restaurantId,
    },
  });
}
beforeAll(async () => {
  app = await createApp(
    validate({ ...fixture, DATABASE_URL: process.env.DATABASE_URL }),
  );
  await app.init();
  db = app.get(Database);
  for (const [id, qrCode, name] of [
    [a, qr, 'Birch'],
    [b, foreign, 'Clover'],
  ]) {
    await db.restaurant.create({
      data: {
        id,
        name,
        tables: { create: { name: 'Window', capacity: 4, qrCode } },
        categories: {
          create: {
            id,
            name: 'Drinks',
            items: {
              create: {
                name: name + ' tea',
                description: 'Hot',
                price: '25.10',
              },
            },
          },
        },
      },
    });
  }
});
afterAll(async () => {
  const where = { restaurantId: { in: [a, b] } };
  if (db)
    await db.$transaction([
      db.pendingOrderRequest.deleteMany({ where }),
      db.tableSession.deleteMany({ where }),
      db.restaurantTable.deleteMany({ where }),
      db.menuItem.deleteMany({ where }),
      db.menuCategory.deleteMany({ where }),
      db.restaurant.deleteMany({ where: { id: { in: [a, b] } } }),
    ]);
  await app?.close();
});
test('a QR permits public browsing without claiming a session or exposing tenant details', async () => {
  const first = await browse(qr).expect(200);
  expect(first.body.restaurantName).toBe('Birch');
  expect(first.body.categories[0].items).toContainEqual(
    expect.objectContaining({ name: 'Birch tea', price: '25.10' }),
  );
  expect(first.text).not.toContain('Clover');
  expect(first.text).not.toContain('restaurantId');
  expect(first.text).not.toContain(qr);
  expect((await browse(foreign)).text).not.toContain('Birch');
  expect(
    await db.tableSession.count({ where: { table: { qrCode: qr } } }),
  ).toBe(0);
  await browse(code()).expect(404);
  await api()
    .post('/api/v1/dining/menu')
    .send({ code: qr, restaurantId: b })
    .expect(400);
  await db.restaurantTable.update({
    where: { qrCode: qr },
    data: { enabled: false },
  });
  await browse(qr).expect(404);
});
test('quantity replacement, exact totals, reload, line deletion and clearing', async () => {
  const { token } = await session();
  const one = await dish('0.10'),
    two = await dish('0.20');
  await put(token, one.id, 3).expect(200);
  await put(token, one.id, 3).expect(200);
  const result = await put(token, two.id, 1).expect(200);
  expect(result.body).toMatchObject({ count: 4, subtotal: '0.50' });
  expect(result.body.items).toHaveLength(2);
  expect((await cart(token)).body).toEqual(result.body);
  const reduced = await put(token, one.id, 1).expect(200);
  expect(reduced.body.subtotal).toBe('0.30');
  const removed = await api()
    .delete(path + '/items/' + two.id)
    .auth(token, { type: 'bearer' })
    .expect(200);
  expect(removed.body.subtotal).toBe('0.10');
  await api()
    .delete(path)
    .auth(token, { type: 'bearer' })
    .expect(200, { items: [], count: 0, subtotal: '0.00' });
});
test('reprice, exclude sold-out items and remove deleted dishes', async () => {
  const { token } = await session();
  const item = await dish('15.51');
  await put(token, item.id, 2).expect(200);
  await db.menuItem.update({
    where: { id: item.id },
    data: { price: '22.10' },
  });
  expect((await cart(token)).body.subtotal).toBe('44.20');
  await db.menuItem.update({
    where: { id: item.id },
    data: { available: false },
  });
  await put(token, item.id, 3).expect(409);
  const revised = await cart(token).expect(200);
  expect(revised.body.items[0]).toMatchObject({
    available: false,
    lineTotal: '0.00',
  });
  expect(revised.body.subtotal).toBe('0.00');
  await db.menuItem.delete({ where: { id: item.id } });
  expect((await cart(token)).body.items).toEqual([]);
});
test('carts are isolated by both session and restaurant including database relationships', async () => {
  const first = await session(),
    second = await session(),
    outside = await session(b);
  const item = await dish('100.00');
  await put(first.token, item.id, 1).expect(200);
  await put(outside.token, item.id, 1).expect(404);
  for (const token of [second.token, outside.token]) {
    expect((await cart(token)).body.items).toEqual([]);
    await api()
      .delete(path + '/items/' + item.id)
      .auth(token, { type: 'bearer' })
      .expect(200);
  }
  expect((await cart(first.token)).body.items).toHaveLength(1);
  for (const restaurantId of [a, b]) {
    await expect(
      db.cartItem.create({
        data: {
          restaurantId,
          menuItemId: item.id,
          sessionId: outside.sessionId,
          quantity: 1,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2003' });
  }
});
test('only a live session may read or write its own cart', async () => {
  await api().get(path).expect(401);
  await cart(foreign).expect(401);
  const item = await dish('4.00');
  for (const change of [{ closedAt: new Date() }, { expiresAt: new Date(0) }]) {
    const { sessionId, token } = await session();
    await db.tableSession.update({ where: { id: sessionId }, data: change });
    await cart(token).expect(401);
    await put(token, item.id, 2).expect(401);
  }
});
test('reject injected prices, tenant overrides and invalid quantities', async () => {
  const { token } = await session();
  const item = await dish('9999999999.99');
  for (const q of [0, 100, 1.5, '2', null])
    await put(token, item.id, q).expect(400);
  await api()
    .put(path + '/items/' + item.id)
    .auth(token, { type: 'bearer' })
    .send({ quantity: 1, price: '0', restaurantId: b })
    .expect(400);
  expect((await put(token, item.id, 99).expect(200)).body.subtotal).toBe(
    '989999999999.01',
  );
});
test('simultaneous cart edits preserve distinct lines', async () => {
  const { token } = await session();
  const first = await dish('1'),
    second = await dish('2');
  await Promise.all([
    put(token, first.id, 1).expect(200),
    put(token, second.id, 2).expect(200),
  ]);
  expect((await cart(token)).body).toMatchObject({
    count: 3,
    subtotal: '5.00',
  });
});
