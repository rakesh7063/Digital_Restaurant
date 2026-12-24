# PostgreSQL security and Supabase release gate

## Findings on render-demo

The source baseline f2a17f0 has 18 migrations and 25 models. The initial migrations create public and use unqualified relations. The Prisma URL must target public. No mapped tables, other application schemas, application views, generated sequences, stored routines, triggers, RLS or explicit ACL changes were found in those migrations. The PostgreSQL catalog on a fresh deployment confirmed the inventory below. Hosted drift, exposure and past data access require separate verification.

- **Critical exposure risk** Public tables had no RLS. Actual REST or GraphQL exposure depends on dashboard settings, schema exposure, inherited privileges and object grants. A scanner warning alone does not establish data access. Treat accounts, recovery and session digests, contacts, enquiries, bills and operational data as sensitive.
- **Privilege concentration** Both Docker entrypoints run migrations and Nest with the same database identity. Owner access bypasses ordinary RLS. The application must enforce restaurant isolation even after this fix.
- **Authorization hardening** Staff JWTs require HS256, restaurant-api issuer, staff audience, expiry and UUID user, session and tenant IDs. The database checks the session, expiry, revocation, active user, enabled restaurant and live roles. Global guards check tenant selectors and roles. Protected requests now reject body tenant selectors as well. Platform administration requires SUPER_ADMIN and ordinary tenant routes exclude it. Staff creation limits manager delegation. Socket.IO derives rooms from verified credentials and rechecks recipients. Public menus use the enabled restaurant slug, while dining operations require separate table/session credentials. Feedback requires a distinct token, settled bill and recent payment. Strict receipt claim validation prevents missing identifiers from disappearing from Prisma filters. Excel confirmation now pins issuer and algorithm and requires expiry and a UUID replay ID. Outstanding old previews must be regenerated.
- **Tenant boundaries** Tenant records use restaurant-qualified queries and composite references between scoped entities. Restaurant is the root. Role and DemoEnquiry are global. Login, recovery, guest resolution and platform operations require explicit global lookup paths. A direct Prisma owner connection can read across tenants. There is no database guarantee against a compromised server credential.
- **Data API dependency** React uses Nest HTTP and Socket.IO. Nest uses Prisma with PostgreSQL and parameterized SQL. Neither app uses supabase-js, PostgREST, Supabase Auth, Supabase Realtime or GraphQL. Check other consumers of the same project separately.

## Inventory and migration

`20261223090000_private_prisma_tables` applies to these public tables only.

| Domain | Tables |
| --- | --- |
| Identity and settings | Restaurant, RestaurantSettings, Role, User, UserRole, RefreshToken, StaffProfile |
| Catalog and dining | MenuCategory, MenuItem, RestaurantTable, TableSession, CartItem |
| Operations | Order, OrderItem, KitchenTicket, KitchenTicketItem, ServiceRequest, Notification |
| Settlement | Bill, BillItem, Payment |
| Feedback and administration | VisitRating, DishRating, AuditLog, DemoEnquiry |
| First-order verification (migration 20) | PendingOrderRequest, including separate request and visit digests. No API grants or policies. |
| Prisma | _prisma_migrations when present |

The migration enables RLS without FORCE, adds no policies, and revokes all table privileges including column privileges from PUBLIC and existing anon, authenticated and service_role. The service role can bypass RLS, so ACL removal matters. It also revokes public-schema default grants on future tables, sequences and functions for the deploying creator. It fails on unexpected owners, existing policies, missing models or residual effective API privileges. Locks use a five-second acquisition timeout. No application records are rewritten. It does not edit managed schemas, other owners or unrelated public objects.

Schema-local revocation cannot cancel global defaults, including PostgreSQL's built-in PUBLIC function execution. For a dedicated creator only, after reviewing other schemas, revoke global default EXECUTE on functions from PUBLIC and any explicitly granted API roles. Revoke EXECUTE on existing application routines individually in their creation transaction. Avoid exposing security-definer functions. Fix their search path and explicitly qualify objects when unavoidable. Prefer private schemas or security-invoker views on PostgreSQL 15+. Review grants on views independently. Review schema CREATE, role memberships and all object creators. Never blanket-revoke privileges from managed Supabase services.

New migrations must enable RLS and revoke API grants in the same transaction as table creation. CI checks every public table including tables outside Prisma, flags policies and unexpected views, routines or sequences, and tests simulated API defaults, direct denial and a populated upgrade. CI fixtures create cluster roles and belong only on disposable PostgreSQL.

## Before any hosted change

1. Obtain explicit approval. Pause auto-deploys. A push or restart with the new image can run migrations. Confirm the project, schema, backup retention and actual restore procedure. Take a fresh private database backup and rehearse restoring it to a separate protected database. Save current ACLs, ownership, memberships, default privileges, policies and row counts privately.
2. Run [the read-only catalog audit](supabase-audit.sql) privately as the deployment identity. Check the 26 original objects plus PendingOrderRequest if migration 20 is present and compare with the inventory. Investigate extra schemas, policies, views, security-definer routines, grants via membership and creators. Confirm the API connects as the actual table owner and no table has FORCE enabled. Stop if ownership differs or any other app relies on the affected defaults.
3. After checking other consumers, in Supabase Dashboard select the correct project, open **Integrations → Data API** and turn off **Automatically expose new tables** if available and **Enable Data API**. Save and verify the status. Prisma still uses the PostgreSQL connection. Keep REST and GraphQL disabled through recovery. See [Supabase guidance](https://supabase.com/docs/guides/api/securing-your-api).
4. Review access logs for unexpected Data API reads or writes. If exposure is suspected, preserve evidence, assess incident scope and follow the incident response process for revocation, secret rotation and notifications. RLS cannot undo previous disclosure.

## Approved release and recovery

Use a quiet maintenance window, a private secret store and a direct or session-mode connection. Never put credentials in Vite variables, command arguments or logs. Rehearse against a restored staging copy first. From backend with Node 24 run the following only against the approved target.

```sh
npm ci
npm run generate
npx prisma migrate status
npm run migrate
npx prisma migrate status
```

The first status may report pending migrations. Proceed only if the expected security migration is the sole pending change. Coordinate one migration runner with the Docker startup commands. Do not run development migration, seed, reset or schema push on hosted data.

Re-run the audit. Require RLS on all 27 objects after migration 20 (26 before it), no permissive policies, no effective API or PUBLIC table or column grants, unchanged business row counts and no unexpected defaults or public routine access. Check health, two-restaurant separation, table QR through payment, feedback, owner Excel round trip and platform operations. Verify dashboard Data API status, check Supabase Security Advisor again and retain dated evidence. Hosted remediation is pending until this evidence exists.

On failure stop rollout and keep the Data API disabled. A failed SQL transaction rolls back its ACL and RLS changes. Check catalogs and Prisma history before using `npx prisma migrate resolve --rolled-back 20261223090000_private_prisma_tables` only on a confirmed failed and fully rolled-back migration. Fix the precondition and retry under approval. For an already committed change, roll back the application image first and restore the verified owner connection. Prefer keeping RLS and grants hardened. If an approved database reversal is essential, use a reviewed forward migration derived from the private before-state, restoring only changed settings for named tables and creator defaults while external access remains disabled. Never mark successful migrations rolled back, delete history, blanket-disable RLS or restore broad API grants as a startup fix. Verify again before reopening traffic.

## Least-privilege role design for a separate rollout

The current release retains the compatible owner path. The following split needs a separately tested application change. No new production login or unrestricted policy is installed.

| Identity | Intended capabilities |
| --- | --- |
| tadkatap_migrator | Dedicated owner of application objects and Prisma history. CONNECT, USAGE and CREATE on the application schema. No superuser, BYPASSRLS, role creation or database creation. Only an isolated release job receives its secret. |
| tadkatap_runtime | Separate LOGIN, NOINHERIT, NOSUPERUSER, NOBYPASSRLS, NOCREATEDB, NOCREATEROLE, NOREPLICATION. CONNECT and schema USAGE only plus explicit per-table DML. No owner membership, SET ROLE path, schema creation, Prisma history, DDL, TRUNCATE, REFERENCES, TRIGGER or grant options. |
| API roles | No application object privileges or membership in either identity. |

Start runtime grants with SELECT for required fields, Role read-only, AuditLog append-only, order and payment line inserts and reads, targeted UPDATE for state transitions, and DELETE only for menu categories/items, restaurant tables, cart lines and role assignments as used by the service. Include privileges needed by locking reads. Validate Prisma RETURNING, nested writes and upserts in staging.

Before switching, remove migrate-on-start from runtime entrypoints and use a release-only secret for Prisma deploy. Introduce transaction-local verified tenant context for every scoped operation, including reads, background work and sockets. Restrict runtime policies to the matching tenant with both USING and WITH CHECK, failing closed without context. Use a trusted server transaction boundary, since a writable custom setting alone cannot authenticate a caller. Keep narrowly reviewed capabilities for login, onboarding, QR resolution, enquiries and platform administration separate. Test pool reuse, denied cross-tenant writes and global workflows under the non-owner login before cutover. Simply changing DATABASE_URL to a non-owner today would break default-denied access. See [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) and [default privilege scope](https://www.postgresql.org/docs/current/sql-alterdefaultprivileges.html).
