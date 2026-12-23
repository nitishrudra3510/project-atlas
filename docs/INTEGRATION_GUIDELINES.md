# Project Atlas integration guidelines

For development teams that will configure, run and connect Project Atlas to a larger application. It explains how the pieces fit and in which order to do things. For details it links to the existing references instead of repeating them:

| Topic | Reference |
|---|---|
| Every endpoint, parameter, response and error code | [Backend API documentation](api/BACKEND_API_DOCUMENTATION.md) |
| Frontend structure, routes, components, API mapping | [Frontend component documentation](frontend/FRONTEND_COMPONENT_DOCUMENTATION.md) |
| All environment variables | [Environment configuration](environment.md) |
| Backups, restores, CSV roles, import | [PostgreSQL and data operations](database/operations.md), [Research import](database/research-import.md) |
| Schema and ER diagram | [Database design](database/database-design.md) |

Checked against the repository on 2026-12-21.

## A. System architecture

```text
Browser ──HTTPS──▶ Static host / reverse proxy
                      ├─ /        → frontend/dist (React single-page app)
                      └─ /api/*   → Express API (Node.js, port 3001 by default)
                                        │  pg, parameterised SQL
                                        ▼
                                   PostgreSQL 17  ◀── authoritative data
                                        │ after commit (admin writes only)
                                        ▼
                                   research/*.csv  (controlled export files)
```

| Layer | Responsibility | Does not |
|---|---|---|
| PostgreSQL | Stores all application data: companies, taxonomy, profiles, locations, offerings, contacts, sources, evidence, verification history, admin accounts, drafts, login-limit counters, CSV-sync state | — |
| API (`backend/`) | Validates requests, runs search/filter/sort/paging in SQL, authenticates admins, makes every write in a transaction, then synchronises CSV files | Serve the frontend files; requests to non-API paths return 404 JSON |
| Frontend (`frontend/`) | Static single-page app; all data through the API; discovery state in the URL | Store company data; enforce access (the API does) |
| CSV files (`research/`) | Import source for a new database, and export written by the API after admin changes | Serve the application; the API never reads company data from CSV at request time |

**Data flow:**

- **Reads:** browser → `GET /api/...` → SQL → JSON.
- **Admin writes:**
  1. Browser → `POST`/`PATCH`/`PUT`/`DELETE /api/admin/...` with a bearer token.
  2. One PostgreSQL transaction, which also records a CSV-sync job.
  3. After the commit, the affected CSV files are rewritten.

## B. Prerequisites and setup

| Requirement | Version |
|---|---|
| Node.js | 20.19+ or 22.12+ (`engines: >=20.19.0`; Vite 6 needs 20.19+/22.12+). Verified with Node 26.15 |
| npm | Comes with Node; workspaces are used. Verified with npm 11.21 |
| PostgreSQL | 17 (verified with 17.12). `psql`, `pg_dump`, `pg_restore` for operations |
| Python 3 | Only for the research scripts, not for running the application |

Local development, from the repository root:

```sh
cp .env.example .env              # then set DATABASE_URL (and AUTH_TOKEN_SECRET for admin)
npm install
createdb <database>               # a new database; skip for an existing one
npm run db:migrate --workspace backend -- --database <database> # applies every pending migration after identity check
npm run db:import -- --database <database>   # new, empty database only
npm run admin:create -- --database <database> --email <e-mail> --display-name "<name>"
npm run dev                       # API on :3001, frontend on :5173 (proxying /api)
```

- **`npm run admin:create`:** reads the password from the terminal prompt or standard input, never from an argument.
- **`npm run dev`:** starts the frontend with `--host 0.0.0.0`, so other devices on the network can reach it. Use `npm run dev --workspace frontend -- --host localhost` (with the backend started separately) to keep it local.
- **`--database`:** the migration, import, and admin commands refuse to write unless the expected name matches `current_database()`.

## C. Environment configuration

The backend reads the repository-root `.env`. Variables already set in the process environment take precedence. The full table, with defaults and ranges, is in [Environment configuration](environment.md). Here is what an integrator must decide:

| Concern | Variable | Notes |
|---|---|---|
| Database | `DATABASE_URL` | The only database setting. `DATABASE_SSL=true` enables TLS with certificate verification. Optional `DATABASE_CONNECTION_TIMEOUT_MS`, `DATABASE_STATEMENT_TIMEOUT_MS` |
| API address | `PORT` | Default 3001. All routes are under `/api` |
| Frontend → API | `VITE_API_BASE_URL` (in `frontend/.env`, build time) | Empty means same origin `/api`. For a separate API host, the full URL ending in `/api`. It is compiled into public JavaScript, so it must never contain a secret |
| Dev proxy | `API_PROXY_TARGET` (in `frontend/.env`) | Where the Vite dev and preview servers forward `/api`; default `http://localhost:3001`. Not used in a production build |
| CORS | `CORS_ORIGIN` | Exactly one allowed browser origin, for example `https://atlas.example.com`. Not needed when site and API share an origin |
| Admin authentication | `AUTH_TOKEN_SECRET` | At least 32 characters. Without it, login and admin routes answer 503, and `NODE_ENV=production` refuses to start. Also `AUTH_TOKEN_TTL_MINUTES`, `LOGIN_RATE_LIMIT_MAX_FAILURES`, `LOGIN_RATE_LIMIT_WINDOW_MINUTES` |
| Reverse proxy | `TRUSTED_PROXY_CIDRS` | Comma-separated IPs/CIDRs of your proxies; `/0` is rejected. `TRUST_PROXY` is deprecated |
| Logging | `LOG_LEVEL`, `NODE_ENV` | Logs redact `Authorization`, cookies, passwords and tokens |

Generate the secret with:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Store it in your secret manager. Do not commit `.env`; `.gitignore` excludes it.

## D. Database and migrations

**Create and configure.** Create an empty PostgreSQL 17 database, then point `DATABASE_URL` at it. The account needs rights to create tables, views, triggers and functions for migrations; the running API needs read/write on those objects.

**Migrations.**

- **Files:** `database/migrations/001_…sql` to `016_…sql` in the current repository. They are applied in file-name order, and each runs in its own transaction with a row added to `public.atlas_migrations`.
- **Locking:** `npm run db:migrate --workspace backend -- --database <expected-database-name>` holds a PostgreSQL advisory lock, so two runners cannot overlap. The runner compares the expected name with `current_database()` before writing.
- **What it applies:** every pending file. It has no "up to" or dry-run option, so review new files before running it.
- **Applied files:** never edit or delete one; add a new numbered file instead.

**Run migrations before routing traffic.** The API does not apply migrations or reject startup when they are pending. `GET /api/health/ready` checks database connectivity and compares the files shipped with the running code to `public.atlas_migrations`, independent of `search_path`. It returns `503` with `"migrations": "pending"` when files are missing from the public history, `"migration_history": "not_found"` when no table exists, or `"migration_history": "wrong_schema"` when the table exists outside (or alongside) public. It never applies migrations or creates a history table and does not compare checksums of already-recorded files. Two earlier outages were caused by missing migrations:

| Database state | Symptom |
|---|---|
| Without 006 | Company list and filters returned `500` |
| Without 012 | Every login returned `500` |

Use `/api/health/ready` as the deployment readiness probe; pending migration file names are logged but not returned in the response. To list the differences yourself, for example before starting the API:

```sh
# Lists migration files not recorded in the database (and the reverse). No output = in sync.
comm -3 <(ls database/migrations | grep -E '^[0-9]+_.+\.sql$' | sort) \
        <(psql --no-psqlrc --tuples-only --no-align --dbname="service=atlas" \
            --command="SELECT name FROM public.atlas_migrations ORDER BY name" | sort)
```

Use a libpq service file or passfile rather than a password on the command line. A read-only role is enough for this check.

**Backup and restore.**

- **Before running migrations or an import on a shared database:** take a custom-format backup (`pg_dump --format=custom`).
- **Verifying a backup:** restore it into a separate, new database, then compare counts and fingerprints.
- **Never** restore over a live database.

The exact commands are in [operations: backup and restore](database/operations.md#backup-and-restore).

**Loading data.** `npm run db:import` is for a new database only. It requires migrations 001–006, runs in one transaction, refuses to overwrite differing rows unless `--allow-overwrite` is given, and never deletes. See [Research import](database/research-import.md).

## E. API integration

- **Base URL:** `https://<api-host>/api`, or `/api` from the same origin.
- **Format:** responses are JSON. Successful single records come as `{ "data": … }`; the company list as `{ "data": [...], "pagination": {...} }`. A `204` has no body.
- **Public reads need no authentication:**
  - `GET /api/companies`, `/api/companies/:id`
  - `/api/industries`, `/api/industries/:industry`
  - `/api/subcategories`, `/api/filters`
  - `/api/health`, `/api/health/ready`

**Admin sign-in flow:**

1. `POST /api/auth/login` with `{ "email": "…", "password": "…" }`. It returns `access_token`, `token_type: "Bearer"`, `expires_at` and `admin`.
2. Send `Authorization: Bearer <access_token>` on every `/api/admin/*` request and on `GET /api/auth/me`.
3. When the token expires (default 60 minutes), sign in again. There is no refresh token and no logout endpoint; discard the token on the client.
4. A `401` means the session is invalid. A `429 TOO_MANY_LOGIN_ATTEMPTS` comes with `Retry-After` in seconds; after 5 failures per IP or e-mail, login is blocked for 15 minutes.

Keep tokens out of URLs, logs and persistent storage. The bundled frontend keeps the token in `sessionStorage`.

**Errors:**

- **Format:** `{ "error": { "code", "message", "details"? } }`.
- **Branch on the HTTP status and `code`**, not on the message text.
The full status and code table is in [API error handling](api/BACKEND_API_DOCUMENTATION.md#5-error-handling).

**Search, filters, paging, sorting:**

- All work happens in PostgreSQL through `GET /api/companies` query parameters: `q`, `industry`, `subcategory`, `country`, `location`, `business_type`, `employee_range`, `founded_from`/`founded_to`, `identity_status`, `documentation_status`, `verification_status`, `sort`, `order`, `page`, `page_size` (at most 100).
- **List filters:** repeat the parameter for several values; values of one filter are OR-ed, and different filters are AND-ed. Use repetition (not commas) for `employee_range`, since its values contain commas.
- **Paging:** use the returned `pagination.total_pages` instead of fetching everything.

Parameters and limits are documented in [`GET /api/companies`](api/BACKEND_API_DOCUMENTATION.md#get-apicompanies).

## F. Frontend integration

- **Build:** `npm run build --workspace frontend` produces static files in `frontend/dist/`. Serve them from any static host.
- **Connecting to the API:**
  - **Same origin (recommended):** route `/api/*` to the API and leave `VITE_API_BASE_URL` empty. No CORS configuration is needed.
  - **Different origin:** build with `VITE_API_BASE_URL=https://<api-host>/api`, and set the API's `CORS_ORIGIN` to the site's origin. CORS allows only that one origin, with the `Content-Type` and `Authorization` headers.
- **Routing:** client-side, so the host must answer unknown paths with `index.html` (for example `/companies/<id>` opened directly).
- **Authentication:** admin pages (`/dashboard`, `/account`, `/onboarding`, `/admin/*`) redirect to `/admin/login` without a session. This only controls display; the API enforces access on every request.
- **Reusing the API client:** in another React codebase, reuse `frontend/src/api/client.ts` and `atlas.ts` (one function per endpoint, typed by `types.ts`) instead of calling `fetch` directly.

Routes, components and the component-to-API table are in the [frontend component documentation](frontend/FRONTEND_COMPONENT_DOCUMENTATION.md).

## G. PostgreSQL and CSV exchange

PostgreSQL is the operational source of truth. Migration 015 retired the legacy automatic PostgreSQL-to-CSV synchronization triggers and runtime paths; `manual_company_csv_sync` and its historical rows remain for reference only. The API does not require, read, or write a local research directory.

- **Research CSV → PostgreSQL:** `npm run db:import` is an explicit, reviewed operation with a named database target. It refuses to overwrite differing values unless `--allow-overwrite` is supplied and never deletes rows. See [Research import](database/research-import.md).
- **Import Center → PostgreSQL:** CSV/XLSX/JSON uploads are parsed in memory. PostgreSQL stores normalized import run and row records; original uploaded bytes are not retained.
- **PostgreSQL → export downloads:** CSV/XLSX/JSON/ZIP output is generated from PostgreSQL on request; generated files are not persistent application storage.
- **Research artifacts:** candidate/evidence inputs, audit CSVs, reports, and snapshots remain explicit offline workflow material. They are not loaded during application startup or used by normal API reads.

**Archived companies (migration 013):**

- **Archiving is database state.** `companies.archived_at`, `archived_by`, and `archive_reason` record the archive; public query paths exclude the company. No CSV is rewritten.
- **The importer and archived companies.** `db:import` verifies only active companies against the active exports. It refuses exports that still contain rows of an archived company, so an old CSV cannot overwrite or unarchive it.
- **Deletion.** Companies cannot be deleted: a database trigger refuses `DELETE FROM companies` unless a reviewed transaction sets `project_atlas.allow_company_delete = 'on'`.

**Data handling:** back up PostgreSQL for application recovery. Keep research artifacts under their separate retention policy; they are not a synchronized database backup. A spreadsheet-safe viewing copy can be made with `research/scripts/spreadsheet_safe_export.py`; do not re-import the sanitized output.

## H. Deployment and reverse proxy

1. **Build:** `npm ci && npm run build` builds `backend/dist/` and `frontend/dist/`.
2. **Keep the repository layout on the server.** The API locates `database/migrations/` and the root `.env` relative to `backend/`; it has no runtime dependency on `research/`.
3. **Secrets:** provide `DATABASE_URL` and `AUTH_TOKEN_SECRET` from your secret manager as process environment variables, with `NODE_ENV=production`.
4. **Back up the database**, verify `SELECT current_database()` matches the intended target, then run `npm run db:migrate --workspace backend -- --database <expected-database-name>`. The runner independently checks the connected database before its first write. After starting the API, `/api/health/ready` must return 200 (section D); route traffic only then.
5. **Start the API** with `npm run start --workspace backend` (runs `node dist/server.js`). It stops cleanly on `SIGTERM`/`SIGINT`.
6. **Serve the site:** `frontend/dist/` from a static host, with the `index.html` fallback.
7. **Reverse proxy:** route `/api/*` to the API.
8. **Verify** with the checklist in section J.

**TLS and proxy settings:**

- **TLS:** terminate it at the proxy and forward `X-Forwarded-Proto: https`.
- **`TRUSTED_PROXY_CIDRS`:** set it to the proxy's address range, so client IPs (used for the login limit) and the secure flag are read correctly. Allow traffic to the API only from the proxy.
- **HSTS:** in production the API sends it only on requests it considers secure.
- **CSP:** the API sends a restrictive one for its JSON responses. Configure the site's own CSP on the static host.
- **Database TLS:** use `DATABASE_SSL=true` when the database is reached over a network.

**Health checks:**

| Endpoint | Meaning | Suggested use |
|---|---|---|
| `GET /api/health` | The process is up | Liveness |
| `GET /api/health/ready` | PostgreSQL answers and every shipped migration is recorded (503 otherwise, with `database` and `migrations` saying why) | Readiness |

Neither endpoint checks authentication configuration; no runtime CSV path is required.

## I. Troubleshooting

| Symptom | Likely cause | Safe check |
|---|---|---|
| API exits at start with `Invalid environment configuration` | Missing or invalid variable (for example `AUTH_TOKEN_SECRET` in production, `TRUST_PROXY=true` without CIDRs) | Read the message; it names the variable, not its value |
| `/api/health/ready` returns 503 with `"database": "unavailable"` | Database unreachable, wrong URL, TLS mismatch | `psql --dbname="service=atlas" -c "select 1"`; check `DATABASE_SSL` |
| `/api/health/ready` returns 503 with `"migrations": "pending"` | Migrations not applied | Server log lists the missing files; verify the target, back it up, then run `npm run db:migrate --workspace backend -- --database <expected-database-name>` |
| `/api/health/ready` returns `"migration_history": "not_found"` or `"wrong_schema"` | No public history table, or history is outside/duplicated across schemas | Inspect `current_schema()`, `search_path`, `to_regclass('atlas_migrations')`, `to_regclass('public.atlas_migrations')`, and `pg_tables`. Do not rerun or recreate migration history until its location is confirmed. |
| Login returns 503 `AUTH_NOT_CONFIGURED` | No `AUTH_TOKEN_SECRET` | Set it and restart |
| Login 401 with correct password | Account inactive, wrong database, or password changed | Confirm `DATABASE_URL` points at the database where the account was created; accounts do not carry over between databases |
| Login 429 | Rate limit reached | Wait for `Retry-After`. Behind a proxy without `TRUSTED_PROXY_CIDRS`, every user shares the proxy's IP counter |
| Browser: "blocked by CORS policy" | Site origin differs from `CORS_ORIGIN` (scheme, host and port must match exactly) | Compare the page origin with `CORS_ORIGIN`, or serve the API under the site's `/api` |
| Site loads, but every API call fails with "API is unavailable" | `/api` not routed to the API, or wrong `VITE_API_BASE_URL` at build time | Open `<site>/api/health` in the browser |
| Direct link to `/companies/<id>` returns 404 | Static host lacks the `index.html` fallback | Configure the fallback |

Never paste `.env` contents, connection strings or tokens into tickets or logs.

## J. Integration acceptance checklist

- [ ] Node.js, npm and PostgreSQL 17 versions meet section B.
- [ ] `.env` (or process environment) sets `DATABASE_URL`, `AUTH_TOKEN_SECRET` (32+ characters) and `NODE_ENV`; no secret appears in the repository, the frontend bundle or `VITE_` variables.
- [ ] A backup exists and has been restored into a separate database successfully.
- [ ] `npm run db:migrate --workspace backend -- --database <expected-database-name>` completed after a read-only identity check and backup.
- [ ] `GET /api/health` → 200 and `GET /api/health/ready` → 200 with `"migrations":"current"` and `"migration_history":"public"`.
- [ ] `GET /api/companies` returns the expected `pagination.total`; this equals `SELECT count(*) FROM companies`.
- [ ] A search (`?q=`), a filter (`?industry=` and `?country=` together), a sort and the last page return results consistent with the database.
- [ ] `GET /api/companies/<id>` returns a full profile; an unknown ID returns 404.
- [ ] `GET /api/filters` and `GET /api/industries` return data; industry counts are plausible.
- [ ] An administrator created with `npm run admin:create` can sign in. `GET /api/auth/me` returns 401 without a token and 200 with it. A wrong password returns 401, and repeated failures return 429 with `Retry-After`.
- [ ] The site loads at its public URL. Company discovery shows the database total, and filters, paging and a company profile work. A direct link to a profile works. Admin pages redirect to sign-in when signed out.
- [ ] For a separate API origin: requests from the site succeed, and a request with a different `Origin` gets no `Access-Control-Allow-Origin` header.
- [ ] One admin edit on a synthetic test record succeeds and is visible through a subsequent PostgreSQL-backed API read.
- [ ] TLS is enforced at the proxy, `TRUSTED_PROXY_CIDRS` lists only the proxies, and the API is not reachable around the proxy.
- [ ] Known limitations have been reviewed: one admin role, no logout endpoint; companies are archived, never deleted.
