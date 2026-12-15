# Day 2 access control

Protected HTTP routes require a Bearer JWT. Only health checks, login and refresh use @Public(). Swagger runs in development. The configured CORS origin is not an authorization mechanism.

Staff emails are normalized to lowercase and globally unique. Each account belongs to one restaurant. Login verifies Argon2id hashes and uses a dummy verification for unknown or ineligible accounts. A customer-only account cannot sign in here. No public registration or default password exists.

Passport checks HS256 signatures, issuer, audience and expiry. The strategy validates user, session and restaurant UUIDs together against a live session, account status and current roles on each request. TenantGuard rejects conflicting route, query and header tenant IDs. Use @CurrentTenant() in services and tenant-qualified repository queries. Never accept tenant ownership from a request body. @Roles() accepts any listed role. SUPER_ADMIN has no implicit bypass.

Access tokens default to 15 minutes with a 24-hour configuration ceiling. Refresh tokens are random 256-bit opaque credentials. Only their keyed SHA-256 digests are persisted. A transaction replaces the digest exactly once without extending the session deadline (default seven days, maximum 365 days). Concurrent refresh losers get 401. Serialize refresh calls on clients. Existing access tokens remain valid until expiry or session revocation. Logout invalidates the whole current session immediately. Other devices keep their sessions.

Use separate random JWT_ACCESS_SECRET and JWT_REFRESH_SECRET values of at least 32 characters. Changing the first invalidates issued access tokens. Changing the second disables refresh of existing sessions. Do not transmit credentials in URLs or store them in logs.

Limits are per source IP, per endpoint and per application process. Login allows 10 attempts per minute and refresh 30. Behind a proxy configure trusted hops and ingress rate limits before public deployment. Use HTTPS, separate migration and runtime database roles, private networking, protected secrets and NODE_ENV=production. The local Compose bootstrap database user is intended for development.

## Management permissions
Owners can change restaurant details and maintain staff. Managers can read the roster and manage menus. All authenticated staff can read restaurant details and the internal menu. No public menu is exposed yet.

Staff assignment is restricted to four operational roles. Neither self-management nor elevation to owner or platform roles is allowed. Login locks the account and rechecks the verified password hash and active flag when creating a session. This coordinates issuance with transactional password resets and deactivation. Re-enabling an account does not revive revoked sessions.
