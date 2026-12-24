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

RestaurantTable names are unique per restaurant. QR codes are globally unique random strings. TableSession references the composite restaurantId and tableId key. A SQL partial unique index allows at most one row without closedAt for each table. Expiration is evaluated at read time. The next check-in retires an expired row only when all orders are settled or declined. Preserve the partial index and capacity check in future migrations. Deletion is restricted for tables with session history.

## Session carts
```mermaid
erDiagram
 TableSession ||--o{ CartItem : contains
 MenuItem ||--o{ CartItem : identifies
```
CartItem stores one quantity per restaurant, dining session and menu item. Both references use composite tenant keys. The database restricts quantity to 1 through 99. Deleting a session or menu item cascades to its transient cart lines. Expired or closed sessions cannot access retained lines. Cart rows do not snapshot prices.

## Orders through settlement
```mermaid
erDiagram
 TableSession ||--o{ Order : places
 Order ||--|{ OrderItem : snapshots
 MenuItem ||--o{ OrderItem : identifies
 Order ||--o| KitchenTicket : confirms
 KitchenTicket ||--|{ KitchenTicketItem : queues
 KitchenTicketItem |o--|| OrderItem : refers
 TableSession ||--o| Bill : settles
 Bill ||--|{ BillItem : includes
 BillItem |o--|| OrderItem : copies
 Bill ||--o| Payment : receives
 User ||--o{ Payment : records
 TableSession ||--o{ ServiceRequest : requests
 TableSession ||--o{ Notification : generates
 Restaurant ||--o{ AuditLog : owns
```
Migration 20261215050000_operations adds the remaining operational tables and TableSession.unsettled. Every tenant-owned relation uses a tenant-qualified parent key. One session may place several orders. Request IDs deduplicate retries within the session. A confirmed order has one ticket. The single session bill includes immutable snapshots of all served order items. Referenced menu items cannot be deleted; mark them unavailable instead.

Amounts use Decimal with two places. One full payment per bill is enforced by a unique constraint. A partial unique index permits only one unresolved service request of each kind per session. A session with an outstanding check remains occupied after its guest credential expires.

## Deferred occupancy
Migration 20261223120000_deferred_occupancy adds Restaurant.approvalMinutes (1–15, default 3), VerificationStatus and PendingOrderRequest. DRAFT stores an editable JSON basket for one hour. Submission records a priced snapshot and quote. PENDING ends as APPROVED, REJECTED or EXPIRED. Composite foreign keys bind the table, reviewer, session and order to the restaurant. Unique digests, restaurant/reference, restaurant/browser/requestId and restaurant/orderId prevent ambiguous grants and duplicate orders. Queue, expiry, device and relationship indexes support reads and cleanup. RLS is enabled with no public policies.

A transaction-scoped advisory lock serializes pending submissions per restaurant, table and browser. Staff lock the table then request, recheck the QR, occupancy, deadline and server prices including options and billing rates. Changes invalidate the quote. The existing active-session unique index also protects concurrent seating. Ticket failure rolls back all approval writes. Join grants cannot transfer to a replacement session. Expiry is enforced on reads and approval even before the 15-second sweep. Terminal request records are removed seven days after their deadline. Actual orders, tickets and audit records remain.
