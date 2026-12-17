# Project Atlas

Project Atlas is a foundation for a global business research, intelligence, and discovery system. It currently provides a responsive React dashboard shell, a typed Express REST API, and a normalized PostgreSQL schema. No company records are seeded.

## Requirements

- Node.js 20.19+ or 22.12+ (Vite requirement) and npm
- PostgreSQL 15+

## Quick start

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to a PostgreSQL connection string.
2. Install workspace dependencies with `npm install`.
3. Apply database migrations with `npm run db:migrate`.
4. Start both applications with `npm run dev`.

The frontend runs at <http://localhost:5173>; the API runs at <http://localhost:3001>. The API exposes liveness at `/api/health` and a database-backed readiness check at `/api/health/ready`.

## Workspace commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start frontend and backend development servers |
| `npm run build` | Build both workspaces |
| `npm run typecheck` | Type-check both workspaces |
| `npm test` | Run backend unit tests |
| `npm run db:migrate` | Apply pending SQL migrations |

## Project layout

- `frontend/` — React, TypeScript, and Vite dashboard
- `backend/` — Express REST API, PostgreSQL access, validation, and tests
- `database/migrations/` — ordered, transactional SQL migrations
- `database/schema/` — schema overview and ER diagram
- `research/` — source and classification research notes
- `docs/` — architecture, database, API, and configuration documentation

## Documentation

- [System architecture](docs/architecture/system-architecture.md)
- [Database design and ER diagram](docs/database/database-design.md)
- [REST API](docs/api/api-reference.md)
- [Environment configuration](docs/environment.md)

The database has not been verified against a running PostgreSQL instance unless a connection is explicitly confirmed during setup.
