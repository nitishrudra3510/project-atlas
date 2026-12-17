# API reference

Base URL in development: `http://localhost:3001/api`

All responses use JSON. Errors have the shape `{ "error": { "code": "...", "message": "..." } }`; validation errors additionally include field-level `details`.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness; does not check PostgreSQL |
| `GET` | `/health/ready` | Database readiness via `SELECT 1`; returns 503 when unavailable |
| `GET` | `/companies?limit=25&offset=0` | Paginated company list; `limit` is 1–100 |
| `GET` | `/companies/:companyId` | Fetch one company by UUID; returns 404 if missing |
| `GET` | `/industries` | List industries with their subcategories |

Company list responses have the shape `{ "data": [...], "pagination": { "limit": 25, "offset": 0 } }`. Industry list responses use `{ "data": [...] }`. No endpoint returns fabricated fallback rows; database failures are surfaced as server errors.

Write endpoints, authentication, and authorization are intentionally outside this initial foundation.
