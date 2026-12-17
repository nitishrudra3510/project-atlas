# Database design

The initial PostgreSQL migration is [`001_initial_schema.sql`](../../database/migrations/001_initial_schema.sql). It defines data structures only; there are no company, industry, or administrator seed records.

## Entity relationship diagram

```mermaid
erDiagram
  INDUSTRIES ||--o{ SUBCATEGORIES : classifies
  COMPANIES ||--o{ COMPANY_SUBCATEGORIES : classified_as
  SUBCATEGORIES ||--o{ COMPANY_SUBCATEGORIES : assigned_to
  COMPANIES ||--o{ COMPANY_LOCATIONS : operates_at
  COMPANIES ||--o{ PRODUCTS_SERVICES : offers
  COMPANIES ||--o{ COMPANY_VERIFICATIONS : reviewed_through
  RESEARCH_SOURCES o|--o{ COMPANY_VERIFICATIONS : evidences
  ADMIN_USERS o|--o{ COMPANY_VERIFICATIONS : reviews
```

## Tables and constraints

- `companies` stores canonical names and current verification state. A generated lowercase/trimmed name plus registration country prevents duplicate names within the same jurisdiction (including unknown jurisdiction); a partial unique index prevents duplicate official registration numbers per country.
- `industries` and `subcategories` hold taxonomy records. Subcategory slugs are unique within their industry.
- `company_subcategories` is the many-to-many classification link. A composite foreign key ensures a selected subcategory belongs to the recorded industry.
- `company_locations` stores country-coded locations and permits at most one headquarters location per company.
- `products_services` stores company offerings with a constrained product/service type.
- `research_sources` records research provenance. `company_verifications` links review history to a company, optional evidence source, and optional administrator; current status is also available on `companies`.
- `admin_users` stores unique lowercase email addresses and password hashes. This does not implement login, password handling, or authorization.

Tables use UUID primary keys and `created_at`/`updated_at` timestamps. Foreign keys and indexes support joins, verification filtering, company lookup, and company-scoped records. `updated_at` is set at insert time; applications must update it on modifications until a centralized trigger policy is added.

## Migration and data policy

Run `npm run db:migrate` after setting `DATABASE_URL`. The runner creates `atlas_migrations`, applies ordered SQL files transactionally, and records successful migrations. Add new numbered migrations rather than editing migrations already applied to shared environments. Choose and document an authoritative industry taxonomy before loading classification reference data.
