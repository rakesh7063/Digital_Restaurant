# Acceptance criteria
- Day 1 starts with valid settings and fails before listening for invalid settings. Health probes work without authentication. Database failure must return 503 on readiness while liveness stays 200.
- Day 2 requires verified identity, role and restaurant on protected calls. Concurrent refreshes must produce only one successor. Logout revokes the refresh credential.
- Day 5 allows anonymous QR browsing. Cart operations require a valid dining session. Quantities persist across reloads, and subtotals use current prices with unavailable lines excluded.
- A validated QR context identifies a table. Only a short-lived session can submit and track its orders. Reject stale prices or unavailable items before confirmation. Snapshot prices and quantities in a transaction.
- Isolate socket rooms by tenant and dining session. Commit before emitting notifications. Polling must expose the same authorized status.

## Service and settlement acceptance
- One checkout request ID creates at most one order in its session. Reject changed carts without deleting their lines.
- Waiters confirm or decline pending orders and serve ready orders. Kitchen staff advance only confirmed tickets. No transition may skip a required state.
- Waiter requests are scoped to the table session. Guest and staff views update after commit. Polling is available if the socket disconnects.
- Combine served rounds in one bill. Preserve prices from submission, disallow new orders after billing and record one exact manual payment. Keep unsettled tables occupied even when guest access expires.
- Owners and managers see tenant sales, payment methods, top dishes and audit history. Only platform administrators may create a restaurant and its owner.
