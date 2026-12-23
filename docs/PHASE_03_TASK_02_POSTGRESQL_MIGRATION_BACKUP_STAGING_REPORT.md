# Phase 03 Task 02 — PostgreSQL Migration, Backup and Staging Readiness

## A. Migration readiness

PostgreSQL 17.12 was available locally. The repository migrations 001–015 were applied sequentially to the newly created database `project_atlas_phase3_fresh_20261223_f7653b14`. Each migration was recorded once. A second execution of the migration runner applied no migrations, and the compiled `node dist/db/migrate.js` runner also completed as a no-op.

Fresh-schema verification found:

- 20 public tables
- 67 indexes
- 134 constraints
- Import migration 014 tables present: `admin_company_imports` and `admin_company_import_rows`
- Migration 015 CSV-sync triggers absent
- Legacy `atlas_track_company_csv_sync`, `atlas_track_source_csv_sync`, and `atlas_enqueue_company_csv_sync` functions absent
- Legacy `manual_company_csv_sync_pending_idx` absent
- The `manual_company_csv_sync` table and existing historical rows are preserved

No migration file was rewritten or removed. No migration 016 was necessary.

## B. Backup and restore

A custom-format backup was created with `pg_dump --format=custom --no-owner --no-acl`, listed with `pg_restore --list`, and SHA-256 checked. The backup was restored into the separately named, previously empty database `project_atlas_phase3_restore_20261223_f7653b14` using `pg_restore --exit-on-error --no-owner --no-acl`.

Source and restore verification matched for:

- 15 migration history names
- Important synthetic data counts
- Table names
- Table counts and data fingerprints
- Index names and definitions
- Constraint names and definitions

The synthetic source had 1 admin, 2 industries, 4 subcategories, 1 company, 1 profile, 1 location, 1 source, 1 source evidence, 1 field evidence, 1 verification, 1 draft, 1 import run, 1 import row, and 1 legacy sync row. Every count was identical after restore.

The exact backup file was removed after verification; this task verified portability and restore mechanics, not a durable backup location or provider backup schedule.

## C. Application readiness

### Environment

Actual backend variables are:

| Variable | Staging purpose |
|---|---|
| `DATABASE_URL` | Required PostgreSQL connection |
| `DATABASE_SSL` | Enable verified PostgreSQL TLS |
| `DATABASE_CONNECTION_TIMEOUT_MS` | Connection acquisition timeout |
| `DATABASE_STATEMENT_TIMEOUT_MS` | Server-side statement timeout |
| `PORT` | Backend listening port |
| `NODE_ENV` | Environment mode; production requires `AUTH_TOKEN_SECRET` |
| `CORS_ORIGIN` | Exact allowed staging frontend origin |
| `AUTH_TOKEN_SECRET` | HMAC JWT/signing secret, minimum 32 characters |
| `AUTH_TOKEN_TTL_MINUTES` | Admin token lifetime |
| `LOGIN_RATE_LIMIT_MAX_FAILURES` | Login failure threshold |
| `LOGIN_RATE_LIMIT_WINDOW_MINUTES` | Login failure window |
| `TRUSTED_PROXY_CIDRS` | Explicit reverse-proxy networks |
| `LOG_LEVEL` | Pino log level |
| `VITE_API_BASE_URL` | Staging frontend build-time API URL |
| `API_PROXY_TARGET` | Local development/preview proxy only |

There is no actual `FRONTEND_URL` backend setting. Cross-origin staging must use `CORS_ORIGIN=<exact frontend origin>` and either `VITE_API_BASE_URL=<backend>/api` or a same-origin `/api` reverse proxy.

The backend binds `0.0.0.0` and reads the platform `PORT`. The frontend stores bearer sessions in tab-scoped `sessionStorage`; there are no application cookies or CORS credentials. Logout is local session removal and does not revoke an otherwise valid token until expiry or account revocation. `/api/health` is liveness-only; `/api/health/ready` checks PostgreSQL and migration history without applying migrations.

The compiled migration command is now available for staging environments that omit development dependencies:

```sh
npm run build --workspace backend
npm run db:migrate:dist --workspace backend -- --database <expected-database-name>
```

### Remaining staging configuration

Provider-specific PostgreSQL TLS, public CORS origin, Vercel/Render routing, proxy CIDRs, secret management, and database backup/PITR remain host-specific and require hosted staging resources.

## D. Test results

| Check | Result |
|---|---|
| Fresh migration sequence 001–015 | 15 passed |
| Migration repeatability | Passed; no migrations reapplied |
| Compiled migration runner repeatability | Passed |
| Import tables and migration 015 retirement | Passed |
| Custom-format backup creation/list | Passed |
| Restore and source/restore comparison | Passed |
| Synthetic integration suite | 48 passed, 50 skipped |
| Backend unit suite | 48 passed, 98 skipped |
| Frontend unit suite | 76 passed |
| Backend typecheck | Passed |
| Frontend typecheck | Passed |
| Backend production build | Passed |
| Frontend production build | Passed |
| `git diff --check` | Passed |

Database integration skips include suites for unavailable database targets or suites whose required environment guard was not configured. No protected-primary discovery suite was enabled.

## E. Files changed

- [backend/package.json](/Users/nitishkumar/Documents/project-atlas-main/backend/package.json) — added `db:migrate:dist`.
- [package.json](/Users/nitishkumar/Documents/project-atlas-main/package.json) — exposed the compiled migration command at monorepo scope.
- [docs/database/operations.md](/Users/nitishkumar/Documents/project-atlas-main/docs/database/operations.md) — documented fresh migration and backup/restore rehearsal.
- [docs/deployment-readiness-audit.md](/Users/nitishkumar/Documents/project-atlas-main/docs/deployment-readiness-audit.md) — added Phase 03 local staging readiness status and compiled migration command.
- [docs/PHASE_03_TASK_02_POSTGRESQL_MIGRATION_BACKUP_STAGING_REPORT.md](/Users/nitishkumar/Documents/project-atlas-main/docs/PHASE_03_TASK_02_POSTGRESQL_MIGRATION_BACKUP_STAGING_REPORT.md) — verification report.

No migration file was changed. No applied migration was rewritten.

## F. Database safety

- Fresh migration database: `project_atlas_phase3_fresh_20261223_f7653b14`
- Restore-test database: `project_atlas_phase3_restore_20261223_f7653b14`
- Existing synthetic integration database: `project_atlas_synthetic_20261221_f7653b14`
- `SELECT current_database()` was checked immediately before migration and restore writes.
- The protected `project_atlas_1000_verify` database was not connected to or modified.
- The Event Ticket Booking databases were not accessed or modified.
- Root `.env` and its `DATABASE_URL` were not changed.
- Existing synthetic admin and taxonomy records were preserved.
- No commit, push, merge, deployment, hosted database creation, or hosted resource change was performed.

## G. Remaining blockers

- Hosted staging provider credentials and a staging frontend/backend origin are not provided.
- Provider-specific `DATABASE_SSL`, proxy CIDRs, backup/PITR, and CORS behavior require a real staging host.
- No hosted database was created or connected to.
- No live browser login, CORS, or public health-check verification was performed.

## H. Final decision

**READY FOR STAGING RESOURCE CREATION**
