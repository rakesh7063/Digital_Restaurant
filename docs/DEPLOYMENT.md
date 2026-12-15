# Deployment and recovery
Use Node 24. From the repository root run `docker build -f backend/Dockerfile -t restaurant-api .` so the image includes frontend/dining and frontend/staff. The Dockerfile-specific ignore file restricts the build context. The runtime uses the node user. Compose targets a single local instance. It connects through the private db hostname and overrides DATABASE_URL. Use a hex POSTGRES_PASSWORD. Changing the environment does not rotate credentials in an initialized volume.

For production supply NODE_ENV=production, PORT=8080, LOG_LEVEL=info, HTTPS APP_BASE_URL and CORS_ORIGIN, JWT secrets and expiry values through the deployment environment. Set a TLS-enabled DATABASE_URL for an external database when running the image independently. Run npm run migrate once with migration privileges before starting the application with node dist/main.js under restricted credentials. Terminate TLS at the ingress. Route traffic only to ready instances. Never apply the development override in production.

## Backup and restore drill
Run from the project root against the intended Compose project. Use a fresh filename and an unused restore database. The archive stays binary even in Windows PowerShell.

```sh
docker compose exec -T db pg_dump -U restaurant -d restaurant -Fc -f /tmp/restaurant.dump
docker compose cp db:/tmp/restaurant.dump ../restaurant.dump
docker compose cp ../restaurant.dump db:/tmp/restore.dump
docker compose exec -T db createdb -U restaurant restaurant_recovery
docker compose exec -T db pg_restore --exit-on-error --no-owner -U restaurant -d restaurant_recovery /tmp/restore.dump
docker compose exec -T db psql -U restaurant -d restaurant_recovery -c 'SELECT count(*) FROM _prisma_migrations'
```

Encrypt archives off host, restrict access and rehearse restores periodically. Compare row counts and run readiness against the recovered copy before considering a cutover. Keep the original volume intact.

## MVP runtime
Use a single application replica for process-local event delivery and throttling. Forward /socket.io/ WebSocket upgrades and long-polling traffic alongside /staff and /api. The staff and guest pages require no separate web host. Configure the QR origin before printing codes. Run the development demo generator only against disposable or local data.
