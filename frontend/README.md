# Table service frontend

Use Node 24. Start the existing Nest API on port 8080 as described in the root README. From this directory run `npm ci` and `npm run dev`. Open http://localhost:5173/login with an existing staff account. API_ORIGIN can override the proxy target in a local .env file. Keep secrets out of all VITE_ variables.

The Vite entry at / is the public website. The /book-demo form saves a consented enquiry and returns a reference. A mail draft is offered on failure. /privacy and /terms are draft notices.

Set `VITE_DEMO_EMAIL` in frontend/.env.local to a verified public business mailbox before starting Vite or building. Vite embeds the address in public assets. Never put credentials there. This setting controls the public contact link. SMTP delivery uses private backend settings only. Use an example.com public address with SMTP disabled for browser tests.

The API's own root remains the previous service console. The proxy keeps /api, /socket.io and the exact /staff endpoint and scripts on Nest. React workspaces use the sidebar for navigation. The legacy console remains available directly at /staff. Both clients use the same sessionStorage token pair because the server supplies rotating tokens as JSON. Never log it. Logout clears browser state even if remote revocation fails. The server checks every protected operation.

## React guest ordering

Use the existing table QR from the staff Tables tool. On the Vite origin, the exact path `/api/v1/dining/scan#<code>` loads React. For local testing change only the origin of the generated link to http://localhost:5173 and preserve the fragment. The original Nest origin continues to serve the existing guest client. New QR links use the backend APP_BASE_URL. For a deployed React site, set that to its public HTTPS origin and route the exact scan path to the SPA before proxying the remaining API paths. Existing printed codes keep their original origin.

The compatibility route `/r/:slug/table/:token` accepts the same opaque code. Tenant and table are resolved exclusively by Nest. Nest verifies the supplied slug against the QR owner for preview, menu and session creation. Prefer fragment links to keep codes out of server access logs. React replaces the entry URL with /guest/menu. Use one tab per dining party. A different scan in the same tab clears the previous visit and its recovery key.

Start dining to open a session. Cart edits and subtotals come from the API. If checkout loses its response, Retry same order reuses the original request ID and quote, even after reload. Order tracking, requests and the bill use a guest-only socket with REST fallback. Contact the waiter directly for allergies or instructions. Checkout accepts optional kitchen notes. The owner can configure photos and dietary classification on the menu.

## React staff service

Use the updated Nest build and migration `20261215060000_staff_service` before testing the React floor. From backend with the intended local database configured, run `npm run generate`, `npm run migrate` and `npm run build`. Restart the updated API using the project setup instructions. An older running API lacks the new POST endpoints.

Owners, managers and waiters can open /staff/tables or /staff/orders. Select an available table to start a staff session, or use a current QR session. A staff-created session occupies the table without giving the operator a guest credential. Use QR entry first if guests also need access. New manual orders enter the same confirmation queue as guest orders. Keep the drawer open for a retry after a network error. If you close or reload, check the queue before starting another order. The cashier floor is read-only. Use /staff/billing for cashier operations.

### Staff notifications

Click **Enable sound** in the workspace header. On narrow screens, tap the muted speaker. A short chime confirms activation. Open the bell and choose **Preview alert sounds** to hear the patterns available for your role. Opening the bell clears the unread count for this tab. Muting keeps visible alerts enabled.

- Waiters hear new orders, waiter calls, water and bill requests, dishes ready for service, served or rejected orders and recorded payments.
- Kitchen staff hear newly confirmed tickets. Cashiers hear bill requests, served orders, issued bills and recorded payments.
- Managers and restaurant owners receive all of these alerts. Platform and guest screens do not subscribe to staff alerts.

Sound preferences are saved per restaurant and staff account in this browser. After a reload, interact with the page to resume sound. Keep one staff tab open per device to avoid duplicate chimes. Background tabs, locked screens and device audio restrictions can prevent sound. This is in-app audio with no system push notifications.

The first fetch loads history silently. New events use the staff socket with six-second polling during outages and a fifteen-second reconciliation interval otherwise. The bell filters the latest 30 restaurant events by role. A batch plays at most the latest three relevant alerts to limit overlapping audio.

### Platform administration

Apply migration 20261216000200_platform, regenerate Prisma Client and rebuild both apps. Use /login with a SUPER_ADMIN account to open /admin/restaurants. The directory supports name or slug search, filters and sorting. New restaurant creation provisions its owner in the same transaction. Apply 20261216153000_password_recovery and configure mail before onboarding. Enter an optional HTTPS logo URL and confirm the owner email. Only the recipient gets a private password setup link. If delivery fails, restore mail and use Forgot password on /login. Existing accounts keep the shared login route. Verified platform sessions use a separate per-tab storage key.

Choose Manage to review owners and recent platform changes. Save a manual plan or trial, or confirm an access change. Trial dates are inclusive in UTC. Access is independent of subscription state. Suspension immediately signs out staff and pauses guest access. Reactivation allows still-valid guest sessions to resume. No automatic billing or tenant impersonation is provided.

### Owner workspace

Apply migration 20261216000100_owner and rebuild the API and frontend. Sign in at /login as a restaurant owner or manager. The overview at /owner/dashboard shows today's totals in the restaurant time zone and a seven-day chart. Select dates for a custom period of up to 366 days. Occupancy, unsettled orders and outstanding bills always show the current state. /owner/reports also shows the latest 100 orders in the selected period and an independent activity log.

Manage categories, dishes and availability at /owner/menu. Use /owner/tables for seating and QR codes. Replacing a code invalidates existing printed copies. The team roster at /owner/staff is read-only for managers. Only owners can change staff access or edit /owner/settings. Use public HTTPS URLs for logo and menu images. The settings page saves profile and billing rates separately.

### Cashier

Apply 20261215080000_cashier and rebuild Nest before opening billing. Cashiers, managers and owners select a session, generate one bill after all active orders are served, verify the server total, then confirm cash or external UPI already received. No money is collected online. After an interrupted response, refresh and check the receipt before retrying. Print the paid receipt and close the session to release the table. The session detail URL can reopen a paid receipt after closure.

Receipts carry a demo label by default. Set VITE_DEMO_RECEIPTS=false only for a live build. The owner can configure discount and tax through PATCH /api/v1/restaurant/billing. Both start at zero. See [API details](../docs/API.md).

## Verification

Run `npm run lint`, `npm test` and `npm run build` (includes strict typecheck). The Playwright check uses the production bundle, a temporary Nest listener, Edge by default and a dedicated local PostgreSQL test database. Set BROWSER_CHANNEL to chromium to use an installed Playwright Chromium. Build backend and migrate the test database first. The script loads the repository .env for missing server settings. Ensure DATABASE_URL points to a disposable local test database before starting.

In PowerShell from frontend after configuring the test database and backend settings, run

```powershell
$env:NODE_ENV = 'test'
npm run test:e2e
```

### Kitchen display

Open /kitchen with kitchen access. Choose Start preparing on a confirmed ticket and Mark ready after cooking. Ready tickets remain until floor staff mark them served. The board uses the restaurant time zone and server timestamps for each stage. Older APIs only support ticket age. Full screen is available on supported browsers.

Socket.IO changes refresh the board. REST polling runs every 15 seconds while connected and every 6 seconds during socket interruptions. Offline mode pauses writes. After a conflict, check the refreshed ticket before acting again.

The browser test creates its own tenants and removes only their records. It runs React guest ordering against a generated QR path and fragment, uses separate React waiter, kitchen and cashier sessions and checks sales and guest expiry. It also exercises a second restaurant, a lost response, price and availability conflicts, Socket.IO interruption and responsive layouts. The full existing QR-to-payment regression runs separately from backend with `node --env-file=../.env test/service.browser.mjs` in the same test environment. See [the plan](../docs/FRONTEND_IMPLEMENTATION_PLAN.md) for later gates.


## Existing browser clients
Nest serves both interfaces from the same origin. No separate frontend server, npm install or build step is required. Restart the app after local asset changes.

- Open /staff or / for the staff workspace. The navigation follows the authenticated user's roles. ui.js handles session rotation, API calls and shared controls. operations.js implements service, kitchen, billing and reports. manage.js handles menus, people, settings, QR codes and platform administration.
- Use the QR link from Tables to open the diner interface. It reads the QR fragment, renders the catalog and enables ordering after check-in. Both interfaces use Socket.IO with REST polling as a fallback.
- UI money values are INR decimal strings from the server. Manual payment confirmation does not charge a card. Use separate browser profiles or independent tabs when demonstrating different staff accounts.

See [demo instructions](../docs/DEMO_GUIDE.md).
