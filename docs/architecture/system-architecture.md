# System architecture

## Overview

Project Atlas is a TypeScript npm-workspace monorepo. The Vite development server hosts a React client; the Express API exposes REST resources and uses `pg` with parameterized SQL for PostgreSQL access. PostgreSQL is the authoritative store for all operational company and research records, administrator accounts, drafts, verification history, and import history. The browser does not query CSV or JSON files for business data. CSV, XLSX, and JSON files are import/export formats; no application runtime synchronizes records to local CSV files.

```mermaid
flowchart LR
  Browser[React + TypeScript UI] -->|HTTP / JSON| API[Express REST API]
  API -->|parameterized SQL| DB[(PostgreSQL)]
  Migration[SQL migrations] -->|transactional DDL| DB
  CSVImport[Reviewed CSV import] -->|validated, conflict-checked| DB
  DB -->|query on request| CSVExport[Generated CSV / XLSX / JSON / ZIP]
```

## Boundaries

- `frontend/src/` contains the web application; see the [frontend guide](../frontend/frontend-guide.md). It reads and writes data only through the REST API.
- `backend/src/routes/` defines resource endpoints; request parsing and errors are shared middleware.
- `backend/src/db/` owns the connection pool, ordered migration runner and explicit guarded research-CSV import.
- `database/migrations/` is the canonical, append-only DDL history.
- `research/` contains controlled CSV exchange files, research evidence and workflow artifacts. It is not the API's live data store.

## Runtime and operations

The API validates its environment on startup. `/api/health` is a liveness endpoint and does not imply database availability. `/api/health/ready` checks PostgreSQL connectivity and compares the applied migration history with the migration files shipped by this version; it returns `503` when migrations are pending or the history cannot be checked, and it never applies migrations. Logs use Pino and HTTP request logging. CORS is restricted to the configured frontend origin. Company writes are limited to authenticated administrators under `/api/admin`; see the [API reference](../api/api-reference.md#authentication).

Database migrations are tracked in `atlas_migrations` and each migration is applied in its own transaction. Migration 015 retires the legacy PostgreSQL-to-CSV synchronization triggers while preserving their historical state table and rows. CSV imports validate before writing, refuse differing existing rows by default, and require an explicit `--allow-overwrite` for intentional replacements. Import Center uploads are parsed in memory and stored as PostgreSQL import runs/rows; exports are generated from PostgreSQL on request and are not persistent application data. See [PostgreSQL operations](../database/operations.md) and [Research import](../database/research-import.md).
