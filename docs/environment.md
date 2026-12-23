# Environment configuration

Copy `.env.example` to `.env` at the repository root. `.env` is ignored by Git; never commit credentials.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `3001` | API listening port, 1–65535 |
| `DATABASE_URL` | Yes | — | PostgreSQL 17 connection URL; the single backend database setting |
| `DATABASE_SSL` | No | `false` | Enable TLS with certificate verification; set `true` when the provider requires trusted TLS |
| `DATABASE_CONNECTION_TIMEOUT_MS` | No | `5000` | Maximum time to establish a PostgreSQL connection; range 250–120000 ms |
| `DATABASE_STATEMENT_TIMEOUT_MS` | No | `60000` | PostgreSQL server-side statement timeout; range 1000–300000 ms |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Allowed browser origin |
| `LOG_LEVEL` | No | `info` | Pino log level |
| `AUTH_TOKEN_SECRET` | In production | — | Admin token-signing secret, at least 32 characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. Without it, login and admin routes return 503 (production refuses to start). |
| `AUTH_TOKEN_TTL_MINUTES` | No | `60` | Admin access-token lifetime, 5–1440 minutes |
| `LOGIN_RATE_LIMIT_MAX_FAILURES` | No | `5` | Failed logins per client IP and per e-mail before login is blocked |
| `LOGIN_RATE_LIMIT_WINDOW_MINUTES` | No | `15` | Window for counting failed logins |
| `TRUSTED_PROXY_CIDRS` | No | Empty (trust no proxy) | Comma-separated IP addresses/CIDRs of the only reverse proxies whose forwarded headers may be trusted; catch-all `/0` ranges are rejected |

The backend loads the repository-root `.env` from both source and compiled runtime; variables already set in the process take precedence. `statement_timeout` is enforced by PostgreSQL; timeout cancellation returns a generic `DATABASE_TIMEOUT` response and transaction code rolls back before reusing a connection. Migration execution disables the application statement timeout only after obtaining its global migration lock, since schema changes may legitimately take longer.

Production database providers often require TLS; enable `DATABASE_SSL=true` only when the server certificate chain is trusted by Node. The API validates configuration before serving requests. Confirm database connectivity with `/api/health/ready`; a successful build or liveness check is not proof of PostgreSQL integration.

Login failures are rate-limited in PostgreSQL so independent API instances share counters. Keys are HMAC-hashed with `AUTH_TOKEN_SECRET`; raw e-mail addresses and IP addresses are not stored. The default blocks after five failures for 15 minutes. A successful login clears both matching counters. If the limiter database is unavailable, login fails closed rather than falling back to process-local state.

`TRUST_PROXY` is deprecated. `TRUST_PROXY=true` without explicit `TRUSTED_PROXY_CIDRS` fails configuration validation; proxy headers are trusted only from the configured IP/CIDR entries. Catch-all `/0` CIDRs are rejected. Restrict network ingress so clients cannot bypass the trusted TLS-terminating proxy. In production, HSTS is sent only on requests Express considers secure; behind TLS termination, configure the proxy CIDRs and ensure it sets `X-Forwarded-Proto: https`. The API returns a restrictive CSP for its JSON endpoints; configure a separate site-appropriate CSP at the frontend host/CDN.

The secret and passwords are never logged: request logs redact the `Authorization` and `Cookie` headers and any `password`, `token` or `password_hash` fields. Administrator accounts are created with `npm run admin:create` (see the [API reference](api/api-reference.md#setup)); no default account exists.

### PostgreSQL data and CSV exchange

PostgreSQL is the only operational application store. Migrations 009–010 historically provided automatic database-to-research-CSV synchronization; migration 015 retires those triggers and runtime paths while preserving the legacy sync table and its existing rows. The API does not read or write that table, and it has no local research-root setting, file watcher, startup recovery, or retry endpoint.

CSV is retained for explicit, reviewed research import and generated downloads. The research importer requires a named target database, validates before writing, refuses differing existing values by default, and requires `--allow-overwrite` for approved replacement; it does not delete rows. Import Center CSV/XLSX/JSON uploads are processed in memory and their normalized staging/history is stored in PostgreSQL. Export Center output is generated from PostgreSQL when requested. Neither workflow makes the uploaded or downloaded files persistent application data. See the [database operations guide](database/operations.md), [research import procedure](database/research-import.md), and [API reference](api/BACKEND_API_DOCUMENTATION.md).

Migrations 011–014 add administrator-owned drafts, shared login rate-limit buckets, company archival metadata, and import history/rows respectively. The migration history is append-only; do not edit previously applied migration files.

### Spreadsheet-safe CSV copy

The canonical PostgreSQL/machine-exchange CSVs retain exact values so import/export parity and research scripts remain unchanged. For spreadsheet viewing of a research artifact, create a separate spreadsheet-safe copy outside the `research/` tree:

```sh
python3 research/scripts/spreadsheet_safe_export.py research ../project-atlas-spreadsheet-export
```

The exporter prefixes spreadsheet-dangerous leading formula/control characters in data cells with an apostrophe, including values whose first non-whitespace character is `=`, `+`, `-`, or `@`, and values beginning with tab/carriage return/newline. It preserves the original files and writes a mirrored CSV tree to the separate output directory. Existing output files are not replaced unless `--overwrite` is explicitly supplied. Spreadsheet-safe copies are for viewing in spreadsheet software and **must not** be re-imported into PostgreSQL.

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
| `ATLAS_IT_READ_DATABASE_URL` | Legacy protected read-only target `project_atlas_1000_verify` | Existing discovery suite only; do not set/use for synthetic-only verification or any task that prohibits primary access |
| `ATLAS_IT_WRITE_DATABASE_URL` | A synthetic-only test database | Admin write tests; never point this at the primary database or a production-derived copy |
| `ATLAS_IT_WRITE_DATABASE_NAME` | Same database as `ATLAS_IT_WRITE_DATABASE_URL` | Must explicitly match `project_atlas_synthetic_*`; the guard requires synthetic company/taxonomy fixtures and validates the full pre-existing admin allowlist |
| `ATLAS_IT_WRITE_ALLOWED_ADMIN_ACCOUNTS` | Existing synthetic QA administrators only | Optional JSON array of exact `{ "id": "...", "email": "..." }` pairs, one per pre-existing admin. The guard checks the entire admin set and preserves those accounts in the suite's before/after fingerprint. Never use this exception for primary or production accounts. |

Before running a write suite, set `DATABASE_URL` and `ATLAS_IT_WRITE_DATABASE_URL` explicitly to the approved synthetic target and verify `SELECT current_database()` matches `ATLAS_IT_WRITE_DATABASE_NAME`. Verify all prerequisites and baseline counts before each migration or write-test run. Migration 014 is required for Import Center tests, and migration 015 retires the legacy CSV sync triggers. The integration suites neither create nor drop databases; they remove only run-scoped synthetic records and verify a before/after fingerprint, including import-run tables. Never let a shell's default `.env` value silently select `project_atlas_1000_verify` for a write.
