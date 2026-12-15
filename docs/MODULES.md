# Feature boundaries
Feature controllers call services. Repositories and feature-specific queries stay private. The architecture test checks cross-feature imports. Dynamic Auth, Table and Dining modules export the configured providers; Notification exports the transaction and event helper.

```mermaid
flowchart TD
 Staff --> Auth
 Restaurant --> Auth
 Menu --> Auth
 Health --> Auth
 Table --> Auth
 Dining --> Table
 Dining --> Menu
 Order --> Dining
 Order --> Table
 Kitchen --> Order
 Billing --> Table
 Payment --> Table
 Order --> Notification
 Kitchen --> Notification
 Billing --> Notification
 Payment --> Notification
 Notification --> Auth
 Notification --> Table
 Reporting --> Auth
 Admin --> Auth
```

Order owns the state transitions. Kitchen creates and advances tickets atomically with the order. Billing copies immutable served lines. Payment marks the bill paid and releases the unsettled flag in the same transaction. Notification also owns waiter service requests. Reporting reads tenant-filtered aggregates. Admin exposes a limited platform directory and provisions owners.
