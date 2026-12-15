import { INestApplication } from '@nestjs/common';
import { randomUUID, randomBytes } from 'node:crypto';
import { hash } from 'argon2';
import { RoleName } from '@prisma/client';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app';
import { Database } from '../src/database/database.module';
import { validate } from '../src/config/env';
import { fixture } from './fixture';
jest.setTimeout(30000);
let app: INestApplication, db: Database;
const a = randomUUID(),
  b = randomUUID(),
  password = randomUUID();
let owner: string,
  foreign: string,
  waiter: string,
  kitchen: string,
  cashier: string,
  admin: string;
const tenants = [a, b];
const api = () => request(app.getHttpServer());
function as(token: string) {
  const call = (method: 'get' | 'post' | 'put', path: string) =>
    api()
      [method]('/api/v1/' + path)
      .auth(token, { type: 'bearer' });
  return {
    get: (path: string) => call('get', path),
    post: (path: string, body: object = {}) => call('post', path).send(body),
    put: (path: string, body: object) => call('put', path).send(body),
  };
}
async function setup(t = a) {
  const qrCode = randomBytes(32).toString('base64url');
  const table = await db.restaurantTable.create({
    data: { name: randomUUID(), capacity: 4, restaurantId: t, qrCode },
  });
  const { body: s } = await api()
    .post('/api/v1/dining/sessions')
    .send({ code: qrCode })
    .expect(201);
  const item = await db.menuItem.create({
    data: {
      name: randomUUID(),
      restaurantId: t,
      categoryId: t,
      price: '13.15',
    },
  });
  const guest = as(s.token);
  const cart = await guest
    .put('dining/cart/items/' + item.id, { quantity: 3 })
    .expect(200);
  return {
    guest,
    table,
    item,
    sessionId: s.sessionId as string,
    token: s.token as string,
    order: { requestId: randomUUID(), quote: cart.body.quote },
  };
}
beforeAll(async () => {
  app = await createApp(
    validate({ ...fixture, DATABASE_URL: process.env.DATABASE_URL }),
  );
  await app.listen(0, '127.0.0.1');
  db = app.get(Database);
  const passwordHash = await hash(password);
  for (const id of tenants)
    await db.restaurant.create({
      data: { id, name: 'Test', categories: { create: { id, name: 'Food' } } },
    });
  async function user(restaurantId: string, name: RoleName) {
    const email = randomUUID() + '@example.com';
    await db.user.create({
      data: {
        restaurantId,
        email,
        passwordHash,
        roles: { create: { role: { connect: { name } } } },
      },
    });
    return (
      await api()
        .post('/api/v1/auth/login')
        .send({ email, password })
        .expect(200)
    ).body.accessToken as string;
  }
  owner = await user(a, 'RESTAURANT_OWNER');
  foreign = await user(b, 'RESTAURANT_OWNER');
  waiter = await user(a, 'WAITER');
  kitchen = await user(a, 'KITCHEN_STAFF');
  cashier = await user(a, 'CASHIER');
  admin = await user(b, 'SUPER_ADMIN');
});
afterAll(async () => {
  const where = { restaurantId: { in: tenants } };
  if (db)
    await db.$transaction([
      db.auditLog.deleteMany({ where }),
      db.notification.deleteMany({ where }),
      db.serviceRequest.deleteMany({ where }),
      db.payment.deleteMany({ where }),
      db.bill.deleteMany({ where }),
      db.kitchenTicket.deleteMany({ where }),
      db.order.deleteMany({ where }),
      db.tableSession.deleteMany({ where }),
      db.restaurantTable.deleteMany({ where }),
      db.menuItem.deleteMany({ where }),
      db.menuCategory.deleteMany({ where }),
      db.user.deleteMany({ where }),
      db.restaurantSettings.deleteMany({ where }),
      db.restaurant.deleteMany({ where: { id: { in: tenants } } }),
    ]);
  await app?.close();
});
test('stale and unavailable carts roll back without deleting lines', async () => {
  const { guest, item, order } = await setup();
  await db.menuItem.update({
    where: { id: item.id },
    data: { price: '20.00' },
  });
  await guest.post('dining/orders', order).expect(409);
  const updated = await guest.get('dining/cart').expect(200);
  expect(updated.body.subtotal).toBe('60.00');
  await db.menuItem.update({
    where: { id: item.id },
    data: { available: false },
  });
  await guest
    .post('dining/orders', { ...order, quote: updated.body.quote })
    .expect(409);
  expect((await guest.get('dining/orders')).body).toEqual([]);
  await guest.post('dining/orders', { ...order, total: '0.01' }).expect(400);
});
test('concurrent retries, isolated kitchen workflow, frozen prices and single settlement', async () => {
  const { guest, sessionId, item, order } = await setup();
  const second = await setup();
  const results = await Promise.all([
    guest.post('dining/orders', order).expect(201),
    guest.post('dining/orders', order).expect(201),
  ]);
  const { id, total } = results[0].body;
  expect(results[1].body.id).toBe(id);
  expect(total).toBe('39.45');
  expect((await guest.get('dining/cart')).body.count).toBe(0);
  expect((await guest.get('dining/orders')).body).toHaveLength(1);
  await second.guest.get('dining/orders/' + id).expect(404);
  await as(foreign)
    .get('orders/' + id)
    .expect(404);
  await as(owner)
    .post('tables/sessions/' + sessionId + '/close')
    .expect(409);
  await as(cashier).post('bills', { sessionId }).expect(409);
  await as(kitchen)
    .post('orders/' + id + '/confirm')
    .expect(403);
  await as(foreign)
    .post('orders/' + id + '/confirm')
    .expect(404);
  const ticket = (
    await as(waiter)
      .post('orders/' + id + '/confirm')
      .expect(201)
  ).body;
  await as(waiter)
    .post('orders/' + id + '/confirm')
    .expect(409);
  await as(waiter)
    .post('orders/' + id + '/serve')
    .expect(409);
  const url = 'kitchen/tickets/' + ticket.id;
  await as(foreign)
    .post(url + '/start')
    .expect(404);
  await as(kitchen)
    .post(url + '/ready')
    .expect(409);
  await as(kitchen)
    .post(url + '/start')
    .expect(201);
  await as(kitchen)
    .post(url + '/ready')
    .expect(201);
  await as(waiter)
    .post('orders/' + id + '/serve')
    .expect(201);
  await db.menuItem.update({
    where: { id: item.id },
    data: { price: '200.00' },
  });
  await as(foreign).post('bills', { sessionId }).expect(404);
  const bill = (await as(cashier).post('bills', { sessionId }).expect(201))
    .body;
  expect(bill.total).toBe('39.45');
  expect(bill.items[0].unitPrice).toBe('13.15');
  await guest.put('dining/cart/items/' + item.id, { quantity: 1 }).expect(409);
  await as(foreign)
    .get('bills/' + bill.id)
    .expect(404);
  const payment = { billId: bill.id, method: 'UPI', amount: '39.45' };
  await as(waiter).post('payments', payment).expect(403);
  await as(cashier)
    .post('payments', { ...payment, amount: '0.01' })
    .expect(409);
  const paid = await Promise.all([
    as(cashier).post('payments', payment),
    as(cashier).post('payments', payment),
  ]);
  expect(paid.map((p) => p.status).sort()).toEqual([201, 409]);
  expect((await guest.get('dining/bills')).body[0].status).toBe('PAID');
  const today = new Date().toISOString().slice(0, 10);
  const report = 'reports/sales?from=' + today + '&to=' + today;
  expect((await as(owner).get(report).expect(200)).body.revenue).toBe('39.45');
  expect((await as(foreign).get(report).expect(200)).body.revenue).toBe('0.00');
  await as(waiter).get(report).expect(403);
  await as(waiter)
    .post('tables/sessions/' + sessionId + '/close')
    .expect(204);
  await guest.get('dining/orders').expect(401);
});
test('rejection releases session and service requests remain scoped', async () => {
  const { guest, sessionId, order } = await setup();
  const id = (await guest.post('dining/orders', order).expect(201)).body.id;
  await as(waiter)
    .post('orders/' + id + '/reject')
    .expect(201);
  const help = await guest
    .post('dining/requests', { kind: 'WATER' })
    .expect(201);
  await guest.post('dining/requests', { kind: 'WATER' }).expect(409);
  await as(foreign)
    .post('requests/' + help.body.id + '/resolve')
    .expect(404);
  await as(waiter)
    .post('requests/' + help.body.id + '/resolve')
    .expect(201);
  expect((await guest.get('dining/requests')).body).toEqual([]);
  await as(waiter)
    .post('tables/sessions/' + sessionId + '/close')
    .expect(204);
});
test('socket authorization, server-assigned rooms and committed notifications', async () => {
  const { guest, token } = await setup();
  const base = (await app.getUrl()) + '/updates';
  const sockets: Socket[] = [];
  function connect(auth: object) {
    const client = io(base, {
      auth,
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    sockets.push(client);
    return client;
  }
  const wait = (socket: Socket, event: string) =>
    new Promise((resolve) => socket.once(event, resolve));
  try {
    await wait(connect({}), 'connect_error');
    const staff = connect({ staffToken: owner }),
      diner = connect({ diningToken: token }),
      outsider = connect({ staffToken: foreign, restaurantId: a });
    await Promise.all([staff, diner, outsider].map((s) => wait(s, 'connect')));
    let leak = false;
    outsider.on('changed', () => {
      leak = true;
    });
    outsider.emit('join', 'staff:' + a);
    const events = Promise.all([staff, diner].map((s) => wait(s, 'changed')));
    await guest.post('dining/requests', { kind: 'WAITER' }).expect(201);
    await events;
    expect(leak).toBe(false);
  } finally {
    sockets.forEach((s) => s.disconnect());
  }
});
test('only platform administrator can provision a tenant', async () => {
  await as(owner).get('admin/restaurants').expect(403);
  const row = await as(admin)
    .post('admin/restaurants', {
      name: 'Demo',
      email: randomUUID() + '@example.com',
      password,
    })
    .expect(201);
  tenants.push(row.body.id);
  expect(row.body).toEqual({ name: 'Demo', id: expect.any(String) });
});

test('expired guest access cannot release an unsettled table or abandon a check', async () => {
  const { guest, order, sessionId, table } = await setup();
  const placed = await guest.post('dining/orders', order).expect(201);
  await db.tableSession.update({
    where: { id: sessionId },
    data: { expiresAt: new Date(0) },
  });
  await guest.get('dining/orders').expect(401);
  const start = () =>
    api().post('/api/v1/dining/sessions').send({ code: table.qrCode });
  await start().expect(409);
  await as(owner)
    .post('tables/' + table.id + '/qr/rotate')
    .expect(409);
  await as(waiter)
    .post('orders/' + placed.body.id + '/reject')
    .expect(201);
  await start().expect(201);
});
test('one bill covers multiple served rounds and records one audit entry on retry', async () => {
  const { guest, order, item, sessionId } = await setup();
  async function serve(body: object) {
    const placed = await guest.post('dining/orders', body).expect(201);
    const path = 'orders/' + placed.body.id;
    const ticket = await as(owner)
      .post(path + '/confirm')
      .expect(201);
    const cook = 'kitchen/tickets/' + ticket.body.id;
    await as(owner)
      .post(cook + '/start')
      .expect(201);
    await as(owner)
      .post(cook + '/ready')
      .expect(201);
    await as(owner)
      .post(path + '/serve')
      .expect(201);
  }
  await serve(order);
  const next = (
    await guest.put('dining/cart/items/' + item.id, { quantity: 1 }).expect(200)
  ).body;
  await guest
    .post('dining/orders', { requestId: order.requestId, quote: next.quote })
    .expect(409);
  await serve({ requestId: randomUUID(), quote: next.quote });
  const [first, second] = await Promise.all(
    [1, 2].map(() => as(owner).post('bills', { sessionId }).expect(201)),
  );
  expect(first.body.id).toBe(second.body.id);
  expect(first.body.items).toHaveLength(2);
  expect(first.body.total).toBe('52.60');
  expect(
    await db.auditLog.count({
      where: {
        restaurantId: a,
        action: 'BILL_ISSUED',
        resourceId: first.body.id,
      },
    }),
  ).toBe(1);
});
