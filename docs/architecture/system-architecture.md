# System architecture

## Overview

Project Atlas is a TypeScript npm-workspace monorepo. The Vite development server hosts a React client; the Express API exposes version-ready REST resources and uses `pg` with parameterized SQL for PostgreSQL access. PostgreSQL owns the relational source of truth. No domain records are fabricated or seeded.

```mermaid
flowchart LR
  Browser[React + TypeScript UI] -->|HTTP / JSON| API[Express REST API]
  API -->|parameterized SQL| DB[(PostgreSQL)]
  Migration[SQL migrations] -->|transactional DDL| DB
```

## Boundaries

- `frontend/src/` contains the responsive application shell and page-level views.
- `backend/src/routes/` defines resource endpoints; request parsing and errors are shared middleware.
- `backend/src/db/` owns the connection pool and ordered migration runner.
- `database/migrations/` is the canonical, append-only DDL history.
- `research/` documents how evidence and classification data should be sourced; it does not contain production seed data.

## Runtime and operations

The API validates its environment on startup. `/api/health` is a liveness endpoint and does not imply database availability; `/api/health/ready` performs `SELECT 1` and reports database readiness. Logs use Pino and HTTP request logging. CORS is restricted to the configured frontend origin. The API does not include authentication or company write operations yet; administrator credentials are schema groundwork, not a deployed auth system.

Database migrations are tracked in `atlas_migrations` and each migration is applied in its own transaction. Back up production databases and review migrations before deployment.
