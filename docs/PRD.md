# Product requirements
Demonstrate a dine-in order from a table QR code to a settled bill in one restaurant while keeping other restaurants private. Diners browse anonymously. Waiters confirm requests, cooks mark items ready and cashiers record manual settlement.

The demo succeeds when a second restaurant cannot view the order, prices come from the server and the recorded total matches the bill. Inventory, live payment processing and subscription automation are out of scope.

## Implemented workflow
```mermaid
flowchart LR
 QR --> Menu --> Cart --> Session{Valid session?}
 Session -->|no| QR
 Session -->|yes| Price --> Order --> Confirm --> Kitchen --> Ready --> Serve --> Bill --> Paid
```
