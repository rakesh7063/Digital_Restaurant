# Restaurant SaaS frontend implementation plan

Baseline is the December 15 review of the supplied v1.2 specification, live /api/docs-json, Nest controllers, architecture docs and existing staff and dining clients. Each row is a delivery gate, not a completion claim. Keep the operational clients available throughout migration. Prioritize the dining transaction over additional marketing polish.

## Screens, access, API map and acceptance by phase

Paths in the API column are relative to /api/v1. O and M mean restaurant owner and manager. All grants are subject to server authorization. A multi-role user gets the union of permitted links within one context. SUPER_ADMIN gets platform only.

|Phase and routes|Audience and layout|API and verification gate|
|---|---|---|
|1 Foundation / and /login|Public entry, separate staff sign-in card and role shells|POST auth/login, refresh and logout under auth, GET auth/me then restaurant. Verify inline validation, session restore, coordinated rotation, expiry, safe return, 403, tenant cache clearing, keyboard operation, responsive menus and working links into current tools. No identity fetch on public or guest pages.|
|2 / #features #how-it-works #pricing /book-demo /privacy /terms|Public header, split hero with real product preview, feature grid, four steps, proposed ₹999/month/outlet, FAQ, contact and footer|Verify every CTA, mobile menu, anchor focus, validation and actual enquiry delivery. No invented claims or trial promises.|
|3 /r/:slug/table/:token /guest/cart /guest/orders/:id|Anonymous mobile guest, table header, search, category chips, food cards, sticky cart and status timeline|Existing dining/scan#code, dining/preview, dining/sessions, dining/session, dining/menu, dining/cart and cart/items/:id under dining, dining/orders and /:id, dining/requests and dining/bills. Verify scan without registration, quantity, notes, price changes, sold out, duplicate submission, own order only, waiter and bill calls, summary and rescan on expiry. Strip secret from history.|
|4 /staff/tables /staff/orders|O M waiter, cashier read-only table view. Status tiles, filterable floor grid, session drawer, order queue and service actions|tables, orders, orders/:id with confirm/reject/serve, requests and requests/:id/resolve, notifications. Verify availability, manual entry, decisions, conflicts, service resolution and cross-tenant denial.|
|5 /kitchen|Kitchen staff O M, full-screen new/preparing/ready board, 3 columns to 2 to mobile tabs|kitchen/tickets and /:id/start and /:id/ready. Verify table, quantities, instructions, elapsed timers, large actions, transition constraints, disconnect banner, polling and reconnect without duplicates.|
|6 /staff/billing and /staff/billing/:sessionId|Cashier O M, session list with itemized bill and payment panel|bills, bills/:id, payments, tables/sessions/:sessionId/close. Verify server totals, cash and external UPI, double-submit prevention, receipt print, settlement and table release.|
|7 /owner/dashboard /owner/menu /owner/tables /owner/staff /owner/reports /owner/settings|O M, owner-only settings and staff writes. KPI row, Recharts sales, popular dishes, management tables and forms|reports/sales, reports/audit, orders, tables and /:id/qr, qr.png and qr/rotate, menu/categories, menu/items, staff, restaurant. Verify dated revenue, order count, average, occupancy, history, menu availability, QR rotation, staff grants and settings persistence.|
|8 /admin/restaurants|Super admin, isolated platform summary and searchable list with onboarding form|admin/restaurants. Verify owner creation, restaurant provisioning, status, subscription and trial controls, totals and tenant isolation.|
|9 Release|All routes|Build one bundle. Serve over HTTPS with SPA fallback for the exact /api/v1/dining/scan route and otherwise after /api, /socket.io and legacy /staff assets. Verify deep links, CSP, redaction, refresh expiry, access denials, mobile/tablet/desktop and real QR → kitchen → payment → close in staging before deployment.|

## Application boundaries

- frontend/src/main.tsx mounts Router and Query provider. app/ owns the route and permission registry. layouts/ owns marketing, guest, staff, owner, kitchen and admin navigation. features/auth/ owns validated forms and session lifecycle. Add features/marketing, dining, floor, kitchen, billing, owner and admin as delivered.
- components/ui/ holds local shadcn primitives. Compose shared feedback, confirmations, skeletons, filters, tables and status indicators around them. Use Inter, Lucide, 8px rhythm, 16px body, 14px labels, white cards, navy #13334A, teal #0F766E, canvas #F5F8F7 and ink #243747. Minimum 44px actions, visible focus, text with color, 360/768/1440px gates.
- lib/ owns same-origin fetch, runtime contracts and Query cache. Use Swagger DTOs where supplied and validate undocumented responses against Nest with Zod. Scope keys by restaurant and user. Clear on identity changes. Keep UI preferences only in Zustand. Use separate guest token, cart and session keys. Never pass credentials in redirect parameters. Prefer HttpOnly refresh when supported.
- On 401 rotate once, on 403 deny, on 409 reload current state, on 429 wait, on network or server errors offer retry. No blind business write retries. In phase 5 connect Socket.IO /updates with staffToken or diningToken, invalidate on changed, refetch after reconnect, poll REST every 5–10 seconds during outages, disconnect on logout.
- frontend/tests and colocated tests exercise components, API and browser flows. Every phase runs clean install, typecheck, lint, Vitest, production build, relevant Playwright tests and backend regression checks. Record evidence and outstanding gates in PROGRESS.md.

## Missing dependencies and proposed contracts

These are proposals requiring backend or product agreement. Preserve live contracts until approved.

- Auth currently returns JSON tokens only. Add HttpOnly Secure SameSite rotation and CSRF handling for cookie migration. Publish response schemas in OpenAPI. Confirm brand, legal copy and pricing. The owner supplied the public email for the Phase 2 mailto fallback. Verify delivery separately before launch. POST public/demo-requests now saves validated consented requests with a retry ID. SMTP delivery is optional. Verify the target mailbox before launch.
- QR currently uses a fragment. Slug routes verify the slug and code together on the server. Menu items support photos and explicit vegetarian, non-vegetarian or unknown classification. Guest checkout notes were approved and implemented. See [API contracts](API.md) for validation, persistence and replay rules.
- Phase 4 backend extensions were approved and implemented in migration 20261215060000_staff_service. See [API contracts](API.md) for staff seating, manual orders and notes, rejection reasons and request acknowledgement. Guest checkout retains its existing requestId and quote contract.
- Add server tax/discount breakdown, receipt branding, payment reference and idempotency support. Extend reports with local date range, daily series, averages and item rankings as needed.
- Add platform summary and audited restaurant status, trial end and plan mutations, with enforcement for disabled accounts. Never simulate changes locally.

