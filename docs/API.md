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
