# Industry classification data dictionary

The canonical definition is [`taxonomy-source.json`](taxonomy-source.json). `build_taxonomy.py` derives the database-ready CSVs and classification guide from that one source. Industry and subcategory IDs are deterministic UUIDv5 values generated from their permanent slugs; changing a display name does not change an ID. Do not reuse or rename a slug after data has referenced it.

## Database export files

### `industries.csv` → `industries`

| Column | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | UUID | Yes | Stable industry identifier |
| `name` | text | Yes | Human-readable industry name |
| `slug` | text | Yes | Stable unique taxonomy key |
| `description` | text | No | Scope and inclusion rule |

`created_at` and `updated_at` are omitted so PostgreSQL applies its defaults.

### `subcategories.csv` → `subcategories`

| Column | Type | Required | Meaning |
| --- | --- | --- | --- |
| `id` | UUID | Yes | Stable subcategory identifier |
| `industry_id` | UUID | Yes | Parent row in `industries.id` |
| `name` | text | Yes | Human-readable subcategory name |
| `slug` | text | Yes | Stable unique key within its parent |
| `description` | text | No | Scope and inclusion rule |

`created_at` and `updated_at` are omitted for database defaults. Parent industry rows must be imported first.

## Classification boundaries

The SQL schema permits many `company_subcategories` per company and enforces that the subcategory belongs to the supplied industry. It does not record primary versus secondary classification. The companion research export therefore needs a separate `classification_role` field; dropping it for the present join-table import loses the primary designation. This was a schema gap, not an implied order convention. Migration 003 resolves it: `company_subcategories.classification_role` stores `primary` or `secondary`, and a partial unique index allows one primary classification per company.

“Startups and Emerging Businesses” is scoped to organizations that provide venture-building support. It is not a maturity-stage tag for companies in other industries. “Other Business Sectors” is a residual category, not a way to hide uncertain classifications.
