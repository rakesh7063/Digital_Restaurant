import { randomUUID } from 'node:crypto';
import { hash } from 'argon2';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { createApp } from '../src/app';
import { Database } from '../src/database/database.module';
import { validate } from '../src/config/env';
import { fixture } from './fixture';
import { inbox } from './inbox';

test('staff and platform recovery invalidates prior logins and closes the waiter socket', async () => {
  const mail = await inbox();
  const app = await createApp(
    validate({
      ...fixture,
      ...mail.settings,
      DATABASE_URL: process.env.DATABASE_URL,
    }),
  );
  const db = app.get(Database);
  const restaurantId = randomUUID(),
    password = randomUUID();
  const passwordHash = await hash(password);
  const api = () => request(app.getHttpServer());
  let socket: Socket | undefined;
  try {
    await app.listen(0, '127.0.0.1');
    await db.restaurant.create({
      data: { id: restaurantId, name: 'Recovery fixture' },
    });
    for (const name of [
      'WAITER',
      'CASHIER',
      'KITCHEN_STAFF',
      'MANAGER',
      'SUPER_ADMIN',
    ] as const) {
      const email = randomUUID() + '@example.com';
      await db.user.create({
        data: {
          restaurantId,
          email,
          passwordHash,
          roles: { create: { role: { connect: { name } } } },
        },
      });
      const login = (password: string) =>
        api().post('/api/v1/auth/login').send({ email, password });
      const {
        body: { accessToken },
      } = await login(password).expect(200);
      let disconnected: Promise<string> | undefined;
      if (name === 'WAITER') {
        const client = io((await app.getUrl()) + '/updates', {
          auth: { staffToken: accessToken },
          transports: ['websocket'],
          reconnection: false,
        });
        socket = client;
        await new Promise<void>((ok, fail) =>
          client.once('connect', ok).once('connect_error', fail),
        );
        disconnected = new Promise((resolve) =>
          client.once('disconnect', resolve),
        );
      }
      await api()
        .post('/api/v1/auth/forgot-password')
        .send({ email })
        .expect(202);
      const fresh = randomUUID();
      await api()
        .post('/api/v1/auth/reset-password')
        .send({ token: await mail.next(email), password: fresh })
        .expect(204);
      if (disconnected) expect(await disconnected).toBe('io server disconnect');
      await api()
        .get('/api/v1/auth/me')
        .auth(accessToken, { type: 'bearer' })
        .expect(401);
      await login(fresh).expect(200);
    }
  } finally {
    socket?.disconnect();
    await mail.close();
    await db.$transaction([
      db.user.deleteMany({ where: { restaurantId } }),
      db.restaurant.deleteMany({ where: { id: restaurantId } }),
    ]);
    await app.close();
  }
}, 45000);
