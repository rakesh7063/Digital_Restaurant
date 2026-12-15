# Development guide
Work in backend with Node 24 and npm ci. Run npm run build, npm run lint, npm test and npm run test:integration against a dedicated migrated PostgreSQL database.
Keep one Nest process. Import other features through their public index only. Keep repositories private and technical common code independent. Require verified tenant context, tenant-qualified queries and composite foreign keys for future business records. Use Decimal for prices, transactions for writes and dispatch notifications after commit.
Never reset databases or commit secrets. Preserve existing work. Record verification in PROGRESS.md.
