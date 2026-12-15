# HTTP API
The base path is /api/v1. Use JSON request bodies.

| Method | Path | Authorization and response |
|---|---|---|
| GET | /health/live | Public, 200 |
| GET | /health/ready | Public, database status or 503 |
| POST | /auth/login | Staff email and password, 200 |
| POST | /auth/refresh | Current refreshToken, 200 |
| GET | /auth/me | Bearer, current account |
| GET | /auth/users/{id} | Bearer, owner or manager, same restaurant only |
| POST | /auth/logout | Bearer, 204 with no body |

Login accepts email and password. Refresh accepts only refreshToken. Both return accessToken, refreshToken, expiresIn in seconds and tokenType Bearer. Replace the previous refresh credential after each success. Send Authorization with the Bearer scheme and access token for protected requests. Account responses contain id, email, restaurantId and roles.

Errors include statusCode, message and requestId matching X-Request-ID. Expect 400 for invalid input, 401 for invalid credentials, 403 for insufficient roles or conflicting tenant context, 404 for absent or out-of-tenant staff and 429 for throttling.

Development documentation lives at /api/docs and /api/docs-json outside the version prefix.

## Restaurant, staff and menu

All paths below use /api/v1 and require a staff bearer token. The server determines the restaurant. Do not send a tenant ID.

| Method | Path | Permission | Fields |
|---|---|---|---|
| GET | /restaurant | Staff | Returns id, name and timeZone |
| PATCH | /restaurant | Owner | name and/or IANA timeZone |
| GET | /staff or /staff/{id} | Owner, manager | Profiles include inactive accounts |
| POST | /staff | Owner | displayName, email, password, role |
| PATCH | /staff/{id} | Owner | displayName, password, role, active |
| GET | /menu/categories or /menu/categories/{id} | Staff | id and name |
| POST | /menu/categories | Owner, manager | name |
| PATCH | /menu/categories/{id} | Owner, manager | name |
| DELETE | /menu/categories/{id} | Owner, manager | Empty categories only |
| GET | /menu/items or /menu/items/{id} | Staff | Optional categoryId on list |
| POST | /menu/items | Owner, manager | name, categoryId, price, optional description and available |
| PATCH | /menu/items/{id} | Owner, manager | Any nonempty subset of item fields |
| DELETE | /menu/items/{id} | Owner, manager | Removes an item |

List routes take page (default 1) and limit (default 20, max 100) and return items, page, limit and hasMore. Sort order is alphabetical with UUID as a tie breaker. Staff IDs are account UUIDs. The roster contains accounts with managed staff profiles. Existing owners do not automatically receive profiles.

Staff passwords require 12 to 256 characters. Assign MANAGER, WAITER, CASHIER or KITCHEN_STAFF. Set active to false to deactivate a user. Email is immutable here. Password resets and deactivation revoke sessions.

Use positive price strings with up to ten integer digits and two fractional digits, such as "149.50". Prices return with exactly two fractional digits. Staff lists include unavailable items. New items default to available.

POST returns 201, GET and PATCH return 200 and DELETE returns 204. Missing or foreign IDs return 404. Duplicate records and attempts to delete a populated category return 409.
