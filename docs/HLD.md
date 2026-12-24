# Restaurant MVP architecture
One Node 24 NestJS process serves two browser clients, a versioned HTTP API and Socket.IO. PostgreSQL stores identities, tenant configuration, table sessions, carts, orders, bills and audit history. No external message broker or payment service is required.

```mermaid
flowchart LR
  Guest[QR diner] --> HTTP
  Staff[Staff browser] --> HTTP
  subgraph NestJS
    HTTP --> Guards
    Guards --> Features
    Features --> Prisma
    Features --> Events[After-commit events]
    Events --> SocketIO
  end
  Prisma --> PostgreSQL
  SocketIO --> Guest
  SocketIO --> Staff
```

Staff Passport JWTs and opaque guest credentials are distinct. The server resolves tenant and room membership. Socket messages prompt authenticated REST reads. Polling handles unavailable connections and missed events. This design targets one application replica. Event delivery and rate limits are process-local.

Liveness checks the HTTP process. Readiness checks PostgreSQL. The production image runs as the node user. Development exposes Swagger and the local database remains private by default.

## First-order verification
The Order module owns drafts and staff decisions. Dining supplies cart pricing and Table owns occupancy and credential resolution. The existing Nest process dispatches Socket.IO invalidations only after commit. Guests poll request state every 3.5 seconds and the floor refreshes every six seconds. Persistent state in PostgreSQL survives reconnects. Kitchen, reports and billing see actual orders only. Manual seating remains a staff operation.
