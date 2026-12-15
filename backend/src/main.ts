import 'reflect-metadata';
import 'dotenv/config';
import { createApp } from './app';
import { validate } from './config/env';

async function bootstrap() {
  const env = validate(process.env);
  const app = await createApp(env);
  app.enableShutdownHooks();
  await app.listen(env.PORT, '0.0.0.0');
}
void bootstrap();
