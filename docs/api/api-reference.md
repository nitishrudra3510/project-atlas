# API reference

Base URL in development: `http://localhost:3001/api`

The API is a JSON REST API on Node.js (Express 5) and PostgreSQL. Public endpoints are read-only. Every write is under `/api/admin` and needs an administrator access token.

## Conventions

| Topic | Rule |
| --- | --- |
| Success | `{ "data": ... }`. Lists add `"pagination"`. |
| Errors | `{ "error": { "code": "...", "message": "...", "details"?: [{ "path", "message" }], "constraint"?: "..." } }` |
| IDs | UUIDs. A malformed ID returns `400 VALIDATION_ERROR`; a well-formed but unknown ID returns `404`. |
| Missing data | Scalars are `null`, collections are `[]`. Nothing is inferred or invented. A missing `legal_name` stays `null`; it is not copied from `display_name`. |
| Unknown parameters | Query strings and request bodies are strict: an unknown parameter or field returns `400`. |
| Dates | Calendar dates are `YYYY-MM-DD`; timestamps are ISO 8601 in UTC. |
| Body size | Request bodies are limited to 100 kB (`413 PAYLOAD_TOO_LARGE`). |
| CORS | Only `CORS_ORIGIN` may call the API from a browser; allowed headers are `Content-Type` and `Authorization`. |

### Error codes

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Invalid query, parameter or body. `details` lists each field. |
| 400 | `INVALID_JSON` | The body is not valid JSON. |
| 400 | `INVALID_VALUE` | PostgreSQL rejected a value's format or range. |
| 401 | `UNAUTHORIZED` | Missing, invalid, expired or revoked token, or an inactive admin. |
| 401 | `INVALID_CREDENTIALS` | Login failed. The same answer is given for unknown e-mail, wrong password and inactive admin. |
| 404 | `NOT_FOUND`, `COMPANY_NOT_FOUND`, `INDUSTRY_NOT_FOUND`, `LOCATION_NOT_FOUND`, `OFFERING_NOT_FOUND`, `CONTACT_NOT_FOUND`, `FIELD_EVIDENCE_NOT_FOUND` | The route or record does not exist. A sub-record that belongs to another company is also reported as not found. |
| 409 | `DUPLICATE_COMPANY`, `DUPLICATE_COMPANY_WEBSITE`, `PRIMARY_HEADQUARTERS_EXISTS`, `DUPLICATE_OFFERING`, `DUPLICATE_CONTACT`, `DUPLICATE_SOURCE`, `DUPLICATE_CLASSIFICATION`, `DUPLICATE_BUSINESS_TYPE`, `CONFLICT` | A uniqueness rule. `constraint` names the database constraint where one applies. |
| 409 | `RECORD_HAS_EVIDENCE`, `RECORD_IN_USE` | Deletion refused so that research evidence is kept. |
| 413 | `PAYLOAD_TOO_LARGE` | The body is over 100 kB. |
| 422 | `INVALID_REFERENCE` | A referenced row does not exist or does not belong together, for example a subcategory of another industry or a contact location of another company. |
| 422 | `CONSTRAINT_VIOLATION`, `MISSING_REQUIRED_FIELD` | A database rule was broken, for example `employee_range` without a basis. `constraint` names the rule. |
| 422 | `SOURCE_NOT_LINKED`, `VERIFICATION_EVIDENCE_REQUIRED` | Evidence rules (see [Verification and evidence](#verification-and-evidence)). |
| 429 | `TOO_MANY_LOGIN_ATTEMPTS` | Login rate limit. The `Retry-After` header gives the wait in seconds. |
| 500 | `INTERNAL_SERVER_ERROR` | Unexpected failure; details are logged, not returned. |
| 503 | `AUTH_NOT_CONFIGURED` | `AUTH_TOKEN_SECRET` is not set, so login and admin routes are disabled. |
| 503 | — | `/health/ready` when PostgreSQL is unreachable. |

## Endpoint summary

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/health` | — | Liveness; does not touch PostgreSQL |
| `GET` | `/health/ready` | — | Database readiness (`SELECT 1`); 503 when unavailable |
| `GET` | `/companies` | — | Search, filter, sort and page the company directory |
| `GET` | `/companies/:companyId` | — | Full company profile |
| `GET` | `/industries` | — | Industries with subcategories and company counts |
| `GET` | `/industries/:industry` | — | One industry by UUID or slug |
| `GET` | `/subcategories` | — | Subcategories with industry and company counts; `?industry=` narrows |
| `GET` | `/filters` | — | Values and counts for every list filter |
| `POST` | `/auth/login` | — | Exchange e-mail and password for an access token |
| `GET` | `/auth/me` | Admin | The signed-in admin |
| `POST` | `/admin/companies` | Admin | Create a company |
| `PATCH` | `/admin/companies/:companyId` | Admin | Update core company fields |
| `PATCH` | `/admin/companies/:companyId/profile` | Admin | Update profile facts (founded year, size, logo, LinkedIn…) |
| `PUT` | `/admin/companies/:companyId/classifications` | Admin | Replace industry and subcategory classifications |
| `PUT` | `/admin/companies/:companyId/business-types` | Admin | Replace business types |
| `POST` `PATCH` `DELETE` | `/admin/companies/:companyId/locations[/:locationId]` | Admin | Manage locations |
| `POST` `PATCH` `DELETE` | `/admin/companies/:companyId/products-services[/:offeringId]` | Admin | Manage products and services |
| `POST` `PATCH` `DELETE` | `/admin/companies/:companyId/contacts[/:contactId]` | Admin | Manage public business contacts |
| `POST` | `/admin/companies/:companyId/sources` | Admin | Record a research source for a company |
| `POST` | `/admin/companies/:companyId/verifications` | Admin | Record a verification review and set the company status |
| `PATCH` | `/admin/companies/:companyId/field-evidence/:evidenceId` | Admin | Review one field-evidence row |

There is no endpoint that deletes a company, industry or source (see [Limitations](#limitations)).

## Discovery

### `GET /companies`

Pages are built in SQL with `LIMIT`/`OFFSET`. The full dataset is never loaded into application memory.

| Parameter | Format | Behaviour |
| --- | --- | --- |
| `q` | Text, up to 200 characters | Case-insensitive substring search in public name, legal name, website, description and product or service names. `%`, `_` and `\` are matched literally. |
| `industry` | UUID or slug, list | Companies classified in any of the industries (primary or secondary). |
| `subcategory` | UUID or slug, list | Companies classified in any of the subcategories. |
| `country` | ISO 3166-1 alpha-2, list, any case | Companies with any location in the countries. |
| `location` | Text, up to 100 characters | Substring of any location's locality, region or location name, or an exact country code. |
| `business_type` | List, any case | One of `B2B`, `B2C`, `B2B2C`, `SaaS`, `Marketplace`, `Service-based`, `Product-based`, `Hybrid`, `Consulting`, `Manufacturer`, `Platform business`, `Retail`, `Public service`. |
| `employee_range` | List | One of `1-10`, `11-50`, `51-200`, `201-500`, `501-1,000`, `1,001-5,000`, `5,001-10,000`, `10,001+`. Commas are optional (`10001+` works). Because the values contain commas, repeat the parameter to give more than one: `?employee_range=51-200&employee_range=10001%2B`. |
| `founded_from`, `founded_to` | Year, 1000–2100 | Inclusive range. `founded_from` must not exceed `founded_to`. |
| `verification_status` | List | `verified`, `partially_verified`, `pending`, `unverified`, `rejected`. |
| `sort` | `name` (default), `founded_year`, `employee_range`, `verification_status` | Any other value returns 400. Size and status sort in vocabulary order. Missing values sort last; ties fall back to name, then ID. |
| `order` | `asc` (default) or `desc` | |
| `page` | 1–100000, default 1 | |
| `page_size` | 1–100, default 20 | |

Lists accept comma-separated values (`?country=GB,IE`) or repeated parameters (`?country=GB&country=IE`), up to 20 values. Values inside one filter are OR-ed; different filters are AND-ed. All values are sent to PostgreSQL as bound parameters.

```http
GET /api/companies?q=seek&page_size=1
```

```json
{
  "data": [
    {
      "id": "adea86d1-cfa9-5541-b36e-fa395fd17a9e",
      "display_name": "SEEK",
      "legal_name": "SEEK LIMITED",
      "website": "https://www.seek.com.au/",
      "description": "Operates online employment marketplaces in Australia, New Zealand, and several Asian markets.",
      "logo_url": null,
      "verification_status": "verified",
      "founded_year": 1997,
      "employee_range": "1,001-5,000",
      "industry": { "id": "95a8c32f-…", "name": "HR and Recruitment", "slug": "hr-recruitment" },
      "subcategory": { "id": "cdf58e7e-…", "name": "Recruitment and Staffing", "slug": "recruitment-staffing" },
      "headquarters": { "location_name": "Headquarters", "locality": "Melbourne", "region": "VIC", "country_code": "AU" },
      "countries": ["AU"],
      "business_types": ["B2B2C", "Marketplace"]
    }
  ],
  "pagination": { "page": 1, "page_size": 1, "total": 1, "total_pages": 1 }
}
```

`industry` and `subcategory` are the primary classification. `headquarters` is the primary headquarters, or `null`. `total` counts every match, not just the page. A page beyond the last returns `data: []` with the correct `total`.

### `GET /companies/:companyId`

Returns one company and all its related records. Each relation is read in its own query, so no record is repeated.

| Field | Content |
| --- | --- |
| `id`, `display_name`, `legal_name`, `website`, `description`, `registration_number`, `registration_country_code` | Core identity |
| `logo` | `{ "url", "source_url" }` or `null` |
| `linkedin_url`, `contact_page_url` | Official links or `null` |
| `founded_year`, `founded_year_basis`, `employee_range`, `employee_range_basis`, `employee_count_as_stated` | Profile facts and the basis of each (`Official disclosure…`, `Registry…`, `Third-party…`) |
| `verification_status`, `research_limitations` | Company status, and what the research could not establish |
| `classifications[]` | `{ role, industry, subcategory, evidence_source_id }`, primary first |
| `products_services[]` | `{ id, name, description, offering_type }` |
| `business_types[]` | Strings |
| `contacts[]` | Public business contacts: `{ id, contact_type, value, label, location_id }` |
| `locations` | `{ headquarters[], regional_headquarters[], operating_offices[], registered_offices[], other[] }`. Each location has `is_primary_headquarters`. A company may have more than one headquarters (for example co-headquarters); at most one is primary. |
| `sources[]` | `{ id, name, source_type, platform, url, publisher, published_at, accessed_at, evidence[] }`. Each `evidence` entry says what the source supports for this company, with its quality and access status. |
| `field_evidence[]` | Field-level evidence: `{ id, field_name, field_value, source_id, location_id, product_service_id, contact_id, basis, evidence_notes, verification_status, accessed_at, verified_at }` |
| `verification_history[]` | `{ id, status, source_id, notes, verified_at, created_at, reviewed_by }`. `reviewed_by` is `{ id, display_name }` or `null`; admin e-mail addresses are never exposed. |
| `created_at`, `updated_at` | Timestamps |

Abridged example (`GET /api/companies/adea86d1-cfa9-5541-b36e-fa395fd17a9e`):

```json
{
  "data": {
    "id": "adea86d1-cfa9-5541-b36e-fa395fd17a9e",
    "display_name": "SEEK",
    "legal_name": "SEEK LIMITED",
    "website": "https://www.seek.com.au/",
    "logo": null,
    "linkedin_url": null,
    "contact_page_url": "https://au.seek.com/about/contact",
    "founded_year": 1997,
    "founded_year_basis": "Official disclosure",
    "employee_range": "1,001-5,000",
    "verification_status": "verified",
    "classifications": [{ "role": "primary", "industry": { "slug": "hr-recruitment", "…": "…" }, "subcategory": { "slug": "recruitment-staffing", "…": "…" }, "evidence_source_id": "6a3723cf-…" }],
    "products_services": [{ "id": "4193a987-…", "name": "Online employment marketplace", "description": "…", "offering_type": "product" }],
    "business_types": ["B2B2C", "Marketplace"],
    "contacts": [{ "id": "364072e6-…", "contact_type": "email", "value": "comms@seek.com.au", "label": "Media relations address on the official contact page", "location_id": null }],
    "locations": {
      "headquarters": [{ "id": "9097e550-…", "location_type": "headquarters", "is_primary_headquarters": true, "address_line_1": "60 Cremorne Street", "locality": "Melbourne", "region": "VIC", "postal_code": "3121", "country_code": "AU", "…": "…" }],
      "regional_headquarters": [], "operating_offices": [], "registered_offices": [], "other": []
    },
    "sources": [{ "id": "173df14b-…", "name": "GLEIF LEI record: SEEK LIMITED", "source_type": "registry", "platform": "GLEIF LEI register", "evidence": [{ "information_supported": "…", "source_quality": "medium", "access_status": "accessed", "accessed_at": "2026-12-17" }], "…": "…" }],
    "field_evidence": [{ "field_name": "business_type", "field_value": "Marketplace;B2B2C", "basis": "official_disclosure", "verification_status": "pending", "accessed_at": "2026-12-17", "…": "…" }],
    "verification_history": [{ "status": "pending", "notes": "…", "reviewed_by": null, "…": "…" }]
  }
}
```

An unknown ID returns `404 COMPANY_NOT_FOUND`.

### Industries, subcategories and filters

Taxonomy and counts are read from the database; nothing is hardcoded. `company_count` counts distinct companies with a primary or secondary classification.

- **`GET /industries`.** Returns every industry with `company_count` and its `subcategories[]`, each with its own `company_count`.
- **`GET /industries/:industry`.** Returns one industry, looked up by UUID or slug. An unknown industry returns `404 INDUSTRY_NOT_FOUND`.
- **`GET /subcategories?industry=<uuid|slug>`.** Returns subcategories with `industry { id, name, slug }` and `company_count`. Without `industry`, it returns all subcategories. An unknown industry returns 404.
- **`GET /filters`.** Returns the options for the directory filters, each with a `company_count`:
  - `countries[]`: countries that appear in company locations.
  - `business_types[]`, `employee_ranges[]` and `verification_statuses[]`: the full vocabulary in order, including zero counts.
  - `founded_year`: `{ min, max }`.

```json
{ "data": { "countries": [{ "value": "AE", "company_count": 5 }], "business_types": [{ "value": "B2B", "company_count": 70 }], "employee_ranges": [{ "value": "1-10", "company_count": 0 }], "verification_statuses": [{ "value": "verified", "company_count": 33 }], "founded_year": { "min": 1743, "max": 2023 } } }
```

## Authentication

### Setup

No administrator account or secret is created automatically, and none is shipped with the project.

1. Generate a token-signing secret of at least 32 characters, and set it as `AUTH_TOKEN_SECRET` in `.env`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

   In production the API refuses to start without it. In other environments, login and admin routes answer `503 AUTH_NOT_CONFIGURED` until it is set.
2. Create an administrator in the database the API uses:

   ```bash
   npm run admin:create -- --database <database_name> --email admin@your-domain.example --display-name "Your Name"
   ```

   - `--database` must equal the database that `DATABASE_URL` connects to; otherwise nothing is changed.
   - The password is typed twice at a hidden prompt, or piped on standard input. It is never a command-line argument, so it does not reach shell history or the process list.
   - Passwords must be 12–256 characters.
   - An existing e-mail is refused. Add `--reset-password` to set a new password for an existing admin; this also revokes that admin's existing tokens.
3. Start the API and log in.

Passwords are stored with scrypt (N=32768, r=8, p=1, random 16-byte salt) and compared in constant time. Password hashes are never returned by any endpoint and are redacted from logs.

### `POST /auth/login`

```json
{ "email": "admin@your-domain.example", "password": "…" }
```

```json
{
  "data": {
    "token_type": "Bearer",
    "access_token": "eyJ…",
    "expires_at": "2026-12-17T13:00:00.000Z",
    "admin": { "id": "…", "email": "admin@your-domain.example", "display_name": "Your Name" }
  }
}
```

- **Failed logins.** Wrong password, unknown e-mail and inactive admin all return the same `401 INVALID_CREDENTIALS`, and take the same time.
- **Rate limit.** After `LOGIN_RATE_LIMIT_MAX_FAILURES` failures, both the client IP and the target e-mail are blocked for the rest of `LOGIN_RATE_LIMIT_WINDOW_MINUTES` (`429`, with `Retry-After`). A successful login clears the e-mail's counter.
- **Caching.** Login and admin responses carry `Cache-Control: no-store`.

### Using the token

Send `Authorization: Bearer <access_token>` on every `/admin` request and on `GET /auth/me`.

The token is an HS256-signed JWT. Its issuer is `project-atlas`, its audience is `project-atlas-admin`, and it lasts `AUTH_TOKEN_TTL_MINUTES`. On every request the API also re-reads the admin, and refuses the token if:

- the admin is inactive; or
- the admin row has changed since the token was issued.

To revoke tokens, deactivate the admin (`UPDATE admin_users SET is_active = false …`) or reset their password. To log out, the client discards its token.

**Roles.** The `admin_users` table has no role column, so every active admin has full rights to every admin endpoint.

## Admin management

Every admin write runs in a single database transaction:

1. The company row is locked first (`SELECT … FOR UPDATE`), so concurrent edits to one company are serialized.
2. If any step fails, nothing is saved.
3. Database errors are translated into the codes listed under [Error codes](#error-codes).

Successful creates return `201`, updates return `200` with the updated record, and deletes return `204`.

### Companies

#### `POST /admin/companies`

The request body accepts:

- **Required:** `display_name`.
- **Optional:** `legal_name`, `website` (http or https), `description`, `registration_number`, `registration_country_code`.
- **Optional, saved in the same transaction:**
  - `classifications`: see `PUT …/classifications`.
  - `profile`: see `PATCH …/profile`.
  - `business_types`.

```json
{
  "display_name": "Example Analytics",
  "website": "https://www.example-analytics.example/",
  "classifications": [{ "industry_id": "…", "subcategory_id": "…", "role": "primary" }],
  "profile": { "founded_year": 2015, "founded_year_basis": "Official disclosure: About page" },
  "business_types": ["B2B", "SaaS"]
}
```

Returns `201` with a `Location` header and the full profile. Duplicates are refused:

- **Same public name and registration country.** Names are compared ignoring case and surrounding spaces; an empty country counts as a value of its own. Returns `409 DUPLICATE_COMPANY`. The same name with a different registration country is accepted.
- **Same website host.** `www.` is ignored, which returns `409 DUPLICATE_COMPANY_WEBSITE`.

`verification_status` cannot be set here. New companies start as `unverified`.

#### `PATCH /admin/companies/:companyId`

Updates any of the core fields above. Supplying `verification_status` returns `400`; status changes go through verifications.

#### `PATCH /admin/companies/:companyId/profile`

Partial update of:

- `founded_year`: not in the future.
- `founded_year_basis`.
- `employee_range`.
- `employee_range_basis`.
- `employee_count_as_stated`.
- `official_linkedin_url`: `https://www.linkedin.com/company/<name>` or `/school/<name>`.
- `official_logo_url`.
- `official_logo_source_url`.
- `public_contact_url`.
- `limitations`.

A basis must start with `Official disclosure`, `Registry` or `Third-party`. A founded year or employee range without a basis is refused by the database (`422 CONSTRAINT_VIOLATION`). Send `null` to clear a field.

#### `PUT /admin/companies/:companyId/classifications`

```json
{ "classifications": [
  { "industry_id": "…", "subcategory_id": "…", "role": "primary", "evidence_source_id": "…" },
  { "industry_id": "…", "subcategory_id": "…", "role": "secondary" }
] }
```

- **Validation:**
  - Exactly one entry must be primary, and each subcategory may appear once.
  - Each subcategory must belong to the industry given with it (`422 INVALID_REFERENCE`).
- **Replacement:**
  - Subcategories that are not listed are removed.
  - An existing `evidence_source_id` is kept when the request omits it.

#### `PUT /admin/companies/:companyId/business-types`

`{ "business_types": ["B2B", "SaaS"] }` replaces the set. Only vocabulary values are accepted.

### Locations, products and services, contacts

| Resource | Create fields | Rules |
| --- | --- | --- |
| `locations` | `country_code` and `location_type` (`headquarters`, `regional_headquarters`, `operating_office`, `registered_office`, `other`) are required. Optional: `location_name`, `address_line_1`, `address_line_2`, `locality`, `region`, `postal_code`, `is_headquarters`, `source_id`. | `is_headquarters: true` marks the primary headquarters, which must have `location_type` `headquarters`. Each company may have only one (`409 PRIMARY_HEADQUARTERS_EXISTS`). Additional headquarters use `location_type: "headquarters"` without the flag. |
| `products-services` | `name` and `offering_type` (`product` or `service`) are required. Optional: `description`, `source_id`. | The same name and type twice for one company returns `409 DUPLICATE_OFFERING`. |
| `contacts` | `contact_type` (`email` or `phone`), `value` and `label` are required. Optional: `location_id`, `source_id`. | The value must be a valid e-mail address or phone number. `location_id` must be a location of the same company (`422 INVALID_REFERENCE`). A duplicate value returns `409 DUPLICATE_CONTACT`. Only public business contacts belong here. |

- **`PATCH …/:id`** accepts any create field except `source_id`.
- **`DELETE …/:id`** removes the record unless field evidence cites it (`409 RECORD_HAS_EVIDENCE`).
- **`source_id` on create** records a `company_field_evidence` row for the new record:
  - The row has status `pending`, a basis derived from the source type, and the source's access date.
  - The source must already be an accessed research source of this company; otherwise the request returns `422 SOURCE_NOT_LINKED` and nothing is created.

### Verification and evidence

#### `POST /admin/companies/:companyId/sources`

Creates a research source and links it to the company.

- **Required:** `name`, `source_type` (`registry`, `company_website`, `filing`, `news`, `other`), `url`, `platform`, `accessed_at` (`YYYY-MM-DD`), `information_supported`, `source_quality` (`high`, `medium`, `limited`).
- **Optional:** `publisher`, `published_at`, `evidence_notes`.
- **Duplicates:** a URL that is already recorded returns `409 DUPLICATE_SOURCE`.

#### `POST /admin/companies/:companyId/verifications`

```json
{ "status": "verified", "source_id": "…", "notes": "Name, website and headquarters match the official About page." }
```

The request records a review in `company_verifications` (with the reviewing admin) and sets the company's `verification_status`.

- **Evidence for upgrades.** `verified` and `partially_verified` need a `source_id` that is an accessed research source of this company; without one the request returns `422 VERIFICATION_EVIDENCE_REQUIRED`.
- **Notes.** At least 10 characters.
- **Other statuses.** `pending`, `unverified` and `rejected` may be recorded without a source.
- **Scope.** The review does not change any field-evidence status.

#### `PATCH /admin/companies/:companyId/field-evidence/:evidenceId`

`{ "verification_status": "verified", "evidence_notes": "…" }` reviews one field-evidence row of this company. The response records the reviewing admin and, for `verified`, the time of verification.

Evidence is never deleted through the API. Removing a record that evidence cites is refused.

## Limitations

- **Roles.** There are no roles: the schema has no role column, so every active admin has full access.
- **Login rate limiter.**
  - The limiter keeps its counts in memory, per process. Counts reset on restart and are not shared between instances, so a multi-instance deployment needs a shared store or rate limiting at the proxy.
  - Behind a reverse proxy, set `TRUST_PROXY=true` so client IPs are read from `X-Forwarded-For`. Leave it `false` otherwise, or clients could spoof their IP.
- **Tokens.**
  - Tokens are stateless. There is no server-side logout; revoke tokens by deactivating the admin or resetting the password.
  - Any change to the admin row (for example a display-name change) also revokes that admin's existing tokens.
- **Deletion.** There is no delete endpoint for companies, sources or field evidence, so research evidence is never removed by mistake.
- **Field evidence after edits.** Editing a field does not update or re-check field evidence that cites the old value. Review that evidence with `PATCH …/field-evidence/:evidenceId`.
- **Search.** Search uses substring matching (`ILIKE`), not full-text ranking. This is adequate for the current dataset size.
