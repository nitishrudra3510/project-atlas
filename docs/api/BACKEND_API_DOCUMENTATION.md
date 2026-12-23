# Project Atlas Backend API

This is the canonical reference for the currently implemented Express API. Endpoint contracts below were checked against `backend/src/app.ts`, route handlers, schemas, middleware, services, and API tests. It documents current behavior, not a future or OpenAPI contract.

## 1. Overview

- **Development base URL:** `http://localhost:3001/api`
- **Route prefix/versioning:** all routes are under `/api`; there is no version segment such as `/v1`.
- **Content:** request bodies are JSON; successful responses with a body are JSON. Send `Content-Type: application/json` when sending a body. The API does not require an `Accept` header.
- **Storage:** company, taxonomy, profile, source, evidence, verification, administrator, and draft records are read from or written to PostgreSQL.
- **Common success envelope:** most endpoints return `{ "data": ... }`. Company listing additionally returns `pagination`. Health endpoints use their own direct JSON shape. `204` responses have no body.
- **Common error envelope:** `{ "error": { "code": "...", "message": "...", "details"?: [...] , "constraint"?: "..." } }`. `details` and `constraint` are conditional; `constraint` is present for some mapped PostgreSQL errors, not every error.
- **Request validation:** Zod schemas reject unknown query/body fields where schemas are strict. Invalid requests return `400 VALIDATION_ERROR` with field paths/messages. The global JSON parser limit is 100 kB.
- **Database behavior:** list/search/filter/sort/page operations are executed in PostgreSQL. Company writes are transactional in PostgreSQL. There is no runtime database-to-CSV synchronization; CSV is used only for explicit import/export operations.

There is no public signup, user-role hierarchy, refresh-token endpoint, logout endpoint, or company-delete endpoint.

## 2. Authentication and administrator setup

### Administrator setup

There is no default administrator or public registration endpoint. For a local deployment:

1. Configure a token-signing secret using `AUTH_TOKEN_SECRET`. It must be at least 32 characters; production startup requires it.
2. Create an administrator for the database connected by `DATABASE_URL`:

   ```bash
   npm run admin:create -- --database <database_name> --email admin@example.test --display-name "Atlas Admin"
   ```

   The command requires `--database` to match `current_database()`. It prompts for the password without echoing it (or reads it from standard input). Passwords are 12–256 characters. The password is not accepted as a command-line argument.
3. Start the API and use the login endpoint below.

Passwords are stored as scrypt hashes. Password hashes are not returned by the API; request logging redacts authorization/cookie headers and password/token fields.

### `POST /api/auth/login`

Authenticates an active administrator and issues a signed access token.

- **Authentication:** none.
- **Request body:** strict JSON object:
  - `email`: valid email address; trimmed and lowercased by the API; at most 320 characters.
  - `password`: required string, 1–256 characters at the login endpoint.
- **Success:** `200 OK`, `Cache-Control: no-store`.

```http
POST /api/auth/login
Content-Type: application/json

{
  "email": "admin@example.test",
  "password": "<administrator-password>"
}
```

```json
{
  "data": {
    "token_type": "Bearer",
    "access_token": "<access-token>",
    "expires_at": "2030-01-01T12:00:00.000Z",
    "admin": {
      "id": "00000000-0000-4000-8000-000000000001",
      "email": "admin@example.test",
      "display_name": "Atlas Admin"
    }
  }
}
```

The token is an HS256 JWT with the Project Atlas issuer/audience. Its lifetime is controlled by `AUTH_TOKEN_TTL_MINUTES`. Unknown email, wrong password, and inactive account return the same `401 INVALID_CREDENTIALS` response.

Login failures are rate-limited per client IP and normalized email. The rate-limit key is HMAC-hashed before PostgreSQL storage; successful login clears both counters. A blocked request returns `429 TOO_MANY_LOGIN_ATTEMPTS` and a `Retry-After` header in seconds. The limiter requires `admin_login_rate_limits` from migration 012; see [Migration 012 and login](#9-migration-012-and-login).

### `GET /api/auth/me`

Returns the current authenticated administrator.

- **Authentication:** active admin bearer token required.
- **Success:** `200 OK`, `Cache-Control: no-store`.

```json
{
  "data": {
    "id": "00000000-0000-4000-8000-000000000001",
    "email": "admin@example.test",
    "display_name": "Atlas Admin"
  }
}
```

The token is checked on each request against the admin row. Missing, invalid, expired, inactive, or revoked tokens return `401 UNAUTHORIZED`. A newer admin-row update can invalidate an older token. There is no server-side logout endpoint; clients log out by discarding their token. Every active admin can access every admin route; the schema has no role field.

### Admin authorization

All `/api/admin/*` routes use the same `requireAdmin` middleware. Send:

```http
Authorization: Bearer <access-token>
```

If authentication is not configured, login and admin routes return `503 AUTH_NOT_CONFIGURED`. If an admin is inactive or its token is invalid, the result is `401 UNAUTHORIZED`.

### Permission matrix

There are two kinds of caller: anonymous visitors and active administrators. There is no public registration and no other role.

| Operation | Endpoints | Anonymous | Administrator |
|---|---|---|---|
| Company list, search, filters, sorting, paging (active companies only) | `GET /api/companies`, `GET /api/filters` | Allowed | Allowed |
| Company profile with sources and evidence | `GET /api/companies/:companyId` | Allowed | Allowed |
| Industries and subcategories | `GET /api/industries[/:industry]`, `GET /api/subcategories` | Allowed | Allowed |
| Health | `GET /api/health`, `GET /api/health/ready` | Allowed | Allowed |
| Sign in | `POST /api/auth/login` | Allowed (rate-limited) | Allowed |
| Current session | `GET /api/auth/me` | `401` | Allowed |
| Company creation, editing, classification, business types, locations, offerings, contacts, sources, verification, identity, field-evidence review, drafts, CSV retry, import, export and admin company list/profile (including archived companies) | All `/api/admin/*` routes | `401` | Allowed |
| Archive and restore a company | `POST /api/admin/companies/:companyId/archive`, `…/restore` | `401` | Allowed (reason required; archive also needs `confirm: true`) |
| Hard deletion of a company | No endpoint; the database refuses it (migration 013) | — | — |

**How it is enforced:**

- **Admin routes:** `adminRouter.use(requireAdmin)` runs before every admin route, and the token is checked before any database query.
- **Public routes:** the public routers define only `GET` routes, so write methods on public paths answer `404`.
- **The frontend:** hiding admin pages there does not grant or remove access.
- **Test coverage:** `backend/src/app.test.ts` reads the admin routes from the router itself and checks every one, so new routes are covered automatically.

## 3. Public discovery and research endpoints

All endpoints in this section are unauthenticated and read from PostgreSQL.

### `GET /api/companies`

Returns one page of company summaries. Query validation is strict; unknown parameters return `400 VALIDATION_ERROR`.

| Parameter | Accepted value |
|---|---|
| `q` | Optional text, up to 200 characters. Case-insensitive substring search across public name, legal name, website, description, and product/service name. `%`, `_`, and `\` are treated literally. |
| `industry` | Up to 20 UUIDs or lowercase slugs. Repeated or comma-separated values accepted. |
| `subcategory` | Up to 20 UUIDs or lowercase slugs. Repeated or comma-separated values accepted. |
| `country` | Up to 20 ISO 3166-1 alpha-2 codes; case-insensitive. Repeated or comma-separated values accepted. |
| `location` | Optional text, up to 100 characters; matches locality, region, location name, or an exact country code. |
| `business_type` | Up to 20 values; case-insensitive. Repeated or comma-separated values accepted. |
| `employee_range` | Up to 20 controlled ranges; case-insensitive and ignores thousands-separator commas. Use repeated parameters because commas are part of range values. |
| `founded_from`, `founded_to` | Optional integer years from 1000 through 2100, inclusive. `founded_from` must not exceed `founded_to`. |
| `identity_status` | Up to 20 values: `verified`, `unverified`, `rejected`. |
| `documentation_status` | Up to 20 values: `fully_documented`, `partially_documented`, `limited_information`. |
| `verification_status` | Up to 20 values: `verified`, `partially_verified`, `pending`, `unverified`, `rejected`. |
| `sort` | `name` (default), `founded_year`, `employee_range`, `verification_status`, `identity_status`, or `documentation`. |
| `order` | `asc` (default) or `desc`. |
| `page` | Integer 1–100000; default 1. |
| `page_size` | Integer 1–100; default 20. |

Controlled `business_type` values:
`B2B`, `B2C`, `B2B2C`, `SaaS`, `Marketplace`, `Service-based`, `Product-based`, `Hybrid`, `Consulting`, `Manufacturer`, `Platform business`, `Retail`, `Public service`.

Controlled `employee_range` values:
`1-10`, `11-50`, `51-200`, `201-500`, `501-1,000`, `1,001-5,000`, `5,001-10,000`, `10,001+`.
For example, `?employee_range=51-200&employee_range=10001%2B`.

Values within one list filter are OR-ed; different filters are AND-ed. Sorting uses allowlisted SQL expressions. Missing values sort last except name; ties use normalized name and ID. `documentation` sorts by documented-field count. The response includes the requested page and total matching count; a page past the end returns an empty `data` array and the same total.

```http
GET /api/companies?q=example&country=GB&country=IE&page=1&page_size=20
```

```json
{
  "data": [
    {
      "id": "00000000-0000-4000-8000-000000000001",
      "display_name": "Example Research Co",
      "legal_name": null,
      "website": "https://example.test",
      "description": null,
      "logo_url": null,
      "identity_status": "unverified",
      "documentation_status": "limited_information",
      "missing_fields": ["legal_name"],
      "verification_status": "unverified",
      "founded_year": null,
      "employee_range": null,
      "industry": null,
      "subcategory": null,
      "headquarters": null,
      "countries": ["GB"],
      "business_types": []
    }
  ],
  "pagination": {
    "page": 1,
    "page_size": 20,
    "total": 1,
    "total_pages": 1
  }
}
```

Example values above are illustrative only; they do not represent seeded records.

### `GET /api/companies/:companyId`

Returns a full company profile for a UUID. A malformed UUID returns `400 VALIDATION_ERROR`; an unknown UUID returns `404 COMPANY_NOT_FOUND`.

The `data` object contains:

- Core fields: `id`, `display_name`, `legal_name`, `alternative_names`, `website`, `description`, `detailed_description`, `mission_vision`, `registration_number`, `registration_country_code`, `parent_company`, `created_at`, `updated_at`.
- Profile fields: `main_business_activities`, `target_customers`, `specializations`, `ownership_type`, `careers_page_url`, `product_website_url`, `official_social_profiles`, `logo`, `linkedin_url`, `contact_page_url`, `founded_year`, `founded_year_basis`, `employee_range`, `employee_range_basis`, `employee_count_as_stated`, and `research_limitations`.
- `identity`: `{ status, basis, checked_at }`.
- `documentation`: `{ status, documented_fields, total_fields, missing_fields }`.
- `verification_status`.
- `classifications[]`: `role`, `industry`, `subcategory`, `evidence_source_id`.
- `products_services[]`: `id`, `name`, `description`, `offering_type`.
- `business_types[]`: strings.
- `contacts[]`: `id`, `contact_type`, `value`, `label`, `location_id`.
- `locations`: arrays named `headquarters`, `regional_headquarters`, `operating_offices`, `registered_offices`, and `other`. Location rows include `id`, `location_type`, `is_primary_headquarters`, address/location fields, and country code.
- `sources[]`: source metadata and an `evidence[]` list with `information_supported`, `source_quality`, `access_status`, and `accessed_at`.
- `field_evidence[]`: `id`, `field_name`, `field_value`, source and linked-record IDs, `basis`, `evidence_notes`, `verification_status`, `accessed_at`, and `verified_at`.
- `verification_history[]`: review ID/status/source/notes/time and `reviewed_by` (`{ id, display_name }` or `null`). Admin email and password hash are not included.

Missing scalar values are returned as `null`; missing collections are empty arrays. An absent parent is `null`. The profile endpoint keeps one-to-many relations in separate queries to avoid multiplying returned records.

### `GET /api/industries`

Returns `{ data: Industry[] }`, ordered by industry name. Each industry has `id`, `name`, `slug`, `description`, distinct `company_count`, and `subcategories[]`; each subcategory has `id`, `name`, `slug`, `description`, and distinct `company_count`. Counts include companies classified as primary or secondary.

### `GET /api/industries/:industry`

Returns one industry using its UUID or lowercase slug, with the same shape as the list item. Unknown valid identifiers return `404 INDUSTRY_NOT_FOUND`; malformed identifiers return `400 VALIDATION_ERROR`.

### `GET /api/subcategories?industry=<uuid-or-slug>`

Returns `{ data: Subcategory[] }`, ordered by industry and subcategory name. Each item includes its `industry: { id, name, slug }` and distinct `company_count`. The `industry` query parameter is optional and accepts one UUID or lowercase slug. A well-formed unknown industry returns `404 INDUSTRY_NOT_FOUND`.

### `GET /api/filters`

Returns current filter options from PostgreSQL:

```json
{
  "data": {
    "countries": [{ "value": "GB", "company_count": 1 }],
    "business_types": [{ "value": "B2B", "company_count": 0 }],
    "employee_ranges": [{ "value": "1-10", "company_count": 0 }],
    "identity_statuses": [{ "value": "verified", "company_count": 0 }],
    "documentation_statuses": [{ "value": "fully_documented", "company_count": 0 }],
    "verification_statuses": [{ "value": "verified", "company_count": 0 }],
    "founded_year": { "min": null, "max": null }
  }
}
```

The example values are illustrative. Country values are those present in locations. Controlled vocabularies include zero-count options. The actual object contains the full arrays shown in the example.

### Health endpoints

#### `GET /api/health`

Liveness only; it does not query PostgreSQL. Returns `200` with `{ "status": "ok" }`.

#### `GET /api/health/ready`

Read-only. Runs `SELECT 1`, inspects the active PostgreSQL schema/search path and every schema containing `atlas_migrations`, then compares the migration files shipped with the code (`database/migrations/`) with `public.atlas_migrations`. It never applies migrations or creates migration history.

| Situation | Status | Body |
|---|---|---|
| Connected, public history table found and every shipped migration recorded | `200` | `{ "status": "ready", "database": "connected", "migrations": "current", "migration_history": "public", "search_path_mismatch": <boolean> }` |
| Connected, public history table found but migrations are missing | `503` | `{ "status": "not_ready", "database": "connected", "migrations": "pending", "migration_history": "public", "search_path_mismatch": <boolean>, "pending_migrations": <count> }` |
| Connected, no migration history table exists | `503` | `{ "status": "not_ready", "database": "connected", "migrations": "unverified", "migration_history": "not_found" }` |
| Connected, history exists only outside `public` or in multiple schemas | `503` | `{ "status": "not_ready", "database": "connected", "migrations": "unverified", "migration_history": "wrong_schema" }` |
| Connected, migration history query failed | `503` | `{ "status": "not_ready", "database": "connected", "migrations": "unverified", "migration_history": "unverified" }` |
| PostgreSQL unavailable | `503` | `{ "status": "not_ready", "database": "unavailable" }` |

The names of missing migrations and schema diagnostics are written to the server log, not returned. `search_path_mismatch` reports that `public.atlas_migrations` exists but an unqualified lookup would not resolve it. A database with migrations newer than the code is reported ready. This route has a direct response shape rather than the common `data`/`error` envelope.

## 4. Administrator and company-management endpoints

All endpoints in this section require an active admin bearer token and return `Cache-Control: no-store`. Request bodies are strict unless otherwise stated. Company mutations are committed to PostgreSQL transactionally.

### Draft management

#### `GET /api/admin/company-draft`

Returns `200 { "data": { "draft": <object>, "updated_at": "<timestamp>", "version": "<32-hex token>" } }`, or `{ "data": null }` when the authenticated admin has no saved draft. The version is an optimistic-concurrency token, not an authentication token.

#### `PUT /api/admin/company-draft`

Creates that admin's draft when none exists, or replaces it when `expected_version` matches the current version. Draft values are stored in PostgreSQL as JSONB. The draft must be an object with at most 64 top-level fields; values are not further validated by this endpoint. The general 100 kB body limit applies.

```json
{
  "draft": { "display_name": "Example Research Co", "step": 2 },
  "expected_version": "<current 32-hex version, required for updates>"
}
```

Omit `expected_version` only when creating the first saved draft. Returns `200` with `saved`, `updated_at`, and the new `version`. A stale version, or an attempt to create a second draft without resuming/updating the first, returns `409` (`DRAFT_CHANGED` or `DRAFT_EXISTS`).

#### `DELETE /api/admin/company-draft`

Requires `{ "version": "<current 32-hex version>" }` and deletes only the authenticated admin's matching draft. Returns `204 No Content`; a stale version returns `409 DRAFT_CHANGED`.

### Company exports and downloads

Exports are generated synchronously by the API and are never exposed through public or reusable download URLs. All requests require an active administrator bearer token. The export endpoints return `Cache-Control: no-store`; downloadable files also use `Content-Disposition: attachment` and `X-Content-Type-Options: nosniff`.

#### `POST /api/admin/exports/preview`

Accepts a strict JSON selection:

```json
{
  "scope": "active",
  "filters": {
    "q": "Example",
    "industry": ["finance"],
    "country": ["GB"],
    "verification_status": ["verified"]
  }
}
```

Use either `company_ids` (1–1,500 unique UUIDs) or `filters`, not both. `scope` is `active` (default), `archived`, or `all`. `filters` accepts the public company-list filters except `page` and `page_size`; the server counts all matches rather than just the visible page. The response is `{ "data": { "count": 12, "export_limit": 5000, "can_export": true, "selected": false } }`. A preview does not reserve a snapshot; if the selection changes before generation, refresh the preview.

#### `POST /api/admin/exports`

Uses the same selection fields plus:

- `format`: `csv`, `xlsx`, `json`, or `zip`.
- `sections`: optional booleans (default `true`) for `classifications`, `business_types`, `locations`, `offerings`, `contacts`, `sources`, `evidence`, and `verification_history`.
- `include_company_pdfs`: optional boolean (default `false`); valid only for `zip`, with at most 100 selected companies.

At most 5,000 matching companies can be exported per request. A larger match returns `413 EXPORT_LIMIT_EXCEEDED`; narrow the filters or select a smaller set. The export is built from the full matching filter result, not the current browser page. `company_ids` are validated against the requested archive scope; a missing or out-of-scope ID returns `404 COMPANY_NOT_FOUND`. A changed selection during profile loading returns `409 EXPORT_SELECTION_CHANGED`.

- **CSV:** UTF-8 with a BOM, RFC-style quoted cells, and spreadsheet-formula neutralization for cells beginning (or beginning after whitespace) with `=`, `+`, `-`, or `@`.
- **XLSX:** a formatted `Companies` worksheet with headings, frozen header row, filter, and safe inline text cells.
- **JSON:** `{ "data": [...] }` with nested arrays and objects for selected data sections.
- **ZIP:** `companies.csv`, `companies.xlsx`, `companies.json`, `locations.csv`, `classifications.csv`, `sources.csv`, and `export-summary.txt`; optionally includes `company-reports/<company-id>-<name>.pdf`.

The company export columns cover identity and profile fields, classifications, locations, offerings, public contacts/links, sources, evidence, and verification history. Optional sections are omitted from the related section arrays/sidecar rows when disabled. Administrator credentials, password hashes, bearer tokens, and internal authentication data are never exported.

#### `GET /api/admin/companies/:companyId/download?format=pdf|csv|json`

Downloads one company profile in the requested format; `format` defaults to `pdf`. A malformed format or company UUID returns `400 VALIDATION_ERROR`; an unknown UUID returns `404 COMPANY_NOT_FOUND`. PDF reports label missing values as “Not recorded” and include the company profile, classifications, locations, offerings, public links/contacts, sources, evidence, and verification information. CSV uses the same formula-injection protection; JSON returns `{ "data": <company profile> }`.

### Company import center

Every import endpoint requires an active administrator bearer token. Imports are private to the administrator who uploaded them; another administrator receives `404 IMPORT_NOT_FOUND`. The workflow stages only parsed rows and results (not original file bytes) and expires the run after 30 days. Expired non-processing runs are purged when an administrator opens import history or uploads another file.

Supported uploads are UTF-8 CSV, Excel `.xlsx` (first worksheet only), and JSON (an array of company objects or `{ "companies": [...] }`). Limits are 5 MB compressed/uploaded, 500 non-empty company rows, 80 columns, and 20 MB uncompressed XLSX content. Malformed files, duplicate/empty headings, unsupported extensions, formula cells in XLSX, and oversized input are rejected. Formula cells are never evaluated. Template downloads are example-only; replace/delete the sample row before using a template.

#### `GET /api/admin/imports/templates/basic.csv` and `GET /api/admin/imports/templates/complete.json`

Download a basic flat CSV template or a complete nested JSON template. Both are served as attachments and contain clearly marked example values; downloading does not create records.

#### `POST /api/admin/imports`

Upload exactly one file as multipart form-data using the `file` field:

```http
POST /api/admin/imports
Authorization: Bearer <access-token>
Content-Type: multipart/form-data

file=@companies.csv
```

The server checks extension, UTF-8/content structure, archive bounds and row/column limits, then returns `201` with the run ID, headers, detected mapping, counts and the first 20 source rows. An exact same file cannot create two simultaneous active runs for the same administrator (`409 IMPORT_ALREADY_ACTIVE`); completed files can be uploaded again and are rechecked against current company identities.

#### `POST /api/admin/imports/:importId/validate`

Send a mapping from every source heading to one supported create field (or the empty string to leave that column unmapped):

```json
{
  "mapping": {
    "Company name": "display_name",
    "Public site": "website",
    "Industry": "industry",
    "Subcategory": "subcategory",
    "Headquarters country": "country_code",
    "Profile JSON": "profile",
    "Notes": ""
  }
}
```

`display_name` is required. Each destination may be selected once. Other targets are `legal_name`, `description`, `registration_number`, `registration_country_code`, `alternative_names`, `parent_company_id`, `business_types`, `locations`, `offerings`, `contacts`, `sources`, `classifications`, `identity`, and `verification`. Nested objects/arrays in CSV and XLSX columns must contain JSON. Flat industry/subcategory values may be exact taxonomy names, slugs, or UUIDs; the selected subcategory must belong to that industry. Flat `country_code` creates a headquarters location when none is provided.

The server validates each row with the same Zod schemas and transaction creation service used by `POST /api/admin/companies`, then checks taxonomy/parent/source relationships. Identity matching is exact normalized website host (ignoring leading `www.`), registration number plus country, and legal name plus registration country. Those are confirmed duplicates and are never imported. An exact public display-name match without a stronger identifier is a possible duplicate and requires explicit per-row review. Repeated strong identifiers inside the file are flagged as duplicates. No existing company is updated or merged.

The response contains the staged run and counts for `valid_rows`, `invalid_rows`, `duplicate_rows`, and `possible_duplicate_rows`, plus non-empty `unmapped_columns`. Row-level status/details are available through the rows endpoint below.

#### `GET /api/admin/imports?page=1&page_size=25` and `GET /api/admin/imports/:importId`

Return the caller's paginated history or a run's status/progress. Status is `uploaded`, `validated`, `processing`, `completed`, or `completed_with_errors`. History includes filename, administrator display name, timestamps and success/skip/failure counts; it never includes administrator credentials.

#### `GET /api/admin/imports/:importId/rows?page=1&page_size=25`

Returns paginated source rows, normalized payloads (before successful completion), validation issues, duplicate match information, created company IDs/names and final outcomes. Row numbers are one-based data-row numbers, excluding the header row.

#### `POST /api/admin/imports/:importId/execute`

Requires explicit confirmation. Unmapped non-empty columns also require `acknowledge_unmapped: true`; possible duplicate rows remain skipped unless individually included:

```json
{
  "confirm": true,
  "acknowledge_unmapped": true,
  "include_possible_duplicate_rows": [4]
}
```

Each company and its supported normalized relations is created in an independent transaction through the shared company creation service. A row failure does not roll back other rows. Existing records are rechecked inside the create transaction; identity advisory locks and database constraints protect competing creates. Repeating execution for a completed run returns the recorded result without creating the companies again. New records follow normal verification rules and are not marked verified by default; explicitly supplied verification data must satisfy the normal source-backed checks.

The result reports created, skipped, validation-failure and database-failure counts, status and processing duration. Import records and row outcomes are persisted in PostgreSQL; uploaded file bytes are not retained.

#### `DELETE /api/admin/imports/:importId`

Deletes only the caller's staged `uploaded` or `validated` run. Once execution begins it returns `409 IMPORT_STATE_CONFLICT`. This is the safe replace/discard operation.

#### `GET /api/admin/imports/:importId/errors.csv` and `GET /api/admin/imports/:importId/summary.csv`

Download authenticated, non-cacheable CSV reports. Error rows include invalid rows, duplicates, skipped possible matches, and per-row database failures. CSV cells are quoted and formula-leading values neutralized. Report URLs are not public/reusable download links.

### Duplicate preview and company creation

#### `POST /api/admin/companies/duplicate-check`

Accepts an optional strict object containing `display_name` (max 200), `legal_name` (max 300), `website` (absolute HTTP(S) URL), `registration_number` (max 100), and `registration_country_code` (two-letter country code). It is a preview and does not create or change records.

Returns `200`:

```json
{
  "data": {
    "matches": [
      {
        "id": "00000000-0000-4000-8000-000000000001",
        "display_name": "Example Research Co",
        "legal_name": null,
        "website": "https://example.test",
        "registration_number": null,
        "registration_country_code": null,
        "archived": false,
        "matched_fields": ["public name", "website domain"]
      }
    ]
  }
}
```

Possible matching fields are public name, legal name, website domain, and registration number. Website matching ignores a leading `www.` and is case-insensitive.

#### `POST /api/admin/companies`

Creates a company and optional related records in a PostgreSQL transaction.

An optional `publish_draft_version` selects the authenticated admin's saved draft for publication. Without it, company creation leaves any saved draft unchanged. When supplied, it must match the current draft version; that draft is deleted only in the same transaction as a successful company creation. A stale version returns `409 DRAFT_CHANGED`, and the transaction does not create the company.

**Core fields**

- Required `display_name`: trimmed text, 1–200 characters.
- Optional `legal_name`: nullable, max 300; `description`: nullable, max 5,000; `registration_number`: nullable, max 100; `registration_country_code`: nullable ISO alpha-2; `website`: nullable absolute HTTP(S) URL, max 2,048; `alternative_names`: up to 50 nonblank strings, each max 300; `parent_company_id`: nullable UUID referencing an existing company.
- `verification_status` is not accepted as a top-level create field. Set a status through `verification`.

**Optional nested fields**

- `classifications[]`: `industry_id`, `subcategory_id`, `role` (`primary` or `secondary`), optional nullable `evidence_source_id`, or an `evidence_source_key` referring to a submitted source. If present, there must be 1–20 classifications, exactly one primary, and no subcategory repeated.
- `profile`: any subset of the fields listed under [Profile update](#patch-apiadmincompaniescompanyidprofile); an empty object is permitted during creation. Create permits the same field validation as profile update.
- `business_types[]`: unique values from the controlled business-type vocabulary; an empty list is valid.
- `locations[]` (up to 100): the same fields as location creation, plus optional unique `key` and optional `source_key` referencing a submitted source. At most one may set `is_headquarters: true`.
- `offerings[]` (up to 100): `name`, `offering_type`, optional `description`, optional `source_key`.
- `contacts[]` (up to 100): `contact_type`, `value`, `label`, optional `location_key`, optional `source_key`.
- `sources[]` (up to 100): each source has a unique required `key`, `name`, `source_type`, `url`, `platform`, `accessed_at`, `information_supported`, `source_quality`, and optional `publisher`, `published_at`, `evidence_notes`.
- `identity`: `status`, `basis` (10–2,000 characters), and optional `source_key`.
- `verification`: `status`, `notes` (10–5,000 characters), and optional `source_key`.

Nested objects reject unknown fields. Source keys must refer to an item in the same request; a contact location key must refer to a submitted location. Evidence-backed statuses (`verified`, `partially_verified`) require a submitted, accessed source. A source must be accessed for the same company before it can support a classification or field-evidence row.

Example (synthetic values; no record is created by this documentation):

```json
{
  "display_name": "Example Research Co",
  "website": "https://example.test",
  "classifications": [{
    "industry_id": "00000000-0000-4000-8000-000000000002",
    "subcategory_id": "00000000-0000-4000-8000-000000000003",
    "role": "primary",
    "evidence_source_key": "site"
  }],
  "profile": {
    "founded_year": 2015,
    "founded_year_basis": "Official disclosure: company about page"
  },
  "sources": [{
    "key": "site",
    "name": "Company about page",
    "source_type": "company_website",
    "url": "https://example.test/about",
    "platform": "Official company website",
    "accessed_at": "2030-01-01",
    "information_supported": "Company identity and founding year",
    "source_quality": "high"
  }],
  "identity": {
    "status": "verified",
    "basis": "The official site identifies the company and its operating domain.",
    "source_key": "site"
  }
}
```

Returns `201 Created`, `Location: /api/companies/<uuid>`, and `{ "data": <full-company-profile> }` after the PostgreSQL transaction commits. New companies start with `verification_status: "unverified"` unless a `verification` object is included.

Duplicate company name/legal name/registration number or website host conflicts return `409`; the database constraint and duplicate checks remain authoritative even if the preview endpoint was not called.

### Core and profile updates

#### `PATCH /api/admin/companies/:companyId`

Accepts a nonempty strict subset of the core create fields (`display_name`, `legal_name`, `website`, `description`, `registration_number`, `registration_country_code`, `alternative_names`, `parent_company_id`). `display_name` cannot be null. Nullable optional text/URL/country/parent fields can be cleared with `null`; arrays use `[]` to clear. `verification_status` is not accepted here.

Returns `200 { "data": <full-company-profile> }`.

#### `PATCH /api/admin/companies/:companyId/profile`

Accepts a nonempty strict subset of:

- `founded_year`: nullable integer, at least 1000 and not later than the current UTC year.
- `founded_year_basis`, `employee_range_basis`: nullable text up to 500 characters; if present, must start with `Official disclosure`, `Registry`, or `Third-party`.
- `employee_range`: nullable controlled range; `employee_count_as_stated`: nullable text up to 500.
- `official_linkedin_url`: nullable LinkedIn company/school URL matching the implementation's path format.
- `official_logo_url`, `official_logo_source_url`, `public_contact_url`, `careers_page_url`, `product_website_url`: nullable absolute HTTP(S) URLs, max 2,048.
- `limitations`, `detailed_description`, `mission_vision`, `ownership_type`: nullable text with respective maximums 5,000, 10,000, 5,000, and 300 characters.
- `main_business_activities[]`, `target_customers[]`, `specializations[]`: up to 100 nonblank entries, each max 500.
- `official_social_profiles`: optional object with nonblank keys (max 100 characters) and absolute HTTP(S) URL values (max 2,048).

Null clears nullable fields; empty arrays/objects clear collections. A founded year or employee range without its required basis can fail the database check with `422 CONSTRAINT_VIOLATION`. Returns `200 { "data": <full-company-profile> }`.

### Classification and business-type replacement

#### `PUT /api/admin/companies/:companyId/classifications`

Body: `{ "classifications": [...] }`, with 1–20 entries. Each entry requires UUID `industry_id`, UUID `subcategory_id`, and `role` (`primary` or `secondary`); optional `evidence_source_id` may be null and optional `evidence_source_key` may reference a source already linked to this company.

Exactly one entry must be primary; a subcategory may appear only once; each subcategory must belong to the supplied industry. The operation replaces the set and preserves an existing evidence source where the request omits one. Empty arrays are rejected. Returns `200 { "data": <full-company-profile> }`.

#### `PUT /api/admin/companies/:companyId/business-types`

Body: `{ "business_types": ["B2B", "SaaS"] }`. Values must be unique members of the controlled vocabulary; an empty array clears the set. Returns `200 { "data": <full-company-profile> }`.

### Locations, products/services, and contacts

The create/update/delete patterns below are all under `/api/admin/companies/:companyId`. A child ID belonging to another company is treated as not found.

| Resource and route | Request fields | Success |
|---|---|---|
| `POST /locations` | Required `country_code` (two-letter ISO code), `location_type` (`headquarters`, `regional_headquarters`, `operating_office`, `registered_office`, `other`). Optional nullable location/address fields, `is_headquarters`, `source_id`. | `201`, `{ data: <location> }` |
| `PATCH /locations/:locationId` | Nonempty subset of location fields; no `source_id`. | `200`, `{ data: <location> }` |
| `DELETE /locations/:locationId` | No body. Refused if field evidence cites the location. | `204`, no body |
| `POST /products-services` | Required `name` (1–300) and `offering_type` (`product` or `service`); optional nullable `description` (max 2,000) and `source_id`. | `201`, `{ data: <offering> }` |
| `PATCH /products-services/:offeringId` | Nonempty subset of offering fields; no `source_id`. | `200`, `{ data: <offering> }` |
| `DELETE /products-services/:offeringId` | No body. Refused if field evidence cites the offering. | `204`, no body |
| `POST /contacts` | Required `contact_type` (`email` or `phone`), `value` (1–320), `label` (1–200); optional nullable `location_id`, optional `source_id`. | `201`, `{ data: <contact> }` |
| `PATCH /contacts/:contactId` | Subset of contact fields; no `source_id`. Provide at least one field. | `200`, `{ data: <contact> }` |
| `DELETE /contacts/:contactId` | No body. Refused if field evidence cites the contact. | `204`, no body |

Emails and phone values are checked against the selected contact type. Referenced locations must belong to the same company. `is_headquarters: true` requires `location_type: "headquarters"`; only one primary headquarters is allowed. On create, `source_id` must be an accessed research source already linked to the same company; it creates pending field evidence for the new item. Deletes that would discard cited evidence return `409 RECORD_HAS_EVIDENCE`.

An empty body (`{}`) is refused with `400 VALIDATION_ERROR` ("Provide at least one field to update") before any SQL runs, and the contact is not changed. This is covered by a regression test in `backend/src/test/integration/admin.integration.test.ts` (verified 2026-12-21; without the guard the same request returns 500). An earlier version of this document said the update schema accepted `{}`; the current schema does not.

### Research sources, verification, identity, and field evidence

#### `POST /api/admin/companies/:companyId/sources`

Creates a source and company-linked source evidence in one PostgreSQL transaction.

- Required: `name` (1–300), `source_type` (`registry`, `company_website`, `filing`, `news`, `other`), absolute HTTP(S) `url`, `platform` (1–200), `accessed_at` (`YYYY-MM-DD`), `information_supported` (1–5,000), `source_quality` (`high`, `medium`, `limited`).
- Optional: nullable `publisher` (max 300), nullable `published_at` (`YYYY-MM-DD`), nullable `evidence_notes` (max 5,000).
- A source URL already in the database returns `409 DUPLICATE_SOURCE`.
- Success: `201 { "data": { id, name, source_type, url, publisher, platform, published_at, accessed_at, evidence: [...] } }`.

#### `POST /api/admin/companies/:companyId/verifications`

Body requires `status` (`verified`, `partially_verified`, `pending`, `unverified`, `rejected`) and `notes` (10–5,000 characters); optional nullable `source_id`.

`verified` and `partially_verified` require an accessed source already linked to this company. Other statuses may omit a source; if supplied, it must still be linked/accessed. The operation records the reviewing admin and updates `companies.verification_status`. Success is `201 { "data": <verification-review> }`.

#### `PUT /api/admin/companies/:companyId/identity`

Body requires `status` (`verified`, `unverified`, `rejected`) and `basis` (10–2,000 characters); optional nullable `source_id`. `verified` requires an accessed source already linked to the company. This changes identity status/basis/date, adds a history entry, and leaves `verification_status` unchanged. Success is `200 { "data": <full-company-profile> }`.

#### `PATCH /api/admin/companies/:companyId/field-evidence/:evidenceId`

Body requires `verification_status` (the verification status vocabulary) and optionally `evidence_notes` (nullable, max 5,000). Updates only evidence for that company, records the reviewing admin, and sets/clears `verified_at` according to the requested status. Success is `200` with the updated field-evidence row. The response does not include reviewer identity; the full profile field-evidence representation also exposes `verified_at`. The `provenance_pending` value is read-only import-exception state and is not accepted by this endpoint; it means the source export said `verified`, but administrator review provenance was unavailable.

### Archive and restore (soft deletion)

Companies are never deleted. An administrator archives a company instead; every record, source, evidence row and history entry is kept, and the company can be restored. Requires migration 013.

| Endpoint | Body | Result |
|---|---|---|
| `GET /api/admin/companies` | Query: the parameters of `GET /api/companies`, plus `archived` = `active` (default), `archived` or `all` | Same shape as the public list; entries include `archived_at` when `archived` is `archived` or `all` |
| `GET /api/admin/companies/:companyId` | — | The full profile, also for archived companies, with `archive: { archived_at, archived_by: { id, display_name } \| null, reason }` or `null` |
| `POST /api/admin/companies/:companyId/archive` | `{ "reason": "<10–2,000 characters>", "confirm": true }` | `200` with the admin profile. `409 COMPANY_ALREADY_ARCHIVED` if archived |
| `POST /api/admin/companies/:companyId/restore` | `{ "reason": "<10–2,000 characters>" }` | `200` with the admin profile. `409 COMPANY_NOT_ARCHIVED` if active |

**While a company is archived:**

- **Public views:** it is absent from `GET /api/companies` (list, search, filters), `GET /api/companies/:companyId` (`404`), industry and subcategory counts, and the counts of `GET /api/filters`.
- **Writes:** every admin write to it answers `409 COMPANY_ARCHIVED` until it is restored. Restore is the only allowed company-state mutation while archived.
- **Duplicates:** it keeps its public name, website and registration number, so creating a duplicate is still refused. `duplicate-check` reports such matches with `"archived": true`.

**Audit:** archive and restore each add a `company_verifications` entry with the acting administrator and the reason. The research status and identity are unchanged. `companies.archived_at`, `archived_by` and `archive_reason` hold the current state.

**CSV:** archive state is stored in PostgreSQL. There is no runtime CSV rewrite. The explicit research importer skips archived companies when it verifies the database against active exports and refuses exports that still contain rows of an archived company.

**Hard deletion:** a database trigger refuses `DELETE FROM companies` unless the transaction sets `project_atlas.allow_company_delete = 'on'` (used only by the disposable-database test suites for their own records).

## 5. Error handling

Error responses generally use:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "page_size", "message": "..." }]
  }
}
```

`details` is included when supplied. PostgreSQL constraint mappings may include a `constraint` name. Do not depend on unlisted PostgreSQL messages or internal SQL details.

| HTTP status | Codes and meaning |
|---|---|
| `400` | `VALIDATION_ERROR` for invalid query, path, or JSON body fields; strict schemas reject unknown fields. `INVALID_JSON` for malformed JSON. `INVALID_VALUE` for mapped PostgreSQL format/range errors. |
| `401` | `INVALID_CREDENTIALS` for login failure (same response for unknown, inactive, or wrong password). `UNAUTHORIZED` for missing/invalid/expired/revoked bearer token or inactive admin. |
| `404` | `NOT_FOUND` for an unknown route; `COMPANY_NOT_FOUND`, `INDUSTRY_NOT_FOUND`, `LOCATION_NOT_FOUND`, `OFFERING_NOT_FOUND`, `CONTACT_NOT_FOUND`, or `FIELD_EVIDENCE_NOT_FOUND` for missing records. Malformed UUIDs are validation errors, not 404s. |
| `409` | `DUPLICATE_COMPANY`, `DUPLICATE_COMPANY_WEBSITE`, `PRIMARY_HEADQUARTERS_EXISTS`, `PRIMARY_CLASSIFICATION_EXISTS`, `DUPLICATE_CLASSIFICATION`, `DUPLICATE_OFFERING`, `DUPLICATE_SOURCE`, `DUPLICATE_EVIDENCE`, `DUPLICATE_CONTACT`, `DUPLICATE_BUSINESS_TYPE`, `DUPLICATE_PROFILE`, `DUPLICATE_ADMIN`, or generic `CONFLICT` for uniqueness conflicts. `RECORD_HAS_EVIDENCE` prevents deleting cited records; `RECORD_IN_USE` prevents deleting referenced records. `COMPANY_ARCHIVED` refuses changes to an archived company; `COMPANY_ALREADY_ARCHIVED` and `COMPANY_NOT_ARCHIVED` refuse a repeated archive or restore. |
| `413` | `PAYLOAD_TOO_LARGE` when the JSON body exceeds 100 kB. |
| `422` | `INVALID_REFERENCE` for missing or incompatible references; `CONSTRAINT_VIOLATION` for a database check; `MISSING_REQUIRED_FIELD`; `SOURCE_NOT_LINKED`; `VERIFICATION_EVIDENCE_REQUIRED`. |
| `429` | `TOO_MANY_LOGIN_ATTEMPTS`; `Retry-After` contains seconds to wait. |
| `500` | `INTERNAL_SERVER_ERROR` for unhandled errors. Internal SQL/error detail is logged, not returned. |
| `503` | `AUTH_NOT_CONFIGURED`; `DATABASE_TIMEOUT`; `DATABASE_UNAVAILABLE`. `/api/health/ready` also returns 503 in its direct readiness response when PostgreSQL is unavailable. |

Unmapped PostgreSQL errors return the generic `500 INTERNAL_SERVER_ERROR`. The API does not promise a stable constraint name unless it is present in a mapped database error response.

## 6. Integration instructions

1. Use the configured API base URL. In local development the backend listens on port 3001; the Vite frontend can proxy `/api`. The frontend client defaults to `/api`; `VITE_API_BASE_URL` may be used for a different frontend API base.
2. Use `GET` for discovery, taxonomy, filters, health, and admin session reads. Use the documented methods for writes.
3. Send JSON with `Content-Type: application/json`. Use query-string encoding for list filters; repeat list parameters when a value itself contains a comma (notably `employee_range`).
4. For admin requests, log in once and send the returned bearer token in `Authorization`. Do not put credentials or tokens in URLs or logs. Discard the token on client-side logout.
5. Parse JSON only when a response has a body. A `204` has no content.
6. On non-2xx responses, inspect `error.code`, `error.message`, and optional `error.details`; branch on status/code, not message text. Treat `401` as an invalid session, `429` according to `Retry-After`, and `503`/network failures as retryable only when safe.
7. Respect pagination using returned `pagination`; filters are database-backed. Do not fetch all pages unless the use case requires it.

Example:

```js
const base = "http://localhost:3001/api";
const response = await fetch(`${base}/companies?page=1&page_size=20`);

if (response.status === 204) {
  // No response body.
} else {
  const payload = await response.json();
  if (!response.ok) {
    const error = payload.error;
    throw new Error(`${response.status} ${error.code}: ${error.message}`);
  }
  console.log(payload.data, payload.pagination);
}
```

For browsers hosted on another origin, configure the backend's `CORS_ORIGIN` to that exact origin. CORS allows `Content-Type` and `Authorization`; it does not authenticate a caller. The API only returns the CORS allow-origin header for the configured origin. If deployed behind a proxy, configure `TRUSTED_PROXY_CIDRS` only for known proxy networks; do not trust arbitrary forwarded headers.

## 7. Data and security notes

- Public company, taxonomy, and filter endpoints do not require authentication. Every `/api/admin/*` route and `/api/auth/me` requires an active admin token. Login is unauthenticated.
- All admin users have the same permissions; no role-based authorization exists.
- API request bodies and query strings are validated before database operations. SQL values are parameterized; sort expressions are allowlisted.
- Password hashes are never returned. Login responses avoid distinguishing unknown, inactive, and wrong-password accounts.
- Authorization/cookie headers and password/token fields are redacted from logs. Admin/auth responses use `Cache-Control: no-store`.
- Security response headers include a restrictive Content Security Policy, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`. HSTS is sent only in production for a secure request.
- CORS is a browser policy, not an access-control substitute; protect admin routes with the bearer token.

## 8. Endpoint coverage and source verification

The coverage table is based on registered route handlers in `backend/src/app.ts` and `backend/src/routes/*.ts`. “Verified” means the route, middleware/schema, response/error path, and this documentation were cross-checked. It does not claim that every route was invoked against a live database during this documentation task.

| Endpoint | Method | Implemented | Documented | Verified |
|---|---|---:|---:|---:|
| `/api/health` | GET | Yes | Yes | Yes |
| `/api/health/ready` | GET | Yes | Yes | Yes |
| `/api/auth/login` | POST | Yes | Yes | Yes |
| `/api/auth/me` | GET | Yes | Yes | Yes |
| `/api/companies` | GET | Yes | Yes | Yes |
| `/api/companies/:companyId` | GET | Yes | Yes | Yes |
| `/api/industries` | GET | Yes | Yes | Yes |
| `/api/industries/:industry` | GET | Yes | Yes | Yes |
| `/api/subcategories` | GET | Yes | Yes | Yes |
| `/api/filters` | GET | Yes | Yes | Yes |
| `/api/admin/company-draft` | GET | Yes | Yes | Yes |
| `/api/admin/company-draft` | PUT | Yes | Yes | Yes |
| `/api/admin/company-draft` | DELETE | Yes | Yes | Yes |
| `/api/admin/exports/preview` | POST | Yes | Yes | Yes |
| `/api/admin/exports` | POST | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/download` | GET | Yes | Yes | Yes |
| `/api/admin/companies/duplicate-check` | POST | Yes | Yes | Yes |
| `/api/admin/companies` | POST | Yes | Yes | Yes |
| `/api/admin/companies/:companyId` | PATCH | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/profile` | PATCH | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/classifications` | PUT | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/business-types` | PUT | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/locations` | POST | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/locations/:locationId` | PATCH | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/locations/:locationId` | DELETE | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/products-services` | POST | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/products-services/:offeringId` | PATCH | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/products-services/:offeringId` | DELETE | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/contacts` | POST | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/contacts/:contactId` | PATCH | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/contacts/:contactId` | DELETE | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/sources` | POST | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/verifications` | POST | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/identity` | PUT | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/field-evidence/:evidenceId` | PATCH | Yes | Yes | Yes |
| `/api/admin/companies` | GET | Yes | Yes | Yes |
| `/api/admin/companies/:companyId` | GET | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/archive` | POST | Yes | Yes | Yes |
| `/api/admin/companies/:companyId/restore` | POST | Yes | Yes | Yes |

**Coverage result:** every implemented method/path combination is represented; no documented endpoint was found without a current handler. No logout, company hard-delete, or source delete handler is implemented; companies are archived instead.

## 9. Migration 012 and login

`database/migrations/012_shared_login_rate_limits.sql` creates the `admin_login_rate_limits` table. `POST /api/auth/login` reads and writes it through `runWithSharedLoginRateLimit`, so **migration 012 is required for login**.

**Confirmed issue (2026-12-21).** `project_atlas_1000_verify` had migrations 001–011. Every login request to it returned `500 INTERNAL_SERVER_ERROR`, because the table did not exist (PostgreSQL error `42P01`). No administrator could sign in. Public discovery endpoints were not affected.

**Resolution (2026-12-21, approved).** Migration 012 alone was applied to `project_atlas_1000_verify`:

| Check | Result |
|---|---|
| Database identity before and after | Same database name, PostgreSQL 17.12 and system identifier |
| Backup | Custom-format `pg_dump` taken first, restored into a temporary database, every table fingerprint identical to the source |
| Migration history | 001–011 before; 001–012 after |
| Data | All 16 data tables have identical row counts and content fingerprints before and after. Company fingerprint unchanged (`ea4df96d11cf4a09905d8fabd01f19af`, 1,001 companies). Only `atlas_migrations` gained the 012 row and the new table was created empty |
| Login on `project_atlas_1000_verify` | A wrong password now returns `401 INVALID_CREDENTIALS` and records hashed counters (previously 500). The counters created by the check were removed afterwards |
| Login and limit on a copy of the same backup with migration 012 and a temporary test account (limit 5 failures, 15 minutes) | Correct password `200`; `/auth/me` and an admin route `200` with the token, `401` without; five wrong passwords `401`; the correct password is then refused with `429 TOO_MANY_LOGIN_ATTEMPTS` and `Retry-After: 900`; after the window expires it succeeds and the counters are cleared. The copy was deleted |
| Integration tests (`shared-login-rate-limiter.integration.test.ts`) | Historical run passed on the production-derived legacy copy; current test guards reject that target and require a local `project_atlas_synthetic_*` database |

A successful sign-in with the real administrator account on `project_atlas_1000_verify` was not repeated, because its password was changed on 2026-12-20 and is not known to the person who ran the check.

**Current synthetic regression (2026-12-21):** the complete backend suite passed 141/141 tests. The 50 discovery tests used the primary database read-only with before/after fingerprints; all database-writing auth, draft, company, archive/restore, rate-limit, and CSV-sync tests used `project_atlas_synthetic_20261221_f7653b14`. The legacy production-derived database was not used. This does not constitute a real administrator account sign-in.

**For any other database:** verify its identity and run `npm run db:migrate --workspace backend -- --database <expected-database-name>` before starting the API. The migration runner refuses to write unless the connected database matches that name. `GET /api/health/ready` returns `503` with `"migrations": "pending"` while any shipped migration is missing, so this situation is reported instead of surfacing as a login failure.
