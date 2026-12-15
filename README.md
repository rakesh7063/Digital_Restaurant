# Digital Restaurant
Day 4 includes QR table check-in, dining sessions, restaurant settings, staff and menu management, authentication, role checks, tenant isolation and health monitoring in one NestJS application backed by PostgreSQL 17. Follow the [staff demo](docs/DEMO_GUIDE.md) to generate a development owner and sign in with Swagger.

## Run with Docker Desktop and Node 24
From the repository root, initialize a fresh checkout once. Skip the first command if .env already exists. It refuses to overwrite existing settings.

```sh
node infrastructure/init-env.cjs
docker compose up -d --build --wait
```

Open [Swagger](http://localhost:8080/api/docs), [liveness](http://localhost:8080/api/v1/health/live) and [readiness](http://localhost:8080/api/v1/health/ready). Compose applies pending migrations before listening. Stop with `docker compose down`. The database volume persists.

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

Use npm.cmd where PowerShell blocks npm.ps1. With DATABASE_URL already exported, use npm run migrate and npm run test:integration. Node inherits exported values before reading env files. Verify the database target before running migrations or tests.

See [progress](PROGRESS.md), [design](docs/HLD.md), [deployment](docs/DEPLOYMENT.md), [demo](docs/DEMO_GUIDE.md) and [roadmap](docs/ROADMAP.md).
