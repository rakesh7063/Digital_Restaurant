# Day 2 access control

Protected HTTP routes require a Bearer JWT. Only health checks, login and refresh use @Public(). Swagger runs in development. The configured CORS origin is not an authorization mechanism.

Staff emails are normalized to lowercase and globally unique. Each account belongs to one restaurant. Login verifies Argon2id hashes and uses a dummy verification for unknown or ineligible accounts. A customer-only account cannot sign in here. No public registration or default password exists.

Passport checks HS256 signatures, issuer, audience and expiry. The strategy validates user, session and restaurant UUIDs together against a live session, account status and current roles on each request. TenantGuard rejects conflicting route, query and header tenant IDs. Use @CurrentTenant() in services and tenant-qualified repository queries. Never accept tenant ownership from a request body. @Roles() accepts any listed role. SUPER_ADMIN has no implicit bypass.

Access tokens default to 15 minutes with a 24-hour configuration ceiling. Refresh tokens are random 256-bit opaque credentials. Only their keyed SHA-256 digests are persisted. A transaction replaces the digest exactly once without extending the session deadline (default seven days, maximum 365 days). Concurrent refresh losers get 401. Serialize refresh calls on clients. Existing access tokens remain valid until expiry or session revocation. Logout invalidates the whole current session immediately. Other devices keep their sessions.

Use separate random JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values of at least 32 characters. Changing the first invalidates issued access tokens. Changing the second disables refresh of existing sessions. Do not transmit credentials in URLs or store them in logs.

Limits are per source IP, per endpoint and per application process. Login allows 10 attempts per minute and refresh 30. Behind a proxy configure trusted hops and ingress rate limits before public deployment. Use HTTPS, separate migration and runtime database roles, private networking, protected secrets and NODE_ENV=production. The local Compose bootstrap database user is intended for development.

## Management permissions
Owners can change restaurant details and maintain staff. Managers can read the roster and manage menus. All authenticated staff can read restaurant details and the internal menu. A valid table QR code allows anonymous access to the customer menu.

Staff assignment is restricted to four operational roles. Neither self-management nor elevation to owner or platform roles is allowed. Login locks the account and rechecks the verified password hash and active flag when creating a session. This coordinates issuance with transactional password resets and deactivation. Re-enabling an account does not revive revoked sessions.

## Dining credentials
The printable QR contains a reusable 256-bit random code. It identifies a table and can be reprinted by authorized managers. Anyone with a copy can check in while the table is free. A scan does not prove physical presence. Rotate exposed codes and replace the printed image. Restrict access to QR printouts and backups.

The scan page reads the URL fragment in the browser and sends it in the POST body. Draft creation returns independent random 256-bit request and visit credentials. The second grants no access until staff approve the exact request. Only its SHA-256 digest is stored in PostgreSQL. The browser retains the token in sessionStorage for the current tab. Use HTTPS outside local development. The active session expires after 60 minutes. Rotation, disabling and manual closure revoke access immediately. These actions are blocked while the session has unsettled orders. Re-enabling restores the printed code unless it was rotated.

Public preview and draft creation use per-IP in-process throttling. Verified cart routes use RequiresDining and CurrentDining to resolve the live tenant, table and session together. Staff JWTs cannot substitute for dining credentials.

## Customer cart
A printed QR is sufficient for browsing and does not authorize cart access. The server derives both tenant and session from the dining credential. Requests never accept prices. The frontend renders menu text using textContent. The scan page restricts scripts, styles and API requests to its own origin.

## Operations and administration
Dining tokens authorize only the corresponding session. Socket rooms are assigned by the server. The gateway rejects invalid credentials and revalidates membership before sending a refresh event. The browser stores staff credentials per tab and rotates them on expiry. Require HTTPS, protect against script injection and restrict third-party scripts.

SUPER_ADMIN has an explicit platform directory and tenant creation capability. It does not gain a bypass to tenant order, billing or reporting routes. The demo CLI is limited to development and test environments. Never expose it over HTTP. Manual payment records contain no card or bank credentials.

## Owner setup and account recovery

Super admins enter the owner's verified email address when creating a restaurant. Double-check the address before saving. The first person able to redeem the private link controls that account. The platform generates an inaccessible random password and only sends the setup link after the restaurant transaction commits. The admin response contains delivery status only. An SMTP acceptance does not guarantee inbox delivery.

All active work accounts, including platform administrators, can use Forgot password on /login. Guest QR sessions have no password. The newest link replaces older links and expires after 30 minutes. It uses a random 256-bit token in the URL fragment. Only its SHA-256 digest is stored. The page removes the fragment on load. Reopen the original email after reloading. Never log request bodies, share the link, or forward it to an administrator.

A successful password change invalidates the link, revokes existing access and refresh sessions and disconnects matching staff sockets. Requesting a link alone does not sign anyone out. Previously issued credentials remain valid until changed. Existing owners who received a password from an administrator should reset it before using real restaurant data.

## Public schema

See the [security audit and role design](DATABASE_SECURITY.md) and [read-only catalog queries](supabase-audit.sql). A successful local run cannot establish hosted exposure or remediation.

## Copied QR codes
Previously anyone with a copied code could create a session and block the table remotely. Staff must now match the reference on the physical device. A screenshot, browser UUID or reference is never authentication. A verified extra device shares the party’s orders and bill. Confirm consent before approving it. Bearer theft and careless staff approval remain risks. Never send tokens in screenshots or logs.

Per minute the pilot allows 300 opens and 300 submissions per source IP, ten opens per browser, 150 edits/submissions and 120 status reads per credential. Browser identifiers can be reset. Limits in memory are per process. Configure trusted proxy handling only behind controlled ingress. Avoid a table-wide lockout on public requests. Owners can inspect the last 50 rejected or expired requests and counts of devices with three or more pending, rejected or expired submissions in ten minutes. A shared network or repeated retries alone do not prove abuse.
