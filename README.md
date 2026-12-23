# Project Atlas

Project Atlas is a global business research, intelligence, and discovery system: a React web application, a typed Express REST API, and a PostgreSQL database of researched companies with their sources and verification status.

- **Company discovery:** search, combined filters, sorting, and paging over the directory
- **Industry explorer:** industries and subcategories with company counts
- **Company profiles:** identity status, profile documentation, facts, offerings, locations by type, public contacts, research sources, and evidence
- **Administration:** sign-in, versioned company drafts, record management, source and verification reviews, a company import center for CSV/XLSX/JSON, and an export/download center

PostgreSQL is the single authoritative source for operational application data. Research CSVs are explicit import/export transport or preserved offline artifacts; normal application reads and writes do not depend on local CSV files. See [database operations](docs/database/operations.md) before importing or restoring data.

## Requirements

- Node.js 20.19+ or 22.12+ (Vite requirement) and npm
- PostgreSQL 17

## Quick start

> These setup commands are for a new or explicitly approved disposable database. The existing `project_atlas_1000_verify` database is populated primary data; do not run migrations, imports, or administrator provisioning against it without reviewing the operation and confirming authorization and backup availability.

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to a PostgreSQL connection string.
2. Install workspace dependencies with `npm install`.
3. Verify `SELECT current_database()` against the intended database, then apply database migrations with `npm run db:migrate --workspace backend -- --database <name>`.
4. For a new, empty database only, load the research exports with `npm run db:import -- --database <name>`. Existing differing rows are protected unless `--allow-overwrite` is explicitly supplied. See the [import safety guide](docs/database/research-import.md).
5. Optional, for the admin area: set `AUTH_TOKEN_SECRET` in `.env` and create an account with `npm run admin:create` ([setup](docs/api/BACKEND_API_DOCUMENTATION.md#administrator-setup)).
6. Start both applications with `npm run dev`.

The frontend runs at <http://localhost:5173>; the API runs at <http://localhost:3001>. The API exposes liveness at `/api/health` and a database-backed readiness check at `/api/health/ready`.

The admin Import Companies workflow accepts UTF-8 CSV, XLSX, and JSON files up to 5 MB / 500 rows. It previews and validates mappings before import, skips confirmed duplicates, requires explicit review for possible duplicates, and creates records through the same transaction path as manual company entry. Apply migration 014 before using it. See the [admin import guide](docs/frontend/frontend-guide.md#admin-imports) and [API documentation](docs/api/BACKEND_API_DOCUMENTATION.md#company-import-center).

## Workspace commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start frontend and backend development servers |
| `npm run build` | Build both workspaces |
| `npm run typecheck` | Type-check both workspaces |
| `npm test` | Run backend and frontend tests; database integration tests run only when explicit isolated-test database variables are set ([details](docs/environment.md#integration-tests)) |
| `npm run test:e2e:install --workspace frontend` | Install the Chromium version pinned by Playwright |
| `npm run test:e2e --workspace frontend` | Run the Playwright suite against the configured isolated QA app |
| `npm run db:migrate --workspace backend -- --database <name>` | Apply pending SQL migrations after checking the actual database identity |
| `npm run db:import -- --database <name>` | Import and verify the research dataset ([guide](docs/database/research-import.md)) |
| `npm run admin:create -- --database <name> --email <e-mail> --display-name "<name>"` | Create an administrator; the password is prompted for, never passed as an argument ([setup](docs/api/BACKEND_API_DOCUMENTATION.md#administrator-setup)) |

## Project layout

- `frontend/` — React, TypeScript, and Vite web application
- `backend/` — Express REST API, PostgreSQL access, validation, and tests
- `database/migrations/` — ordered, transactional SQL migrations
- `database/schema/` — schema overview and ER diagram
- `research/` — company dataset, sources, research scripts, and reports
- `docs/` — architecture, database, API, and configuration documentation

## Documentation

- [System architecture](docs/architecture/system-architecture.md)
- [Database design and ER diagram](docs/database/database-design.md)
- [PostgreSQL operations, backups, CSV roles and testing](docs/database/operations.md)
- [Web application: structure and user workflows](docs/frontend/frontend-guide.md)
- [Frontend component reference](docs/frontend/FRONTEND_COMPONENT_DOCUMENTATION.md)
- [Backend REST API](docs/api/BACKEND_API_DOCUMENTATION.md)
- [Frontend/backend integration guidelines](docs/INTEGRATION_GUIDELINES.md)
- [Environment configuration](docs/environment.md)
- [Known limitations and open issues](docs/KNOWN_LIMITATIONS_AND_ISSUES.md)
- [Checking the website](docs/frontend/verification-guide.md)
- [Verification methodology](research/reports/verification_methodology.md)
- [Research reports](research/README.md#reports)

Confirm the database connection of your own setup at `/api/health/ready`.
