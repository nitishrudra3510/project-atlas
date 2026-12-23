# Phase 03 Task 03 — Integration Guidelines Report

Date: 2026-12-21

## 1. Summary

Created `docs/INTEGRATION_GUIDELINES.md`, a single guide for teams that connect Project Atlas to a larger application. It covers the ten requested sections:

- A. architecture and data flow
- B. prerequisites and setup
- C. environment configuration
- D. database and migrations
- E. API integration
- F. frontend integration
- G. CSV synchronisation
- H. deployment and reverse proxy
- I. troubleshooting
- J. acceptance checklist

It links to the existing API, frontend, environment and operations references instead of repeating their tables.

No application code, configuration, database schema or records were changed. Nothing was committed, pushed or deployed.

## 2. Files

**Inspected:**

- **Project files:** `README.md`, `.env.example`, `frontend/.env.example` (there is no backend-specific template; the backend reads the root `.env`), and the root, backend and frontend `package.json` files.
- **Documentation:** `docs/environment.md`, `docs/database/operations.md`, `docs/api/BACKEND_API_DOCUMENTATION.md`, `docs/api/api-reference.md`, `docs/frontend/FRONTEND_COMPONENT_DOCUMENTATION.md`.
- **Backend code:**
  - `backend/src/config.ts` (variable names and rules)
  - `app.ts` (CORS, proxy trust, security headers, no static file serving)
  - `server.ts` (startup recovery, shutdown)
  - `routes/health.ts`
  - `db/migrate.ts` (order, lock, transactions)
  - `db/import-research.ts` (required migrations)
  - `services/research-csv-sync.ts` (job states, recovery limit, default research path)
- **Reports:** Phase 02 Task 03 production-hardening report, and the Phase 03 Task 01 and Task 02 reports.

**Created:**

| File | Purpose |
|---|---|
| `docs/INTEGRATION_GUIDELINES.md` | The integration guide |
| `PHASE_03_TASK_03_INTEGRATION_GUIDELINES_REPORT.md` | This report |

## 3. Verification

| Item | How it was checked | Result |
|---|---|---|
| Environment variable names | Compared with the schema in `backend/src/config.ts` and both `.env.example` files | All 15 backend names and both frontend names match |
| npm commands | Compared with the root and workspace `scripts` (`dev`, `build`, `db:migrate`, `db:import`, `admin:create`, `start` in backend) | Match |
| Migration order and locking | Read `db/migrate.ts`: files sorted by name, one transaction each, advisory lock, no dry-run | As documented |
| Migration check command | Run read-only against the configured database (credentials not printed) | No differences: 12 files, 12 recorded |
| Same command on an outdated database | Run read-only against the 100-company `project_atlas_import_verify` (001–006) | Lists 007–012 as missing, as intended |
| Readiness does not check the schema | Read `routes/health.ts` (`SELECT 1` only); seen in practice before migrations 006 and 012 were applied | Confirmed |
| The API does not serve the frontend | `GET http://localhost:3001/companies` | 404 |
| CORS allows only the configured origin | Request with `Origin: http://evil.example` | No `Access-Control-Allow-Origin` header |
| Keeping the dev frontend local | `vite --host 0.0.0.0 --host localhost` on a spare port | Listened on localhost only; the last `--host` wins |
| Links and anchors in the guide | Script check of every relative link and `#anchor` | 0 broken |

**Reused results, not rerun:**

- The full test suites last passed on 2026-12-21: backend 131 of 131, frontend 46 of 46, type checks and builds clean.
- No code has changed since.

**Not verified:**

- A production deployment behind a real TLS proxy.
- Multiple API instances sharing a research path.
- The CSV-sync retry against a broken filesystem.

These are described from the code and the Phase 02 reports, not observed.

## 4. Links to existing references

- [Backend API documentation](docs/api/BACKEND_API_DOCUMENTATION.md): endpoints and the error table.
- [Frontend component documentation](docs/frontend/FRONTEND_COMPONENT_DOCUMENTATION.md): routes, components and the API mapping.
- [Environment configuration](docs/environment.md): every variable.
- [PostgreSQL and data operations](docs/database/operations.md) and [Research import](docs/database/research-import.md): backups, restores and the import.

## 5. Known integration limitations

1. **No schema check.** `/api/health/ready` and startup do not check migrations. Teams must run the migration check after each deployment.
2. **Startup recovery skips failed jobs.** Recovery retries `pending` and `processing` CSV jobs only; `failed` jobs need the manual retry endpoint.
3. **CSV publication is not atomic** across files. Readers may see mixed generations during publication.
4. **CSV sharing between instances** needs one shared filesystem path. Research scripts do not take the synchronisation lock.
5. **Only one CORS origin** can be configured.
6. **Authentication:** one administrator role; no logout endpoint (tokens live until they expire); no refresh tokens.
7. **No archive or deletion:** companies cannot be deleted or archived.
8. **The migration runner** applies every pending file; it has no target-version or dry-run option.
9. **Repository layout:** the API needs it on the server, because it locates `database/migrations/`, `.env` and `research/` relative to `backend/`.

## 6. Phase requirements supported

| Requirement | Section of the guide |
|---|---|
| Phase 02: integration guidelines and developer handover | Whole document |
| Phase 03 A: database integration with backend services | A, D |
| Phase 03 B: API retrieval, search, filters, paging, errors | E |
| Phase 03 C: frontend connected to database records | F |
| Phase 03 D: authentication and protected access | C, E, F, J |
| Phase 03 E: data consistency (PostgreSQL authority, CSV) | A, G |
| Phase 03 F: integration testing | J |

## 7. Recommended next task

**Task 4: Known Limitations and Unresolved Issues.** One authoritative register that brings together the open items from Tasks 01–03 and the earlier reports, with severity, evidence and a recommended decision for each:

- the dashboard filter defect (F1)
- the breadcrumb target
- the archive design and its CSV-export question
- the lack of a schema check at readiness
- the single role and no logout
- untested frontend areas
- data-quality questions, including the Facilio record, which was added manually and has not been checked against the research reports
