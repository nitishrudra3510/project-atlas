# Project Atlas

Project Atlas is a global business research, intelligence, and discovery system: a React web application, a typed Express REST API, and a PostgreSQL database of researched companies with their sources and verification status.

- **Company discovery:** search, combined filters, sorting, and paging over the directory
- **Industry explorer:** industries and subcategories with company counts
- **Company profiles:** facts, offerings, locations by type, public contacts, research sources, and evidence
- **Administration:** sign-in, and management of company records, sources, and verification reviews

The research dataset currently holds 100 companies. Migrations create an empty database; the dataset is loaded with `npm run db:import`.

## Requirements

- Node.js 20.19+ or 22.12+ (Vite requirement) and npm
- PostgreSQL 15+

## Quick start

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to a PostgreSQL connection string.
2. Install workspace dependencies with `npm install`.
3. Apply database migrations with `npm run db:migrate`.
4. Load the research dataset with `npm run db:import -- --database <name>`.
5. Optional, for the admin area: set `AUTH_TOKEN_SECRET` in `.env` and create an account with `npm run admin:create` ([setup](docs/api/api-reference.md#setup)).
6. Start both applications with `npm run dev`.

The frontend runs at <http://localhost:5173>; the API runs at <http://localhost:3001>. The API exposes liveness at `/api/health` and a database-backed readiness check at `/api/health/ready`.

## Workspace commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start frontend and backend development servers |
| `npm run build` | Build both workspaces |
| `npm run typecheck` | Type-check both workspaces |
| `npm test` | Run backend and frontend tests; database integration tests run only when `ATLAS_IT_READ_DATABASE_URL` / `ATLAS_IT_WRITE_DATABASE_URL` are set ([details](docs/environment.md#integration-tests)) |
| `npm run db:migrate` | Apply pending SQL migrations |
| `npm run db:import -- --database <name>` | Import and verify the research dataset ([guide](docs/database/research-import.md)) |
| `npm run admin:create -- --database <name> --email <e-mail> --display-name "<name>"` | Create an administrator; the password is prompted for, never passed as an argument ([setup](docs/api/api-reference.md#setup)) |

## Project layout

- `frontend/` — React, TypeScript, and Vite web application
- `backend/` — Express REST API, PostgreSQL access, validation, and tests
- `database/migrations/` — ordered, transactional SQL migrations
- `database/schema/` — schema overview and ER diagram
- `research/` — source and classification research notes
- `docs/` — architecture, database, API, and configuration documentation

## Documentation

- [System architecture](docs/architecture/system-architecture.md)
- [Database design and ER diagram](docs/database/database-design.md)
- [Web application: structure and user workflows](docs/frontend/frontend-guide.md)
- [REST API](docs/api/api-reference.md)
- [Environment configuration](docs/environment.md)

Confirm the database connection of your own setup at `/api/health/ready`.
