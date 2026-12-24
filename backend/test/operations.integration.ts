import { activeVisit } from './active-visit';
import { inbox } from './inbox';
let mail: Awaited<ReturnType<typeof inbox>>;
import { INestApplication } from '@nestjs/common';
import { randomUUID, randomBytes } from 'node:crypto';
import { hash, verify } from 'argon2';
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
  const s = await activeVisit(app, qrCode);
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
    feedbackToken: s.feedbackToken as string,
    order: { requestId: randomUUID(), quote: cart.body.quote },
  };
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
  await mail?.close();
  const where = { restaurantId: { in: tenants } };
  if (db)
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
      db.restaurant.deleteMany({ where: { id: { in: tenants } } }),
    ]);
  await app?.close();
});
test('distinct pizza combinations, canonical extras, repricing and frozen kitchen and bill lines', async () => {
  const { guest, token, sessionId } = await setup();
  await api()
    .delete('/api/v1/dining/cart')
    .auth(token, { type: 'bearer' })
    .expect(200);
  const sizes = [
    { name: 'Small', price: '0' },
    { name: 'Large', price: '50' },
  ];
  const extras = [
    { name: 'Cheese', price: '15.50' },
    { name: 'Onion', price: '5' },
  ];
  const input = { name: 'Pizza', price: '100', categoryId: a, sizes, extras };
  for (const bad of [
    { sizes: [sizes[1]] },
    { extras: [extras[0], extras[0]] },
    { extras: [{ name: 'X', price: '-1' }] },
  ])
    await as(owner)
      .post('menu/items', { ...input, ...bad })
      .expect(400);
  const { body: dish } = await as(owner).post('menu/items', input).expect(201);
  const path = 'dining/cart/items/' + dish.id;
  await guest.put(path, { quantity: 1, size: 'XL' }).expect(409);
  await guest.put(path, { quantity: 1, extras: ['Missing'] }).expect(409);
  await guest
    .put(path, { quantity: 1, extras: ['Cheese', 'Cheese'] })
    .expect(400);
  await guest.put(path, { quantity: 1, size: 'Small' }).expect(200);
  await guest
    .put(path, { quantity: 1, size: 'Large', extras: ['Onion', 'Cheese'] })
    .expect(200);
  const { body: cart } = await guest
    .put(path, { quantity: 2, size: 'Large', extras: ['Cheese', 'Onion'] })
    .expect(200);
  expect(cart.items).toHaveLength(2);
  expect(cart.subtotal).toBe('441.00');
  const patch = (price: string) =>
    api()
      .patch('/api/v1/menu/items/' + dish.id)
      .auth(owner, { type: 'bearer' })
      .send({ extras: [{ name: 'Cheese', price }, extras[1]] })
      .expect(200);
  await patch('16.00');
  const requestId = randomUUID();
  await guest
    .post('dining/orders', { requestId, quote: cart.quote })
    .expect(409);
  const updated = await guest.get('dining/cart');
  const { body: order } = await guest
    .post('dining/orders', { requestId, quote: updated.body.quote })
    .expect(201);
  expect(order.total).toBe('442.00');
  await patch('50');
  const ticket = (
    await as(waiter)
      .post('orders/' + order.id + '/confirm')
      .expect(201)
  ).body;
  const board = await as(kitchen).get('kitchen/tickets');
  expect(board.text).toContain('Pizza / Large / + Cheese / + Onion');
  for (const step of ['start', 'ready'])
    await as(kitchen)
      .post('kitchen/tickets/' + ticket.id + '/' + step)
      .expect(201);
  await as(waiter)
    .post('orders/' + order.id + '/serve')
    .expect(201);
  const { body: bill } = await as(cashier)
    .post('bills', { sessionId })
    .expect(201);
  expect(bill.items).toHaveLength(2);
  expect(bill.total).toBe('442.00');
  expect(bill.items).toContainEqual(
    expect.objectContaining({
      name: 'Pizza / Large / + Cheese / + Onion',
      unitPrice: '171.00',
    }),
  );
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
  const { guest, sessionId, item, order, feedbackToken } = await setup();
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
  const board = async (token: string) =>
    (await as(token).get('kitchen/tickets').expect(200)).body.find(
      (row: { id: string }) => row.id === ticket.id,
    );
  expect(await board(kitchen)).toMatchObject({
    status: 'CONFIRMED',
    startedAt: null,
    readyAt: null,
  });
  expect(await board(foreign)).toBeUndefined();
  await as(waiter).get('kitchen/tickets').expect(403);
  await as(kitchen).get('bills').expect(403);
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
  const cooking = await board(kitchen);
  expect(cooking).toMatchObject({
    status: 'PREPARING',
    startedAt: expect.any(String),
    readyAt: null,
  });
  await as(kitchen)
    .post(url + '/start')
    .expect(409);
  await as(kitchen)
    .post(url + '/ready')
    .expect(201);
  const ready = await board(kitchen);
  expect(ready).toMatchObject({
    status: 'READY',
    startedAt: cooking.startedAt,
    readyAt: expect.any(String),
  });
  expect(Date.parse(ready.readyAt)).toBeGreaterThanOrEqual(
    Date.parse(cooking.startedAt),
  );
  await as(waiter)
    .post('orders/' + id + '/serve')
    .expect(201);
  expect(await board(kitchen)).toBeUndefined();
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
  expect(bill).toMatchObject({
    subtotal: '39.45',
    tax: '0.00',
    discount: '0.00',
  });
  await as(cashier)
    .post('tables/sessions/' + sessionId + '/close')
    .expect(409);
  const payment = {
    billId: bill.id,
    method: 'UPI',
    amount: '39.45',
    reference: 'UPI-123',
  };
  await as(cashier)
    .post('payments', { ...payment, reference: 'x'.repeat(65) })
    .expect(400);
  await as(waiter).post('payments', payment).expect(403);
  await as(cashier)
    .post('payments', { ...payment, amount: '0.01' })
    .expect(409);
  const postFeedback = (path: string, data: object = {}) =>
    api()
      .post('/api/v1/feedback/' + path)
      .send({ token: feedbackToken, ...data });
  await postFeedback('rating', { stars: 1 }).expect(404);
  await postFeedback('rating', { stars: 4, token: 'bad' }).expect(401);
  await as(feedbackToken).get('reports/audit').expect(401);
  const paid = await Promise.all([
    as(cashier).post('payments', payment),
    as(cashier).post('payments', payment),
  ]);
  expect(paid.map((p) => p.status).sort()).toEqual([201, 409]);
  await guest.get('dining/bills').expect(401);
  expect(
    (
      await db.tableSession.findFirstOrThrow({
        where: { restaurantId: a, id: sessionId },
      })
    ).closedAt,
  ).toBeInstanceOf(Date);
  const receipt = (await postFeedback('receipt').expect(201)).body.bill;
  expect(receipt).toMatchObject({
    sessionId,
    status: 'PAID',
    total: bill.total,
    items: bill.items,
  });
  const stats = async () =>
    (await as(owner).get('feedback/dashboard').expect(200)).body.dishes.find(
      (d: { id: string }) => d.id === item.id,
    );
  expect(await stats()).toMatchObject({
    sold: 3,
    bestSeller: true,
    rating: null,
    ratingCount: 0,
  });
  const today = new Date().toISOString().slice(0, 10);
  const report = 'reports/sales?from=' + today + '&to=' + today;
  expect((await as(owner).get(report).expect(200)).body.revenue).toBe('39.45');
  expect((await as(foreign).get(report).expect(200)).body.revenue).toBe('0.00');
  const dishes = report.replace('sales', 'dishes');
  const exported = (await as(owner).get(dishes).expect(200)).body;
  expect(exported.orders[0]).toMatchObject({
    createdAt: expect.any(String),
    items: expect.arrayContaining([
      expect.objectContaining({
        unitPrice: expect.any(String),
        lineTotal: expect.any(String),
      }),
    ]),
  });
  expect((await as(foreign).get(dishes).expect(200)).body.orders).toEqual([]);
  await as(waiter).get(dishes).expect(403);
  await as(owner)
    .get(dishes + '&after=invalid')
    .expect(400);
  await as(waiter).get(report).expect(403);
  const local = 'reports/sales?local=1&from=2025-12-02&to=2025-12-02';
  await db.restaurantSettings.upsert({
    where: { restaurantId: a },
    update: { timeZone: 'Asia/Kolkata' },
    create: { restaurantId: a, timeZone: 'Asia/Kolkata' },
  });
  await db.payment.updateMany({
    where: { restaurantId: a, billId: bill.id },
    data: { createdAt: new Date('2025-12-01T19:00:00Z') },
  });
  const paidRange = local.replace('sales?', 'dishes?paid=1&');
  const paidExport = (await as(owner).get(paidRange).expect(200)).body;
  expect(paidExport.orders).toMatchObject([
    {
      items: [
        { quantity: 3, lineTotal: '39.45', paidAt: '2025-12-01T19:00:00.000Z' },
      ],
    },
  ]);
  expect((await as(foreign).get(paidRange).expect(200)).body.orders).toEqual(
    [],
  );
  expect(
    (
      await as(owner)
        .get(paidRange.replaceAll('2025-12-02', '2025-12-01'))
        .expect(200)
    ).body.orders,
  ).toEqual([]);
  expect((await as(owner).get(local).expect(200)).body).toMatchObject({
    daily: [{ day: '2025-12-02', amount: '39.45' }],
    averageBill: '39.45',
    top: [{ quantity: 3, unitPrice: '13.15', priceVaries: false }],
  });
  expect((await as(foreign).get(local).expect(200)).body.daily).toEqual([]);
  await db.restaurantSettings.update({
    where: { restaurantId: a },
    data: { timeZone: 'UTC' },
  });
  expect(await stats()).toMatchObject({ sold: 0, bestSeller: false });
  await postFeedback('receipt').expect(404);
  await db.payment.updateMany({
    where: { restaurantId: a, billId: bill.id },
    data: { createdAt: new Date() },
  });
  const lookup = 'bills/session/' + sessionId;
  expect(
    (await as(cashier).get(lookup).expect(200)).body[0].payment.reference,
  ).toBe('UPI-123');
  await as(foreign).get(lookup).expect(200, []);
  await as(waiter).get(lookup).expect(403);
  expect(receipt.payment.reference).toBeUndefined();
  await as(cashier)
    .post('tables/sessions/' + sessionId + '/close')
    .expect(404);
  const googleReviewUrl = 'https://g.page/r/TestPlace/review';
  const configure = (url: string) =>
    api()
      .patch('/api/v1/feedback/settings')
      .auth(owner, { type: 'bearer' })
      .send({ googleReviewUrl: url, minRatings: 1, verified: true });
  await configure('https://g.page.evil.example/review').expect(400);
  await configure(googleReviewUrl).expect(200);
  expect((await postFeedback('receipt').expect(201)).body).toMatchObject({
    amount: '39.45',
    googleReviewUrl,
    stars: null,
  });
  await postFeedback('dish', { menuItemId: item.id, stars: 4 }).expect(400);
  const socket = io((await app.getUrl()) + '/updates', {
    auth: { staffToken: owner },
    transports: ['websocket'],
    forceNew: true,
  });
  try {
    await new Promise<void>((resolve) => socket.once('connect', resolve));
    const notification = new Promise((resolve) =>
      socket.once('complaint', resolve),
    );
    await postFeedback('rating', { stars: 2, comment: 'x'.repeat(501) }).expect(
      400,
    );
    await postFeedback('rating', {
      stars: 2,
      comment: '  Private note about dinner  ',
    }).expect(201);
    await notification;
  } finally {
    socket.disconnect();
  }
  await postFeedback('rating', { stars: 5 }).expect(409);
  expect((await as(owner).get('feedback/dashboard')).body.cases).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        billId: bill.id,
        comment: 'Private note about dinner',
      }),
    ]),
  );
  expect(
    JSON.stringify((await as(foreign).get('feedback/dashboard')).body),
  ).not.toContain('Private note about dinner');
  expect(JSON.stringify((await postFeedback('receipt')).body)).not.toContain(
    'Private note about dinner',
  );
  expect((await postFeedback('receipt')).body.googleReviewUrl).toBe(
    googleReviewUrl,
  );
  await postFeedback('dish', { menuItemId: randomUUID(), stars: 4 }).expect(
    400,
  );
  await postFeedback('dish', { menuItemId: item.id, stars: 5 }).expect(201);
  await postFeedback('dish', { menuItemId: item.id, stars: 3 }).expect(409);
  expect(await stats()).toMatchObject({
    rating: 5,
    ratingCount: 1,
    topRated: true,
  });
  await as(waiter).get('feedback/dashboard').expect(403);
  const update = (actor: string, status: string) =>
    api()
      .patch('/api/v1/feedback/complaints/' + bill.id)
      .auth(actor, { type: 'bearer' })
      .send({ status });
  await update(foreign, 'ACKNOWLEDGED').expect(409);
  await update(owner, 'RESOLVED').expect(409);
  for (const status of ['ACKNOWLEDGED', 'INVESTIGATING', 'RESOLVED'])
    await update(owner, status).expect(200);
  await guest.get('dining/orders').expect(401);
  await guest
    .post('dining/orders', { ...order, requestId: randomUUID() })
    .expect(401);
  expect((await as(cashier).get(lookup).expect(200)).body[0].status).toBe(
    'PAID',
  );
});
test('cashier cannot release a session with no paid bill', async () => {
  const { sessionId } = await setup();
  const path = 'tables/sessions/' + sessionId + '/close';
  await as(cashier).post(path).expect(404);
  await as(waiter).post(path).expect(204);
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
  const { guest, token, table } = await setup();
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
    const feed = (await as(waiter).get('notifications').expect(200)).body;
    expect(feed[0]).toMatchObject({
      kind: 'REQUEST_WAITER',
      tableName: table.name,
    });
    expect(feed[0]).not.toHaveProperty('session');
    expect(
      (await as(foreign).get('notifications').expect(200)).body,
    ).not.toContainEqual(expect.objectContaining({ id: feed[0].id }));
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
      ownerName: 'Test Owner',
      mobile: '9876543210',
      address: 'Test Road',
      email: randomUUID() + '@example.com',
    })
    .expect(201);
  tenants.push(row.body.id);
  expect(row.body).toEqual({
    name: 'Demo',
    id: expect.any(String),
    invitationSent: true,
  });
});

test('platform provisioning, suspension, trial reporting and reactivation stay isolated', async () => {
  const base = 'admin/restaurants';
  const summary = async () =>
    (
      await as(admin)
        .get(base + '/summary')
        .expect(200)
    ).body;
  await as(admin).get('orders').expect(403);
  await as(admin).get('tables').expect(403);
  await as(admin)
    .get(base + '/' + b)
    .expect(404);
  await as(owner)
    .get(base + '/summary')
    .expect(403);
  const before = await summary();
  const details = {
    ownerName: 'Test Owner',
    mobile: '9876543210',
    address: 'Test Road',
    email: randomUUID() + '@example.com',
    logoUrl: 'https://example.com/logo.png',
    name: 'Local cafe',
    slug: 'cafe-' + randomUUID(),
  };
  await as(admin)
    .post(base, { ...details, password })
    .expect(400);
  await as(admin)
    .post(base, { ...details, logoUrl: 'http://example.com/logo' })
    .expect(400);
  for (const slug of [
    'admin',
    'api',
    'login',
    'Bad Name',
    'bad--name',
    'a'.repeat(64),
    '',
  ]) {
    const invalid = await as(admin)
      .post(base, { ...details, slug })
      .expect(400);
    expect(invalid.body.message).toMatch(/reserved|lowercase/);
  }
  const {
    body: { id },
  } = await as(admin).post(base, details).expect(201);
  tenants.push(id);
  const path = base + '/' + id;
  const get = async () => (await as(admin).get(path).expect(200)).body;
  expect((await get()).owners).toEqual([
    {
      email: details.email,
      active: true,
      fullName: details.ownerName,
      mobile: details.mobile,
    },
  ]);
  await as(admin)
    .post(base, { ...details, email: randomUUID() + '@example.com' })
    .expect(409)
    .expect(/slug is already in use/);
  await as(admin)
    .post(base, { ...details, slug: randomUUID() })
    .expect(409);
  expect((await summary()).total).toBe(before.total + 1);
  const login = () =>
    api().post('/api/v1/auth/login').send({ email: details.email, password });
  expect((await get()).logoUrl).toBe(details.logoUrl);
  const change = (token: string, pw: string = password) =>
    api().post('/api/v1/auth/reset-password').send({ token, password: pw });
  const setupKey = await mail.next(details.email);
  await change(setupKey, 'short').expect(400);
  await change(setupKey).expect(204);
  await change(setupKey, randomUUID()).expect(400);
  const { body: creds } = await login().expect(200);
  await as(creds.accessToken).get(base).expect(403);
  await as(creds.accessToken)
    .get('staff/me')
    .expect(200)
    .expect(({ body }) => expect(body.mobile).toBe(details.mobile));
  const employee = {
    email: randomUUID() + '@example.com',
    role: 'WAITER',
    displayName: 'Test waiter',
    mobile: '9123456789',
  };
  await as(creds.accessToken)
    .post('staff', { ...employee, mobile: '123' })
    .expect(400);
  const created = await as(creds.accessToken)
    .post('staff', employee)
    .expect(201);
  expect(created.body.invitationSent).toBe(true);
  const staffKey = await mail.next(employee.email);
  await change(staffKey).expect(204);
  await change(staffKey).expect(400);
  expect(
    await verify(
      (
        await db.user.findUniqueOrThrow({
          where: { restaurantId_id: { restaurantId: id, id: created.body.id } },
        })
      ).passwordHash,
      password,
    ),
  ).toBe(true);

  await db.menuCategory.create({
    data: { restaurantId: id, id, name: 'Category' },
  });
  const { guest, table } = await setup(id);
  const update = {
    enabled: false,
    plan: 'Starter',
    subscription: 'TRIAL',
    version: 0,
    trialEnd: '2099-01-01',
  };
  const patch = (token: string, data: object) =>
    api()
      .patch('/api/v1/' + path)
      .auth(token, { type: 'bearer' })
      .send(data);
  await patch(owner, update).expect(403);
  await patch(admin, { ...update, trialEnd: '2026-02-30' }).expect(400);
  await patch(admin, update).expect(200);
  await patch(admin, update).expect(409);
  expect((await summary()).trials).toBe(before.trials + 1);
  expect((await summary()).suspended).toBe(before.suspended + 1);
  expect((await get()).audit).toHaveLength(4);
  await as(creds.accessToken).get('restaurant').expect(401);
  await login().expect(401);
  await api()
    .post('/api/v1/auth/refresh')
    .send({ refreshToken: creds.refreshToken })
    .expect(401);
  await guest.get('dining/session').expect(401);
  for (const endpoint of ['preview', 'sessions'])
    await api()
      .post('/api/v1/dining/' + endpoint)
      .send({ code: table.qrCode })
      .expect(404);
  await as(owner).get('restaurant').expect(200);
  await patch(admin, {
    version: 1,
    plan: 'Standard',
    subscription: 'ACTIVE',
    enabled: true,
  }).expect(200);
  await as(creds.accessToken).get('auth/me').expect(401);
  const other = (await login().expect(200)).body;
  const again = (await login().expect(200)).body;
  const forgot = (email: string) =>
    api()
      .post('/api/v1/auth/forgot-password')
      .send({ email })
      .expect(202, { accepted: true });
  await forgot(randomUUID() + '@example.com');
  await forgot(details.email);
  const expired = await mail.next(details.email);
  await db.user.updateMany({
    where: { restaurantId: id, email: details.email },
    data: { resetExpiresAt: new Date(0) },
  });
  await change(expired, randomUUID()).expect(400);
  await forgot(details.email);
  const old = await mail.next(details.email);
  await forgot(details.email);
  const key = await mail.next(details.email);
  await change(old, randomUUID()).expect(400);
  const fresh = randomUUID();
  const responses = await Promise.all([change(key, fresh), change(key, fresh)]);
  expect(responses.map((r) => r.status).sort()).toEqual([204, 400]);
  for (const session of [other, again]) {
    await as(session.accessToken).get('auth/me').expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: session.refreshToken })
      .expect(401);
  }
  await as(admin).get('auth/me').expect(200);
  const account = await db.user.findUniqueOrThrow({
    where: { restaurantId: id, email: details.email },
  });
  expect(account.resetDigest).toBeNull();
  expect(await verify(account.passwordHash, password)).toBe(false);
  expect(await verify(account.passwordHash, fresh)).toBe(true);
  await guest.get('dining/session').expect(200);
  expect((await summary()).subscribed).toBe(before.subscribed + 1);
});
test('expired guest access cannot release an unsettled table or abandon a check', async () => {
  const { guest, order, sessionId, table } = await setup();
  const placed = await guest.post('dining/orders', order).expect(201);
  await db.tableSession.update({
    where: { id: sessionId },
    data: { expiresAt: new Date(0) },
  });
  await guest.get('dining/orders').expect(401);
  const start = () => as(waiter).post('tables/' + table.id + '/sessions');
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
  const rates = (token: string, taxBps: number, discountBps: number) =>
    api()
      .patch('/api/v1/restaurant/billing')
      .auth(token, { type: 'bearer' })
      .send({ taxBps, discountBps });
  await rates(cashier, 500, 1000).expect(403);
  await rates(owner, 10001, 0).expect(400);
  await rates(owner, 500, 1000).expect(200);
  const [first, second] = await Promise.all(
    [1, 2].map(() => as(owner).post('bills', { sessionId }).expect(201)),
  );
  expect(first.body.id).toBe(second.body.id);
  expect(first.body.items).toHaveLength(2);
  await rates(owner, 0, 0).expect(200);
  expect(first.body).toMatchObject({
    subtotal: '52.60',
    discount: '5.26',
    tax: '2.37',
    total: '49.71',
  });
  expect((await as(owner).get('bills/' + first.body.id)).body.total).toBe(
    '49.71',
  );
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

test('staff seats one party per table without exposing a guest credential', async () => {
  const table = await db.restaurantTable.create({
    data: {
      restaurantId: a,
      name: randomUUID(),
      capacity: 4,
      qrCode: randomBytes(32).toString('base64url'),
    },
  });
  const url = 'tables/' + table.id + '/sessions';
  await as(foreign).post(url).expect(404);
  await as(cashier).post(url).expect(403);
  const results = await Promise.all([
    as(owner).post(url),
    as(waiter).post(url),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  const { sessionId, token } = results.find((r) => r.status === 201)!.body;
  expect(token).toBeUndefined();
  await as(waiter)
    .post('tables/sessions/' + sessionId + '/close')
    .expect(204);
});
test('manual order pricing, kitchen notes and replay are scoped and leave the guest cart intact', async () => {
  const { guest, item, sessionId } = await setup();
  const line = { menuItemId: item.id, quantity: 2, expectedPrice: '13.15' };
  const body = {
    sessionId,
    requestId: randomUUID(),
    items: [line],
    notes: 'No onions',
  };
  await as(foreign).post('orders', body).expect(404);
  await as(cashier).post('orders', body).expect(403);
  await as(kitchen).post('orders', body).expect(403);
  await as(waiter)
    .post('orders', { ...body, total: '0.01' })
    .expect(400);
  await as(waiter)
    .post('orders', { ...body, items: [line, line] })
    .expect(400);
  await as(waiter)
    .post('orders', { ...body, items: [{ ...line, expectedPrice: '1.00' }] })
    .expect(409);
  await as(waiter)
    .post('orders', { ...body, items: [[line]] })
    .expect(400);
  const [one, two] = await Promise.all([
    as(waiter).post('orders', body).expect(201),
    as(waiter).post('orders', body).expect(201),
  ]);
  expect(one.body).toMatchObject({
    manual: true,
    total: '26.30',
    notes: body.notes,
    id: two.body.id,
  });
  await as(waiter)
    .post('orders', { ...body, notes: 'Other' })
    .expect(409);
  expect((await guest.get('dining/cart')).body.count).toBe(3);
  await as(waiter)
    .post('orders/' + one.body.id + '/confirm')
    .expect(201);
  expect((await as(kitchen).get('kitchen/tickets')).body).toContainEqual(
    expect.objectContaining({ orderId: one.body.id, notes: body.notes }),
  );
});
test('request acknowledgement and rejection reasons survive refresh', async () => {
  const { guest, order } = await setup();
  const { body: call } = await guest
    .post('dining/requests', { kind: 'WAITER' })
    .expect(201);
  const url = 'requests/' + call.id + '/acknowledge';
  await as(foreign).post(url).expect(404);
  await as(cashier).post(url).expect(403);
  await as(waiter).post(url).expect(201);
  await as(waiter).post(url).expect(409);
  expect(
    (await guest.get('dining/requests')).body[0].acknowledgedAt,
  ).toBeTruthy();
  const { body: row } = await guest.post('dining/orders', order).expect(201);
  const path = 'orders/' + row.id + '/reject';
  await as(waiter).post(path, { reason: ' ' }).expect(400);
  await as(waiter).post(path, { reason: 'Sold out' }).expect(201);
  expect(
    (await guest.get('dining/orders/' + row.id)).body.rejectionReason,
  ).toBe('Sold out');
});

test('guest notes are trimmed, validated and bound to the original order', async () => {
  const { guest, order } = await setup();
  for (const notes of ['   ', 'a'.repeat(301), null, 123])
    await guest.post('dining/orders', { ...order, notes }).expect(400);
  const path = 'dining/orders';
  const original = await guest
    .post(path, { ...order, notes: '  Less spicy  ' })
    .expect(201);
  expect(original.body.notes).toBe('Less spicy');
  const retry = await guest
    .post(path, { ...order, notes: 'Less spicy' })
    .expect(201);
  expect(retry.body.id).toBe(original.body.id);
  await guest.post(path, order).expect(409);
  await guest.post(path, { ...order, notes: 'Extra spicy' }).expect(409);
  expect((await guest.get(path)).body).toHaveLength(1);
  const staffOrder = await as(waiter)
    .get('orders/' + original.body.id)
    .expect(200);
  expect(staffOrder.body.notes).toBe('Less spicy');
});

test('water is priced by owner, locked on request and billed once with repeat orders and edited toppings', async () => {
  const price = (token: string, waterPrice: string) =>
    api()
      .patch('/api/v1/restaurant/billing')
      .auth(token, { type: 'bearer' })
      .send({ waterPrice, taxBps: 0, discountBps: 0 });
  await price(waiter, '12.50').expect(403);
  await price(owner, '-5').expect(400);
  await price(owner, '12.50').expect(200);
  const { guest, order, item, sessionId, table } = await setup();
  const menu = await api()
    .post('/api/v1/dining/menu')
    .send({ code: table.qrCode })
    .expect(200);
  expect(menu.body.waterPrice).toEqual('12.50');
  const first = (await guest.post('dining/orders', order).expect(201)).body;
  await db.menuItem.update({
    where: { restaurantId_id: { restaurantId: a, id: item.id } },
    data: { extras: [{ name: 'Onion', price: '4.00' }] },
  });
  const path = 'dining/cart/items/' + item.id;
  const base = (await guest.put(path, { quantity: 2 }).expect(200)).body;
  const edit = {
    quantity: 2,
    extras: ['Onion'],
    replaceLineId: base.items[0].lineId,
    quote: base.quote,
  };
  const edited = (await guest.put(path, edit).expect(200)).body;
  await guest.put(path, edit).expect(409);
  expect(edited.items).toHaveLength(1);
  const second = (
    await guest
      .post('dining/orders', { requestId: randomUUID(), quote: edited.quote })
      .expect(201)
  ).body;
  for (const row of [second, first]) {
    const ticket = (
      await as(waiter)
        .post('orders/' + row.id + '/confirm')
        .expect(201)
    ).body;
    for (const step of ['start', 'ready'])
      await as(kitchen)
        .post('kitchen/tickets/' + ticket.id + '/' + step)
        .expect(201);
    await as(waiter)
      .post('orders/' + row.id + '/serve')
      .expect(201);
  }
  const water = (expectedPrice: string) =>
    guest.post('dining/requests', { kind: 'WATER', expectedPrice });
  await water('0.00').expect(409);
  const cancelled = (await water('12.50').expect(201)).body;
  await as(waiter)
    .post('requests/' + cancelled.id + '/cancel-water')
    .expect(201);
  const request = (await water('12.50').expect(201)).body;
  await price(owner, '15').expect(200);
  const issue = () => as(cashier).post('bills', { sessionId });
  await issue().expect(409);
  const serve = () => as(waiter).post('requests/' + request.id + '/resolve');
  expect(
    (await Promise.all([serve(), serve()])).map((x) => x.status).sort(),
  ).toEqual([201, 409]);
  const rows = (await guest.get('dining/orders')).body;
  expect(rows).toHaveLength(3);
  expect(rows.every((o: { status: string }) => o.status === 'SERVED')).toBe(
    true,
  );
  const bill = (await issue().expect(201)).body;
  expect(bill.total).toBe('86.25');
  expect(bill.items).toHaveLength(3);
  expect(bill.items).toContainEqual(
    expect.objectContaining({ name: 'Water', lineTotal: '12.50' }),
  );
  expect(bill.items).toContainEqual(
    expect.objectContaining({
      name: item.name + ' / + Onion',
      lineTotal: '34.30',
    }),
  );
  await water('15.00').expect(409);
  await price(owner, '0').expect(200);
});

test('public menu is browse only and disabled with its tenant', async () => {
  const { slug } = await db.restaurant.findUniqueOrThrow({ where: { id: b } });
  const path = '/api/v1/public/menu/' + slug;
  const menu = (await api().get(path).expect(200)).body;
  expect(menu.categories).toBeDefined();
  for (const field of [
    'token',
    'tableId',
    'sessionId',
    'restaurantId',
    'qrCode',
    'orders',
    'payment',
  ])
    expect(menu).not.toHaveProperty(field);
  await api().post(path).send({}).expect(404);
  await api().post('/api/v1/dining/sessions').send({ slug }).expect(400);
  await api().post('/api/v1/dining/orders').send({ slug }).expect(401);
  await api().get('/api/v1/dining/bills').expect(401);
  await db.restaurant.update({ where: { id: b }, data: { enabled: false } });
  try {
    await api().get(path).expect(404);
  } finally {
    await db.restaurant.update({ where: { id: b }, data: { enabled: true } });
  }
});

test.each([
  [1, 'OPEN'],
  [3, 'REVIEW'],
  [4, 'POSITIVE'],
  [5, 'POSITIVE'],
] as const)(
  'settled %i-star review keeps the same Google destination',
  async (stars, status) => {
    const { guest, sessionId, order, feedbackToken } = await setup();
    const googleReviewUrl = 'https://g.page/r/Restaurant/review';
    await db.restaurant.update({ where: { id: a }, data: { googleReviewUrl } });
    const {
      body: { id },
    } = await guest.post('dining/orders', order).expect(201);
    const ticket = (
      await as(waiter)
        .post('orders/' + id + '/confirm')
        .expect(201)
    ).body;
    for (const step of ['start', 'ready'])
      await as(kitchen)
        .post('kitchen/tickets/' + ticket.id + '/' + step)
        .expect(201);
    await as(waiter)
      .post('orders/' + id + '/serve')
      .expect(201);
    const { body: bill } = await as(cashier)
      .post('bills', { sessionId })
      .expect(201);
    await as(cashier)
      .post('payments', { billId: bill.id, amount: bill.total, method: 'CASH' })
      .expect(201);
    const receipt = () =>
      api()
        .post('/api/v1/feedback/receipt')
        .send({ token: feedbackToken })
        .expect(201);
    expect((await receipt()).body.googleReviewUrl).toBe(googleReviewUrl);
    const rate = () =>
      api()
        .post('/api/v1/feedback/rating')
        .send({ token: feedbackToken, stars });
    expect(
      (await Promise.all([rate(), rate()])).map((r) => r.status).sort(),
    ).toEqual([201, 409]);
    expect((await receipt()).body.googleReviewUrl).toBe(googleReviewUrl);
    expect(
      await db.visitRating.findUnique({
        where: { restaurantId_billId: { restaurantId: a, billId: bill.id } },
      }),
    ).toMatchObject({ stars, status });
  },
);

async function verificationSetup() {
  const code = randomBytes(32).toString('base64url');
  const table = await db.restaurantTable.create({
    data: { restaurantId: a, name: randomUUID(), capacity: 4, qrCode: code },
  });
  const item = await db.menuItem.create({
    data: {
      restaurantId: a,
      categoryId: a,
      name: randomUUID(),
      price: '52.25',
    },
  });
  const open = (joining = false, browser: string = randomUUID()) =>
    api().post('/api/v1/dining/drafts').send({ code, browser, joining });
  const pending = async (expected = '104.50') => {
    const { body: d } = await open().expect(201);
    const { body: cart } = await as(d.token)
      .put('dining/drafts/cart/items/' + item.id, { quantity: 2 })
      .expect(200);
    expect(cart.subtotal).toBe(expected);
    const input = {
      quote: cart.quote,
      requestId: randomUUID(),
      notes: 'No chilli',
    };
    const submit = () => as(d.token).post('dining/drafts/submit', input);
    const { body } = await submit().expect(201);
    return { ...d, id: body.id, reference: body.reference, submit };
  };
  const approve = (id: string, actor = waiter) =>
    as(actor).post('first-orders/' + id + '/approve', { present: true });
  const sessions = () =>
    db.tableSession.count({ where: { restaurantId: a, tableId: table.id } });
  return { open, pending, approve, table, item, code, sessions };
}
test('remote requests never claim the table, approval is atomic, scoped and repeat safe', async () => {
  const { open, pending, approve, code, sessions, table } =
    await verificationSetup();
  await api().post('/api/v1/dining/sessions').send({ code }).expect(410);
  for (const endpoint of ['menu', 'preview'])
    await api()
      .post('/api/v1/dining/' + endpoint)
      .send({ code })
      .expect(200);
  const remote = await pending(),
    genuine = await pending();
  await genuine.submit().expect(201);
  expect(await sessions()).toBe(0);
  expect((await as(waiter).get('tables/' + table.id)).body.status).toBe(
    'AVAILABLE',
  );
  const list = (await as(waiter).get('first-orders').expect(200)).body.pending;
  expect(
    list.filter(
      (r: { reference: string }) => r.reference === genuine.reference,
    ),
  ).toHaveLength(1);
  expect(JSON.stringify(list)).not.toContain(genuine.accessKey);
  await as(kitchen).get('first-orders').expect(403);
  await approve(genuine.id, foreign).expect(404);
  await approve(genuine.id, cashier).expect(403);
  await as(waiter)
    .post('first-orders/' + genuine.id + '/approve', { present: false })
    .expect(400);
  for (const token of [
    code,
    genuine.token,
    genuine.reference,
    genuine.accessKey,
  ])
    await as(token).get('dining/orders').expect(401);
  const base = (await app.getUrl()) + '/updates';
  const connect = (requestToken: string) =>
    io(base, {
      auth: { requestToken },
      transports: ['websocket'],
      reconnection: false,
    });
  const mine = connect(genuine.token),
    other = connect(remote.token);
  let leaked = false;
  try {
    await Promise.all(
      [mine, other].map(
        (s) => new Promise((resolve) => s.once('connect', () => resolve(true))),
      ),
    );
    other.on('changed', () => {
      leaked = true;
    });
    const event = new Promise((resolve) => mine.once('changed', resolve));
    const result = await Promise.all([
      approve(genuine.id),
      approve(genuine.id, owner),
    ]);
    expect(result.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await event).toBeUndefined();
    expect(leaked).toBe(false);
  } finally {
    mine.disconnect();
    other.disconnect();
  }
  expect(await sessions()).toBe(1);
  await approve(remote.id).expect(409);
  await as(remote.accessKey).get('dining/access').expect(401);
  const customer = as(genuine.accessKey);
  const { body: visit } = await customer.get('dining/access').expect(200);
  const { body: orders } = await customer.get('dining/orders').expect(200);
  expect(orders).toHaveLength(1);
  expect(orders[0]).toMatchObject({
    notes: 'No chilli',
    status: 'CONFIRMED',
    total: '104.50',
  });
  expect(
    await db.kitchenTicket.count({
      where: { restaurantId: a, orderId: orders[0].id },
    }),
  ).toBe(1);
  await as(waiter)
    .post('tables/sessions/' + visit.sessionId + '/close')
    .expect(409);
  await open().expect(409);
  const otherBrowser = randomUUID();
  const { body: join } = await open(true, otherBrowser).expect(201);
  await open(true, otherBrowser).expect(409);
  await as(join.accessKey).get('dining/orders').expect(401);
  await approve(join.sessionId).expect(201);
  await as(join.token).get('dining/orders').expect(401);
  expect(
    (await as(join.accessKey).get('dining/orders').expect(200)).body,
  ).toEqual(orders);
  expect(await sessions()).toBe(1);
  const ticket = await db.kitchenTicket.findFirstOrThrow({
    where: { restaurantId: a, orderId: orders[0].id },
  });
  for (const step of ['start', 'ready'])
    await as(kitchen)
      .post('kitchen/tickets/' + ticket.id + '/' + step)
      .expect(201);
  await as(waiter)
    .post('orders/' + orders[0].id + '/serve')
    .expect(201);
  const { body: bill } = await as(cashier)
    .post('bills', { sessionId: visit.sessionId })
    .expect(201);
  await as(cashier)
    .post('payments', { billId: bill.id, amount: bill.total, method: 'CASH' })
    .expect(201);
  await customer.get('dining/orders').expect(401);
  await as(join.accessKey).get('dining/orders').expect(401);
  expect((await as(waiter).get('tables/' + table.id)).body.status).toBe(
    'AVAILABLE',
  );
  await api()
    .post('/api/v1/feedback/rating')
    .send({ token: visit.feedbackToken, stars: 5 })
    .expect(201);
});
test('declined, expired, repriced and unavailable requests do not occupy a table', async () => {
  const { pending, approve, sessions, item } = await verificationSetup();
  const rejected = await pending();
  await as(waiter)
    .post('first-orders/' + rejected.id + '/reject')
    .expect(201);
  await approve(rejected.id).expect(409);
  expect((await as(rejected.token).get('dining/drafts')).body.status).toBe(
    'REJECTED',
  );
  const expired = await pending();
  await db.pendingOrderRequest.updateMany({
    where: { restaurantId: a, id: expired.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await approve(expired.id).expect(409);
  expect((await as(expired.token).get('dining/drafts')).body.status).toBe(
    'EXPIRED',
  );
  for (const change of [{ price: '77.50' }, { available: false }]) {
    const stale = await pending(change.price ? '104.50' : '155.00');
    await db.menuItem.updateMany({
      where: { restaurantId: a, id: item.id },
      data: change,
    });
    await approve(stale.id).expect(409);
    expect((await as(stale.token).get('dining/drafts')).body.reason).toMatch(
      /prices/,
    );
  }
  expect(await sessions()).toBe(0);
  expect(
    await db.orderItem.count({
      where: { restaurantId: a, menuItemId: item.id },
    }),
  ).toBe(0);
});
test('two distinct requests compete for one seat; browser limits leave room for other diners', async () => {
  const { open, pending, approve, sessions } = await verificationSetup();
  const browser = randomUUID();
  for (let i = 0; i < 10; i++) await open(false, browser).expect(201);
  await open(false, browser).expect(429);
  const one = await pending(),
    two = await pending();
  expect(
    (await Promise.all([approve(one.id), approve(two.id, owner)]))
      .map((r) => r.status)
      .sort(),
  ).toEqual([201, 409]);
  expect(await sessions()).toBe(1);
});
test('a failed ticket write rolls back the first session, order and approval', async () => {
  const { pending, approve, sessions, item } = await verificationSetup();
  const request = await pending();
  const transaction = db.$transaction.bind(db);
  const fail = jest.spyOn(db, '$transaction').mockImplementationOnce((work) =>
    transaction(async (tx) => {
      const create = jest
        .spyOn(tx.kitchenTicket, 'create')
        .mockRejectedValueOnce(new Error('Simulated failed ticket write'));
      try {
        return await work(tx);
      } finally {
        create.mockRestore();
      }
    }),
  );
  try {
    await approve(request.id).expect(500);
  } finally {
    fail.mockRestore();
  }
  expect(await sessions()).toBe(0);
  expect(
    await db.orderItem.count({
      where: { restaurantId: a, menuItemId: item.id },
    }),
  ).toBe(0);
  expect((await as(request.token).get('dining/drafts')).body.status).toBe(
    'PENDING',
  );
  await approve(request.id).expect(201);
});

test('only owners set expiry and see verification history within their restaurant', async () => {
  const set = (actor: string, minutes: number) =>
    api()
      .patch('/api/v1/first-orders/settings')
      .auth(actor, { type: 'bearer' })
      .send({ minutes });
  await set(waiter, 1).expect(403);
  await set(owner, 0).expect(400);
  await set(owner, 16).expect(400);
  await set(owner, 2).expect(200);
  try {
    const { pending } = await verificationSetup();
    const draft = await pending();
    const record = await db.pendingOrderRequest.findFirstOrThrow({
      where: { restaurantId: a, id: draft.id },
    });
    expect(record.expiresAt.getTime() - record.submittedAt!.getTime()).toBe(
      120000,
    );
    await as(owner)
      .post('first-orders/' + draft.id + '/reject')
      .expect(201);
    const history = (await as(owner).get('first-orders').expect(200)).body;
    expect(history.minutes).toBe(2);
    expect(history.history).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: draft.id, status: 'REJECTED' }),
      ]),
    );
    expect(
      (await as(waiter).get('first-orders').expect(200)).body.history,
    ).toBeUndefined();
    expect(
      JSON.stringify((await as(foreign).get('first-orders').expect(200)).body),
    ).not.toContain(draft.id);
  } finally {
    await set(owner, 3).expect(200);
  }
});
