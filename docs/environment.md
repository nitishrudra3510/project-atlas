# Environment configuration

Copy `.env.example` to `.env` at the repository root. `.env` is ignored by Git; never commit credentials.

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | `development`, `test`, or `production` |
| `PORT` | No | `3001` | API listening port, 1–65535 |
| `DATABASE_URL` | Yes | — | PostgreSQL connection URL |
| `DATABASE_SSL` | No | `false` | Enable TLS with certificate verification |
| `CORS_ORIGIN` | No | `http://localhost:5173` | Allowed browser origin |
| `LOG_LEVEL` | No | `info` | Pino log level |

Production database providers often require TLS; enable `DATABASE_SSL=true` only when the server certificate chain is trusted by Node. The API validates configuration before serving requests. Confirm database connectivity with `/api/health/ready`; a successful build or liveness check is not proof of PostgreSQL integration.
