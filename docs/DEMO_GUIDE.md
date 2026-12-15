# Staff authentication demo
1. Start Docker Compose using the README. Confirm both containers are healthy and open http://localhost:8080/api/docs.
2. In a private terminal run `docker compose exec -T api node dist/database/demo-owner.js`. This development-only command creates a new fictional restaurant and owner on every run. Save its JSON output securely. The password is displayed once.
3. Paste that JSON into POST /api/v1/auth/login. In Swagger Authorize paste only the accessToken value. Verify GET /api/v1/auth/me returns the owner role and restaurant ID.
4. Run the demo command again for a second restaurant. Sign in as the second owner, authorize the new access token and request the first owner's ID at GET /api/v1/auth/users/{id}. Expect 404.
5. Refresh with the second owner's refreshToken. Retrying the previous token returns 401. Authorize the new access token and call logout. The same token should now fail on /auth/me.
6. The automated integration suite creates and removes separate fixtures. It simulates failed SQL readiness and tests simultaneous refresh calls.

QR ordering, kitchen and billing remain planned in PRD.md.
