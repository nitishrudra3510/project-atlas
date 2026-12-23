# Project Atlas Production Deployment Readiness Audit

**Audit date:** 2026-12-23

## Phase 03 Task 02 update — migration and backup readiness

**Local staging-preparation decision:** **READY FOR STAGING RESOURCE CREATION**.

The PostgreSQL 17.12 local staging rehearsal completed migrations 001–015 on a newly created, separately named synthetic database, confirmed repeat-run no-op behavior, and passed a custom-format `pg_dump` / `pg_restore` rehearsal with identical migration history, table fingerprints, counts, indexes, constraints, and important synthetic records.

The existing `project_atlas_synthetic_20261221_f7653b14` database remains separate and preserved. The protected `project_atlas_1000_verify` database was not connected to or modified. Root `.env` was not changed.

Hosted staging resources are intentionally not created. CORS, TLS, provider-specific database SSL, and public frontend/backend routing still require a real staging host.

**Scope:** Static repository inspection and non-emitting TypeScript checks. No `.env` file was read, no database was contacted, no build artifacts were generated, and no hosting or database configuration was changed.

## Executive assessment

**NO-GO for production deployment at this time.** The application has production build/start commands, typed environment validation, readiness checks, ordered migrations, PostgreSQL-backed authentication throttling, and security controls. Runtime CSV synchronization has been retired by migration 015; operational state is PostgreSQL-backed and import/export files are transient exchange formats. However, the production database and its migration state have not been verified, no production frontend-to-API route is configured in this repository, and the working tree has not been reviewed into an immutable release revision. This is a local repository audit, not a cloud deployment test.

Typechecking passed. This is not a production build, database integration test, deployment, or runtime verification of Render networking.

## Current architecture
```text
Browser
  ├─ Project Atlas React SPA (Vercel static output: frontend/dist/)
  └─ /api requests
       ├─ Recommended: same-origin Vercel rewrite to the API, or
       └─ Direct API URL configured at Vite build time
              ↓
        Express + TypeScript API (Render Web Service)
              └─ PostgreSQL (operational records, login rate limits,
                             import history, drafts, migration history)
```

The API does not serve the frontend. PostgreSQL is the authoritative source for operational data. Import uploads are parsed in memory and import history is stored in PostgreSQL; export files are generated from PostgreSQL on demand. Research CSV/JSON artifacts are not loaded by the application at startup and do not require a mounted runtime filesystem.

## Exact repository commands and outputs

| Purpose | Exact command | Result/configuration |
|---|---|---|
| Install from the monorepo lockfile | `npm ci` | Run from repository root; the only lockfile is the root `package-lock.json`. |
| Backend production build | `npm run build --workspace backend` | TypeScript emits `backend/dist/`; tests are excluded. |
| Frontend production build | `npm run build --workspace frontend` | Runs `tsc -b && vite build`; Vite's default output is `frontend/dist/`. |
| Combined production build | `npm run build` | Runs backend build, then frontend build. |
| Backend production start | `npm run start --workspace backend` | Runs `node dist/server.js` from the backend workspace. |
| Database migration | `npm run db:migrate --workspace backend -- --database <expected-name>` | Runs the backend migration script against `DATABASE_URL`, independently checking `current_database()`; execute once as a controlled release operation, not from every API instance. |
| Compiled migration release command | `npm run db:migrate:dist --workspace backend -- --database <expected-name>` | Runs the production-built migration runner with `node`, without requiring `tsx` at migration release time. |
| TypeScript checks | `npm run typecheck` | Backend then frontend, both with `--noEmit`. |
| Test suites | `npm test` | Backend then frontend; PostgreSQL integration tests have separate guards and target requirements. |

`frontend/vite.config.ts` does not override `build.outDir`, so Vite writes `dist/` under the frontend project. The frontend client defaults to `/api`; `VITE_API_BASE_URL` is compiled into the public bundle when supplied. Vite's `API_PROXY_TARGET` only configures local dev/preview proxying; it does not route production traffic.

### Render API service configuration

If Render is selected, configure the service from the **repository root** so npm workspaces, `database/migrations/`, and root-relative application paths are available:

```text
Runtime:       Node.js (repository requires Node >=20.19.0)
Build command: npm ci && npm run build --workspace backend
Start command: npm run start --workspace backend
Health path:   /api/health/ready
```

The service reads the platform-provided `PORT` (defaults to 3001 locally) and explicitly binds to `0.0.0.0`. This satisfies the Render host-binding requirement at source level; actual hosted ingress still needs staging verification.

The deployment package must retain `database/migrations/` beside the workspaces. The migration command currently uses `tsx` from backend `devDependencies`; ensure the release/migration environment installs it, or use a reviewed production-capable migration invocation before the first production migration. Do not put migration execution in the server start command.

### Vercel frontend project configuration

The root `vercel.json` defines the frontend build command, `frontend/dist` output, and an SPA fallback for client-side routes such as `/companies` and `/admin/login` when the Vercel project root is the repository root. `frontend/vercel.json` supplies the same SPA fallback when the project root is `frontend`; keep the build/output settings appropriate to the selected root.

```text
Project root:    repository root
Install command: npm ci
Build command:   npm run build --workspace frontend
Output folder:   frontend/dist
```

For a split-origin deployment, set the build-time variable:

```text
VITE_API_BASE_URL=https://<stable-render-api-host>
```

The frontend API client normalizes this value to exactly one `/api` suffix, whether the setting is an origin or already ends in `/api`. Set backend `CORS_ORIGIN` to the exact public frontend origin, including scheme and hostname (and port if applicable). CORS currently accepts one exact origin. Vercel preview hostnames therefore need a deliberate strategy. Verify SPA fallback behavior for direct navigation to routes such as `/admin/login` and `/companies/<id>`.

Do not set `API_PROXY_TARGET` as a production API URL; it is only consumed by Vite's dev and preview servers.

## Environment variable checklist

Set secrets through the hosting provider's secret/environment manager, not source control. The backend loads the root `.env` only for local use; injected process variables take precedence. No real `.env` values were inspected.

| Variable | Requirement / production guidance |
|---|---|
| `NODE_ENV` | Set to `production`; config validation requires an auth secret in this mode. |
| `PORT` | Platform-provided listening port; backend defaults to `3001` locally. |
| `DATABASE_URL` | Required PostgreSQL connection URL. Use the production database URL, never a QA or verification target. |
| `DATABASE_SSL` | Set `true` when required by the database provider; certificate verification remains enabled. |
| `AUTH_TOKEN_SECRET` | Required in production and at least 32 characters. Generate a high-entropy secret, store it in the provider secret manager, and use the same value across API instances. Rotation invalidates existing tokens. |
| `CORS_ORIGIN` | Exact single browser origin for direct cross-origin calls; default is local development. Not required for a same-origin reverse-proxy arrangement, but do not leave the local default if direct production cross-origin requests are used. |
| `TRUSTED_PROXY_CIDRS` | Configure only when the exact trusted proxy CIDRs are known and ingress is restricted to that proxy. Do not use blanket `/0` ranges. |
| `DATABASE_CONNECTION_TIMEOUT_MS` | Optional; default 5000 ms. |
| `DATABASE_STATEMENT_TIMEOUT_MS` | Optional; default 60000 ms. |
| `AUTH_TOKEN_TTL_MINUTES` | Optional; default 60 minutes; accepted range 5–1440. |
| `LOGIN_RATE_LIMIT_MAX_FAILURES` | Optional; default 5. |
| `LOGIN_RATE_LIMIT_WINDOW_MINUTES` | Optional; default 15 minutes. |
| `LOG_LEVEL` | Optional; default `info`. |
| `VITE_API_BASE_URL` | Frontend build-time public value. Set to the API URL ending in `/api` for a split origin; never put secrets here. |
| `API_PROXY_TARGET` | Development/preview only; default `http://localhost:3001`. |

`DATABASE_SSL=true` is typical for a remote managed PostgreSQL provider, subject to its CA/TLS configuration. The pool permits up to 10 connections per API instance; budget total connections across replicas, release jobs, and operational clients.

## API connectivity and health

- `GET /api/health` is liveness only and returns `200 {"status":"ok"}` without checking PostgreSQL.
- `GET /api/health/ready` checks PostgreSQL and compares recorded `atlas_migrations` entries with the migrations shipped in the code. It returns 503 when the database is unavailable, the history cannot be checked, or migrations are pending. It is read-only and never applies migrations.
- Use `/api/health/ready` as the service readiness/health-check path; do not treat `/api/health` or a successful build as evidence of database readiness.
- For split-origin deployments, `VITE_API_BASE_URL` must resolve to the Render API; the client appends `/api` centrally. The root Vercel configuration provides SPA fallback routing but does not proxy API requests.

## Database migrations, backups, and recovery

The runner discovers `^\d+_.+\.sql$` files in `database/migrations/`, sorts their names, obtains a PostgreSQL advisory lock, and applies each file and its `atlas_migrations` history row in a transaction. The current source tree contains migrations 001–015. Migration 014 adds import-run and import-row history; migration 015 retires the legacy automatic CSV synchronization triggers while preserving their historical table/rows. The production database target was not contacted or verified in this audit.

Migrations are forward-only in the repository; there are no down migrations or migration checksums. The runner does not run automatically during API startup. The readiness check will refuse readiness while any shipped migration is unrecorded.

Before any production schema change:

1. Select the intended production PostgreSQL instance and verify its identity with a read-only `SELECT current_database()` from the exact process/configuration that will run the migration.
2. Confirm the pre-migration history and application version. Do not infer the target from an environment name.
3. Take a provider backup or `pg_dump` backup using a protected credential mechanism; record a checksum and verify the archive can be listed.
4. Rehearse the same migration sequence and restore procedure against a disposable staging database with the same PostgreSQL major version.
5. Run `npm run db:migrate --workspace backend -- --database <expected-name>` once in a controlled release job against the verified target, then require `/api/health/ready` to return 200 before routing traffic.
6. Confirm data counts, constraints, indexes, and application workflows after the migration. Roll forward with a new migration for defects; restore/cut over only through an approved recovery plan.
7. Establish scheduled PostgreSQL backups, retention, alerting, RPO/RTO, and regular isolated restore drills.

`docs/database/operations.md` documents `pg_dump`/`pg_restore` procedures, but this audit did not verify a production backup provider, schedule, or production restore. That document also contains an older migration-list sentence ending at 013; reconcile that documentation with migration 014 before release.

## Uploads and persistent storage

- Import uploads use Multer memory storage, one file, with a 5 MiB upload cap; parsers cap rows/columns and XLSX expansion. Original file bytes are not retained; import rows and outcomes are stored in PostgreSQL.
- Export downloads are generated by the API and streamed as responses; they are not a durable file store.
- No application runtime filesystem persistence is required for company data, import uploads, or generated exports. Hosting ephemeral filesystems is therefore not a blocker for application data. Any research file work remains an explicit offline workflow.

## Authentication and security observations

**Positive controls observed**

- Admin passwords use salted scrypt; the code uses a 32 MiB work factor and a 12–256 character policy.
- Admin access tokens are signed using HMAC-SHA256, include issuer/audience/expiry claims, and are checked with timing-safe signature comparison.
- `AUTH_TOKEN_SECRET` is required in production and validated to be at least 32 characters.
- Login-failure counters are PostgreSQL-backed and HMAC-keyed, so instances share state; authentication and tokens are redacted from Pino logs.
- Admin APIs require bearer authentication and re-read the administrator row; deactivation/password changes invalidate existing tokens.
- The API disables `X-Powered-By`, adds restrictive API security headers, uses a JSON body-size limit, and has bounded upload parsing.
- CORS does not enable credentialed cookies; only `Content-Type` and `Authorization` are allowed.

**Production controls to confirm**

- The bearer token is stored in tab-scoped `sessionStorage`. This is not an HttpOnly cookie; an XSS issue in the frontend could access it. Enforce a site-appropriate frontend CSP/security headers at Vercel/CDN and keep dependencies updated.
- The backend CSP is for JSON API responses, not a complete frontend policy. Configure frontend CSP, HSTS, and other site headers at the frontend host. The API only emits HSTS when Express considers the request secure; behind TLS termination, configure trusted proxy CIDRs and forwarded protocol correctly.
- Do not broaden CORS to `*`; set the exact production origin. Preview deployments need a deliberate proxy or origin policy.
- The application has custom security headers rather than a general Helmet middleware; review current headers and browser behavior as part of staging acceptance.
- Proxy trust is disabled by default. If enabled to recover client IPs for login rate limiting, use exact trusted proxy ranges and block direct ingress around the proxy.
- Do not expose admin provisioning or database credentials in build logs, command arguments, or client-side `VITE_` variables.

## Deployment blockers and release risks

1. **Production database and migration state unknown.** No production database was contacted. Verify the production target, backup/PITR configuration, migration history 001–015, and PostgreSQL connectivity before production.
2. **No production frontend-to-API route configured.** There is no `vercel.json`; set `VITE_API_BASE_URL` and exact backend CORS, or add/configure a same-origin external rewrite. Confirm SPA deep links.
3. **Production routing is not configured in-repository.** Configure a same-origin rewrite or build-time `VITE_API_BASE_URL`, exact CORS origin, and SPA fallback; validate on staging.
4. **Migration release command installation needs confirmation.** `npm run db:migrate` invokes `tsx`, which is a dev dependency. Confirm the one-off migration environment installs it or provide a reviewed production invocation.
5. **Backup/restore operations are not production-verified.** Procedures exist, but no production retention, recovery objective, scheduled backup, or restore rehearsal was verified.
6. **No reviewed deployment revision.** The current worktree has extensive modified and untracked files. Review, test, and prepare a deliberate release revision before deploying.
7. **Cloud integration is unverified.** Render binding, Vercel routing, provider TLS, proxy behavior, backup configuration, and staging workflows have not been exercised against hosted infrastructure.

## Step-by-step deployment plan (not executed)

1. Review the current dirty worktree and establish the exact source revision to release; ensure migrations 014–015 and the corresponding Import Center/database changes are part of that reviewed revision.
2. Choose a production topology based on PostgreSQL connection capacity, API availability, and hosting requirements; no shared research filesystem is required for runtime application operation.
3. Provision production PostgreSQL 17 in the same region as the API. Configure TLS, private networking where possible, connection capacity, backups/PITR, retention, monitoring, and recovery contacts.
4. Create an isolated staging environment using the same database major version, hosting topology, env settings, and persistence behavior. Run frontend/backend tests, builds, migration rehearsal, import/export workflows, admin auth, and browser deep-link/API checks there.
5. Verify the staging and then production database identity read-only before any migration. Back up the production target and run the ordered migration runner as a separate controlled release task.
6. Configure the Render API using the root monorepo directory, Node >=20.19, the build/start commands above, production secrets, database TLS, and `/api/health/ready`. Confirm external ingress and port binding.
7. Confirm no runtime service depends on research files; preserve research artifacts separately under the repository's data-governance policy.
8. Configure Vercel to build `frontend/dist/`; set the API base URL or external rewrite, exact CORS if cross-origin, SPA fallback, and frontend security headers. Use a stable production domain and decide how preview environments access the API.
9. Run post-deploy smoke checks: liveness and readiness, public discovery, login/logout, admin authorization, a reversible synthetic staging write, import/export, and direct navigation to nested routes.
10. Monitor API/database logs, migration readiness, rate-limit behavior, connection usage, and backup jobs; schedule a restore drill.

## Free versus paid hosting recommendation

- **Free/demo:** Vercel Hobby can serve the static frontend; Render free services can help validate a prototype. Render documents that free web services sleep after 15 minutes and are not for production; free Render Postgres expires after 30 days and has no recovery capability. This is unsuitable for Project Atlas production data.
- **Production baseline:** Vercel paid plan if its team, usage, or commercial requirements apply; a paid Render Web Service plus managed PostgreSQL with supported backups/PITR can run a small deployment. Budget separately for database size, compute, bandwidth, and monitoring.
- **Higher availability/scale:** Keep Vercel or another static CDN for the UI, use a scalable API host and managed PostgreSQL, and size the connection pool/provider limits for the planned replica count.

Provider plans and quotas change; confirm current terms and database recovery features before purchase:

- [Vercel pricing](https://vercel.com/pricing)
- [Render pricing](https://render.com/pricing)
- [Render free service limitations](https://render.com/docs/free)
- [Render persistent disk limitations](https://render.com/docs/disks)
- [Render PostgreSQL backups and recovery](https://render.com/docs/postgresql-backups)
- [Render Web Service port binding](https://render.com/docs/web-services)
- [Vercel Vite deployment](https://vercel.com/docs/frameworks/frontend/vite)
- [Vercel external rewrites](https://vercel.com/docs/routing/rewrites)

## Safe checks performed

- Inspected root, frontend, and backend manifests; Vite/build configuration; server/config; CORS; API client; health routes; migration runner/status; database pool; import upload/parser; auth/token/password/logger/session code; environment examples; database operations docs; and Git status.
- `npm run typecheck` — passed for backend and frontend.
- Backend and frontend production builds — passed.
- Migrations 001–015 — passed on a newly created isolated PostgreSQL 17.12 synthetic database.
- Migration repeatability — passed with the TypeScript and compiled runners.
- Custom-format backup and restore rehearsal — passed between two newly named synthetic databases.
- Synthetic backend integration suite — passed with baseline fingerprints preserved.
- No hosted resource, primary database, root `.env`, Git history, or deployment setting was modified for this audit.