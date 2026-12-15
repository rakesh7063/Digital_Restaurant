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

## Restaurant management
```mermaid
erDiagram
 Restaurant ||--o{ MenuCategory : owns
 MenuCategory ||--o{ MenuItem : contains
 User ||--o| StaffProfile : identifies
```
StaffProfile uses a composite tenant and user foreign key. Deleting the parent account cascades to its profile. The staff API preserves accounts on deactivation.

Menu categories have unique names per restaurant. Items have unique names per category. A composite tenant and category foreign key prevents cross-restaurant assignment and restricts category deletion. Price is numeric(12,2) with a positive, non-NaN check. API validation rejects excess precision before insertion. Category and item names use case-sensitive uniqueness.

## Tables and sessions
```mermaid
erDiagram
 Restaurant ||--o{ RestaurantTable : owns
 RestaurantTable ||--o{ TableSession : hosts
```

RestaurantTable names are unique per restaurant. QR codes are globally unique random strings. TableSession references the composite restaurantId and tableId key. A SQL partial unique index allows at most one row without closedAt for each table. Expiration is evaluated at read time. The next check-in retires an expired row before inserting the next session. Preserve the partial index and capacity check in future migrations. Deletion is restricted for tables with session history.

## Session carts
```mermaid
erDiagram
 TableSession ||--o{ CartItem : contains
 MenuItem ||--o{ CartItem : identifies
```
CartItem stores one quantity per restaurant, dining session and menu item. Both references use composite tenant keys. The database restricts quantity to 1 through 99. Deleting a session or menu item cascades to its transient cart lines. Expired or closed sessions cannot access retained lines. Cart rows do not snapshot prices.
