# Digital Restaurant

## Free restaurant pilot

Select **Request Demo** on the home page. The team confirms fit and schedules onboarding manually. Enquiries do not create accounts. A platform administrator creates each restaurant and can suspend or restore access. Pilot restaurants use the full MVP through their assigned roles. There is no automatic expiry, renewal or subscription checkout.

- [Single-host VPS setup and recovery](docs/VPS_PILOT.md)
- [Pilot activation and release checks](docs/DEPLOYMENT.md#pilot-activation)
- [Device and restaurant sign-off](docs/DEVICE_ACCEPTANCE.md)

One NestJS application with PostgreSQL 17 serves the diner and staff interfaces. Customers check in by QR, submit orders and follow kitchen progress. Staff manage tables, confirm orders, cook, serve, issue bills, record manual payments and review reports.

## Run with Docker Desktop and Node 24
From the repository root, initialize a fresh checkout once. Skip the first command if .env already exists. It refuses to overwrite existing settings.

```sh
node infrastructure/init-env.cjs
docker compose up -d --build --wait
```

Open [Swagger](http://localhost:8080/api/docs), [liveness](http://localhost:8080/api/v1/health/live) and [readiness](http://localhost:8080/api/v1/health/ready). Compose applies pending migrations before listening. Stop with `docker compose down`. The database volume persists.

## Try the complete workflow
Open the [staff workspace](http://localhost:8080/staff). For a new fictional restaurant, run `docker compose exec -T api node dist/database/demo.js` once. The terminal prints generated credentials and a customer URL. Use the owner account for all operational views or separate logins per role. See the [demo guide](docs/DEMO_GUIDE.md).

[Staff preview](docs/floor.png) · [Guest tracking](docs/customer-order.png) · [Counter](docs/counter.png)

## Local backend development
Use a separate development project with the generated root .env. Stop any other API on 8080 first. This override publishes PostgreSQL on loopback only.

```sh
docker compose -p restaurantdev -f docker-compose.yml -f infrastructure/dev.yml up -d --wait db
cd backend
npm ci
npm run generate
node --env-file=../.env node_modules/prisma/build/index.js migrate deploy
npm run build
npm run lint
npm test
node --env-file=../.env node_modules/jest/bin/jest.js --runInBand --testRegex=integration.ts$
npm run dev
```

To run the browser test after building, use a migrated test database and set NODE_ENV=test. Run `node --env-file=../.env test/service.browser.mjs` from backend. It uses a locally installed Edge browser by default. Set BROWSER_CHANNEL=chrome to use Chrome. The test creates and removes its own fictional tenant.

Use npm.cmd where PowerShell blocks npm.ps1. With DATABASE_URL already exported, use npm run migrate and npm run test:integration. Node inherits exported values before reading env files. Verify the database target before running migrations or tests.

See [progress](PROGRESS.md), [design](docs/HLD.md), [deployment](docs/DEPLOYMENT.md), [demo](docs/DEMO_GUIDE.md) and [roadmap](docs/ROADMAP.md).
