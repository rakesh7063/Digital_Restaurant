import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../src/app';
import { Database } from '../src/database/database.module';
import { validate } from '../src/config/env';
import { fixture } from './fixture';

let app: INestApplication;
let db: Database;
beforeAll(async () => {
  app = await createApp(
    validate({ ...fixture, DATABASE_URL: process.env.DATABASE_URL }),
  );
  await app.init();
  db = app.get(Database);
});
afterAll(async () => {
  await app?.close();
});

test('boots and serves liveness with correlation ID', async () => {
  await request(app.getHttpServer())
    .get('/api/v1/health/live')
    .expect('X-Request-ID', /^[a-f0-9-]{36}$/)
    .expect(200, { status: 'ok' });
});
test('readiness queries PostgreSQL', async () => {
  const res = await request(app.getHttpServer())
    .get('/api/v1/health/ready')
    .expect(200);
  expect(res.body.info.database.status).toBe('up');
});
test('completed foundation migration', async () => {
  const rows =
    await db.$queryRaw`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  expect(rows).toContainEqual({ migration_name: '20261215000000_foundation' });
});
test('two restaurants have independent settings and cannot share a settings key', async () => {
  const rollback = new Error('rollback fixtures');
  await expect(
    db.$transaction(async (tx) => {
      const [a, b] = await Promise.all(
        ['Birch', 'Clover'].map((name) =>
          tx.restaurant.create({
            data: { name, settings: { create: {} } },
            include: { settings: true },
          }),
        ),
      );
      expect(a.settings).toBeTruthy();
      expect(
        await tx.restaurantSettings.findFirst({
          where: { restaurantId: b.id, id: a.settings!.id },
        }),
      ).toBeNull();
      await expect(
        tx.restaurantSettings.create({ data: { restaurantId: b.id } }),
      ).rejects.toMatchObject({ code: 'P2002' });
      throw rollback;
    }),
  ).rejects.toBe(rollback);
});
test('docs disabled outside development and errors correlated', async () => {
  const res = await request(app.getHttpServer()).get('/api/docs').expect(404);
  expect(res.body.requestId).toBe(res.headers['x-request-id']);
});
test('database failure returns safe 503 while live', async () => {
  const spy = jest
    .spyOn(db, '$queryRawUnsafe')
    .mockRejectedValue(new Error('private'));
  const res = await request(app.getHttpServer())
    .get('/api/v1/health/ready')
    .expect(503);
  expect(res.text).not.toContain('private');
  await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
  spy.mockRestore();
});
