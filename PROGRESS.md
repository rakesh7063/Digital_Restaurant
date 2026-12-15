# 2026-12-15 | Day 1
The repository was empty. No Java backend or prior commits were present. Implemented the NestJS shell, health module, validated configuration, logging, request IDs, development OpenAPI, initial Prisma migration, Docker infrastructure, CI definition and design documentation.

## Local verification
- Node 24.24.0, PostgreSQL 17, NestJS 11, Prisma 6.19.3.
- Prisma generate and migrate deploy succeeded. Migration status was current and schema diff was empty.
- npm run build and npm run lint passed.
- npm test passed 10 configuration and boundary tests.
- Jest integration passed 6 checks including startup, SQL readiness, migration history, two fictional restaurants in a rolled-back transaction, error correlation and simulated database failure.
- Swagger UI, JSON specification and readiness returned HTTP 200 in development. The isolated Compose API and database both reached healthy.
- Production npm audit found zero vulnerabilities after overriding deepmerge-ts and effect. Full audit still reports 18 moderate development dependency findings. Recheck overrides when upgrading Prisma.
- GitHub-hosted CI and backup restoration have not been run. The two-restaurant test checks data relationships and filtering only. No authenticated API exists yet.

## Next milestone
Day 2 remains pending. Add identity and role migrations, password hashing, Passport JWT guards, decorators, hashed single-use refresh credentials, logout, rate limits and negative cross-tenant HTTP tests. No Day 2 implementation is included.
Both standard Compose containers healthy. API runs as UID 1000. Both probes and both documentation routes returned 200 on port 8080. PostgreSQL has no published port.

# 2026-12-15 | Day 2
Added the identity migration with seven seeded role names, globally unique lowercase staff emails, one restaurant per account and composite ownership constraints. AuthModule handles Argon2id login, Passport access JWTs, single-use refresh rotation with a fixed session deadline, per-session logout, role checks and verified tenant context. Authenticated profile responses omit internal fields.

## Local verification
- Node 24 build, ESLint and strict type checks passed.
- 12 unit and architecture tests and 16 PostgreSQL integration tests passed. Coverage includes two restaurants, forged tenant claims, concurrent rotation, logout, immediate role changes, cross-tenant constraints, disabled users and rate limiting.
- Both migrations applied to an isolated PostgreSQL 17 database. Prisma status was current with no schema drift. The development-only owner generator ran successfully there.
- Production npm audit reported zero vulnerabilities. Installation reported 18 moderate development dependency findings. Hosted CI was not run.
- Standard Docker Compose rebuild succeeded. Both containers were healthy, OpenAPI listed five auth routes, readiness returned 200 and anonymous profile access and invalid login returned 401.
- Per-IP throttling is local to the process. Review trusted proxy handling before public deployment. See docs/SECURITY.md and docs/DEMO_GUIDE.md.

## Next milestone
Day 3 covers restaurant, staff and menu management. No public staff registration or management endpoints were added.

# 2026-12-15 | Day 3
Implemented restaurant name and time zone updates, managed staff profiles and operational role assignments, account deactivation and password resets, menu categories, items, exact decimal pricing and availability. List endpoints support pagination. The management migration adds composite tenant foreign keys and price constraints.

Owners manage staff and the restaurant. Managers can view the roster and maintain menus. Authenticated staff can read the restaurant and menu. The roster covers managed profiles. Accounts are deactivated instead of deleted. The public QR menu remains scheduled for Day 5.

## Local verification
- Build, ESLint and strict TypeScript checks passed.
- 14 unit and architecture tests and 24 integration tests passed. Management tests cover both tenant directions, access levels, transaction outcomes, a stale password login, exact prices, input validation, category reassignment and deletion restrictions.
- Docker Compose upgraded both services to a healthy state. OpenAPI lists 16 management operations. Readiness returned 200 and anonymous restaurant, staff and menu requests returned 401.
- All three migrations applied to isolated PostgreSQL 17. Prisma reported current migration status and no schema drift. Hosted CI has not been run.

## Next milestone
Day 4 covers restaurant tables, QR codes and short-lived dining sessions.

# 2026-12-15 | Day 4

Added TableModule, RestaurantTable and TableSession. Managers and owners can maintain tables and generate or rotate printable QR codes. Staff can view occupancy. Waiters, managers and owners can close sessions. The mobile check-in page previews the table and starts one 60-minute session after confirmation.

## Verification
- Node 24 build and lint passed. 14 unit and architecture tests and 30 integration tests passed.
- PostgreSQL 17 applied all four migrations. Prisma reported current history and no schema difference.
- Tests decoded the generated PNG, verified tenant isolation and credential separation, raced simultaneous check-ins, and covered manual closure, expiration, disabled tables and QR replacement.
- Headless Edge at 390 by 844 pixels confirmed check-in and same-tab reload against an isolated database with exactly one session.
- Both development containers are healthy. OpenAPI lists 13 new operations. Readiness and scan returned 200. Unauthenticated table and dining session requests returned 401.
- Production npm audit reported zero vulnerabilities. The full install reported 18 moderate development dependency findings. Hosted CI and a physical phone scan have not been run.

## Next milestone
Day 5 covers the customer menu and cart. Before printing for phones, configure a reachable APP_BASE_URL and regenerate images as described in docs/DEMO_GUIDE.md.

# 2026-12-15 | Day 5

Implemented anonymous QR menu browsing, category filters, dish search, availability display and a persistent per-session cart. Pricing uses current Prisma Decimal values and the demo displays INR. Quantities can be replaced or removed. Unavailable lines are excluded from the subtotal. No order is submitted.

## Verification
- Node 24 build and lint passed. 14 unit and architecture checks and 37 PostgreSQL integration tests passed, including concurrent edits, tenant and session isolation, stale item handling, credential expiry, validation and exact totals.
- Docker Compose rebuilt the app with both containers healthy. The menu page and assets returned 200, unauthenticated cart access returned 401, and an unknown QR code returned 404.
- All five migrations applied on isolated PostgreSQL 17. Prisma reported current history and no schema drift.
- Headless Edge exercised menu search, filtering, confirmation, quantity changes, reload and clearing at mobile and desktop sizes. A screenshot of the fictional demo is in docs/dining-preview.png. Hosted CI and a physical phone scan have not been run.

## Next milestone
Day 6 covers order submission, server-side price verification and transactional order snapshots.

# 2026-12-15 | Remaining MVP and browser clients

## Implemented scope
- Days 6 to 8 cover quoted cart checkout, idempotent order placement, waiter confirmation or rejection, kitchen tickets, ready status and service.
- Days 9 to 11 include server-assigned Socket.IO rooms with REST fallback, service requests, itemized bills, manual payments, receipts, audit events, sales reports and a platform directory with restaurant provisioning.
- Days 12 to 14 include negative authorization and concurrency tests, a Docker upgrade, backup and restore drill, fictional seed data and an automated multi-role browser demonstration.
- The staff UI is served at / and /staff. The guest QR page supports ordering through settlement. See docs/DEMO_GUIDE.md.

## Verification
- npm run build, npm run lint and npm test passed with Node 24. The 14 unit and boundary tests and 44 PostgreSQL integration tests all passed.
- The browser test passed with headless Edge using independent owner, waiter, kitchen, cashier and diner sessions. It exercised settings, staff, categories, dishes, table creation, QR lookup, cart recovery, service requests, ordering, live kitchen status, manual UPI recording, reporting and turnover.
- Prisma applied six migrations on an isolated PostgreSQL 17 database and reported no drift. A backup restored into a separate test database with six completed migrations.
- Both Compose containers reached healthy status. Development login, menu browsing, orders, kitchen, requests, billing, tables, staff, audit history, Socket.IO assets and logout were checked on port 8080.
- Production dependency audit reported zero findings. Installation reported 18 moderate development findings. The hosted CI workflow and a physical phone scan were not run.

## Demo limits
This is a single-instance local deployment. The MVP uses INR, one active party per table, one full manual payment per session bill, and UTC report periods. It excludes live gateways, automated taxes, split payments, refunds, inventory and subscriptions. No external infrastructure was provisioned.
