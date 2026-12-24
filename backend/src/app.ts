import { FeedbackModule } from './modules/feedback';
import { EnquiryModule } from './modules/enquiry';
import { NotificationModule } from './modules/notification';
import { OrderModule } from './modules/order';
import { KitchenModule } from './modules/kitchen';
import { BillingModule } from './modules/billing';
import { PaymentModule } from './modules/payment';
import { ReportingModule } from './modules/reporting';
import { AdminModule } from './modules/admin';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Response, Request, NextFunction } from 'express';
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
    NotificationModule,
    OrderModule,
    KitchenModule,
    BillingModule,
    PaymentModule,
    ReportingModule,
    AdminModule,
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
        FeedbackModule.register(env.APP_BASE_URL),
        AuthModule.register(env),
        EnquiryModule.register(env),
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
  // Only the private release network has a single proxy that replaces X-Forwarded-For.
  if (env.TRUST_INGRESS === '1')
    app.getHttpAdapter().getInstance().set('trust proxy', 1);
  app.useLogger(app.get(Logger));
  // Only the combined Render image includes the built React application.
  const web = resolve(__dirname, '../public');
  if (existsSync(resolve(web, 'index.html'))) {
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (!['GET', 'HEAD'].includes(req.method)) return next();
      const path = req.path;
      if (
        path !== '/api/v1/dining/scan' &&
        /^\/(api|socket\.io)(\/|$)/i.test(path)
      )
        return next();
      if (
        /^\/staff(\/(staff\.css|(app|manage|operations|ui)\.js))?$/.test(path)
      )
        return next();
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader('X-Frame-Options', 'DENY');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self' " +
          new URL(env.APP_BASE_URL).origin.replace(/^http/, 'ws') +
          "; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      );
      if (path.startsWith('/assets/')) {
        if (!/^\/assets\/[A-Za-z0-9_.-]+$/.test(path))
          return res.sendStatus(404);
        return res.sendFile(
          path.slice(8),
          { root: resolve(web, 'assets'), immutable: true, maxAge: '1y' },
          (err) => {
            if (err && !res.headersSent) res.sendStatus(404);
          },
        );
      }
      res.setHeader('Cache-Control', 'no-store');
      return res.sendFile(resolve(web, 'index.html'));
    });
  }
  for (const file of [
    'index.html',
    'staff.css',
    'app.js',
    'ui.js',
    'manage.js',
    'operations.js',
  ]) {
    const data = readFileSync(resolve(__dirname, '../../frontend/staff', file));
    for (const path of file === 'index.html'
      ? ['/', '/staff']
      : ['/staff/' + file]) {
      app.getHttpAdapter().get(path, (_req: Request, res: Response) => {
        res.setHeader(
          'Content-Security-Policy',
          "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
        );
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.type(file.split('.').pop()!).send(data);
      });
    }
  }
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
