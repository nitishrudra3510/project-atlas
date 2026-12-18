# Environment configuration

Copy `.env.example` to `.env` at the repository root. `.env` is ignored by Git; never commit credentials.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `3001` | API listening port, 1–65535 |
| `DATABASE_URL` | Yes | — | PostgreSQL connection URL |
| `DATABASE_SSL` | No | `false` | Enable TLS with certificate verification |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Allowed browser origin |
| `LOG_LEVEL` | No | `info` | Pino log level |
| `AUTH_TOKEN_SECRET` | In production | — | Admin token-signing secret, at least 32 characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Without it, login and admin routes return 503 (production refuses to start). |
| `AUTH_TOKEN_TTL_MINUTES` | No | `60` | Admin access-token lifetime, 5–1440 minutes |
| `LOGIN_RATE_LIMIT_MAX_FAILURES` | No | `5` | Failed logins per client IP and per e-mail before login is blocked |
| `LOGIN_RATE_LIMIT_WINDOW_MINUTES` | No | `15` | Window for counting failed logins |
| `TRUST_PROXY` | No | `false` | Set `true` only behind a reverse proxy that sets `X-Forwarded-For` |

Production database providers often require TLS; enable `DATABASE_SSL=true` only when the server certificate chain is trusted by Node. The API validates configuration before serving requests. Confirm database connectivity with `/api/health/ready`; a successful build or liveness check is not proof of PostgreSQL integration.

The secret and passwords are never logged: request logs redact the `Authorization` and `Cookie` headers and any `password`, `token` or `password_hash` fields. Administrator accounts are created with `npm run admin:create` (see the [API reference](api/api-reference.md#setup)); no default account exists.

### Frontend

The defaults need no configuration. To change them, copy `frontend/.env.example` to `frontend/.env`.

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `/api` | API address used by the browser, fixed at build time. Keep the default when one host serves both the site and the API. For a separate API host, use its full address ending in `/api` and set the API's `CORS_ORIGIN` to the site's origin. |
| `API_PROXY_TARGET` | `http://localhost:3001` | Where the Vite development and preview servers forward `/api`. Not part of the bundle. |

Every `VITE_` variable is compiled into public JavaScript. Never put a secret in one.

### Integration tests

The database integration tests are skipped unless these variables are set. Each suite refuses to run against any other database name.

| Variable | Database | Use |
| --- | --- | --- |
| `ATLAS_IT_READ_DATABASE_URL` | `project_atlas_import_verify` | Read-only discovery tests; a table fingerprint before and after proves nothing changed |
| `ATLAS_IT_WRITE_DATABASE_URL` | `project_atlas_api_test` | Admin write tests on a disposable copy (`createdb -T project_atlas_import_verify project_atlas_api_test`); test records are removed afterwards and the fingerprint is compared |
