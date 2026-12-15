# HTTP API
| GET path | Expected result |
| --- | --- |
| /api/v1/health/live | 200 with status ok |
| /api/v1/health/ready | 200 with info.database.status up or 503 |
| /api/docs | Swagger UI in development |
| /api/docs-json | OpenAPI in development |

Application errors include statusCode, message and requestId matching X-Request-ID. No tenant resources are exposed.
