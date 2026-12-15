# Acceptance criteria
- Day 1 starts with valid settings and fails before listening for invalid settings. Health probes work without authentication. Database failure must return 503 on readiness while liveness stays 200.
- Day 2 requires verified identity, role and restaurant on protected calls. Concurrent refreshes must produce only one successor. Logout revokes the refresh credential.
- Day 5 allows anonymous QR browsing. Cart operations require a valid dining session. Quantities persist across reloads, and subtotals use current prices with unavailable lines excluded.
- A validated QR context identifies a table. Only a short-lived session can submit and track its orders. Reject stale prices or unavailable items before confirmation. Snapshot prices and quantities in a transaction.
- Isolate socket rooms by tenant and dining session. Commit before emitting notifications. Polling must expose the same authorized status.
