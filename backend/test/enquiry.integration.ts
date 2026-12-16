import { SMTPServer } from 'smtp-server';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app';
import { Database } from '../src/database/database.module';
import { validate } from '../src/config/env';
import { fixture } from './fixture';

test('validation, consent, durable idempotent enquiry and configured SMTP delivery', async () => {
  const messages: string[] = [];
  const smtp = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    onData(stream, session, done) {
      let text = '';
      stream.on('data', (chunk) => {
        text += chunk.toString();
      });
      stream.on('end', () => {
        messages.push(session.envelope.rcptTo[0].address + ' ' + text);
        done();
      });
    },
  });
  await new Promise<void>((ok) => smtp.listen(0, '127.0.0.1', ok));
  const addr = smtp.server.address();
  if (!addr || typeof addr === 'string') throw Error('SMTP bind failed');
  const app = await createApp(
    validate({
      ...fixture,
      DATABASE_URL: process.env.DATABASE_URL,
      SMTP_URL: 'smtp://127.0.0.1:' + addr.port,
      SMTP_FROM: 'demo@example.com',
      DEMO_NOTIFY_TO: 'owner@example.com',
    }),
  );
  const db = app.get(Database);
  const input = {
    requestId: randomUUID(),
    name: 'Test',
    restaurantName: 'Central Cafe',
    contact: 'test@example.com',
    city: 'Delhi',
    consent: true,
  };
  try {
    await app.init();
    const post = (data: object) =>
      request(app.getHttpServer())
        .post('/api/v1/public/demo-requests')
        .send({ ...input, ...data });
    for (const invalid of [
      { consent: false },
      { contact: 'bad' },
      { city: ' ' },
      { message: 'x'.repeat(401) },
      { restaurantId: randomUUID() },
    ])
      await post(invalid).expect(400);
    await post({}).expect(201, { id: input.requestId });
    await post({}).expect(201, { id: input.requestId });
    await post({ city: 'Other' }).expect(409);
    const where = { id: input.requestId };
    for (let i = 0; i < 60; i++) {
      if ((await db.demoEnquiry.findUniqueOrThrow({ where })).notifiedAt) break;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    expect(await db.demoEnquiry.findUniqueOrThrow({ where })).toMatchObject({
      attempts: 1,
      notifiedAt: expect.any(Date),
      city: 'Delhi',
    });
    expect(messages.filter((m) => m.includes(input.requestId))).toHaveLength(1);
    expect(messages.find((m) => m.includes(input.requestId))).toMatch(
      /^owner@example.com [\s\S]*Central Cafe/,
    );
  } finally {
    await db.demoEnquiry.deleteMany({ where: { id: input.requestId } });
    await app.close();
    await new Promise<void>((ok) => smtp.close(ok));
  }
}, 20000);
