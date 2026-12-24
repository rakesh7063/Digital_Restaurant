# Deployment and recovery

> **Database release gate** — Both Docker entrypoints migrate on startup. Before pushing to an auto-deployed branch, follow the [database security preflight and recovery guide](DATABASE_SECURITY.md). Confirm a tested backup, table ownership and API isolation. Apply the migration only after explicit approval. The separate runtime role is a design for a later cutover.

For a new pilot follow the [VPS guide](VPS_PILOT.md) and [device acceptance sheet](DEVICE_ACCEPTANCE.md). Keep the local rehearsal separate from the pilot.
Use Node 24. From the repository root run `docker build -f backend/Dockerfile -t restaurant-api .` so the image includes frontend/dining and frontend/staff. The Dockerfile-specific ignore file restricts the build context. The runtime uses the node user. Compose targets a single local instance. It connects through the private db hostname and overrides DATABASE_URL. Use a hex POSTGRES_PASSWORD. Changing the environment does not rotate credentials in an initialized volume.

For production supply NODE_ENV=production, PORT=8080, LOG_LEVEL=info, HTTPS APP_BASE_URL and CORS_ORIGIN, JWT secrets and expiry values through the deployment environment. Set a TLS-enabled DATABASE_URL for an external database when running the image independently. Run npm run migrate once with migration privileges before starting the application with node dist/main.js under restricted credentials. Terminate TLS at the ingress. Route traffic only to ready instances. Never apply the development override in production.

## Backup and restore drill
Run from the project root against the intended Compose project. Use a fresh filename and an unused restore database. The archive stays binary even in Windows PowerShell.

```sh
docker compose exec -T db pg_dump -U restaurant -d restaurant -Fc -f /tmp/restaurant.dump
docker compose cp db:/tmp/restaurant.dump ../restaurant.dump
docker compose cp ../restaurant.dump db:/tmp/restore.dump
docker compose exec -T db createdb -U restaurant restaurant_recovery
docker compose exec -T db pg_restore --exit-on-error --no-owner -U restaurant -d restaurant_recovery /tmp/restore.dump
docker compose exec -T db psql -U restaurant -d restaurant_recovery -c 'SELECT count(*) FROM _prisma_migrations'
```

Encrypt archives off host, restrict access and rehearse restores periodically. Compare row counts and run readiness against the recovered copy before considering a cutover. Keep the original volume intact.

## MVP runtime
Use a single application replica for process-local event delivery and throttling. Forward /socket.io/ WebSocket upgrades and long-polling traffic alongside /staff and /api. The staff and guest pages require no separate web host. Configure the QR origin before printing codes. Run the development demo generator only against disposable or local data.

## Phase 9 release rehearsal

Use Docker Compose v2+, Node 24, OpenSSL and Edge (or set BROWSER_CHANNEL=chrome). Run from the repository root with no competing Compose variable overrides. The existing local demo can stay up. Reserve loopback ports 8443 and 55439. The browser harness needs the compiled backend to create and clean up fictional tenants.

```sh
npm --prefix backend ci
npm --prefix backend run generate
npm --prefix backend run build
npm --prefix frontend ci
node infrastructure/rehearse.cjs
docker compose --env-file .local/rehearsal/stack.env -p restaurantphase9verify -f compose.release.yml -f infrastructure/staging.yml up -d --build --wait
node infrastructure/check-release.cjs
docker compose --env-file .local/rehearsal/stack.env -p restaurantphase9verify -f compose.release.yml -f infrastructure/staging.yml down
```

Run the generator only on first use. It creates random credentials and a seven-day self-signed certificate under ignored .local/rehearsal. Keep stack.env with the retained database volume. Renew the local certificate after expiry by running the following command from the project root with the rehearsal stopped. Never reuse the local key or environment remotely.

```sh
openssl req -x509 -newkey rsa:2048 -nodes -days 7 -subj "/CN=127.0.0.1" -addext "subjectAltName=IP:127.0.0.1" -keyout .local/rehearsal/tls/privkey.pem -out .local/rehearsal/tls/fullchain.pem
```

The release runner pins the local certificate in Chromium and trusts the test certificate for the Node child process. It uses the actual generated QR destination including its fragment. It checks route precedence, headers, initial assets, guest isolation, authentication, role access, kitchen recovery, settlement, reports, WebSocket upgrades and log redaction. Compare the recorded cold guest load with the 3000 ms target. The readiness probe inside Nginx checks reachability only. Run the down command even after failure. Preserve volumes.

## Authorized remote staging

Use a distinct Compose project and an isolated database. Use compose.release.yml alone. The staging.yml override exposes a local fixture database and is exclusively for the loopback rehearsal. Supply settings through a protected environment file outside the repository.

- Set APP_BASE_URL to the exact public HTTPS origin without a trailing slash. It drives both CORS and generated QR links. Set HTTPS_BIND to the approved host IP and port, for example 192.0.2.10:443. The default is loopback only.
- Mount a dedicated directory via TLS_DIR containing fullchain.pem and privkey.pem for that hostname. Reload Nginx after certificate renewal. Expose only TLS. Keep API and PostgreSQL private. The API trusts one proxy hop because Nginx overwrites the forwarded address. Revisit this setting before introducing another proxy.
- Use independent random hex values of at least 32 bytes each for POSTGRES_PASSWORD, JWT_ACCESS_SECRET and JWT_REFRESH_SECRET. Only VITE_DEMO_EMAIL and VITE_DEMO_RECEIPTS are public build inputs. Supply the approved contact and keep demo receipts enabled for rehearsal. Rebuild the web image after changing public inputs.
- Back up before changes. The API image runs pending migrations at startup. Keep the previous image digests and review migration compatibility before rollback. Retain data and restore into a separate database if needed.
- After authorization, start the stack using the target environment and verify readiness, the certificate chain, CSP, WebSocket upgrade, deep links, role denials, refresh expiry and logs. Use isolated fictional restaurants. Scan an actual generated QR with a phone, order, accept, prepare, serve, request the bill, record a sample payment, print, close, confirm table availability and reconcile the owner report. Check tenant isolation, tablet and desktop layouts, audio and delivery to the approved demo mailbox. Record the target, image versions, measurements and evidence before requesting production approval.

## Low-cost single-host pilot

Start with one Linux VM, a public DNS name and a trusted certificate. Use one shared API and PostgreSQL instance across restaurants. Serve the static app and WebSockets from Nginx on the same host. Build images on a development machine or CI if the VM has limited memory. The release stack uses no additional queue, cache, hosted database or separate frontend service. The three services restart unless explicitly stopped. Docker rotates each service's local logs at 10 MB and retains up to three files. Nginx compresses static JavaScript and CSS for clients that accept gzip.

For a fresh authorized pilot, use the remote settings above and a dedicated project name. The following commands assume the source is available and the machine can build the images. Always use the same project name and protected settings file when restarting to retain the database volume.

```sh
docker compose --env-file /etc/restaurant/pilot.env -p restaurantpilot -f compose.release.yml config --quiet
docker compose --env-file /etc/restaurant/pilot.env -p restaurantpilot -f compose.release.yml up -d --build --wait
docker compose --env-file /etc/restaurant/pilot.env -p restaurantpilot -f compose.release.yml ps
```

Before sharing a code, check the guest destination under Tables & QR, then scan the downloaded PNG on a separate phone. A loopback address points back to the phone itself. Changing APP_BASE_URL requires recreating the API and reprinting affected codes.

One host is a single point of failure. Budget for off-host encrypted database backups, test restoration, monitor disk and memory usage and schedule certificate renewal. Check application health and order latency during a representative peak before adding restaurants. Do not use the local test fixture generator on a pilot database.

## Private setup links and password recovery

1. Apply the Prisma migrations through 20261216153000_password_recovery and release both clients and API together.
2. Set APP_BASE_URL to the trusted public HTTPS origin serving the React app. In local development with Vite use http://localhost:5173. The standalone API port 8080 does not serve the React reset page. Keep the proxy fallback for /reset-password and /forgot-password.
3. Configure SMTP_URL with a TLS-capable mail account and percent-encoded credentials, SMTP_FROM with the authorized sender, and DEMO_NOTIFY_TO with the demo enquiry recipient. Keep them server-side. Password links go only to the relevant account email. Disable mail-provider link tracking for these messages. Restart the API after changes.
4. With a controlled inbox, create a restaurant and confirm receipt of the setup email. Choose a password, sign in, then use Forgot password. Confirm the new password works, previous sessions lose access and a reused link fails. Verify the sender, host and spam folder. Do not save screenshots of tokens.
5. If mail is disabled or the setup send fails, the restaurant remains saved. Restore delivery, then have the owner use Forgot password. Never create a second restaurant to retry. A recovery request returns a generic acknowledgement even for unknown emails. Monitor API warnings and mail provider errors for failed delivery.

## Pilot activation

Use [the VPS runbook](VPS_PILOT.md) for one HTTPS origin serving React, /api and /socket.io. Use a dedicated pilot database and keep the application at one API process. Point DNS at the approved VPS, verify certificate renewal, set APP_BASE_URL to the public origin without a trailing slash, and use the same CORS origin. Never expose the database port. Verify readiness, TLS, WebSocket upgrade and sanitized logs before printing QR codes.

1. Collect consent through Request Demo. Check persistence and delivery at the configured demo mailbox. Confirm the owner's email and preferred pilot date separately.
2. Sign in as SUPER_ADMIN. Create the restaurant with a unique slug, optional HTTPS logo and verified owner email. Keep subscription status NONE. A plan label is informational. Activation is controlled manually by the platform administrator.
3. Have the owner redeem the private invitation and create staff with distinct roles. Verify menu dietary labels, tables and QR destination. Exercise all roles using sample data and confirm that a different tenant cannot see those orders.
4. Before service, verify suspension blocks staff and guests on a test tenant, then reactivate and sign in again. Complete the device sheet. Keep the restaurant suspended if access must stop. No plan-based checks or scheduled expiration are required.
5. Check the backup timer, off-host copy and a separate encrypted restore before storing real data. Record the last successful restore and the operator. Keep keys away from the VPS.

### Password recovery regression

The login and recovery pages both label a control Email address. A lazy route transition can retain the login form long enough for a browser test to fill it. Native required-field validation then prevents the empty recovery form from posting. Scope the field to the recovery form, register the response listener before submission and check the body and status. CI exercises both the loopback inbox (202, link redemption and login) and isolated HTTPS (503, visible unavailable alert). The rehearsal explicitly blanks SMTP settings even when host settings are present.

## AI menu tools

Use an isolated database on ai-enhanchment, based on render-demo 4ca9082. Keep the separate first-order verification development database isolated. Back up and run npm ci, npm run generate and npm run migrate from backend with the correct connection. Verify migration 20261224120000_dish_photos. Deploy the matching frontend and API. Local Docker Compose reads the root .env and compose.release.yml forwards OPENROUTER_API_KEY only to the API. Never use a VITE_ prefix. Restart the API after setting the key. Allow HTTPS to openrouter.ai and a 90-second proxy timeout.

Local recognition requires no key. Unreadable pages automatically use the server-side OPENROUTER_API_KEY when configured. Budget for provider credits and keep the key private. Serve /assets/ocr-worker-v7.js, /assets/ocr-core-v7.js and the three .traineddata.gz files from the built frontend on the same origin. Allow WebAssembly compilation in the OCR worker. Verify the language packs load over HTTPS. On first scan English requires about 7 MB of cached static files. Image generation is disabled by default. For automatic online fallback use a capped key and non-sensitive menu photos. Each generation stores up to 512000 WebP bytes in PostgreSQL. Unlinked previews stay private but are retained. Monitor disk usage and include them in backups. Remove the key and restart to disable paid operations. Keep the serving route and table for saved photos.
