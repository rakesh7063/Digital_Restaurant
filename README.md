# Digital Restaurant

**A multi-tenant restaurant SaaS application for QR ordering, kitchen service and billing.**

Guests scan a table QR code, choose dishes and follow their order on a phone. Waiters, kitchen staff and cashiers work from the same dining session. Owners can see what sold and what remains unpaid without collecting separate updates from each team.

[Frontend tour](#frontend-tour) · [Quick start](#quick-start) · [Modules](#modules) · [System design](#system-design) · [Development and testing](#development-and-testing)

## What the pilot delivers

The goal is to take a table from its first order to a paid bill with fewer missed requests and less re-entry. Each restaurant manages its own menu, tables, team and sales data.

- **Guests** can order without creating an account, send a service request and check progress.
- **Service teams** can confirm orders, coordinate preparation and serving, then issue a bill from served items.
- **Owners** can change prices and availability, manage staff access and review paid sales separately from open bills.

The **free pilot** is manually managed. Select **Request Demo** on the public website to submit an enquiry. A platform administrator creates the restaurant and controls activation and suspension. Pilot restaurants get the MVP features available to their assigned roles. There is no subscription checkout, automatic renewal or automatic trial expiry. Cashiers record payments collected at the restaurant.

## Ratings and public menus

Use **Owner → Overview → Guest feedback and public QR** to review ratings, manage complaints and print a menu code. Set `APP_BASE_URL` to the externally reachable React origin before printing. In local development this is usually `http://localhost:5173` on the development machine. Use your public HTTPS origin for restaurant devices.

| QR type | Where to put it | What guests can do |
| --- | --- | --- |
| Public menu at `/menu/:restaurantSlug` | Shop window, social profile or flyer | Browse, search and filter the menu. This link carries no ordering credential. |
| Table QR | The assigned table | Start dining, place orders, request service and view the bill. |

After payment, the original guest tab offers five stars, an optional private note to the restaurant owner (500 characters) and Skip. A guest who submits a visit score can optionally rate each purchased dish once. The rating window ends at the earlier of 24 hours after settlement and seven days after the session started for newly issued tokens. Keep the same browser tab open after the table closes. Manual staff-only visits have no guest feedback credential.

- **1–2 stars** open an owner complaint and trigger a live notification. The owner can acknowledge, investigate and resolve it.
- **3 stars** enter the owner review list. **4–5 stars** count as positive experiences.
- **Best Seller** marks up to three dishes by paid, served units in the trailing 30 days. **Top Rated** requires an average of at least 4 and at least five verified ratings by default. Owners can change the minimum count. Unrated dishes have no score.
- **Google reviews** are optional and independent. Owners must check the Google Business Profile destination and confirm it before saving. A single optional link appears on the farewell screen after any rating or Skip. Notes remain private and the PDF contains no review prompt. The app never submits reviews to Google.

Apply migration `20261221090000_ratings` with the existing Prisma deployment flow before starting the updated API. Test with a fresh table session. See [rating contracts](docs/API.md#verified-feedback-and-public-catalog) and [device checks](docs/DEVICE_ACCEPTANCE.md).

### Private contacts and invitations

Apply the contact migration with `npm run migrate` in backend before starting the new API. Existing users can sign in with their current credentials. Configure SMTP and APP_BASE_URL for private, single-use password setup emails. If sending fails, restore email service and use Forgot password with the invited address.

- Platform administrators enter the restaurant address, owner full name, Indian mobile number and email in New restaurant. Owners can complete their own details under Settings → Private owner contact.
- Owners can manage all staff under Team. Managers can add, edit and deactivate waiters, kitchen staff and cashiers in their restaurant. Only owners can manage managers. Use a ten-digit Indian mobile number with optional +91.
- Staff can open My contact details in navigation. Personal phone numbers are private. Restaurant addresses are public.
- Deactivation revokes current sessions. Reactivation requires a new login. Use Forgot password if the original invitation expired.

### Guest receipts and restaurant promotion

Recording full payment automatically closes the session and releases the table. A failed or partial payment leaves the session open. The original guest tab can use **Download bill PDF** during the feedback window, including after refresh. The app rechecks payment before download. Printing remains available to cashiers. On a phone, use a trusted HTTPS URL from the first scan. The PDF button is disabled on insecure Wi-Fi addresses. See docs/DEVICE_ACCEPTANCE.md. A new scan starts a separate visit. The PDF is created in the guest browser. If the restaurant logo host blocks cross-origin access, the PDF retains the restaurant name and address without the logo.

Owners can use **Overview → Guest feedback and public QR → Copy menu link** to share a browse-only menu. Use HTTPS for clipboard access on phones. The visible public URL can also be copied manually.

To offer Google reviews, sign into the Google Business Profile for the correct location and choose **Read Reviews → Get more reviews → Copy**. Follow [Google’s review link instructions](https://support.google.com/business/answer/16816815). In **Review settings**, paste the restaurant’s own Google review URL, check that it opens the right listing, confirm and save. Repeat per restaurant. After rating or skipping, the guest can tap **Share on Google**. A guest who submitted a note can opt into **Copy my note when I share** and preview the text. The note is never included in the review URL. Google handles sign-in and the guest pastes, edits and publishes their own review. If clipboard access fails, guests can copy manually or continue without the note. Refreshing clears the in-memory copy option while keeping the review link available.

## Frontend tour

### Guest experience

| Choose a dish | Follow preparation | See when food is ready |
| :---: | :---: | :---: |
| ![Mobile pizza selection with dish options](docs/guest-pizza.png) | ![Guest order in preparation](docs/guest-preparing.png) | ![Ready order on the guest screen](docs/guest-ready.png) |

### Restaurant workspaces

| Dining room | Cashier counter |
| :---: | :---: |
| [![Staff table and service view](docs/floor.png)](docs/floor.png) | [![Cashier billing view](docs/counter.png)](docs/counter.png) |

The React app routes staff to their permitted workspace after sign-in. The waiter view focuses on tables and incoming orders, the kitchen board on active tickets, and the owner dashboard on sales and restaurant setup. The screenshots illustrate the workflow. Layouts can differ between the React app and the older built-in clients.

## Bulk menu changes in Excel

Sign in as the restaurant owner and open **Menu**. Managers retain the existing single-dish tools.

1. Choose **Download Template** for a new menu. Read **Instructions** and replace the sample dishes. The older **Sample Menu** sheet also works with its original column order. For an existing menu, choose **Export Excel** and optionally select categories. Each download holds up to 500 dishes. For larger menus download every batch before editing.
2. Keep existing item codes intact. For a new dish, assign a unique code such as `DOSA-01`. A code identifies the same dish even after a rename, price change or move. Never reuse a code for another dish.
3. Choose **Import Excel** and preview a plain `.xlsx` file up to 2 MiB. Check new, updated and unchanged rows. Download the error report and correct every invalid row before proceeding.
4. Review the changes, approve any missing categories and confirm within 15 minutes. If the menu has changed, export again before retrying. Check the completion counts and scan the menu QR.

Blank optional fields clear saved values. Absent dishes, customization options, order history and ratings stay intact. Availability controls ordering. Lower display numbers appear first within each category. Existing dishes receive stable codes when the migration runs. Apply `npm run migrate` in `backend` before starting the new API. See the [Excel API](docs/API.md#menu-workbooks) for fields, limits and audit records.

## Database security

TadkaTap connects to PostgreSQL through Nest and Prisma. Keep the Supabase Data API disabled for a dedicated project. The private-table migration enables default-deny RLS on 25 application tables plus Prisma history and removes API grants. The compatible Prisma owner still bypasses RLS, so tenant authorization remains mandatory in Nest. Read the [security audit, preflight and rollback guide](docs/DATABASE_SECURITY.md) before deploying. Render can run migrations automatically on startup.

## Quick start

Install **Git**, **Node.js 24 with npm**, and **Docker Desktop** or Docker Engine with Compose v2. Start Docker and leave ports 8080 and 5173 available.

### 1. Start PostgreSQL and the API

Run these commands in a fresh checkout. If you already have the repository, start in its root directory. Skip the initializer if `.env` exists. It generates local credentials and refuses to overwrite the file.

```sh
git clone --branch main https://github.com/rakesh7063/Digital_Restaurant.git
cd Digital_Restaurant
node infrastructure/init-env.cjs
docker compose up -d --build --wait
docker compose ps
```

The API applies pending Prisma migrations before it starts listening. Check [readiness](http://localhost:8080/api/v1/health/ready), [liveness](http://localhost:8080/api/v1/health/live) or [Swagger](http://localhost:8080/api/docs).

### 2. Create a local demo restaurant

```sh
docker compose exec -T api node dist/database/demo.js
```

Save the printed `accounts` and `menu` URL privately. Each run creates a new fictional restaurant and random passwords. Reuse your first set of accounts across restarts. To test platform administration separately, run `docker compose exec -T api node dist/database/demo.js --platform`. Both commands are for development and tests only.

### 3. Start the React frontend

From the repository root in a second terminal, run the following commands. Keep this terminal running.

```sh
cd frontend
npm ci
npm run dev
```

| Open | How to use it |
| --- | --- |
| [Public website](http://localhost:5173/) | Explore the product and the demo enquiry form. |
| [Staff sign-in](http://localhost:5173/login) | Enter a generated email and password. Start with the restaurant owner. |
| Guest menu | In the printed `menu` URL, replace only `http://localhost:8080` with `http://localhost:5173`. Keep the complete `/api/v1/dining/scan#…` suffix. |
| [Built-in staff console](http://localhost:8080/staff) | Use the older client served directly by NestJS when Vite is stopped. |

Vite proxies API and Socket.IO traffic to port 8080. For QR links generated for the React app, set `APP_BASE_URL=http://localhost:5173` in the root `.env` and recreate the API with `docker compose up -d --no-deps --wait api`. A phone treats localhost as the phone itself. See the [device checklist](docs/DEVICE_ACCEPTANCE.md) before a restaurant demo.

### 4. Walk a table through service

Use separate browser profiles for the guest and staff to keep sign-ins independent.

1. **Guest** — Open the menu link, start dining, add a dish and submit the order.
2. **Waiter** — Open **Orders**, check the selection and confirm it.
3. **Kitchen** — Start preparation and mark the ticket ready. Enable audio in the browser if you want sound alerts.
4. **Waiter** — Mark the food served. Try a second order before requesting the bill.
5. **Cashier** — Issue the bill, check the served items, record the payment method and print the receipt.
6. **Owner** — Check the sales report against the payment and confirm the table is available for the next party.

Stop Vite with Ctrl+C. Run `docker compose down` from the root to stop the API and database. The named PostgreSQL volume persists. On the next start, repeat the Compose startup and `npm run dev`. Rebuild the API after backend changes to avoid serving an older API to the new UI.

## Modules

| Area | Backend module | What it does |
| --- | --- | --- |
| Guest experience | `feedback` | Verifies settled visits, records scores, handles complaint transitions and supplies the public menu and owner QR. |
| Pilot onboarding | `enquiry` | Saves consented demo requests, issues a reference and retries configured email notifications. |
| Platform | `admin` | Provisions restaurants, tracks pilot status and audits activation and suspension. |
| Access | `auth` | Verifies identities, refreshes sessions, checks roles and handles private password setup and recovery links. |
| Restaurant setup | `restaurant` | Stores the business profile, time zone and billing rates. |
| Team | `staff` | Manages staff profiles, role assignments and active access. |
| Menu | `menu` | Manages categories, dishes, pricing, dietary labels, availability, sizes and extras. |
| Dining room | `table` | Manages tables, QR codes and dining session boundaries. |
| Guest cart | `dining` | Resolves the QR context, updates the cart and calculates the current quote. |
| Orders | `order` | Handles guest and staff orders, confirmation, rejection, serving and safe retries. |
| Kitchen | `kitchen` | Creates tickets and tracks preparation and ready times. |
| Service | `notification` | Routes waiter calls, bill requests and order updates to the relevant users. |
| Counter | `billing` | Builds an itemized bill from served lines with applicable tax and discounts. |
| Payments | `payment` | Records cash, UPI or card payments and settles the bill. |
| Management | `reporting` | Shows sales, payment methods, popular dishes, open balances and order history. |
| Operations | `health` | Exposes liveness and readiness endpoints for service checks. |

## Tech stack

| Layer | Technology |
| --- | --- |
| Web UI | React 19, TypeScript, Vite, Tailwind CSS, React Router, Lucide and Recharts |
| Data and forms | TanStack Query, Zustand, React Hook Form and Zod |
| Application | Node.js 24, NestJS, TypeScript, REST, Swagger and Socket.IO |
| Storage | PostgreSQL 17, Prisma ORM and versioned SQL migrations |
| Verification | Jest, Supertest, Vitest, Testing Library, Playwright and GitHub Actions |
| Deployment | Docker Compose, Nginx for the release frontend and reverse proxy, optional SMTP |

## System design

The backend is a **modular monolith**. One NestJS process hosts the business modules. They share PostgreSQL and coordinate changes within database transactions.

```mermaid
flowchart LR
  Guest[Guest phone] --> Web[React web app]
  Team[Restaurant staff and owners] --> Web
  Admin[Platform administrator] --> Web
  Web -->|REST and Socket.IO| Proxy[Vite locally or Nginx in release]
  Proxy --> API
  subgraph API[NestJS application]
    Access[Authentication and tenant checks] --> Service[Tables, menu and orders]
    Access --> Management[Administration and reporting]
    Service --> Kitchen[Kitchen and notifications]
    Service --> Counter[Billing and payment]
  end
  API -->|Prisma| DB[(PostgreSQL)]
  API -->|Invitations, recovery and enquiries| Mail[SMTP]
```

- **Tenant boundaries** — The server derives restaurant access from verified staff or dining sessions. Restaurant-scoped queries and composite keys keep business records associated with their tenant.
- **Order accuracy** — The API calculates prices using decimal amounts. Checkout retries reuse the request ID and quote to prevent duplicate orders after a lost response.
- **Live service** — The server dispatches events after a transaction commits. Clients refresh through REST and can poll when the socket disconnects.
- **Billing accuracy** — Bills retain the served line prices. Reports distinguish when orders were placed from when payments were recorded.

Read the [high-level design](docs/HLD.md), [module boundaries](docs/MODULES.md), [database model](docs/DATABASE.md) and [API reference](docs/API.md).

## Development and testing

### Run NestJS on the host

This is an alternative to the containerized API. Stop any other API on port 8080 first. From the repository root, use the local `.env` created above. The development override publishes PostgreSQL only on `127.0.0.1:55438`.

```sh
docker compose -p restaurantdev -f docker-compose.yml -f infrastructure/dev.yml up -d --wait db
cd backend
npm ci
npm run generate
node --env-file=../.env node_modules/prisma/build/index.js migrate deploy
npm run build
npm run lint
npm test
npm run dev
```

### Verify changes

Use a dedicated local test database. Check `DATABASE_URL` before migrating or running tests. Exported environment variables take precedence over env files. Never run fixtures against a pilot or production database.

| Directory | Checks |
| --- | --- |
| `backend/` | With the test database URL exported, run `npm run migrate` and `npm run test:integration`. |
| `frontend/` | Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. |
| Browser workflow | Build both projects first. Set `NODE_ENV=test` and the test database URL. Run `npm run test:e2e` in `frontend/` and `node --env-file=../.env test/service.browser.mjs` in `backend/`. Use Edge or set `BROWSER_CHANNEL=chrome`. |

On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`. See the [verification workflow](.github/workflows/ci.yml) for the full sequence.

## Pilot operations

Keep credentials in server environment variables. Never commit `.env`, paste generated credentials into issues or put secrets in `VITE_*` variables. Configure `SMTP_URL` and `SMTP_FROM` for invitation and recovery emails. Set `DEMO_NOTIFY_TO` for enquiry notifications. A saved enquiry confirms storage only. Verify delivery separately.

- [Demo walkthrough](docs/DEMO_GUIDE.md) · [Frontend development](frontend/README.md)
- [VPS setup and recovery](docs/VPS_PILOT.md) · [Deployment and pilot activation](docs/DEPLOYMENT.md#pilot-activation)
- [Security](docs/SECURITY.md) · [Physical device acceptance](docs/DEVICE_ACCEPTANCE.md)
- [Project progress](PROGRESS.md) · [Roadmap](docs/ROADMAP.md)

## Menu photo scanner

Owners can open **Menu → Scan menu photos**. Choose up to three clear JPEG, PNG or WebP pages. **Scan & preview** runs Tesseract.js on this device using locally hosted English, Hindi or Bengali language packs. If recognition fails, confidence is low, or the text suggests merged columns, missing prices or incomplete rows, the app sends only the affected photos in one request to the server for OpenRouter processing. This may use credits. Use clear single-column photos, headings on their own lines and one price per line. For difficult layouts, check all columns against the original. Replace placeholder names and enter prices in rupees before importing. No currency conversion is performed. Review the extracted text, rebuild rows or add missed dishes. Descriptions can be entered manually. Preview sends the editable rows through the existing workbook validation. Check every dish, category, description, price and dietary label against the printed menu. Leave uncertain labels as Unknown. Check the prices for each printed size. Clear Half/Full or Small/Large pairs import as choices on one new dish. Unclear amounts require manual correction. Compare flagged pages before accepting the preview.

**Resolve duplicates** keeps existing dishes and the first scanned copy with the same category and dish name, ignoring case and extra whitespace. Check differing prices and rename distinct variants first. Undo is available immediately. Review spelling differences manually. **Preview import** runs the Excel checks. Approve any missing categories and confirm. New dishes receive stable codes and start available. Use Excel for deliberate updates.

Dish image generation is disabled. Existing photos and HTTPS image URLs still work.

Configure OPENROUTER_API_KEY on the server to enable online recognition. If online scanning fails, owners can review the local results and add missing dishes. There is no automatic paid retry.

### Scanner spending and cleanup

Set AI_RESTAURANT_DAILY_CENTS (default 200) and AI_GLOBAL_DAILY_CENTS (default 2000) on the API. Values are whole US cents. Zero blocks new requests. To override one restaurant set AI_DAILY_CENTS_<restaurant UUID with hyphens replaced by underscores> in the API process environment. Explicitly pass any override through your deployment configuration.

The database serializes reservations across API instances over a rolling 24 hours. A scan reserves 10 cents for the entire batch. Optional image generation reserves 100 cents. Failed calls still count. These are conservative application budgets, not provider invoice reconciliation. Keep a provider key spending limit as a backstop. Do not put API keys in frontend variables.

Owners can call POST /api/v1/menu/photos/cleanup to remove up to 50 unattached generated photos older than seven days per run. Generation also runs cleanup. The operation checks menu and branding references and never accesses external image storage.
