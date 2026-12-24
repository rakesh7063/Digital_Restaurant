# Request lifecycle
Bootstrap validates environment fields, creates Nest and registers shutdown hooks. Pino generates a UUID per request. The global pipe transforms DTOs and rejects undeclared properties. The exception filter maps errors to a status, message and request ID.

HealthModule imports DatabaseModule and TerminusModule. A single Prisma client connects lazily and disconnects on shutdown. Readiness races SELECT 1 against three seconds. A timeout fails the probe but does not cancel the SQL statement.

Future write services should own transaction boundaries, pass a transaction client through exported operations and emit events only after the transaction resolves. Compare expected versions on contested transitions.

## Authentication sequence
```mermaid
sequenceDiagram
 participant Client
 participant Auth
 participant DB
 Client->>Auth: Login with email and password
 Auth->>DB: Resolve active staff and password hash
 Auth->>Auth: Verify Argon2id
 Auth->>DB: Insert session with digest
 Auth-->>Client: Access JWT and opaque refresh token
 Client->>Auth: Bearer request
 Auth->>DB: Match session, tenant, user and live roles
 Auth-->>Client: Authorized projection
 Client->>Auth: Refresh
 Auth->>DB: Atomically replace matching live digest
 Auth-->>Client: New credentials or 401
 Client->>Auth: Logout
 Auth->>DB: Revoke current session
```

## Day 3 write paths
Restaurant updates use a nested settings upsert. StaffService hashes passwords before opening a transaction. The exported StaffAccounts provider handles credentials, role replacement and revocation inside the same transaction as the profile write. Staff reads select only display data and role names.

Menu writes connect categories with the tenant and category UUID together. Prices go directly from validated strings to Prisma Decimal and back to fixed-scale strings. Each list fetches one extra row for hasMore.

## Dining check-in
```mermaid
sequenceDiagram
 participant Browser
 participant API
 participant DB
 Browser->>API: Preview QR code
 API->>DB: Resolve enabled table and occupancy
 API-->>Browser: Restaurant, table and availability
 Browser->>API: Open draft, edit basket and submit quote
 API->>DB: Save pending request only
 API-->>Browser: Display reference
 Staff->>API: Approve physically matched request
 API->>DB: Lock table and request, check deadline, availability and prices
 alt valid first order
 API->>DB: Commit seat, confirmed order, lines, ticket, grant and audit
 else approved additional device
 API->>DB: Link grant only to same live unbilled session
 else invalid
 API-->>Staff: Conflict, no new seat
 end
 API-->>Browser: Private status invalidation after commit
 Browser->>API: Present dining bearer
 API->>DB: Verify digest, deadline, closure and enabled table
 API-->>Browser: Dining context or 401
```

Table edits and rotation acquire the same table row lock as check-in. Closing by session UUID avoids ending a new party's session with a stale request. Occupancy is derived from enabled, closedAt, unsettled and expiresAt. No scheduled cleanup is required for availability.

## Customer menu and cart
The scan page posts the fragment code to DiningModule, which obtains a validated restaurant from TableModule and loads its catalog through MenuModule. Category filtering and search run in the browser. The session token remains in sessionStorage.

Each cart operation locks the live session and rechecks its deadline and closure. PUT takes a shared lock on the tenant's menu item before updating quantity. The response reads current prices inside the transaction and uses Prisma Decimal for multiplication and addition. The browser refreshes menu and cart on tab return and cart review. Order submission checks prices and availability again before accepting an order.

## Operational consistency
```mermaid
stateDiagram-v2
 [*] --> PENDING
 PENDING --> REJECTED
 PENDING --> CONFIRMED
 CONFIRMED --> PREPARING
 PREPARING --> READY
 READY --> SERVED
```
The cart quote is a fingerprint of the reviewed lines. Checkout locks the session, checks retries, takes shared menu locks in UUID order and recomputes the fingerprint. Order, line snapshots, cart clearing, unsettled flag and audit entries commit together. Transitions compare the prior status in the database and reject stale actions.

Bill issue locks the same session. It rejects unfinished orders, ignores declined orders and freezes further submissions. A conditional paidAt update and unique payment key prevent double collection. Staff can still settle an expired check. After payment the party can see its receipt until closure or expiry.

Operations saves the notification and audit row in the write transaction. EventEmitter dispatches only after commit. Socket connections are authenticated on entry and checked again before each refresh signal. REST remains authoritative. Reports use payment time for revenue and dish totals, order creation time for status counts, and current outstanding balances independent of the date filter.
