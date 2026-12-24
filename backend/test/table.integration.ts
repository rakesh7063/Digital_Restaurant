import { INestApplication } from '@nestjs/common';
import { randomUUID, randomBytes } from 'node:crypto';
import { RoleName } from '@prisma/client';
import { hash } from 'argon2';
import request from 'supertest';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import { createApp } from '../src/app';
import { Database } from '../src/database/database.module';
import { validate } from '../src/config/env';
import { fixture } from './fixture';

jest.setTimeout(30000);
let app: INestApplication;
let db: Database;
const a = randomUUID(),
  b = randomUUID(),
  password = randomUUID();
let owner: string, foreign: string, waiter: string, manager: string;
const api = () => request(app.getHttpServer());
function tables(token: string) {
  const call = (method: 'get' | 'patch' | 'post' | 'delete', path: string) =>
    api()
      [method]('/api/v1/tables' + path)
      .auth(token, { type: 'bearer' });
  return {
    get: (path = '') => call('get', path),
    post: (path = '') => call('post', path),
    patch: (path: string) => call('patch', path),
    remove: (path: string) => call('delete', path),
    close: (id: string) => call('post', '/sessions/' + id + '/close'),
  };
}
async function create(token: string, name: string = randomUUID()) {
  const response = await tables(token)
    .post()
    .send({ name, capacity: 4 })
    .expect(201);
  return response.body.id as string;
}
async function code(id: string) {
  const response = await tables(owner)
    .get('/' + id + '/qr')
    .expect(200);
  return new URL(response.body.url).hash.slice(1);
}
const start = async (code: string) => {
  const previewResult = await preview(code);
  if (previewResult.status !== 200) return previewResult;
  const table = await db.restaurantTable.findUniqueOrThrow({
    where: { qrCode: code },
  });
  const seated = await tables(waiter).post('/' + table.id + '/sessions');
  if (seated.status !== 201) return seated;
  const draft = await api()
    .post('/api/v1/dining/drafts')
    .send({ code, browser: randomUUID(), joining: true })
    .expect(201);
  await api()
    .post('/api/v1/first-orders/' + draft.body.sessionId + '/approve')
    .auth(waiter, { type: 'bearer' })
    .send({ present: true })
    .expect(201);
  const access = await api()
    .get('/api/v1/dining/access')
    .auth(draft.body.accessKey, { type: 'bearer' })
    .expect(200);
  return { status: 201, body: { ...access.body, token: draft.body.accessKey } };
};
const preview = (code: string) =>
  api().post('/api/v1/dining/preview').send({ code });
const current = (token: string) =>
  api().get('/api/v1/dining/session').auth(token, { type: 'bearer' });

beforeAll(async () => {
  app = await createApp(
    validate({ ...fixture, DATABASE_URL: process.env.DATABASE_URL }),
  );
  await app.init();
  db = app.get(Database);
  const passwordHash = await hash(password);
  await db.restaurant.createMany({
    data: [
      { id: a, name: 'Birch' },
      { id: b, name: 'Clover' },
    ],
  });
  async function account(restaurantId: string, name: RoleName) {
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
  owner = await account(a, 'RESTAURANT_OWNER');
  foreign = await account(b, 'RESTAURANT_OWNER');
  manager = await account(a, 'MANAGER');
  waiter = await account(a, 'WAITER');
});
afterAll(async () => {
  const where = { restaurantId: { in: [a, b] } };
  if (db)
    await db.$transaction([
      db.auditLog.deleteMany({ where }),
      db.notification.deleteMany({ where }),
      db.pendingOrderRequest.deleteMany({ where }),
      db.tableSession.deleteMany({ where }),
      db.restaurantTable.deleteMany({ where }),
      db.user.deleteMany({ where }),
      db.restaurant.deleteMany({ where: { id: { in: [a, b] } } }),
    ]);
  await app?.close();
});

test('tenant scoped table maintenance and staff permissions', async () => {
  await api().get('/api/v1/tables').expect(401);
  await tables(waiter).post().send({ name: 'A', capacity: 4 }).expect(403);
  await tables(owner).post().send({ name: 'A', capacity: 0 }).expect(400);
  await tables(owner)
    .post()
    .send({ name: 'A', capacity: 4, restaurantId: b })
    .expect(400);
  const id = await create(manager, 'Window');
  await tables(owner).post().send({ name: 'Window', capacity: 2 }).expect(409);
  await create(foreign, 'Window');
  const path = '/' + id;
  await tables(manager)
    .patch(path)
    .send({ capacity: 6, name: 'Patio' })
    .expect(200);
  await tables(waiter).get(path).expect(200, {
    id,
    name: 'Patio',
    capacity: 6,
    enabled: true,
    status: 'AVAILABLE',
    session: null,
  });
  await tables(waiter)
    .get(path + '/qr')
    .expect(403);
  const outside = tables(foreign);
  expect(
    (await outside.get().expect(200)).body.items.some(
      (item: { id: string }) => item.id === id,
    ),
  ).toBe(false);
  await outside.get(path).expect(404);
  await outside.get(path + '/qr').expect(404);
  await outside.post(path + '/qr/rotate').expect(404);
  await outside.patch(path).send({ enabled: false }).expect(404);
  await outside.remove(path).expect(404);
  await tables(manager).remove(path).expect(204);
  await tables(manager).get(path).expect(404);
});

test('printable PNG decodes to a valid non-mutating check-in page', async () => {
  const id = await create(owner, 'Garden');
  const path = '/' + id + '/qr';
  const { body } = await tables(manager)
    .get(path)
    .expect('Cache-Control', 'no-store')
    .expect(200);
  const response = await tables(manager)
    .get(path + '.png')
    .expect('Content-Type', /image\/png/)
    .expect(200);
  expect(body.image).toBe(
    'data:image/png;base64,' + response.body.toString('base64'),
  );
  const png = PNG.sync.read(response.body);
  const result = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  expect(result?.data).toBe(body.url);
  const url = new URL(body.url);
  expect(url.origin).toBe(fixture.APP_BASE_URL);
  expect(url.pathname).toBe('/api/v1/dining/scan');
  await api()
    .get(url.pathname)
    .expect(200)
    .expect(/Start dining/);
  await preview(url.hash.slice(1)).expect(200, {
    restaurantName: 'Birch',
    tableName: 'Garden',
    capacity: 4,
    available: true,
  });
  expect(await db.tableSession.count({ where: { tableId: id } })).toBe(0);
});
test('concurrent check-ins produce one credential, scoped staff closure revokes it', async () => {
  const id = await create(owner),
    qr = await code(id);
  const results = await Promise.all([start(qr), start(qr)]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  const session = results.find((r) => r.status === 201)!.body;
  expect(session.restaurantId).toBe(a);
  expect(session.tableId).toBe(id);
  const stored = await db.tableSession.findUniqueOrThrow({
    where: { id: session.sessionId },
  });
  expect(stored.digest).not.toBe(session.token);
  expect(stored.digest).toMatch(/^[0-9a-f]{64}$/);
  expect((await preview(qr)).body.available).toBe(false);
  expect((await tables(waiter).get('/' + id)).body.status).toBe('OCCUPIED');
  await current(session.token).expect(200);
  await current(qr).expect(401);
  await current(owner).expect(401);
  await tables(session.token).get().expect(401);
  await tables(foreign).close(session.sessionId).expect(404);
  await tables(waiter).close(session.sessionId).expect(204);
  await current(session.token).expect(401);
  await tables(owner)
    .remove('/' + id)
    .expect(409);
  expect((await start(qr)).status).toBe(201);
});
test('rotation and disabling invalidate sessions and stale codes', async () => {
  const id = await create(owner),
    path = '/' + id,
    qr = await code(id);
  const first = (await start(qr)).body;
  await tables(manager)
    .post(path + '/qr/rotate')
    .expect(200);
  expect((await start(qr)).status).toBe(404);
  await preview(qr).expect(404);
  await current(first.token).expect(401);
  const replacement = await code(id);
  const second = (await start(replacement)).body;
  await tables(owner).patch(path).send({ enabled: false }).expect(200);
  await preview(replacement).expect(404);
  expect((await start(replacement)).status).toBe(404);
  await tables(owner).patch(path).send({ enabled: true }).expect(200);
  await current(second.token).expect(401);
  expect((await start(replacement)).status).toBe(201);
});
test('expiry frees occupancy and database enforces tenant and open-session constraints', async () => {
  const id = await create(owner),
    qr = await code(id);
  const session = (await start(qr)).body;
  const data = {
    tableId: id,
    digest: randomBytes(32).toString('hex'),
    expiresAt: new Date(Date.now() + 60000),
  };
  await expect(
    db.tableSession.create({ data: { ...data, restaurantId: b } }),
  ).rejects.toMatchObject({ code: 'P2003' });
  await expect(
    db.tableSession.create({ data: { ...data, restaurantId: a } }),
  ).rejects.toMatchObject({ code: 'P2002' });
  await db.tableSession.update({
    where: { id: session.sessionId },
    data: { expiresAt: new Date(0) },
  });
  await current(session.token).expect(401);
  expect((await tables(owner).get('/' + id)).body.status).toBe('AVAILABLE');
  expect((await start(qr)).status).toBe(201);
});
test('invalid QR, extra tenant fields and missing credentials fail closed', async () => {
  const qr = await code(await create(owner));
  expect((await start('not-a-code')).status).toBe(400);
  expect((await start(randomBytes(32).toString('base64url'))).status).toBe(404);
  await api()
    .post('/api/v1/dining/sessions')
    .send({ code: qr, restaurantId: b })
    .expect(400);
  await api().get('/api/v1/dining/session').expect(401);
  await current(randomBytes(32).toString('base64url')).expect(401);
});

test('restaurant slug binds preview, menu and session to the QR tenant', async () => {
  const qr = await code(await create(owner));
  const lookup = (id: string) =>
    db.restaurant.findUniqueOrThrow({ where: { id }, select: { slug: true } });
  const own = await lookup(a),
    other = await lookup(b);
  for (const path of ['preview', 'menu', 'sessions']) {
    const post = (slug: string) =>
      api()
        .post('/api/v1/dining/' + path)
        .send({ code: qr, slug });
    await post('Invalid Name').expect(400);
    await post(other.slug).expect(404);
    await post(own.slug).expect(path === 'sessions' ? 410 : 200);
  }
});
