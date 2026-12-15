# System design
One stateless HTTP application owns one PostgreSQL schema. Authenticated requests use revocable sessions to access restaurant, staff and menu features. Dotted connections describe future work.
```mermaid
flowchart LR
  HTTP --> NestJS --> Prisma --> PostgreSQL
  NestJS --> Features --> Prisma
  Features -.-> EventEmitter -.-> SocketIO
```
Liveness checks process responsiveness. Readiness checks SQL availability. No broker or independent services.
