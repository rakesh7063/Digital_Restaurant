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


## 2026-12-15 · React Phase 1 verified locally

- Reviewed the v1.2 DOCX, live Swagger, Nest controllers, architecture and working browser clients. Added [the nine-phase plan](docs/FRONTEND_IMPLEMENTATION_PLAN.md) and [frontend setup](frontend/README.md). Backend, schema, dining and staff sources remain unchanged.
- Added one React/Vite strict TypeScript client, local Inter and Tailwind tokens, shadcn-style primitives, responsive public, guest and role-aware workspace layouts, lazy sign-in, validated forms, confirmation and feedback states. Routes use server profile grants with isolated platform access and a 403 screen.
- Connected login, me, refresh, logout, restaurant and paginated tables. The typed client validates response shapes at runtime, coordinates refresh and clears tenant data at identity changes. The current console and React share the tab-scoped staff-session pair for same-tab handoff. JSON refresh is the current API contract. Browser scripts can access these tokens until an HttpOnly cookie contract is available.
- Node 24 clean installs passed. Frontend lint, strict typecheck, production build and 14 Vitest tests passed. Production Playwright against Nest and PostgreSQL passed for owner and kitchen at 1440px, manager and cashier at 768px, waiter and super admin at 360px. Checks included invalid login, safe return, 403, guest isolation, real rotation and expiry, table filtering, cashier reads, current console handoff and HTTP 204 logout. A transient proxy reset on leaving the console prompted an explicit Live check. The rerun passed without that warning.
- Backend generate, six migrations on isolated PostgreSQL, build, lint, 14 unit tests and 44 integration tests passed. The existing Edge workflow passed from QR through cart, service, kitchen, billing, payment, reporting and table turnover. This full workflow still runs on the existing clients. No deployment, hosted CI or physical device test. Frontend install reported zero audit findings. Backend install reported 18 moderate findings. Rollup discarded two Zod comment annotations without failing the build.
- Phases 2–9 remain open. The React root is an entry screen, guest routes offer rescan and role destinations link into the existing tools. React Socket.IO and charts are deferred to their planned phases. Real QR entry still uses /api/v1/dining/scan with a fragment.
- Phase 2 needs a verified contact destination or POST /api/v1/public/demo-requests accepting name, restaurantName, contact, city, message and consent and returning a persisted enquiry ID. Brand, pricing and legal copy need confirmation. Later gaps include slug binding, menu metadata and notes, manual orders, rejection reasons, receipt and payment fields, local reports and platform subscription controls. Proposed contracts are in the plan.


## 2026-12-15 · Phase 2 public website verified locally

- Reviewed the Phase 1 foundation, v1.2 sections 09–11 and the desktop/mobile wireframe. Corrected the plan to four steps, scan, order, prepare and settle.
- Added frontend/src/features/marketing with a sticky responsive header, keyboard navigation, actual floor and guest screenshots, feature cards, workflow, proposed ₹999/month per outlet, trial conditions, FAQ, demo CTAs, contact footer and draft privacy and terms pages. Public routes have distinct titles and descriptions. Private React routes declare noindex. Login and guest layouts remain independent.
- Updated frontend/src/app/App.tsx, layouts/Public.tsx, features/auth/Login.tsx, frontend/index.html, frontend/.env.example, frontend/README.md, frontend/tests and docs/FRONTEND_IMPLEMENTATION_PLAN.md. No backend contracts, legacy assets or database schema changed.
- The current API has no demo request endpoint. Used the approved email fallback with the supplied business address in ignored frontend/.env.local. Set VITE_DEMO_EMAIL for each build. The form checks required fields, consent and phone or email, prepares an encoded draft and leaves sending to the visitor. The address is visible in the website. There is no database submission or automatic confirmation.
- Node 24 frontend lint, typecheck, production build and 23 Vitest checks passed. Rollup emitted the two existing nonfatal Zod annotation warnings. Headless Edge passed marketing at 360, 768 and 1440 px, including keyboard and anchor behavior, responsive overflow, FAQ, route metadata, validation, intercepted draft and no staff API calls. All six role scenarios passed. Backend build, lint, 14 unit and 44 isolated PostgreSQL integration tests passed. Existing QR-to-payment and table turnover browser regression passed.
- Release remains pending. No external email was sent. Actual inbox receipt, physical devices and HTTPS deployment remain unverified. Confirm the production domain for canonical URLs, sitemap and social previews, and review draft legal copy, branding and pricing before launch. Phase 3 React guest ordering remains open.


## 2026-12-15 · Phase 3 React guest ordering

- Verified the previous website and authentication flows. Checked v1.2 section 12 and its wireframe, live Swagger, DTOs and the existing dining client. Added frontend/src/features/dining, connected app/App.tsx and the shared lib/api.ts transport, changed the Vite proxy exception and extended frontend/tests/browser.mjs with tests/dining.mjs. Updated the plan and frontend README. No backend contracts or legacy clients changed.
- Anonymous QR entry replaces the URL and keeps one tab-scoped visit. The React origin handles the actual /api/v1/dining/scan fragment. The compatibility slug is ignored for identity. Nest resolves the opaque code. Existing links on the API host still load the original guest client. APP_BASE_URL and the exact proxy exception must point at React for a rollout.
- Implemented menu search, category chips, sold-out states, responsive cart, server quotes, quantity edits, safe checkout replay, session-scoped order tracking, waiter, water and bill requests, itemized bill and manual payment status. Guest Socket.IO updates trigger REST refetch with six-second fallback polling when disconnected. Checkout keeps the same UUID and quote until confirmed or definitively rejected.
- Node 24 frontend lint, typecheck, production build and 29 Vitest tests passed. Rollup emitted the two existing Zod annotation warnings. Backend build, lint, 14 unit and 44 PostgreSQL integration tests passed on the isolated migrated database.
- Production Edge Playwright passed at 360, 768 and 1440 px for guest menu overflow and marketing, plus six staff roles. Verified cart reload, price change, sold-out removal, double click, lost response and retry producing one order, two restaurants, expired and invalid visits, offline banner, REST fallback and socket reconnection. The React guest checked out while authenticated staff API calls drove confirmation through service, UPI recording, ₹251.00 reporting and closure. The original multi-browser QR-to-payment regression passed separately. A cold 360 px menu reached Start dining in 1,473 ms in one simulated 4 Mbps down / 1 Mbps up / 100 ms latency run. No physical phone scan or deployment.
- Open acceptance gaps remain. POST dining/orders only accepts requestId and quote. Menu items omit images and dietary classification. There is no server slug binding. Proposed extensions are in docs/FRONTEND_IMPLEMENTATION_PLAN.md. The UI directs special instructions to staff and avoids invented food information. Phase 4 remains pending.


## 2026-12-15 · Phase 4 staff and waiter service verified locally

- Reviewed Phase 3, v1.2 section 13, the staff wireframe, live Swagger and Nest permissions. Replaced the React floor preview with a restaurant-scoped board and orders queue at /staff/tables and /staff/orders. Added capacity and state filters, session and order drawers, new/active/served views, acknowledgement and resolution, activity, manual ordering, kitchen notes, confirmation, reasoned rejection and serving. Cashiers see a read-only board. The existing console remains accessible.
- Changed frontend/src/features/floor, dining feedback, Workspace, shared API credential updates, money and UUID helpers, and frontend/tests. Socket.IO invalidates scoped REST data and reconnects on credential rotation. The board polls every six seconds during disconnects. Duplicate clicks are guarded. The manual form reuses its request ID on unchanged retries while open.
- With user approval added migration 20261215060000_staff_service and extended backend table, order, menu, kitchen and notification modules. Staff sessions lock the tenant table and expose no guest token. Manual orders lock the session and menu rows, verify prices, use Decimal, record audit and notification entries, preserve guest cart lines and reject altered replays. Rejection reasons are required in React and optional for legacy callers. Updated docs/API.md, docs/FRONTEND_IMPLEMENTATION_PLAN.md and frontend/README.md.
- Backend build and lint, 14 unit tests and 47 PostgreSQL integration tests passed. All seven migrations were present on the isolated database. Prisma found no schema difference. The original Nest client QR-to-payment Edge regression passed.
- Frontend lint, strict TypeScript, production build and 34 Vitest tests passed. The in-place npm ci encountered a Windows lock on Lightning CSS. npm install --no-save restored dependencies and a separate clean npm ci from the same lockfile passed. The two pre-existing Zod comment warnings remained nonfatal.
- Headless Edge tested separate React guest and waiter sessions against Nest. Verified incoming QR order, acknowledgement and resolution, confirmation, kitchen processing, ready and served, waiter billing denial (403), UPI settlement, sales and table turnover. Kitchen and payment writes used authenticated API calls. Verified staff seating, stale manual price conflict, refreshed price, notes and rejection. Verified 360, 768 and 1440 px layouts, keyboard drawer dismissal, socket interruption and polling, all six roles and marketing regressions. A transient proxy reset during navigation prompted pagehide cleanup. Final run exited successfully without the warning.
- Rollout is pending. Migration and updated API were tested on the isolated service only. The existing demo stack was left unchanged. Staff-created visits reserve a table for manual service. Use QR entry first for guest self-service. No physical device, hosted CI or deployment was tested. Guest-entered notes, image and dietary metadata and slug binding remain separate Phase 3 gaps. Phase 5 React kitchen board is next.


## 2026-12-15 Phase 5 kitchen display

- Reviewed Phase 4, the v1.2 kitchen requirements and wireframe, the approved plan, Swagger and Nest permissions. Implemented /kitchen for authorized staff with full screen where supported, three desktop lanes, two-column tablet cards and mobile tabs. Tickets show table, order, quantities, notes and elapsed time. Large actions start preparation and mark ready. Serving from the floor removes the ticket.
- With approval, GET /kitchen/tickets exposes existing startedAt and readyAt values for accurate stage timers after reload. No new migration. Older APIs fall back to ticket age. Shared staff Socket.IO updates refresh on reconnect with six-second fallback polling. Offline and stale-error boards disable actions. Per-ticket locks prevent duplicate writes and conflicts trigger a refresh.
- Local Node 24 verification passed. Clean backend install reported 18 moderate audit findings. Verified frontend npm ci separately from the same lockfile to avoid disturbing the running Vite process. Prisma generation, migration status and drift check passed on isolated Postgres. Both builds and lint passed, frontend typecheck and 40 tests passed, backend 14 unit and 47 integration tests passed. Two existing Zod annotation warnings during bundling.
- Headless Edge passed separate React guest, waiter and kitchen sessions, 360/768/1440 layouts, elapsed timer, double click, reload, offline lockout, notes, competing write, socket interruption, polling, reconnect without duplicates, role guards and marketing regression. Vite logged transient ECONNRESET during socket disruption. React scenario used authenticated API calls for settlement and reporting. Existing QR-to-payment browser regression also passed.
- Verification database stopped with volume retained. Demo stack unchanged. Rollout still needs Phase 4 migration and updated API and frontend. No physical device, hosted CI or staging deployment verified. Earlier guest notes, images, dietary metadata and slug binding gaps remain. Phase 6 cashier and billing is next.


## 2026-12-15 Phase 6 cashier and billing

- Reviewed Phase 5, the plan, v1.2 section 14 and the Nest contracts. Reverified kitchen, waiter and guest workflows. Added /staff/billing and /staff/billing/:sessionId for cashiers, managers and owners. Sessions show service progress and bill requests. Only served orders qualify. Detail shows lines and server amounts with a separate payment panel that stacks at narrow widths.
- With approval, added migration 20261215080000_cashier, tenant-scoped receipt lookup, optional payment reference, owner billing rates and paid-only closure for cashiers. Rates default to zero. The server rounds the discount first and applies tax to the remainder. Existing bills retain their original totals. Guest receipts show the breakdown and omit the payment reference. Rate configuration uses the owner API pending the owner settings UI.
- Cash and external UPI are manual records. Confirmation resets on method or reference changes. Concurrent clicks are locked and failed writes trigger reconciliation without automatic payment retries. Server-confirmed paid receipts can be printed or reopened by session. Demo labeling is on by default. The first browser run found that waiters saw a released table only on polling. Added a post-commit closure event and verified live turnover on rerun.
- Clean backend install and isolated frontend install using the same dependency lock passed. Backend audit reported 18 moderate findings. Generated Prisma client, deployed all eight migrations to isolated PostgreSQL and verified no drift. Builds, lint and typechecks passed, with the two existing Zod annotation warnings. Frontend 45 tests, backend 14 unit tests and 48 integration tests passed. Verified that cashiers cannot close sessions without a paid bill, closed guest order submissions return 401 and paid receipts remain accessible to authorized staff. Stopped the verification database and retained the volume.
- Headless Edge passed the React flow at 360, 768 and 1440 px, including two real settlements, double clicks, a lost UPI response, receipt reload, print invocation and print CSS, release, guest expiry, role guards and owner sales API revenue of INR 300.00. The legacy service browser regression passed. No physical printer, physical device, hosted CI or staging rollout tested.
- Demo stack unchanged. Rollout needs the staff and cashier migrations, regenerated Prisma client and updated API and frontend builds. Earlier guest notes, image and dietary metadata and slug binding gaps remain. Phase 7 owner workspace is next.


## 2026-12-16 Phase 7 restaurant owner workspace

- Reviewed Phase 6 and v1.2 section 16 against the approved plan. Added React overview, menu, tables and QR, team, sales reports and settings. The shared login routes owners and managers to /owner/dashboard. Managers have a read-only roster and cannot open settings. The existing service console remains available.
- Approved migration 20261216000100_owner adds restaurant address, logo URL and dish image URL. The owner editor and guest menu use HTTPS dish images. Profile and rate saves are separate. Staff creation, access changes and deactivation use the existing scoped API. Table codes support authenticated PNG download, preview, browser printing and replacement with confirmation.
- Sales now support optional local=1 with inclusive restaurant-local dates while existing consumers default to UTC. Recharts shows seven daily totals by default. Custom ranges cover up to 366 days. Average means revenue per paid bill. Order counts include rejected orders. The selected period shows the latest 100 orders and ten top dishes. Audit activity shows the latest 100 events across dates. Occupancy, unsettled orders and outstanding bills are live.
- Clean backend install and isolated frontend install from the same lockfile passed. Backend audit reported 18 moderate findings. Prisma generation and deployment of nine migrations to isolated PostgreSQL passed with no drift. Both builds, lint and TypeScript checks passed. The existing Zod annotation warnings remain. Backend 14 unit and 49 integration tests passed, including local midnight boundaries, tenant isolation and image validation. Frontend 51 tests passed. The original service console browser regression passed.
- Final headless Edge suite passed with all six roles, marketing and the real QR-to-sale workflow. Cash and UPI entries appeared in the owner dashboard as INR 300 revenue and INR 150 average. Verified custom dates, zero sales, order history, category creation, dish price and availability persistence, table creation and edits, QR preview, PNG download, print mode and rotation, staff creation, role change, deactivation, manager restrictions, address, name, time zone, tax and discount persistence. Tested dashboard, reports and menu at widths 360, 768 and 1440. Corrected chart overflow and print visibility during verification. Vite logged transient WebSocket resets during the browser suite, which exited successfully.
- Verification database stopped with its volume retained. Demo stack unchanged. Rollout requires the migrations through 20261216000100_owner, regenerated Prisma client and updated builds. No staging, physical device or physical printer test. Image URLs are supported, image upload is outside this phase. Earlier guest notes, dietary metadata and slug binding gaps remain. Phase 8 platform administration is next.


## 2026-12-16 Phase 8 platform administration

- Reviewed Phase 7, the plan, v1.2 section 17 and existing platform contracts. Added /admin/restaurants with authorized summary counts, searchable and sortable directory, access and subscription filters, mobile cards, onboarding and management drawers. Existing /login identifies platform users and separates their verified credentials from staff storage. The legacy platform console still supports handoff.
- Approved migration 20261216000200_platform adds unique slugs, access, manual plan and subscription fields, inclusive UTC trial dates and optimistic versioning. Older clients can omit slug. Existing tenants retain access with UUID slugs and no assumed subscription. Platform workspaces are excluded. Provisioning creates owner, restaurant, settings and audit entry atomically. Detail shows owner emails, activation and up to 20 platform events. Access changes require confirmation. No automated billing, automatic expiry suspension or impersonation.
- Suspension revokes staff sessions, disconnects live updates and blocks staff and guest access. Unexpired guest sessions can resume on reactivation. Platform accounts cannot read tenant orders or operate tenant tools. Tested duplicate rollback, tenant denial, stale writes, trial counts, suspension and reactivation.
- Clean Node 24 backend install and isolated frontend install from the same lockfile passed. Backend audit reported 18 moderate findings. Prisma generated successfully, ten migrations applied in total with no drift on isolated PostgreSQL. Both builds, lint and typechecks passed. Frontend 57 tests, backend 14 unit and 50 integration tests passed. Two existing Zod annotation warnings remained nonfatal.
- Headless Edge verified platform counts, slug validation, onboarding, search, sorting, filters, trial and plan changes, cancelled and confirmed suspension, history, activation, independent new owner login and 403 denial. Checked directory widths 360, 768 and 1440. All six roles, marketing, React QR through owner sales and the legacy browser regression passed. Vite logged transient WebSocket resets during interruption tests.
- Verification database stopped with volume retained. Rollout needs migrations through 20261216000200_platform, generated Prisma client and updated API and frontend builds. Existing demo stack unchanged. Physical devices, hosted CI, staging and deployment remain unverified. Phase 9 release checks are next. Existing guest notes, dietary metadata and guest URL slug binding gaps remain.

## 2026-12-16 Local demo sales API fix

Reproduced HTTP 400 with local=1 on the old API. Backed up the Docker demo database, rebuilt the API image and recreated only the API container. Four pending migrations applied without a reset. Verified ten completed migrations and healthy API. The exact 2026-12-16 sales request via Vite returned 200 with Asia/Kolkata and INR 0.00 revenue. Edge verified owner login, dashboard sales, sales reports and logout. Local demo only.

## 2026-12-16 Workspace navigation cleanup

Removed legacy console shortcuts and route metadata across the React app. Direct /staff access remains available. Updated browser coverage to check native navigation and cashier read-only access. All six roles passed in Edge. Refined Team labels, counts and status badges, then checked the final roster at 360 and 1440 px against the running demo. Lint, 57 frontend tests, typecheck and production build passed. Existing Zod warnings remained. Stopped the isolated test database.

## 2026-12-16 Staff sound notifications

- Added role-based visual notifications, unread bell, optional Web Audio chimes and preview controls for ten service actions. A shared staff socket and REST fallback load the latest 30 events. Initial history is silent and repeated IDs are ignored. Sound preferences are scoped to the restaurant and user on this device.
- Added the approved tableName field to GET /notifications with tenant isolation checks. No migration. Rebuilt local demo API. Verified localhost:5173 login and API health. Documented alert routing and browser limits.
- Node 24 backend npm ci, build, lint, 14 unit and 50 integration tests passed against isolated migrated PostgreSQL. Frontend lint, typecheck, build and 62 tests passed. Edge passed all six roles, guest ordering, retries, reconnects, billing, reports and platform controls. Verified Web Audio notes for new order, waiter call, water preview, ready, served and bill request, mute and silent reload. Nonfatal Zod warnings and transient Vite socket resets appeared. Physical audio output, background delivery and locked mobile devices were not tested. Isolated database stopped with volume retained.

## 2026-12-16 Phase 9 | Local release verification passed, remote staging pending

- Added the Node 24 frontend build and Nginx TLS image, private single-API release Compose stack, isolated rehearsal override, test certificate generator, browser and log checks, CI steps and release instructions in docs/DEPLOYMENT.md. Only the private API opts into one trusted proxy hop for client throttling. No database schema or public API changes.
- Backend npm ci, generate, build, lint and 16 unit tests passed. Ten migrations current on dedicated PostgreSQL 17. All 50 integration tests and the legacy service browser workflow passed. Frontend npm ci in Docker, lint, typecheck, 62 tests and production build passed. Nonfatal Zod annotation and npm dependency warnings remain.
- Two local Edge HTTPS runs passed using fictional tenants, real API-generated QR links, six roles, tenant and permission denials, refresh failure, retries, kitchen reconnect, waiter service, receipt print action, cash and UPI recording, closure and sales reconciliation. Checked 360/768/1440 px layouts, keyboard interaction, exact scan routing, legacy assets, SPA links, CSP, initial assets, WebSocket upgrades and log probe redaction. Cold scan to Start dining took 2272 and 2374 ms at simulated 4 Mbps down, 1 Mbps up and 100 ms latency. Both isolated stacks stopped with volumes retained. Existing demo containers healthy.
- Remote staging target and access pending. No remote deployment, hosted CI run, physical camera scan, printer output, mobile audio or email delivery verified. Public copy approval and prior feature gaps remain open. Production release pending remote acceptance.

## 2026-12-16 Phase 9 follow-up and Phase 3 guest checkout

- Reviewed the nine-phase plan, v1.2 specification, previous results and live API. Implemented approved optional 300-character guest notes using the existing order column. Notes survive an uncertain submission and reload, remain read-only for retry and appear on guest, staff and kitchen orders. Reusing the same request ID with different notes returns 409. No migration required.
- Owner QR preview shows the origin with a warning for loopback or HTTP. The first HTTPS run caught a domain-only URL validator rejecting IP addresses. Fixed and covered localhost, LAN, loopback and scheme rejection. Playwright now decodes the authenticated PNG, compares the actual QR destination and follows it through checkout.
- Kept the three-service single-host design. Added static asset gzip, automatic restart and bounded local log rotation. Verified running policies and documented setup and backup considerations in docs/DEPLOYMENT.md. Updated API and plan notes.
- Node 24 npm ci, backend build, lint, 16 unit and 51 integration tests passed with ten migrations current in isolated PostgreSQL. Legacy browser workflow passed. Frontend Docker npm ci, lint, typecheck, production build and 65 tests passed. Nonfatal Zod build warnings remain. Backend npm ci reported 18 moderate findings in the full tree. npm audit --omit=dev reported zero.
- Final local HTTPS Edge run passed all six roles, 360/768/1440 layouts, QR preview, notes, retry, expiry, isolation, kitchen, service, cash and UPI, print action, table release, reporting, headers, compression, WebSocket and log checks. Cold QR to Start dining took 1633 ms at simulated 4 Mbps down, 1 Mbps up and 100 ms latency. Refreshed the local demo API only and verified notes schema and readiness via Vite. Both isolated stacks stopped with volumes retained.
- Remote staging, real-device camera and audio, printer output, hosted CI, genuine enquiry delivery and public copy approval remain outstanding. Slug-to-token binding and dietary classification still require contract agreement. No server purchased or external deployment performed.

## 2026-12-16 Restaurant demonstration readiness

|Status|Gate|Evidence or remaining action|
|---|---|---|
|PASSED|Menu and dietary classification|Migration 20261216090000_demo_readiness, create/edit/list/catalog and explicit green circle, red triangle and text labels. Existing dishes default to UNKNOWN. Invalid values and foreign updates rejected.|
|PASSED|Restaurant identity|Preserved unique slug index, added format and reserved-name checks in database, API and admin form. QR slug mismatches denied on preview, menu and session creation. Legacy fragment links still work.|
|PASSED|Enquiries and local notification delivery|Consent, contact and field validation, throttling, persistence, retry ID, conflicting replay, mail fallback and lost-response recovery. A local SMTP receiver confirmed one message with the configured test recipient and reference. After-commit delivery uses durable retry timestamps.|
|PASSED|Build and automated tests|Node 24, backend npm ci, Prisma generate and deploy, build, lint including tsc, 16 unit and 53 integration tests. Frontend Docker npm ci, lint, typecheck, build and 66 unit tests. Legacy browser, Vite preview and two HTTPS rehearsals passed. Nonfatal Zod annotations and transient Vite disconnect logs appeared. Production backend dependency audit reported zero.|
|PASSED|Restaurant workflow|Playwright Edge with decoded PNG and real Nest/PostgreSQL. Guest order, waiter confirmation, kitchen notes and preparation, ready, served, bill, cash and UPI recording, receipt action, closure and owner reports reconciled. Verified six roles, tenant isolation, expired sessions, reconnect, duplicate prevention, 360/768/1440 widths. Final cold scan 1639 ms at simulated 4 Mbps down, 1 Mbps up, 100 ms latency.|
|PASSED|Local deployment rehearsal|Production Docker builds, Nginx syntax, TLS using a local certificate, CSP, deep links, health, WebSocket upgrade, logs and compression. Eleven migrations applied on fresh and upgraded DBs with no Prisma drift. First operator creation and refusal to overwrite verified. Isolated stacks stopped, volumes retained. Local demo database backed up before upgrade under ignored .local/fc76ad0380e243c98b6b9dd17d61c469. Demo API and DB healthy, 11 completed migrations and Vite readiness ok.|
|PASSED|Recovery tools|PostgreSQL custom archive restored to a separate drill database, 11 migrations and operator verified after container recreation. Separate disposable test verified age encryption and decryption. Shell syntax checked for backup and VPS instructions. Added daily systemd timer and [VPS guide](docs/VPS_PILOT.md).|
|BLOCKED|Remote deployment and hosted CI|No authorized remote target, public DNS, trusted certificate or CI run. No hosting purchase, domain registration, paid provisioning or remote deployment. Run on approved infrastructure, verify real hostname, networking, HTTPS renewal, health, restart recovery and remote acceptance.|
|BLOCKED|Real email delivery|No provider SMTP credentials configured. Public contact email alone cannot send notifications. Configure SMTP_URL, SMTP_FROM and DEMO_NOTIFY_TO together on an authorized environment. Review any queued requests before enabling delivery.|
|BLOCKED|Scheduled recovery and monitoring|Install timer and recipient on target, verify scheduled backup, off-host transfer, retention, alarms, restore and capacity under representative load. The pilot shares one host and a database account for migration and runtime.|
|MANUAL VERIFICATION REQUIRED|Restaurant device and business sign-off|Use [device checklist](docs/DEVICE_ACCEPTANCE.md) for Android, iPhone, network, audio permissions and physical sounds, live status, real printer, owner reconciliation and mailbox receipt. Review actual recipes, labels, legal/privacy text, contact and pricing with the restaurant before publication.|
|MANUAL VERIFICATION REQUIRED|Dependency maintenance|Full backend install reported 18 moderate findings outside the production audit. Review development tooling updates separately before CI promotion.|

**FAILED** | No outstanding local test failures.

## 2026-12-16 Guest menu customization and live order illustrations

- PASSED | Owner menu supports five sizes and eight extras per dish, including an editable pizza preset. First size uses the dish base price. Preset surcharges are examples. Existing restaurant dishes and prices were left unchanged.
- PASSED | Approved migration 20261216120000_dish_options, tenant-scoped separate cart combinations, selection validation, Decimal pricing, quote conflict checks and frozen labels through kitchen and billing. Manual staff creation uses the base selection. Backed up local demo under ignored .local/38a2cfc9a00842ad8359c5f6dddf2d95, upgraded the local API and confirmed health and 12 migrations. No isolated schema drift.
- PASSED | Responsive guest cards with CSS perspective, photo fallback illustrations and interactive illustrated pizza. SVG and CSS order states follow real events, with motion reduction supported. READY means ready for waiter service. SERVED requires the waiter action. See [pizza](docs/guest-pizza.png), [preparing](docs/guest-preparing.png) and [ready](docs/guest-ready.png).
- PASSED | Node 24 npm ci, backend build and lint, 16 unit and 54 integration tests. Frontend lint, typecheck, production build and 67 tests. Legacy browser, Vite preview, production Docker build and local HTTPS browser workflow passed. Cold guest load 1680 ms at simulated 4 Mbps and 100 ms latency. Checked all six roles, separate pizza lines after reload, exact prices, preparation and tray animations, reduced motion, tenant isolation, billing, reporting and WebSockets. Isolated stacks stopped with volumes retained. Nonfatal Zod annotations, Vite disconnects during reconnect testing and prior development dependency warnings remain.
- MANUAL VERIFICATION REQUIRED | Owners must set actual options, prices and dietary suitability. Confirm animation smoothness and tap targets on physical guest phones. Prior remote deployment and delivery gates remain open.

## 2026-12-16 | Role switching, restaurant logos and private passwords

- PASSED. Explicit sign-out clears the return route. A signed-in user can return only to a permitted workspace. Edge exercised owner sign-out followed by waiter sign-in in the same tab, permitted deep links and forbidden routes.
- PASSED. Platform provisioning supports an optional HTTPS logo URL with preview and directory display. The API rejects supplied owner passwords. A private 30-minute setup email follows a committed creation. Failed delivery leaves the account saved with no known initial password and instructions to retry through Forgot password.
- PASSED. Local SMTP inbox and PostgreSQL coverage includes owner setup, all six work roles, expiry, superseded links, replay, concurrent redemption, prior access and refresh rejection, an unrelated session remaining active and waiter WebSocket disconnection. Only a digest is stored. The React browser suite verified setup, reset and subsequent login. The enquiry test now waits for mail completion before removing its fixture.
- PASSED. Node 24 backend npm ci, Prisma generation and migrate deploy on isolated PostgreSQL, build, lint and type checking, 16 unit and 55 integration tests. Frontend lint, typecheck, 67 unit tests and production build passed. Legacy service browser, React Edge end-to-end and isolated HTTPS Docker rehearsal passed, including disabled SMTP, headers, log checks, WebSocket upgrade and QR through owner reports. Nonfatal Vite socket resets during reconnect checks and build annotation warnings were observed.
- PASSED. Backed up the local demo, updated its API with 20261216153000_password_recovery and verified both routes and readiness via localhost:5173.
- BLOCKED. External delivery needs server-side SMTP_URL, SMTP_FROM and DEMO_NOTIFY_TO plus APP_BASE_URL pointing to the React origin. Local .env still points at the standalone API on port 8080. See docs/DEPLOYMENT.md. No live mail was sent.
- MANUAL VERIFICATION REQUIRED. Confirm a controlled real inbox receives the link on the intended HTTPS domain. Existing accounts retain their passwords until changed. Have owners replace administrator-issued passwords before real use. Prior remote and physical-device acceptance items remain open.

## Local Gmail configuration follow-up
- PASSED. Aligned the SMTP login with the configured sender, removed the duplicate API origin and retained the Vite origin. Recreated the API and verified health and Gmail SMTP authentication through the application transport.
- MANUAL VERIFICATION REQUIRED. Confirm inbox delivery and link opening on the intended device. The verification used SMTP authentication only and sent no test message.

## Demo and pilot verification

Reproduced the original HTTPS job 153354013948 failure locally by delaying the recovery chunk. The old sequence left the recovery email empty with zero POSTs and zero alerts. The revised test targets the recovery form and checks the submitted address and 202 or 503 response before the original UI assertions. CI now runs both mail configurations. Added public free pilot messaging and manual onboarding and acceptance documentation. Remote deployment, external inbox and physical devices require separate evidence.

### Pilot result for 480c077

- PASSED. [Restaurant verification run 49782834895](https://github.com/rakesh7063/Digital_Restaurant/actions/runs/49782834895) completed every step successfully on pilot/recovery-verification-49778130514. Main has not been merged. Repeating the delayed recovery test produced one POST and one alert.
- PASSED. Node 24 builds, lint, type checks, 16 backend unit, 55 integration and 67 frontend tests. Local Windows frontend npm ci hit a Vite file lock. npm install --no-save restored local dependencies and clean npm ci passed in CI. Backend npm ci reported 18 moderate audit findings for follow-up.
- PASSED. Edge and CI Chrome service and React workflows, local inbox invitations, resets and demo enquiries, disabled SMTP HTTPS release, tenant and role boundaries, expiry, socket upgrade, log checks and payment through reporting. Local demo readiness returned ok. No external email delivery inferred.
- PASSED. Restored a rehearsal pg_dump to an isolated PostgreSQL 17 container with 13 migrations, 24 public tables, seven roles and 27 foreign keys. Verified age archive checksum, decryption and byte equality independently. Temporary test stacks stopped with volumes retained.
- BLOCKED by local-only scope. Remote DNS, trusted TLS, VPS migration, scheduled backup execution and off-host restoration remain unverified.
- MANUAL VERIFICATION REQUIRED. Actual inbox delivery and all physical checks in docs/DEVICE_ACCEPTANCE.md remain pending before restaurant sign-off.

## Render and Supabase demo preparation

PASSED locally. Node 24 npm ci (retry after Windows file lock), Prisma deploy and status on isolated PostgreSQL with 13 migrations, backend build, lint, 16 unit and 55 integration tests. Dockerfile.render built React and Nest together. A disposable container using the Render URL fallback on port 10000 passed readiness, Edge home, owner redirect, login, recovery screen, QR entry, API and asset 404s and Socket.IO handshake checks. Existing VPS and local deployment paths remain separate.

PENDING. No hosted database access or Render deployment performed. Follow docs/RENDER.md. The Free service has no working Gmail SMTP delivery. Verify the hosted URL, migrations, operator bootstrap, mail transport and devices before any restaurant rollout.

## Hosted operator verification
PASSED. Created the first platform operator, verified the active role and password hash in Supabase, confirmed login and SUPER_ADMIN identity through the deployed HTTPS API and signed out the verification session. No credentials recorded here.

## 2026-12-17 | Dining fixes verified locally

- Owner Settings sets INR per water delivery, default 0 (complimentary). Paid requests snapshot the displayed price. Acknowledgement and cancellation never charge. Delivery creates a served line under a session lock. Duplicate deliveries conflict. The cashier waits for pending paid water before issuing a bill.
- Guests can apply extras to an existing serving or edit them in the cart. Quote checks prevent stale replacements. Tracking pages display all orders with a visit subtotal. Existing consolidated billing remains server-calculated. The owner address shortcut opens a multiline editor and cashier receipts show the profile address.
- Migration 20261217090000_water_india sets existing restaurant settings and new defaults to Asia/Kolkata. It leaves stored instants and previously issued bills unchanged. The legacy UI requests local sales days. Platform calendar dates use IST.
- PASSED locally. Node 24 npm ci, 14 Prisma migrations, no schema drift, builds, lint, type checking, 16 backend unit, 56 PostgreSQL integration and 68 frontend tests. Legacy browser, React Edge and isolated Docker HTTPS release passed. The HTTPS run preceded a final markup-only restaurant name wrapper, verified in the final React browser run. Browser checks covered two orders, onion, water, a 477.50 UPI receipt and 526.50 sales after a second table. Concurrent resolution, cancellation and re-pricing were covered across the suites. Initial ambiguous subtotal and address/name selector failures were corrected. Local demo backup and API refresh completed. Health reported ok.
- PENDING. No GitHub push or hosted deployment. Render and Supabase remain unchanged. Back up before deploying the migration, then have each owner set the desired price and verify physical devices and printer.

### Four-order visit
PASSED locally. Guest tracking now has a compact status list and links to individual orders. The Edge test placed four guest orders in one session, refreshed during preparation, verified earlier statuses, delivered water and checked one five-line bill for INR 875.50. It verified the paid state and list after reload, session closure, and INR 924.50 across two tables. Frontend lint, typecheck, unit tests, build and browser suite passed. Hosted deployment remains unchanged.

## 2026-12-18 — Owner reporting and guest downloads

- PASSED locally. Today, Yesterday and custom restaurant dates, dashboard metrics, trending paid dishes by quantity with average unit price and gross line sales. Owner and manager CSV uses paginated order placement times and includes all statuses. Printable HTML guest bills show payment state.
- PASSED on Node 24. Backend npm ci, migration deploy to isolated PostgreSQL, both builds, lint and type checks, 16 backend unit, 56 integration and 70 frontend tests. Edge Playwright passed including CSV, paid bill contents, date filtering and responsive layouts. Fixed duplicate download variable during lint.
- MANUAL VERIFICATION REQUIRED for physical phone downloads and printing. No remote deployment performed. No migration needed.

### Trending dishes table, 2026-12-18
Rank medals, dish name, quantity sold, unit price and total sales. Only mixed prices show Avg. using paid line sales divided by units. PASSED locally on Node 24, builds, lint, 16 backend unit, 71 frontend tests, 56 integration and Edge workflow. Initial database setup failed before tables existed. Applied 14 migrations and reran integration and browser successfully. Vite logged WebSocket resets during the passing run. No remote deployment.

### 2026-12-18 — Dish options, actual prices and restaurant branding
Pizza preset limited to pizza names. Trending rows now group by selected dish description and exact paid unit price, replacing averages. Public menu exposes configured logo and address for guest headers and bills. Restaurant staff headers, kitchen and cashier receipts use the restaurant profile. Downloaded HTML references the HTTPS logo.
PASSED locally on Node 24 with migrated isolated PostgreSQL, both builds and lint, 16 backend unit, 56 integration, 71 frontend tests and Edge workflow including coffee, pizza, size with onion, guest logo and downloaded bill. Vite logged a WebSocket reset during the successful run. MANUAL VERIFICATION REQUIRED for physical printing. No deployment.

### 2026-12-18 — Local reporting API refresh and settings feedback
Confirmed stale local Docker API lacked unit prices and returned 404 for reports/dishes. Rebuilt only the API and verified healthy. PASSED in local Edge for Dec 16–18 with six prices, HTTP 200 and 10 CSV lines from four orders. Today alone returned no orders by placement time. Added mismatch feedback and separate success toasts after profile and billing saves. PASSED frontend build, lint, 71 unit tests and isolated Edge workflow including both toasts. Vite reported transient socket resets. No remote deployment.

### 2026-12-18 — Paid dish exports
The placement-only CSV excluded earlier orders paid today. Paid dishes now defaults to payment date with billed prices and both timestamps. All orders placed remains available. PASSED local demo Edge download with two orders, four rows and INR 385 paid today including earlier orders. PASSED builds, lint, 16 backend and 71 frontend unit tests, 56 integration tests including Kolkata date and tenant isolation, and Edge suite covering both modes. Vite logged transient socket resets. Local API rebuilt and healthy. No migration or remote deployment.

## 2026-12-21 — Verified feedback and public menus

- PASSED locally. Added a signed expiring guest feedback token, payment-backed visit and dish ratings, owner complaints and socket alerts, paid 30-day rankings, configurable Top Rated threshold, owner-confirmed Google destination and browse-only public QR. See docs/API.md. No subscription or payment automation changes.
- PASSED locally. Node 24, Prisma generation and deploy on isolated PostgreSQL with 15 migrations current, backend and React builds, type checks, lint, 16 backend unit, 61 integration and 73 frontend tests. The original npm install stalled in Prisma postinstall on Windows. Retried npm ci with lifecycle scripts disabled, then ran explicit Prisma generation and verified native dependencies via the suites.
- PASSED locally. Built-in browser workflow and React Edge tests covering post-closure dish rating, owner complaint transitions, QR decoding and public menu permissions. Fixed an ambiguous onboarding name selector by asserting both header and QR names. Vite reported transient socket resets during navigation. No tests disabled.
- CI baseline PASSED on main and render-demo. See GitHub Actions for the feature branch result after push.
- MANUAL VERIFICATION REQUIRED for physical phones, printing and the real Google destination. The owner confirms the listing. No external Google ownership lookup, live deployment or production migration performed.

## 2026-12-21 — Mobile menu and paid receipt UI

- PASSED locally — Frontend lint, type checking, 73 unit tests, production build, backend build and React Playwright suite with isolated migrated PostgreSQL. Vite reported a large bundle and transient WebSocket resets during navigation. All browser checks completed.
- PASSED locally — Menu filters at 320–1440 px, restaurant styling, paid-only print and PDF with session revalidation, Google link in receipts and hidden actions after closure. Inspected HTML print layout and rendered PDF. A 90-line sample spanned five pages.
- MANUAL VERIFICATION REQUIRED — Physical phones, printer and each restaurant’s real Google listing. External logos require cross-origin permission for PDF embedding.
- Local changes only. No API or schema changes. Backend unit and integration suites were not rerun for this UI change.

## 2026-12-22 — Automatic settlement and private onboarding

- PASSED locally — Exact full payment atomically records payment, releases the table and resolves pending service requests. Unpaid and duplicate submissions are rejected. Guest ordering credentials stop working. The original React guest tab can reload, print, download, review and rate its own paid items for 24 hours after payment, subject to a seven-day proof expiry from check-in. This replaces the earlier before-closure restriction.
- PASSED locally — Restaurant address, owner name and Indian mobile on provisioning, private owner settings, staff mobile and joining date, role-scoped roster and self contact. Owners manage managers. Managers manage operational staff only. Invitations use private single-use setup email. Audit entries and deactivation revocation verified. Existing accounts retain their credentials and can fill missing contacts.
- PASSED — Node 24 backend npm ci, Prisma generation and migration on isolated PostgreSQL, builds and lint/type checks, backend unit 16/16, PostgreSQL integration 61/61, frontend unit 73/73, service browser and React Playwright suites. Final Playwright exit 0. Fixed a stale-quote test race and immediate receipt refresh on server disconnect. Kept authentication rate limits intact and verified invitations with the local SMTP inbox.
- PASSED — Rebuilt local Docker API, verified 20261222090000_account_contacts and database readiness. Local React preview on 127.0.0.1:4173. Vite large bundle warning and test inbox module warning remain.
- MANUAL VERIFICATION REQUIRED — Real mail delivery, physical devices and printers. Remote rollout and CI for these changes have not run. No changes to Render or Supabase.

## 2026-12-22 — Private visit comments and mobile receipt experience

- PASSED locally — Animated payment, dish rating and restaurant farewell with reduced-motion support. Optional private owner note up to 500 characters for any score. Existing complaint process retained. Google posting remains customer-controlled, with a single optional link after completion or Skip. No guest print button and no review prompt in the PDF. Cashier printing retained.
- PASSED — Node 24 npm ci, Prisma generation and migration on isolated PostgreSQL, builds, lint, type checks, backend 16 unit and 61 integration tests, frontend 79 tests, service browser and full React Playwright workflows. An intermediate browser run lost its preview during a rebuild. The complete run against the final build exited 0. Nonblocking Vite bundle and test inbox module warnings remain.
- PASSED — Local Docker migration 20261222105000_private_visit_comment and health, both local preview entry points current. Visually checked 360px sample screens and a sample PDF download on an isolated HTTPS preview using an explicitly pinned test certificate.
- MANUAL VERIFICATION REQUIRED — Trusted HTTPS on the phone from check-in and real Android/iPhone downloads. HTTP LAN downloads are disabled with an explanation. No cloud rollout or external Google posting performed.

## 2026-12-22 — Optional Share on Google

- PASSED locally — A submitted note can be previewed and copied with explicit opt-in before the guest opens Google. Skip, no note or refresh leaves the link available without a clipboard action. Permission denial offers manual selection. No private text is included in the destination.
- PASSED — Frontend lint, type checking, build, 79 unit tests, full React Playwright suite and phone-width smoke checks with an intercepted review destination and simulated clipboard. Both existing previews serve the updated build. Vite emitted transient socket reset and bundle-size warnings.
- MANUAL VERIFICATION REQUIRED — Actual phone clipboard and Google handoff with the restaurant’s trusted HTTPS domain. No public review posted. Frontend only, no backend or database changes for sharing.

## 2026-12-22 — Public landing page redesign

- Updated the homepage with two locally served, generated WebP images, a four-stage sample order, animated transitions, the original product screenshots and free pilot invitation. The interactive sample creates no orders.
- PASSED locally — Frontend lint, type checking, production build, 79 unit tests and full React Playwright suite using disposable PostgreSQL and a test inbox. Marketing checks covered demo progression, replay, navigation and enquiry submission at 360, 768 and 1440 px. Verified no horizontal overflow at 320, 360, 768, 1024 and 1440 px and checked reduced motion in Edge.
- Both local previews served the current build. Nonblocking bundle size and transient proxy warnings remain. No backend changes or remote deployment. Physical device review remains manual.

## 2026-12-22 — Pilot menu workbooks

- **PASSED** Owner-only Excel template, import preview, downloadable row errors, separate missing-category approval, confirmation, completion counts and category or full exports in batches of 500. Stable tenant codes update dishes in place. The menu catalog honors display order. Documented in README and docs/API.md.
- **PASSED** Node 24 backend clean install, Prisma generation and migration status, build, lint with type checking, 18 unit tests, 64 integration tests against disposable PostgreSQL, and the backend browser suite. Tests cover file limits, invalid prices, duplicate codes and names, formula handling, scope, modified files, stale previews, concurrent confirmations, rollback and preservation of customization. A 500-dish workbook imported and exported with unchanged rows on re-preview. Production dependency audit reported zero vulnerabilities.
- **PASSED** Frontend lint, type checking, 81 unit tests, production build and Playwright with isolated SMTP. Owner template download, actual upload, category approval, selected export and re-import passed. Both table and read-only public QR menus displayed the imported dish. Vite reported a bundle-size warning and intermittent WebSocket resets during browser testing. Reconnect assertions passed.
- **PASSED** Local Docker HTTPS rehearsal including PostgreSQL migrations, all-role Playwright, disabled SMTP, WebSocket upgrade and log checks. Temporary services stopped. Local demo API rebuilt, all 18 migrations current, API and database healthy. Independent openpyxl save and read-back retained both sample rows.
- **BLOCKED** GitHub Actions for these changes requires a push. The user requested local changes only. No remote branch or deployment was changed.
- **MANUAL VERIFICATION REQUIRED** Check dropdowns and save an edited workbook in the restaurant's spreadsheet application before its first live import.

## 2026-12-22 — Sample Menu compatibility

PASSED. Accepted Sample Menu, reordered headers, INR and preparation aliases. Ignore conditional formatting rules while rejecting formula cells and ambiguous headings. The original TadkaTap workbook returned 18 valid rows and zero errors in an isolated authenticated preview. No import was confirmed. Backend build, lint, 19 unit tests and 64 integration tests passed. Local Docker API rebuilt and healthy. No remote deployment.

## 2026-12-23 — Public schema security audit

- **PASSED locally** Reviewed all 25 models and 18 historical migrations. Added 20261223090000_private_prisma_tables without editing prior migrations. The read-only audit found RLS active for 26 of 26 tables on fresh PostgreSQL 17 including Prisma history, no policies, no effective API grants and no application views or routines. No Supabase Data API client dependency found.
- **PASSED locally** Simulated anon, authenticated and service_role grants, column revocation, default grants, direct read denial, ordinary-role RLS read/write denial after temporary regrant, populated upgrade under a non-superuser owner and continued owner writes. A deliberate extra unprotected table failed the CI assertion, which passed after RLS was enabled. The HTTPS rehearsal used a separate cluster without Supabase roles.
- **PASSED locally** Node 24 npm ci, Prisma generate, migrate and status (19 migrations), builds, lint and TypeScript checks. Backend 19 unit and 68 integration tests, frontend 81 tests, backend browser and Playwright with test mail and isolated Docker HTTPS with SMTP disabled. Covered table QR and sessions, guest ordering, waiter, kitchen, billing, feedback, tenant isolation, Excel import/export, owner and platform. WebSocket and log checks passed. Vite emitted bundle warnings and transient development proxy disconnects.
- **BLOCKED** New hosted CI and production rollout have no approval. Prior render-demo f2a17f0 passed GitHub Actions run 51037359862. No push, production migration, hosted data access or dashboard change.
- **MANUAL VERIFICATION REQUIRED** Follow docs/DATABASE_SECURITY.md and docs/supabase-audit.sql. Review hosted ACLs, incident evidence, owners, backups and third-party consumers, disable Data API, obtain approval and recheck Security Advisor after migration. Separate runtime credentials are designed only. The current trusted Prisma owner bypasses RLS and depends on Nest tenant checks.

## 2026-12-24 — AI menu onboarding

Created ai-enhanchment at render-demo 4ca9082. Added owner-only OpenRouter photo transcription, editable review and one-click duplicate removal with undo. Existing Excel validation and signed confirmation handle writes. Dish generation provides a private preview and restaurant-scoped WebP storage with publication through normal Save. Migration 20261224120000_dish_photos enables RLS and revokes public Data API grants.

PASSED locally with Node 24 and disposable PostgreSQL 17 — 20 migrations and repeat deploy, backend build and lint, 19 unit tests, 69 integration tests, backend service browser suite, frontend lint, typecheck, 83 unit tests, production build and Playwright including owner scan, duplicate handling, import and image preview. Paid OpenRouter responses were simulated. Database writes, cross-tenant denial, upload validation and linked image delivery were exercised locally.

MANUAL VERIFICATION REQUIRED — configure a privately held capped OPENROUTER_API_KEY and check live results with a sample photo and dish. No live provider results, hosted migrations, CI or deployment verified. Discarded previews remain stored, so monitor database usage.

## 2026-12-24 — Live OpenRouter check

Key authenticated against the filtered catalog. BLOCKED — the provider excluded both GPT-4.1 Mini OCR endpoints because verified Zero Data Retention was required. The previous image model was retired. Switched to openai/gpt-5.4-image-2 and verified the provider excluded its sole endpoint under the same account policy. No live OCR or generated image was produced. Privacy settings unchanged. Synthetic input only, disposable PostgreSQL. PASSED — backend build, 13 management integration tests including sanitized HTTP 424 handling and frontend typecheck.

## Live OCR retest after OpenRouter settings change

PASSED — capped output at 8192 tokens after the provider rejected the default maximum with HTTP 402. Live GPT-4.1 Mini transcribed three synthetic dishes with correct prices and dietary classifications. Signed preview and confirmation imported all three on disposable PostgreSQL. Provider reported $0.0005108. Backend build and 13 menu management integration tests passed. BLOCKED — the image endpoint still returned an account ZDR exclusion and the authenticated catalog had no OpenAI image-output model. No live photo was generated. No hosted restaurant data changed.

## Live image access retest

The authenticated OpenRouter catalog now includes openai/gpt-5.4-image-2. BLOCKED — one synthetic Masala Dosa request returned HTTP 402 requiring at least USD 1.00 in available balance for image output. The app returned 424. No image was produced or published. Guest photo verification remains pending.

## 2026-12-24 — Free menu scanning

Free browser OCR is the default. The frontend serves Tesseract.js, WebAssembly and English, Hindi and Bengali language packs from the same origin on demand. Photos remain local in free mode. Owners can compare photos, correct text, add missed dishes and resolve duplicates before submitting rows to the existing workbook preview. Paid OpenRouter OCR requires explicit selection and has no automatic fallback. Image generation is hidden and the API defaults to disabled. Saved image URLs remain supported.

PASSED locally — backend build and lint, 19 backend unit tests, 69 integration tests against disposable PostgreSQL, backend browser workflow, frontend lint/typecheck and 85 tests. Playwright passed including real local OCR, duplicate handling, workbook preview and zero paid scan requests from the free flow. The optional paid scan was simulated. After that browser build, the parser was adjusted for Bengali prices joined to names and the new regression passed. Production-policy browser checks read synthetic English, Hindi and Bengali samples after fixing language asset loading. Loading English first corrected a missed leading price digit in a mixed-language test.

MANUAL VERIFICATION REQUIRED — test actual printed menus and owner devices. Review every price and dietary label. Multi-column or blurry photos may need cropping or manual edits. No hosted deployment or live AI calls for this change.

## Owner menu photo import — streamlined interface

Removed provider, pricing and technical setup text from the owner scanner. Owners select a language and up to three photos, review the dishes, resolve duplicates and confirm. Scanned previews hide generated codes and Excel instructions. Photos stay local. The optional provider endpoint remains separate from this UI.

PASSED — frontend production build, type checking, lint, 85 frontend tests and full Playwright suite with real browser photo recognition through confirmed import on disposable PostgreSQL. No provider upload occurred. Verified 360px layout in browser emulation. Hosted deployment and physical device checks were not performed.

## Automatic menu scan fallback

Browser recognition runs first. Only pages without a dish and positive price, including failures to initialize or recognize, are resized and sent together to the existing owner-only OpenRouter endpoint. Successful local rows are retained, and owners see which pages need manual review if online recognition fails. One scan action, no provider selector or automatic paid retry. Partial recognition can still miss dishes or misread prices.

PASSED locally — frontend production build including typecheck, lint, 90 unit tests and Playwright against isolated PostgreSQL. Browser OCR and import were real. The online response was simulated and the multipart request contained only the unreadable page. No new live provider charge, hosted deployment or physical device test.

## 2026-12-24 — Menu photos and direct table ordering
- PASSED locally. Edge flagged both supplied posters for fallback. Separate live OpenRouter scans returned 31 dishes and 15 placeholder lines. Confirm prices in INR and replace placeholder names before import. No sample menu was saved.
- PASSED on Node 24. Both builds and lints, backend 19 unit and 69 integration tests on isolated PostgreSQL, frontend 91 tests and Playwright including QR to payment and reporting.
- PASSED locally. An experimental Docker API returned 410 on session start and lacked menu scanning. Archived the local database, replaced only the API with this branch and verified the additive dish photo migration, matching LAN bundle, readiness and route guards. Rebuild the API when switching branches.
- MANUAL VERIFICATION REQUIRED. Rescan the table QR on the physical phone. Hosted services unchanged.

- OpenRouter 424 diagnostic: Docker key matched local configuration. Provider probes from Docker returned HTTP 200 for a blank test and both original menus together. Combined output counted 47 instead of 46 rows. Verify separately. Original upstream 403/404 detail unavailable.

- Menu photo picker and review — PASSED locally. Separate selections append up to three pages. Added page preview, removal, duplicate checks, review filters and stale preview protection. Frontend 92 tests, lint and build passed. Edge 360px selection, enlargement and removal passed without horizontal overflow. Physical device testing pending.

## PR #3 — Scanner QA, 24 December 2026

- PASSED locally — Unpriced or ambiguous text stays editable. Recognized descriptions attach to the previous dish. Bengali and Devanagari digits, rupees, grouped prices, labeled sizes, incomplete pairs and repeated lines have regression coverage. Size prices travel through validated workbook column K and become Decimal surcharges only for new dishes.
- PASSED locally — Provider responses require numeric source pages. Reordered or incomplete fallback preserves unmatched local rows. Warnings require owner acknowledgement before workbook preview. External processing is disclosed. Tests use simulated provider replies, including missing identifiers.
- PASSED locally — Rolling 24-hour global and tenant reservations share a PostgreSQL transaction lock and existing audit records. Default budgets are 2000 and 200 US cents respectively. Attempt reservations are 10 cents per scan batch or 100 per optional generation. These do not reconcile invoices. Keep a provider-side spending cap.
- PASSED locally — Cleanup checks restaurant scope, age and references, uses locked batches of 50 and rechecks before deletion. Item writes and photo validation share transactions. No historical migrations or grants changed.
- PASSED locally — Node 24 npm ci, Prisma generation, migrations, RLS fixture, non-superuser upgrade and denial probes on isolated PostgreSQL 17. Backend build, lint, 19 unit and 69 integration tests across nine suites including all public tables and grants. Backend service browser completed through table turnover.
- PASSED locally — Frontend build, typecheck, 100 tests across 14 files and lint. Two redundant regex escapes were corrected after lint failed, then lint, tests and types reran successfully. Playwright passed QR, cart, kitchen, waiter, cashier, owner, Excel, platform and role checks with test SMTP. Separate Docker build and HTTPS rehearsal passed with SMTP disabled, including route precedence, headers, assets, WebSocket 101 and log privacy. Used isolated project tadkapr3https with fresh certificates. Local evidence in ignored .local/pr3-*.log, qa3-*.log and final3-*.log.
- MANUAL VERIFICATION REQUIRED — Review ambiguous OCR and compare all pages against originals. Unknown headings can appear as incomplete rows. No OCR can detect every omission. New provider response format and pricing filters were exercised with mocks, not a paid live request. No hosted database changes, production deployment or remote CI run.
