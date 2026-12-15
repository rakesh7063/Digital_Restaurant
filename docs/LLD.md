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
