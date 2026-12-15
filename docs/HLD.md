# System design
One stateless HTTP application owns one PostgreSQL schema. Day 2 adds staff authentication with revocable database sessions to the solid path. Dotted connections describe future work.
```mermaid
flowchart LR
  HTTP --> NestJS --> Prisma --> PostgreSQL
  NestJS -.-> Features
  Features -.-> EventEmitter -.-> SocketIO
```
Liveness checks process responsiveness. Readiness checks SQL availability. No broker or independent services.
