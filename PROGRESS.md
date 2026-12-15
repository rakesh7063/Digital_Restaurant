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
