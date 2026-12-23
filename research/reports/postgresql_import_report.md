# PostgreSQL import report

Run on 2026-12-18 with PostgreSQL 17.12, into the new isolated database `project_atlas_1000_verify`.

| Step | Result |
| --- | --- |
| Migrations 001–006 on an empty database | Applied |
| First import | Committed; 36 of 36 checks passed |
| Second import | No row inserted or changed; 36 of 36 checks passed |
| Later run with `--verify-only` | 36 of 36 checks passed |

## Rows

Every table matches its export: none missing, none extra, no value differences.

| Table | Rows |
| --- | ---: |
| `industries` | 20 |
| `subcategories` | 178 |
| `companies` | 1,000 |
| `company_profiles` | 1,000 |
| `company_subcategories` | 1,000 |
| `company_business_types` | 1,974 |
| `company_locations` | 1,112 |
| `products_services` | 1,095 |
| `company_contacts` | 267 |
| `research_sources` | 3,576 |
| `company_source_evidence` | 5,185 |
| `company_field_evidence` | 8,886 |
| `company_verifications` | 3,576 |

## Statuses in the database

| Item | Values |
| --- | --- |
| Identity | 999 verified, 1 unverified |
| Profile documentation | 1 fully, 943 partially, 56 limited |
| Original research status | 33 verified, 967 partially verified |
| Field evidence | 8,886 pending; none is marked verified by the import |
| Field evidence by basis | 6,914 official, 727 registry, 1,245 third party |

The other checks cover duplicates (names, website hosts, source addresses), one primary classification and at most one primary headquarters per company, and evidence that belongs to the same company as the fact it supports. They are described in [Research import](../../docs/database/research-import.md#verification).

The earlier Project Atlas databases were not used as import targets.

## Repeat the check

```sh
DATABASE_URL=postgresql://USER@localhost:5432/project_atlas_1000_verify \
  npm run db:import -- --database project_atlas_1000_verify --verify-only
```
