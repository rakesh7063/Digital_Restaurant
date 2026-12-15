# Security scope
Only public probes and development documentation exist. Use independent random JWT secrets of at least 32 characters. Configuration validates these for future use. No credential is issued today. Request serializers omit headers, bodies and query strings. Never put secrets in URL paths.

Day 2 should hash passwords, rate-limit authentication, rotate hashed refresh tokens atomically and reject missing or mismatched tenant context. Test two restaurants through HTTP before exposing business records. A platform role must not bypass tenant checks implicitly.

The local Compose database uses its bootstrap user. For production separate migration and restricted runtime credentials, use managed secrets, private networking and TLS. Disable development docs with NODE_ENV=production.
