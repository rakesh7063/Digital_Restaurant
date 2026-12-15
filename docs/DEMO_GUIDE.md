# Staff authentication demo
1. Start Docker Compose using the README. Confirm both containers are healthy and open http://localhost:8080/api/docs.
2. In a private terminal run `docker compose exec -T api node dist/database/demo-owner.js`. This development-only command creates a new fictional restaurant and owner on every run. Save its JSON output securely. The password is displayed once.
3. Paste that JSON into POST /api/v1/auth/login. In Swagger Authorize paste only the accessToken value. Verify GET /api/v1/auth/me returns the owner role and restaurant ID.
4. Run the demo command again for a second restaurant. Sign in as the second owner, authorize the new access token and request the first owner's ID at GET /api/v1/auth/users/{id}. Expect 404.
5. Refresh with the second owner's refreshToken. Retrying the previous token returns 401. Authorize the new access token and call logout. The same token should now fail on /auth/me.
6. The automated integration suite creates and removes separate fixtures. It simulates failed SQL readiness and tests simultaneous refresh calls.

QR ordering, kitchen and billing remain planned in PRD.md.

## Day 3 management walkthrough
1. Authorize the first owner again in Swagger. PATCH /api/v1/restaurant with `{"name":"Birch Cafe","timeZone":"Asia/Kolkata"}`.
2. POST /api/v1/staff with a unique email, displayName, a private random password of at least 12 characters and role MANAGER. Save the returned id. Log in as the manager and authorize that token.
3. POST /api/v1/menu/categories with `{"name":"Breakfast"}`. Copy the category id.
4. POST /api/v1/menu/items with `{"name":"Masala Dosa","categoryId":"REPLACE_WITH_UUID","price":"125.50"}`. Verify GET /api/v1/menu/items, then PATCH the item with `{"available":false}`.
5. Confirm the second owner sees a separate menu. As the first owner PATCH /api/v1/staff/{id} with `{"active":false}` and confirm the manager token now returns 401.

## Day 4 table check-in
1. Authorize an owner or manager in Swagger. POST /api/v1/tables with `{"name":"Garden 1","capacity":4}`.
2. Copy its id into GET /api/v1/tables/{id}/qr. Open the returned url in a new tab. Use GET /api/v1/tables/{id}/qr.png for the printed version.
3. Confirm the restaurant and table and press **Start dining**. Reload that same tab to see the original session. In Swagger, GET /api/v1/tables/{id} should report OCCUPIED.
4. Copy session.id into POST /api/v1/tables/sessions/{sessionId}/close. The table should return to AVAILABLE. Reload the diner tab to check in again.
5. Rotate the QR to invalidate the previous printout. Fetch a new PNG before scanning again.

The default APP_BASE_URL is http://localhost:8080, which works on the host computer. For a phone, set APP_BASE_URL in the root .env to a trusted origin reachable from that phone, recreate the API with `docker compose up -d --wait api` and fetch the QR again. Use HTTPS for real diners.

## Day 5 customer menu and cart
1. Use the restaurant and menu items from Day 3. Ensure at least one item is available. Open a current QR link from Day 4 for a free table.
2. Browse categories and search for a dish by name or description. Confirm the staff dashboard still shows AVAILABLE through GET /api/v1/tables/{id}.
3. Select **Start dining**, add a dish, increase the quantity and refresh the same tab. Open **View cart** and verify that two portions of a 125.50 dish total 251.00.
4. As a manager change the item's price or availability. Reopen the cart. Current prices apply and sold-out lines are marked and excluded from the subtotal. Remove an item or clear the cart.
5. Close the session from Swagger and reload the diner tab. A fresh session begins with an empty cart. Order submission is planned for Day 6.

[Mobile screenshot with fictional data](dining-preview.png)
