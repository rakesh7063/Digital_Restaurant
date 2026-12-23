import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { RoleName } from '@prisma/client';
import { hash } from 'argon2';
import request from 'supertest';
import { createApp } from '../src/app';
import { Database } from '../src/database/database.module';
import { validate } from '../src/config/env';
import { fixture } from './fixture';

jest.setTimeout(30000);
let app: INestApplication;
let db: Database;
const password = randomUUID();
const a = randomUUID(),
  b = randomUUID();
const owner = randomUUID(),
  waiter = randomUUID(),
  other = randomUUID(),
  customer = randomUUID();
const api = () => request(app.getHttpServer());
const login = (id: string) =>
  api()
    .post('/api/v1/auth/login')
    .send({ email: id + '@example.com', password });
const refresh = (refreshToken: string) =>
  api().post('/api/v1/auth/refresh').send({ refreshToken });
const me = (token: string) =>
  api().get('/api/v1/auth/me').auth(token, { type: 'bearer' });
const profile = (token: string, id: string) =>
  api()
    .get('/api/v1/auth/users/' + id)
    .auth(token, { type: 'bearer' });
let access: string, staff: string;
beforeAll(async () => {
  app = await createApp(
    validate({ ...fixture, DATABASE_URL: process.env.DATABASE_URL }),
  );
  await app.init();
  db = app.get(Database);
  const passwordHash = await hash(password);
  const users: [string, string, RoleName][] = [
    [a, owner, 'RESTAURANT_OWNER'],
    [a, waiter, 'WAITER'],
    [b, other, 'MANAGER'],
    [b, customer, 'CUSTOMER'],
  ];
  await db.$transaction(async (tx) => {
    await tx.restaurant.createMany({
      data: [
        { id: a, name: 'Birch' },
        { id: b, name: 'Clover' },
      ],
    });
    for (const [restaurantId, id, name] of users) {
      await tx.user.create({
        data: {
          restaurantId,
          id,
          email: id + '@example.com',
          passwordHash,
          roles: { create: { role: { connect: { name } } } },
        },
      });
    }
  });
  access = (await login(owner).expect(200)).body.accessToken;
  staff = (await login(waiter).expect(200)).body.accessToken;
});
afterAll(async () => {
  if (db)
    await db.$transaction([
      db.user.deleteMany({ where: { restaurantId: { in: [a, b] } } }),
      db.restaurant.deleteMany({ where: { id: { in: [a, b] } } }),
    ]);
  await app?.close();
});

test('anonymous, invalid, expired and tenant-forged credentials fail', async () => {
  await api().get('/api/v1/auth/me').expect(401);
  await me('invalid').expect(401);
  const jwt = new JwtService({ secret: fixture.JWT_ACCESS_SECRET });
  const { sub, sid, tid } = jwt.decode(access);
  for (const claims of [
    { sub, sid, tid: b },
    { sub, sid },
    { sub, sid, tid, exp: 1 },
  ]) {
    await me(
      jwt.sign(claims, {
        issuer: 'restaurant-api',
        audience: 'staff',
        ...('exp' in claims ? {} : { expiresIn: 60 }),
      }),
    ).expect(401);
  }
});
test('tenant and roles come from server, private fields omitted', async () => {
  await me(access).expect(200, {
    id: owner,
    restaurantId: a,
    email: owner + '@example.com',
    roles: ['RESTAURANT_OWNER'],
  });
  await me(access).set('X-Tenant-ID', b).expect(403);
  await me(access).query({ restaurantId: b }).expect(403);
  await profile(access, waiter).expect(200);
  await profile(staff, owner).expect(403);
  await profile(access, other).expect(404);
  const token = (await login(other).expect(200)).body.accessToken;
  await profile(token, owner).expect(404);
  await profile(token, other).expect(200);
});
test('database forbids cross-restaurant session ownership', async () => {
  await expect(
    db.refreshToken.create({
      data: {
        restaurantId: b,
        userId: owner,
        digest: randomUUID(),
        expiresAt: new Date(),
      },
    }),
  ).rejects.toMatchObject({ code: 'P2003' });
});
test('refresh is stored as a digest and rotated once, logout invalidates both credentials', async () => {
  const { body } = await login(owner)
    .expect('Cache-Control', 'no-store')
    .expect(200);
  const { sid } = new JwtService().decode(body.accessToken);
  const row = await db.refreshToken.findUniqueOrThrow({ where: { id: sid } });
  expect(row.digest).toMatch(/^[0-9a-f]{64}$/);
  expect(row.digest).not.toBe(body.refreshToken);
  const attempts = await Promise.all([
    refresh(body.refreshToken),
    refresh(body.refreshToken),
  ]);
  expect(attempts.map((r) => r.status).sort()).toEqual([200, 401]);
  const next = attempts.find((r) => r.status === 200)!.body;
  expect(next.refreshToken).not.toBe(body.refreshToken);
  await me(next.accessToken).expect(200);
  await api()
    .post('/api/v1/auth/logout')
    .auth(next.accessToken, { type: 'bearer' })
    .expect(204);
  await refresh(next.refreshToken).expect(401);
  await me(next.accessToken).expect(401);
  await me(body.accessToken).expect(401);
  await me(access).expect(200);
});
test('expired sessions reject access and refresh', async () => {
  const { body } = await login(owner).expect(200);
  const { sid } = new JwtService().decode(body.accessToken);
  await db.refreshToken.update({
    where: { id: sid },
    data: { expiresAt: new Date(0) },
  });
  await refresh(body.refreshToken).expect(401);
  await me(body.accessToken).expect(401);
});
test('disabled accounts lose access immediately', async () => {
  await db.user.update({ where: { id: waiter }, data: { active: false } });
  try {
    await me(staff).expect(401);
  } finally {
    await db.user.update({ where: { id: waiter }, data: { active: true } });
  }
});
test('staff login rejects customer, wrong password and extra tenant fields', async () => {
  await login(customer).expect(401);
  await api()
    .post('/api/v1/auth/login')
    .send({ email: owner + '@example.com', password: 'wrong' })
    .expect(401);
  await api()
    .post('/api/v1/auth/login')
    .send({ email: owner + '@example.com', password, restaurantId: b })
    .expect(400);
});
test('login attempts are rate limited', async () => {
  const statuses = [];
  for (let i = 0; i < 11; i++)
    statuses.push((await api().post('/api/v1/auth/login').send({})).status);
  expect(statuses.at(-1)).toBe(429);
});

test('role changes apply to tokens that were already issued', async () => {
  const manager = await db.role.findUniqueOrThrow({
    where: { name: 'MANAGER' },
  });
  const assignment = await db.userRole.create({
    data: { userId: waiter, restaurantId: a, roleId: manager.id },
  });
  try {
    await profile(staff, owner).expect(200);
  } finally {
    await db.userRole.delete({ where: { id: assignment.id } });
  }
  await profile(staff, owner).expect(403);
});
test('cross-tenant role assignments fail at the database boundary', async () => {
  const role = await db.role.findUniqueOrThrow({ where: { name: 'MANAGER' } });
  await expect(
    db.userRole.create({
      data: { restaurantId: b, userId: owner, roleId: role.id },
    }),
  ).rejects.toMatchObject({ code: 'P2003' });
});

test('tenant selectors in protected JSON bodies are rejected before dispatch', async () => {
  await api()
    .post('/api/v1/menu/categories')
    .auth(access, { type: 'bearer' })
    .send({ name: 'Test', tenantId: b })
    .expect(400);
});
test('receipt authorization requires both scoped IDs and expiry', async () => {
  const jwt = new JwtService({ secret: fixture.JWT_ACCESS_SECRET });
  const exp = Math.floor(Date.now() / 1000) + 60;
  for (const claims of [
    { sub: owner, exp },
    { tenant: a, exp },
    { tenant: a, sub: owner },
  ]) {
    const token = jwt.sign(claims, {
      issuer: 'restaurant-api',
      audience: 'paid-feedback',
    });
    await api().post('/api/v1/feedback/receipt').send({ token }).expect(401);
  }
});
