# PostgreSQL 17
```mermaid
erDiagram
 Restaurant ||--o| RestaurantSettings : configures
 Restaurant {
   uuid id PK
   varchar name
 }
 RestaurantSettings {
   uuid id PK
   uuid restaurantId FK,UK
   text timeZone
 }
```
Prisma generates UUIDs and updatedAt values. Both tables use timestamptz(3) for createdAt and updatedAt. The unique restaurantId index allows at most one settings row and its foreign key restricts deletion.

Future tenant children must reference (restaurantId, id) on parents with corresponding unique constraints. Use Decimal columns and Decimal arithmetic for money. Add each table with its owning feature.

Run prisma migrate dev only in a disposable development database, inspect SQL and commit migration history. Decline any reset prompt. Deploy with npm run migrate.

## Staff identity
```mermaid
erDiagram
 Restaurant ||--o{ User : employs
 User ||--o{ UserRole : holds
 Role ||--o{ UserRole : classifies
 User ||--o{ RefreshToken : authenticates
```

User.email is globally unique and normalized. UserRole and RefreshToken reference the composite User key (restaurantId, id). Roles are a shared seven-value catalog populated by the migration. A RefreshToken row represents one session. The unique digest changes on rotation while the UUID remains stable. Session expiry is indexed for later maintenance.
