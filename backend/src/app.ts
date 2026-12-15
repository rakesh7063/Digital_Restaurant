import { randomUUID } from 'node:crypto';
import { Module, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { EventEmitterModule } from '@nestjs/event-emitter';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger, LoggerModule } from 'nestjs-pino';
import { RestaurantModule } from './modules/restaurant';
import { StaffModule } from './modules/staff';
import { MenuModule } from './modules/menu';
import { DiningModule } from './modules/dining';
import { AuthModule } from './modules/auth';
import { HealthModule } from './modules/health';
import { Errors } from './common/errors';
import { Environment } from './config/env';

@Module({
  imports: [
    RestaurantModule,
    StaffModule,
    MenuModule,
    HealthModule,
    EventEmitterModule.forRoot(),
  ],
})
class AppModule {}

export async function createApp(env: Environment) {
  const app = await NestFactory.create(
    {
      module: AppModule,
      imports: [
        AuthModule.register(env),
        DiningModule.register(env.APP_BASE_URL),
        LoggerModule.forRoot({
          pinoHttp: {
            level: env.LOG_LEVEL,
            genReqId: (_req, res) => {
              const id = randomUUID();
              res.setHeader('X-Request-ID', id);
              return id;
            },
            serializers: {
              req: (r) => ({
                id: r.id,
                method: r.method,
                url: r.url?.split('?')[0],
              }),
              res: (r) => ({ statusCode: r.statusCode }),
            },
          },
        }),
      ],
    },
    { bufferLogs: true, abortOnError: false },
  );
  app.useLogger(app.get(Logger));
  app.setGlobalPrefix('api/v1');
  app.enableCors({ origin: env.CORS_ORIGIN, exposedHeaders: ['X-Request-ID'] });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new Errors());
  if (env.NODE_ENV === 'development') {
    const spec = new DocumentBuilder()
      .setTitle('Restaurant API')
      .addBearerAuth()
      .setVersion('1')
      .build();
    SwaggerModule.setup(
      'api/docs',
      app,
      SwaggerModule.createDocument(app, spec),
    );
  }
  return app;
}
