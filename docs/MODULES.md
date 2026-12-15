# Feature boundaries
Auth and Health are implemented. Auth exports decorators through its public entry point and owns identity persistence. Health opts out of authentication explicitly. The graph shows planned dependencies on exported services. Notification subscribes to committed events. Reporting will consume tenant-filtered summaries.
```mermaid
flowchart TD
 Auth --> Staff --> Restaurant
 Admin --> Restaurant
 Menu --> Restaurant
 Table --> Restaurant
 Order --> Table
 Order --> Menu
 Kitchen --> Order
 Billing --> Order
 Payment --> Billing
 Reporting --> Payment
 Reporting --> Order
 Order -.-> Notification
 Kitchen -.-> Notification
 Table -.-> Notification
```
Keep private repositories inside each feature. Import another feature by its directory entry point. The Jest architecture check scans relative TypeScript imports. Use relative paths for local modules.
