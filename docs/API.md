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

## Tables and QR check-in

All paths use /api/v1. Table operations require staff bearer authentication. Owners and managers can administer tables. Waiters may also close dining sessions.

| Method | Path | Behavior |
|---|---|---|
| GET | /tables | Paginated list for authenticated staff |
| GET | /tables/{id} | Table status and current session ID and deadline |
| POST | /tables | Create with name and capacity from 1 to 100 |
| PATCH | /tables/{id} | Change name, capacity or enabled |
| DELETE | /tables/{id} | Delete unused table, 409 if it has session history |
| GET | /tables/{id}/qr | Return url and image as PNG data URI |
| GET | /tables/{id}/qr.png | Download printable PNG |
| POST | /tables/{id}/qr/rotate | Replace code and revoke current session, then fetch new PNG |
| POST | /tables/sessions/{sessionId}/close | End one live session, returns 204 |
| GET | /dining/scan | Public confirmation page opened by QR |
| POST | /dining/preview | Public restaurant and table names, capacity and availability |
| POST | /dining/sessions | Create a dining session and return a bearer credential once |
| GET | /dining/session | Resolve current dining bearer credential |

Both public POST routes accept only `{"code":"<43-character QR fragment>"}`. The fragment follows the # in the generated URL. A malformed code returns 400. Unknown, disabled and replaced codes return 404. An occupied table returns 409 on session creation. The preview never reserves a table.

The session creation response contains token, tokenType, sessionId, restaurantId, tableId, tableName, restaurantName and expiresAt. For /dining/session send the dining token in the Authorization Bearer header instead of the staff JWT. Invalid, closed or expired credentials return 401. The lookup omits the token. Session IDs alone confer no access.
