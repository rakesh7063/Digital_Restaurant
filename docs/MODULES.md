# Feature boundaries
Health, Auth, Restaurant, Staff, Menu, Table and Dining are implemented. Auth exports decorators and an account provider through its public entry point. Health opts out of authentication explicitly. Staff owns profile persistence and coordinates account writes with Auth. Restaurant owns tenant settings. Menu owns categories, pricing and availability. Table owns QR validation, occupancy and dining credentials. Dining composes the public menu and manages session cart lines.

Solid arrows show current dependencies. Dotted arrows show planned calls and notification subscriptions.
```mermaid
flowchart TD
 Staff --> Auth
 Restaurant --> Auth
 Menu --> Auth
 Health --> Auth
 Admin -.-> Restaurant
 Table --> Auth
 Dining --> Table
 Dining --> Menu
 Order -.-> Table
 Order -.-> Menu
 Kitchen -.-> Order
 Billing -.-> Order
 Payment -.-> Billing
 Reporting -.-> Payment
 Reporting -.-> Order
 Order -.-> Notification
 Kitchen -.-> Notification
 Table -.-> Notification
```
Keep repositories private inside each feature. Import another feature by its directory entry point. The Jest architecture check scans relative TypeScript imports. Use relative paths for local modules.
