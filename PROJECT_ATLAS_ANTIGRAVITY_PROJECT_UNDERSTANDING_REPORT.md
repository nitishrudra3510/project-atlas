# Project Atlas — Antigravity Project Understanding & QA Onboarding Report

**Prepared by:** Antigravity (Independent Browser QA Engineer)  
**Date:** 2026-12-21  
**Repository:** `project-atlas-main` (branch `main`, HEAD `926a3d9`, 162 uncommitted working-tree entries)  
**Status:** Onboarding complete — read-only inspection only. No source code, database records, migrations, admin accounts, research files, or Git state were modified.

---

## 1. Project Overview

Project Atlas is a global company research, intelligence, and discovery platform built as a TypeScript npm-workspace monorepo. It maintains structured, source-backed company records in PostgreSQL (authoritative store) alongside controlled CSV exchange exports in `research/`.

Core capabilities confirmed in source code:
- **Public discovery & listing** (`/companies`): keyword search, combined multi-facet filtering, sorting, URL-persisted query state, and pagination.
- **Public company profiles** (`/companies/:companyId`): identity status, documentation completeness (missing fields explicitly named), facts with source basis, offerings, categorized locations, public contacts, research sources, field-level evidence, and verification history.
- **Industry & subcategory explorer** (`/industries`, `/industries/:industry`): 20 industries and their subcategories with live active-company counts.
- **Administrator workspace** (`/dashboard`, `/onboarding`, `/account`, `/admin/*`): authenticated login, session verification, draft-backed multi-step company creation, per-section company editing, child-record management (locations, products/services, contacts), classification & business-type replacement, source addition, identity/verification reviews, field-evidence review, and archive/restore (soft deletion) safeguards.
- **Dataset:** 1,001 companies live in `project_atlas_1000_verify` (confirmed via `GET /api/companies?page_size=1` returning `pagination.total: 1001`). The curated research exports describe 1,000 companies plus Facilio (added directly and noted under open items `DQ-1` and `DQ-2`).

---

## 2. Technology Stack

Verified from [package.json](file:///Users/nitishkumar/Documents/project-atlas-main/package.json), [backend/package.json](file:///Users/nitishkumar/Documents/project-atlas-main/backend/package.json), [frontend/package.json](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/package.json), and execution reports:

| Layer | Technologies |
| --- | --- |
| **Monorepo / Runtime** | npm workspaces (`frontend`, `backend`), Node.js `>=20.19.0`, `concurrently` `^9.2.1` |
| **Frontend** | React `19.1.1`, React Router `7.18.8`, TypeScript `5.9.2`, Vite `6.3.5`, `lucide-react` `0.468.0` |
| **Frontend Testing** | Vitest `4.1.12`, `@testing-library/react` `16.3.3`, `@testing-library/user-event` `14.6.15`, `jsdom` `26.1.0` |
| **Backend** | Express `5.1.0`, TypeScript `5.9.2`, `tsx` `4.20.5`, `pg` `8.16.3`, `zod` `4.1.5`, `cors` `2.8.5`, `dotenv` `16.6.1`, `pino` `9.9.0`, `pino-http` `10.5.0` |
| **Backend Testing** | Vitest `4.1.12`, `supertest` `7.1.4` |
| **Database** | PostgreSQL 17 (reported `17.12` in migration 013 report; listening locally on port `5432`) |
| **Research Tooling** | Python scripts in `research/scripts/` (including CSV export, validation, auditing, and 3 test scripts) |

---

## 3. Architecture and Folder Structure

```text
project-atlas-main/
├── package.json                    # Root npm workspace scripts (dev, build, typecheck, test, db:*, admin:create)
├── .env / .env.example             # Root environment config (read by backend/src/config.ts; credentials not inspected)
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vitest.config.ts            # fileParallelism: false, testTimeout: 30_000
│   └── src/
│       ├── server.ts               # HTTP listen, startup CSV-sync recovery, SIGINT/SIGTERM shutdown
│       ├── app.ts                  # Express 5 app, security headers, CORS, JSON 100kb limit, routers, 404, errorHandler
│       ├── config.ts               # Zod-validated env parsing (root .env)
│       ├── logger.ts               # Pino logger with redaction rules
│       ├── auth/                   # scrypt password hashing, HS256 JWT issue/verify
│       ├── db/                     # Pool, transaction wrapper, migration runner/status, CSV importer, admin CLI
│       ├── domain/vocabulary.ts    # Controlled enum constants mirrored from DB CHECK constraints
│       ├── errors/app-error.ts     # Structured HTTP error class
│       ├── middleware/             # authenticate (requireAdmin), error-handler, validate
│       ├── routes/                 # health, auth, companies, industries/subcategories, filters, admin (27 routes)
│       ├── services/               # company-discovery, company-profile, research-csv-sync, shared-login-rate-limiter
│       └── test/                   # Setup, rate-limit worker, integration test suite & helpers
├── frontend/
│   ├── package.json
│   ├── vite.config.ts              # Dev port 5173 (strictPort), /api proxy -> API_PROXY_TARGET || http://localhost:3001
│   ├── vitest.config.ts            # jsdom environment
│   └── src/
│       ├── main.tsx / App.tsx      # Providers (Theme, Auth, Toast) and React Router route map
│       ├── api/                    # client.ts (fetch/ApiError/auth bridge), atlas.ts (API calls), types.ts
│       ├── auth/                   # AuthContext, RequireAdmin, session.ts (sessionStorage), onboarding.ts
│       ├── components/             # AppLayout, CompanyFilters, Dialog, GlobalSearch, Pagination, RecordForm, SearchInput, Toast, states, ui
│       ├── hooks/                  # useApi, useCompanySearch, useDocumentTitle
│       ├── lib/                    # companyQuery, format, forms, vocabulary
│       ├── pages/                  # Landing, Companies, Company, Industries, Industry, Help, NotFound, AdminDashboard, Onboarding, Account
│       ├── pages/admin/            # LoginPage, AdminCompaniesPage, AdminCompanyPage, AdminNewCompanyPage, ChildRecords, ClassificationEditor, fields.ts
│       ├── theme/ThemeContext.tsx  # Light/dark theme state
│       └── test/                   # admin, discovery, lib, workspace tests + helpers & setup
├── database/
│   ├── migrations/                 # 13 ordered SQL files (001_initial_schema.sql through 013_company_archive.sql)
│   └── schema/README.md            # Canonical migration summary
├── research/
│   ├── companies/                  # Authoritative CSV exchange exports + research-candidates.json
│   ├── industries/                 # Taxonomy CSVs, docs, taxonomy-source.json
│   ├── sources/                    # Source evidence, field evidence, URL HTTP audit CSVs
│   ├── verification/               # verification_history.csv
│   ├── expansion/                  # Candidate leads, duplicate/correction ledgers, collected evidence
│   ├── data-dictionary/            # Company data dictionary & CSV import guide
│   ├── reports/                    # Research methodology, quality, statistics, missing info reports
│   ├── scripts/                    # Python dataset build/audit/export scripts & 3 test files
│   └── .atlas-sync/                # CSV synchroniser working directory (research/archive/ does not exist yet)
├── docs/                           # Architecture, DB design/ops/import, API docs, frontend docs, integration guidelines, known limitations register
└── PHASE_02_*.md / PHASE_03_*.md   # Audit, completion, and migration execution reports
```

---

## 4. Frontend-to-Backend-to-Database Flow

```mermaid
flowchart LR
  Browser["React 19 UI (localhost:5173)"] -->|"/api/* (Vite dev proxy in dev)"| API["Express 5 API (localhost:3001)"]
  API -->|"CORS, CSP/headers, Pino log, JSON 100kb"| Routes["Public GET / Auth / Admin Routers"]
  Routes -->|"Zod validation + requireAdmin (admin only)"| Services["Discovery, Profile, Rate Limiter, CSV Sync"]
  Services -->|"Parameterized SQL (pg Pool, max 10)"| DB[("PostgreSQL 17: project_atlas_1000_verify")]
  DB -->|"Outbox trigger (migrations 009-010)"| Sync["Staged & journaled CSV sync"]
  Sync -->|"Active rows / archive mirror"| CSV["research/ & research/archive/"]
```

Key verified flow details:
1. **API Base & Proxy:** Frontend calls `VITE_API_BASE_URL || "/api"` ([client.ts](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/api/client.ts#L21)). In development, Vite proxies `/api` to `API_PROXY_TARGET || http://localhost:3001` ([vite.config.ts](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/vite.config.ts#L7)).
2. **Error Envelope & Mapping:** Backend returns `{ error: { code, message, details? } }` via [error-handler.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/middleware/error-handler.ts). Known PostgreSQL error codes are translated cleanly: `57014` → `503 DATABASE_TIMEOUT`, `23505` → `409` conflict codes, `23503` → `409 RECORD_IN_USE` or `422 INVALID_REFERENCE`, `23514` → `422 CONSTRAINT_VIOLATION`, `23502` → `422 MISSING_REQUIRED_FIELD`, `22xxx` → `400 INVALID_VALUE`. Unhandled errors return generic `500 INTERNAL_SERVER_ERROR`.
3. **401 Handling:** When an authenticated frontend request receives `401`, `apiRequest` invokes `auth.onUnauthorized()` ([client.ts](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/api/client.ts#L80)), which clears `sessionStorage` and sets `endedBecause = "expired"` ([AuthContext.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/auth/AuthContext.tsx#L47-L49)).
4. **Transactions & CSV Sync:** Admin writes run inside `withTransaction`, which sets `project_atlas.csv_sync_enabled = 'true'` locally ([transaction.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/db/transaction.ts#L14)). Migrations 009–010 enqueue durable CSV sync jobs in the same transaction; after commit, `synchronizeMutation` calls `synchronizeCompanyToResearchCsv(companyId)`. If CSV sync fails, the PostgreSQL commit is preserved and the API responds `500 CSV_SYNC_FAILED` with `details: [{ path: "company_id", message: companyId }]` so the caller can retry ([admin.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/admin.ts#L509-L520), [L818-L827](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/admin.ts#L818-L827)).
5. **Startup Recovery:** On server startup, [server.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/server.ts#L9-L16) asynchronously calls `recoverPendingCompanyCsvSync()` to recover interrupted `pending`/`processing` jobs (up to 100 per start per `CSV-1`).
6. **Public vs Admin Archive Filtering:** Public `listCompanies` defaults to scope `"active"` (`c.archived_at IS NULL`) and omits `archived_at` ([company-discovery.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/services/company-discovery.ts#L171-L194)). Public `getCompanyProfile` returns `null` (→ `404`) for archived records and omits the `archive` property ([company-profile.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/services/company-profile.ts#L44), [L144-L148](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/services/company-profile.ts#L144-L148)). Industries, subcategories, and filters all join `companies ... AND archived_at IS NULL` so counts reflect active companies only.

---

## 5. Main Application Modules

### Backend Modules
| Module | Responsibility |
| --- | --- |
| [routes/health.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/health.ts) | `GET /api/health` (liveness) and `GET /api/health/ready` (DB `SELECT 1` + checks shipped migration files against `atlas_migrations`, returning `503` if pending or unverified) |
| [routes/auth.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/auth.ts) | `POST /api/auth/login` (strict schema, shared rate limit, constant-time password check) and `GET /api/auth/me` (`requireAdmin`); sets `Cache-Control: no-store` |
| [routes/companies.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/companies.ts) | Public `GET /api/companies` and `GET /api/companies/:companyId` (active companies only) |
| [routes/industries.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/industries.ts) | Public `GET /api/industries`, `GET /api/industries/:industry` (UUID or slug), and `GET /api/subcategories` (optional `industry` filter) |
| [routes/filters.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/filters.ts) | Public `GET /api/filters` returning counts for countries, business types, employee ranges, identity/documentation/verification statuses, and founded-year range |
| [routes/admin.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/admin.ts) | **27 authenticated routes** (all behind `adminRouter.use(requireAdmin)` and `Cache-Control: no-store`): drafts, duplicate check, admin list/profile, archive/restore, company CRUD, profile/classification/business-type updates, locations/offerings/contacts CRUD, sources, verifications, identity, field-evidence review, CSV-sync retry |
| [services/research-csv-sync.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/services/research-csv-sync.ts) | Advisory-locked, staged, journaled CSV writer managing active exports and `research/archive/` mirror |
| [services/shared-login-rate-limiter.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/services/shared-login-rate-limiter.ts) | PostgreSQL-backed HMAC-keyed login failure limiter using `pg_advisory_xact_lock` (default 5 failures / 15 min per IP and per e-mail) |
| [db/import-research.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/db/import-research.ts) & [research-import.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/db/research-import.ts) | Guarded CSV importer and `--verify-only` mode; blocks imports containing archived company rows; skips archived rows during verification; allows admin-reviewed field evidence (`reviewed_by IS NOT NULL`) |

### Frontend Routes & Pages ([App.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/App.tsx))
| Route | Component | Access | Purpose |
| --- | --- | --- | --- |
| `/` | `LandingPage` | Public | Standalone landing page (outside `AppLayout`) |
| `/companies` | `CompaniesPage` | Public | Search, combined filters, sorting, paging, URL state |
| `/companies/:companyId` | `CompanyPage` | Public | Full profile, missing info, sources, evidence, verification history, Edit shortcut if signed in |
| `/industries` | `IndustriesPage` | Public | Grid of 20 industries with active counts |
| `/industries/:industry` | `IndustryPage` | Public | Industry detail & subcategories linking into filtered `/companies` |
| `/help` | `HelpPage` | Public | Help and documentation |
| `/admin/login` | `LoginPage` | Public | Administrator sign-in form with visibility toggle & validation |
| `/dashboard` | `AdminDashboardPage` | Admin | Live directory counts, pending verification link, quick actions |
| `/onboarding` | `OnboardingPage` | Admin | First-time workspace introduction |
| `/account` | `AccountPage` | Admin | Admin account and preferences |
| `/admin` | Redirect | Admin | Redirects to `/admin/companies` |
| `/admin/companies` | `AdminCompaniesPage` | Admin | Admin list using `GET /api/admin/companies` with `Record status` (`active`/`archived`/`all`) and `Archived` tag |
| `/admin/companies/new` | `AdminNewCompanyPage` | Admin | 8-step wizard with PostgreSQL draft save/restore/discard, duplicate check, atomic create, CSV retry banner |
| `/admin/companies/:companyId` | `AdminCompanyPage` | Admin | 9-section editor (`details`, `profile`, `classification`, `locations`, `offerings`, `contacts`, `sources`, `verification`, `evidence`) + Archive/Restore lifecycle dialogs |
| `*` | `NotFoundPage` | Public | Fallback 404 page |

---

## 6. Existing Workflows

1. **Public Discovery & Exploration:** URL parameters in [companyQuery.ts](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/lib/companyQuery.ts) map 1:1 to `GET /api/companies` parameters (`q`, `industry`, `subcategory`, `country`, `location`, `business_type`, `employee_range`, `founded_from`, `founded_to`, `identity_status`, `documentation_status`, `verification_status`, `sort`, `order`, `page`, `page_size`). `employee_range` avoids comma splitting because values contain commas (e.g., `"1,001-5,000"`). Changing filters resets `page` to 1.
2. **Company Creation (`AdminNewCompanyPage`):**
   - 8 steps: Basic, Overview, Classification, Locations, Offerings & contacts, Sources & evidence, Verification, Review.
   - Loads existing PostgreSQL draft (`GET /api/admin/company-draft`) or migrates any legacy `localStorage` draft (`project-atlas.manual-company-draft`).
   - Supports manual draft save (`PUT`), cancel/discard (`DELETE`, currently using `window.confirm`), and `beforeunload` warning when dirty.
   - Advancing past Step 0 triggers `POST /api/admin/companies/duplicate-check` across display name, legal name, normalized website host, and registration number + country.
   - Submitting runs `POST /api/admin/companies` atomically (company, profile, sources, classifications, business types, locations, offerings, contacts, optional identity/verification, and clears the draft). A `submitting` ref prevents double-submit.
   - If PostgreSQL commits but CSV sync fails (`CSV_SYNC_FAILED`), an inline retry banner invokes `POST /api/admin/companies/:id/research-csv-sync`.
3. **Company Editing (`AdminCompanyPage`):**
   - Fetches from `GET /api/admin/companies/:id` (so archived records load for administrators).
   - All 9 editor sections stay mounted with `hidden={key !== active}` so unfinished edits survive switching tabs.
   - Uses `RecordForm` with edit confirmation dialogs showing changes; API validation errors map back to fields.
   - `ChildRecords` manages create/edit/delete for locations, offerings, and contacts; deletion is blocked in both UI and API (`409 RECORD_HAS_EVIDENCE`) when cited by `company_field_evidence`.
   - `ClassificationEditor` replaces classifications atomically (enforces exactly 1 primary, no duplicate subcategories, demotes existing primary first to satisfy the unique partial index).
   - Sources are append-only in the UI (cannot be edited or deleted).
   - Identity updates and verification reviews append entries to `company_verifications`; `verified`/`partially_verified` research statuses and `verified` identity require an accessed source of the same company.
4. **Archive & Restore Lifecycle (Section E / Migration 013):**
   - **Archive:** Clicking `Archive company` opens `LifecycleDialog`, requiring a reason of `>= 10` trimmed characters and a checked confirmation box (`{ reason, confirm: true }`). Backend locks the row, rejects already-archived rows (`409 COMPANY_ALREADY_ARCHIVED`), sets `archived_at`, `archived_by`, `archive_reason`, appends an audit row to `company_verifications` (leaving research/identity status unchanged), and syncs CSVs (moves rows from active exports to `research/archive/` + `archived_companies.csv`).
   - **Read-only while archived:** Every write endpoint calls `lockCompany(client, companyId)` (without `allowArchived`) and throws `409 COMPANY_ARCHIVED`. In the UI, `AdminCompanyPage` displays a warning banner and `Restore company` button and hides the editor panel ([AdminCompanyPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminCompanyPage.tsx#L88-L95)).
   - **Duplicate protection while archived:** Archived rows keep their name, website host, and registration number; duplicates remain blocked (`409`), and `duplicate-check` returns `archived: true` (note UI gap in Section 10).
   - **Restore:** Requires a reason (`>= 10` characters), rejects active companies (`409 COMPANY_NOT_ARCHIVED`), clears archive fields, logs an audit entry in `company_verifications`, and moves CSV rows back to active exports.
   - **Hard delete guard:** No delete endpoint exists. Trigger `companies_prevent_delete` raises `restrict_violation` (`23001`) on `DELETE FROM companies` unless `project_atlas.allow_company_delete = 'on'` is set inside a reviewed transaction.

---

## 7. Authentication and Permissions

Verified from [auth.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/auth.ts), [authenticate.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/middleware/authenticate.ts), [token.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/auth/token.ts), [password.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/auth/password.ts), [session.ts](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/auth/session.ts), and [admin.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/admin.ts):

- **Role model:** Single administrator role (`admin_users`). No public registration, no password reset UI, no additional roles. Accounts are created only via CLI (`npm run admin:create`).
- **Passwords:** `scrypt` (`N = 32768`, `r = 8`, `p = 1`, 64-byte key, 16-byte random salt, constant-time compare). Unknown emails use `timingDummyHash()`. Minimum 12 chars for creation, max 256.
- **Tokens:** Compact HS256 JWT signed with `AUTH_TOKEN_SECRET` (min 32 chars; required when `NODE_ENV=production`; if absent in dev, auth endpoints return `503 AUTH_NOT_CONFIGURED`). Claims: `sub`, `iat`, `exp`, `iss: "project-atlas"`, `aud: "project-atlas-admin"`. Default TTL: 60 minutes. Exact header check blocks `alg: none` and algorithm confusion.
- **Server-side verification & revocation:** `requireAdmin` re-reads `admin_users` on every request and rejects missing, inactive, or modified accounts (`updated_epoch > claims.iat`).
- **Rate limiting:** Shared PostgreSQL-backed limiter (`admin_login_rate_limits`), keyed by HMAC-SHA256 hashes of `ip:<ip>` and `email:<email>`, default 5 failures per 15 minutes (`429 TOO_MANY_LOGIN_ATTEMPTS` with `Retry-After`).
- **Browser session:** Stored in `sessionStorage` key `atlas.admin.session` (tab-scoped, cleared on tab close or sign-out). Revalidated on mount via `GET /api/auth/me`. Timer clears session at `expiresAt`.
- **Sign-out limitation:** Client-only (`logout()` clears `sessionStorage`). No server-side logout route exists; copied tokens stay valid until expiry (`AUTH-2`).
- **Log redaction:** Pino redacts `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, `password`, `token`, and `password_hash` (note: `access_token` is not listed, though response bodies are not logged today).

### Verified Route Count & Permission Matrix
Direct inspection of [admin.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/admin.ts) confirms **27** routes under `/api/admin` (4 more than the 23 documented in the earlier Section D report):

| Area | Routes | Anonymous | Admin |
| --- | --- | --- | --- |
| Public reads | `GET /api/health`, `/api/health/ready`, `/api/companies`, `/api/companies/:companyId`, `/api/industries`, `/api/industries/:industry`, `/api/subcategories`, `/api/filters` | 200 | 200 |
| Auth | `POST /api/auth/login` (rate-limited), `GET /api/auth/me` | Login allowed; `/me` 401 | 200 |
| Admin drafts | `GET/PUT/DELETE /api/admin/company-draft` (3) | 401 | Allowed |
| Admin discovery & lifecycle | `POST /companies/duplicate-check`, `GET /companies`, `GET /companies/:companyId`, `POST /companies/:companyId/archive`, `POST /companies/:companyId/restore` (5) | 401 | Allowed |
| Admin company core & sync | `POST /companies`, `POST /companies/:companyId/research-csv-sync`, `PATCH /companies/:companyId`, `PATCH /companies/:companyId/profile`, `PUT /companies/:companyId/classifications`, `PUT /companies/:companyId/business-types` (6) | 401 | Allowed |
| Admin child records | `POST/PATCH/DELETE` for `locations` (3), `products-services` (3), `contacts` (3) | 401 | Allowed |
| Admin research & review | `POST /sources`, `POST /verifications`, `PUT /identity`, `PATCH /field-evidence/:evidenceId` (4) | 401 | Allowed |

*(Total `/api/admin` routes: 3 + 5 + 6 + 9 + 4 = **27**.)*

---

## 8. Database and Dataset Overview

Migrations applied in order (`001`–`013`), confirmed against `database/migrations/` and live `GET /api/health/ready` (`"migrations":"current"`):

- **18 tables** (17 created by SQL migrations + `atlas_migrations` created by [migrate.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/db/migrate.ts#L21)):
  - Core & taxonomy: `industries`, `subcategories`, `companies`, `company_subcategories`, `company_locations`, `products_services`, `company_profiles`, `company_business_types`, `company_contacts`
  - Research & audit: `research_sources`, `company_source_evidence`, `company_field_evidence`, `company_verifications`
  - Auth & operations: `admin_users`, `admin_company_drafts`, `admin_login_rate_limits`, `manual_company_csv_sync`, `atlas_migrations`
- **1 view:** `company_profile_documentation` (derives `documentation_status`, `documented_fields`, `total_fields`, `missing_fields`).
- **Migration 013 additions** ([013_company_archive.sql](file:///Users/nitishkumar/Documents/project-atlas-main/database/migrations/013_company_archive.sql)):
  - Columns on `companies`: `archived_at timestamptz`, `archived_by uuid REFERENCES admin_users(id) ON DELETE SET NULL`, `archive_reason text` (all nullable).
  - Constraint `companies_archive_state_check`: either all 3 archive fields are `NULL`, or `archived_at IS NOT NULL` with trimmed `archive_reason` length `>= 10`.
  - Partial indexes: `companies_active_idx` (`WHERE archived_at IS NULL`), `companies_archived_at_idx` (`WHERE archived_at IS NOT NULL`).
  - Function `atlas_prevent_company_delete()` and `BEFORE DELETE` trigger `companies_prevent_delete`.
- **Live dataset status:** 1,001 companies returned by the live API (`research/archive/` does not exist yet on disk, consistent with 0 archived companies in the primary DB).
- **Facilio note:** Per [PHASE_03_SECTION_A_FACILIO_CORRECTIONS_REPORT.md](file:///Users/nitishkumar/Documents/project-atlas-main/PHASE_03_SECTION_A_FACILIO_CORRECTIONS_REPORT.md), Facilio's pending corrections (`DQ-1`, `DQ-2`) remain intentionally untouched during QA; 3 of 5 approved evidence rows were previously inserted, while admin-API field corrections remain open.

---

## 9. Existing Automated Test Infrastructure

Test suites found in the repository (not re-executed during this read-only onboarding pass):

- **Backend (8 files, Vitest, sequential via `fileParallelism: false`):**
  - Unit/route tests: `backend/src/app.test.ts`, `backend/src/auth/auth.test.ts`, `backend/src/db/research-import.test.ts`, `backend/src/services/research-csv-sync.test.ts`
  - Integration tests (require `ATLAS_IT_READ_DATABASE_URL` / `ATLAS_IT_WRITE_DATABASE_URL`): `admin.integration.test.ts`, `database-timeout.integration.test.ts`, `discovery.integration.test.ts`, `shared-login-rate-limiter.integration.test.ts`
- **Frontend (4 files, Vitest + jsdom + Testing Library):**
  - `frontend/src/test/admin.test.tsx`, `discovery.test.tsx`, `lib.test.ts`, `workspace.test.tsx`
- **Research Python tests (3 files):**
  - `research/scripts/test_company_export_preservation.py`, `test_research_http_audit.py`, `test_spreadsheet_safe_export.py`
- **Reported baseline from latest execution reports** (not independently re-run here):
  - Backend: 141/141 passed (read suite on `project_atlas_1000_verify`, write suite on `project_atlas_1000_api_test`)
  - Frontend: 54/54 passed
  - TypeScript & production builds: 0 errors, both built
  - Import verification (`db:import --verify-only`): 36/36 passed

---

## 10. Known Limitations & New Observations

### From [docs/KNOWN_LIMITATIONS_AND_ISSUES.md](file:///Users/nitishkumar/Documents/project-atlas-main/docs/KNOWN_LIMITATIONS_AND_ISSUES.md) (26 open, 20 resolved)
- **Must fix before release:** `DQ-1` (Facilio identity label/basis mismatch), `REP-1` (working tree uncommitted; local repo now shows **162** uncommitted entries at `926a3d9`).
- **Required for Phase 03 completion:** `TST-1` (live admin sign-in check), `TST-2` (browser create/edit admin flows), `TST-3` (frontend test gaps: CSV retry, evidence review, editing offerings, account page, duplicate acknowledgement), `DQ-2` (Facilio missing evidence/report entry), `DOC-1` (stale 1,000-company counts in some docs).
- **Security & ops:** `AUTH-2` (no server-side logout revocation), `CSV-1` (failed CSV sync retry is manual; startup recovery capped at 100), `CSV-2` (single shared CSV mount; research scripts don't take sync lock), `CSV-3` (newer fields omitted from CSV contract), `CSV-5` (cosmetic format diff on `company_research_profiles.csv` derived columns), `OPS-2`/`OPS-3` (production TLS/proxy/multi-instance untested), `OPS-4` (migration runner lacks `--database` guard).
- **Frontend & UX:** `FE-2` (`WorkspaceCrumb` links to admin-only `/dashboard` even when signed out — confirmed at [AppLayout.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/components/AppLayout.tsx#L46)), `FE-3` (wizard cancel uses native `window.confirm` — confirmed at [AdminNewCompanyPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminNewCompanyPage.tsx#L294)), `TST-4` (accessibility/contrast/400% zoom audit), `TST-5` (browser CSV-sync retry).
- **Accepted limitations:** `DQ-4` (incomplete profiles by design), `DQ-5` (imported evidence rows start `pending`), `DQ-6` (Instrument unverified), `CSV-4` (sequential file publication), `API-1` (constraint names in some conflict responses), `CORS-1` (single allowed browser origin).

### Additional Findings Verified in Source Code During Onboarding
1. **Archived duplicate match indicator missing in UI (`atlas.ts` + `AdminNewCompanyPage.tsx`):** Backend `POST /api/admin/companies/duplicate-check` returns `archived: boolean` for each match ([admin.ts](file:///Users/nitishkumar/Documents/project-atlas-main/backend/src/routes/admin.ts#L565-L582)), but [atlas.ts](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/api/atlas.ts#L51) omits `archived` from its TypeScript return type and [AdminNewCompanyPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminNewCompanyPage.tsx#L154), [L480-L489](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminNewCompanyPage.tsx#L480-L489) does not render an `Archived` badge on duplicate matches. If an archived company matches a new entry, the admin isn't told on Step 0 that the existing match is archived (though clicking the link leads to its archived admin page).
2. **Post-login return redirect skips `/account` and `/onboarding`:** [LoginPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/LoginPage.tsx#L13) accepts only `from.startsWith("/admin/") || from === "/dashboard"`, so signed-out visitors navigating directly to `/account` or `/onboarding` won't return to `/account` after sign-in.
3. **Archived company editor hides all record details:** When `data.archive` is set, [AdminCompanyPage.tsx](file:///Users/nitishkumar/Documents/project-atlas-main/frontend/src/pages/admin/AdminCompanyPage.tsx#L95) hides the entire `.editor` block, showing only the warning banner and `Restore company` button (admins cannot inspect archived locations, offerings, sources, or history without restoring first). Confirm in QA whether that is intentional or a usability gap.
4. **Documentation drift:**
   - [system-architecture.md](file:///Users/nitishkumar/Documents/project-atlas-main/docs/architecture/system-architecture.md#L26) still describes `/api/health/ready` as only `SELECT 1`, omitting migration-status verification.
   - [PHASE_03_SECTION_D_AUTHENTICATION_COMPLETION_REPORT.md](file:///Users/nitishkumar/Documents/project-atlas-main/PHASE_03_SECTION_D_AUTHENTICATION_COMPLETION_REPORT.md) cites 23 admin routes (pre-Section E snapshot); current code has **27**.

---

## 11. Local Running Services (Verified Read-Only)

| Service | Port | Status | Evidence |
| --- | --- | --- | --- |
| Frontend (Vite dev) | `5173` | Running (`node` PID `34985`) | Proxy check `GET http://localhost:5173/api/health/ready` → `{"status":"ready","database":"connected","migrations":"current"}` |
| Backend (Express API) | `3001` | Running (`node` PID `43664`) | `GET http://localhost:3001/api/health` → `{"status":"ok"}`; `/api/health/ready` → `ready`/`connected`/`current`; `/api/companies?page_size=1` → `total: 1001` |
| PostgreSQL 17 | `5432` | Running (`postgres` PID `95602`) | Confirmed via listening socket & API readiness |

*(Standard workspace startup command when stopped: `npm run dev` from repo root.)*

---

## 12. QA Areas Requiring Browser Verification (Next Phase / Section F)

1. **Public discovery & navigation (safe read-only on live site):**
   - Landing → `/companies`, search, combined filters (`industry`, `subcategory`, `country`, `business_type`, `employee_range` with commas, `verification_status`, `identity_status`, `documentation_status`, founded year range), sorting, page sizes, pagination, URL reload & Back/Forward.
   - `/industries` → `/industries/:industry` → filtered `/companies` count consistency (verify total sum note: Facilio appears in 2 industries).
   - `/companies/:companyId` profile sections, missing-field labels, external links, collapsible evidence/history tables.
   - Global search bar, theme toggle (light/dark), sidebar collapse, responsive layouts (mobile/tablet/desktop).
   - Verify `Workspace` breadcrumb defect (`FE-2`) while signed out and confirm all protected routes redirect to `/admin/login`.
2. **Administrator authentication (requires owner session — `TST-1`):**
   - Sign in at `/admin/login` with real account (owner performs login if credentials are not shared); confirm landing on `/dashboard` or `/onboarding`.
   - Reload persistence, account menu, `/account`, and sign-out redirect + post-logout protection.
   - Verify forged/expired token handling in `sessionStorage` if desired (without risking live rate-limit lockout).
3. **Administrator data management lifecycle (Section E remaining browser QA + `TST-2` — MUST use a disposable DB copy or approved test company, never real records):**
   - `/admin/companies`: search, `Company identity` filter, `Record status` filter (`Active companies`, `Archived companies`, `Active and archived`), sorting, pagination.
   - `/admin/companies/new`: 8-step validation, duplicate-check flow (including against an archived record to check the missing UI badge), PostgreSQL draft save/reload/restore/discard (`window.confirm` `FE-3`), atomic creation, double-click prevention.
   - `/admin/companies/:companyId`: editing each of the 9 sections, confirmation dialogs, field-level API error mapping, adding/editing/deleting uncited child records, delete refusal on evidence-cited records, replacing classifications & business types, adding sources, recording identity/verification reviews, reviewing field evidence.
   - Archive/restore flow: verify button stays disabled until reason `>= 10` chars **and** checkbox checked; archive hides company from `/companies`, global search, `/companies/:id` (`404`), and decrements industry/filter/dashboard counts; appears under `Archived companies` with `Archived` tag; warning banner + read-only state; restore brings company, counts, and history back intact.
   - Optional: browser CSV-sync retry (`TST-5`) on a disposable environment with a non-writable `ATLAS_RESEARCH_ROOT`.
4. **Accessibility spot check (`TST-4`):**
   - Keyboard navigation (skip link, menus, dialogs, Escape close, focus restoration), form labels/error associations, contrast in light & dark themes, zoom layout.

---

## 13. Missing Context & Unverified Assumptions

- **No Graphify access:** Antigravity does not have access to Claude Code's Graphify context; architecture and dependencies were traced directly from source files, migrations, and documentation.
- **No administrator credentials/session:** Live authenticated admin flows (`TST-1`, Section E manual browser verification) cannot be run by Antigravity without the project owner signing in or approving a dedicated test account/disposable database copy.
- **Direct PostgreSQL inspection not executed:** Database schema objects and 1,001 count were verified through migration SQL files, execution reports, and live read-only API endpoints rather than running `psql` directly.
- **Automated tests not re-run:** Existing pass counts (141 backend, 54 frontend, 36 importer) are quoted from the Migration 013 execution report.
- **CSV archive directory unexercised on primary dataset:** `research/archive/` does not exist yet because zero companies are archived in `project_atlas_1000_verify`.
- **Production deployment unverified:** TLS, `TRUSTED_PROXY_CIDRS`, secret rotation, and multi-instance shared CSV mount behavior (`OPS-2`, `OPS-3`, `CSV-2`) are outside local dev inspection.
- **Environment file contents:** `.env` was intentionally not read to avoid exposing secrets; configuration defaults and rules were verified from `.env.example` and `backend/src/config.ts`.
