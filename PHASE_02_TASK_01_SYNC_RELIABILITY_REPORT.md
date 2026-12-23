# Project Atlas — Phase 02 Task 01 Sync Reliability Review

Review date: 2026-12-19

## Executive summary

The implementation provides transaction-coupled sync tracking for admin writes, retries, staged CSV generation, per-file backups, a publication journal, startup recovery, and PostgreSQL advisory-lock coordination. Failure-injection tests now exercise staging errors, interruption after every rename in a two-file publication, and interruption while recovering that publication.

The system does **not** make a multi-file CSV update atomic. Files are renamed sequentially, so readers can observe a mixed generation during publication. The journal supports roll-forward after an interrupted process when the shared filesystem retains the staged files, manifest, and backups.

The migration and admin integration checks ran against the positively identified disposable database `project_atlas_1000_api_test`. The live verification database `project_atlas_1000_verify` was queried read-only and remained at 1,001 companies, one sync-tracking row, and eight migrations.

## Migrations and transaction behavior

| Migration | Purpose and dependency |
| --- | --- |
| `008_manual_company_csv_sync.sql` | Creates `manual_company_csv_sync`, keyed by company, with pending/synced/failed status, attempts, error and sync timestamps. Migration 009 depends on this table and its company foreign key. |
| `009_company_csv_sync_outbox.sql` | Extends the status check with `processing`; adds request/processing timestamps and sync/synced generations; adds a pending-work index; and installs triggers for company-owned, evidence, verification, and linked-source changes. Its upsert coalesces work by company and increments the generation. |
| `010_api_write_csv_sync_scope.sql` | Replaces the tracking trigger functions with guards requiring the transaction-local setting `project_atlas.csv_sync_enabled = 'true'`. This avoids scheduling an export for CSV-originated imports. |

Ordering is correct: 008 creates the tracking table; 009 extends it and installs triggers; 010 scopes those triggers. Existing 008 was not modified. The migration runner applies files in sorted order and records each migration in `atlas_migrations`; each migration runs in a database transaction, so an error rolls that migration back. Migration 009 is a one-time migration, not safe to manually rerun because it adds constraints, columns, indexes, and triggers without `IF NOT EXISTS`.

The API transaction helper sets the custom PostgreSQL setting as transaction-local before executing the admin write. Trigger changes to `manual_company_csv_sync` therefore commit or roll back with that write. The research importer uses its own transaction and sets only the timezone, not the sync setting; it does not enqueue redundant exports. Integration coverage confirms both the enabled and unset-setting cases, though the full research import command was not run.

## CSV generation, publication, and recovery

A company sync reads its related data in a repeatable-read, read-only transaction, then generates and validates all 13 applicable existing exports before publishing:

- `companies/companies.csv`
- `companies/company_research_profiles.csv`
- `companies/company_locations.csv`
- `companies/company_offerings.csv`
- `companies/company_contacts.csv`
- `companies/company_business_types.csv`
- `companies/company_subcategories.csv`
- `companies/company_classifications.csv`
- `sources/company_field_evidence.csv`
- `sources/company_source_evidence.csv`
- `verification/verification_history.csv`
- `sources/research_sources.csv`
- `sources/source_url_http_audit.csv`

Existing headers and column order are retained; required columns are checked. Company-owned rows are replaced for the synchronized company, while unrelated rows remain in the generated output. Shared research-source records are merged by source ID and HTTP audit rows by company slug/source URL. Staged outputs are parsed and compared with expected headers and row data before the manifest is written and any target is renamed.

The journal under `.atlas-sync/<company-id>/` records staged and backup paths. Publication renames are sequential. A retry/recovery rolls forward from staged, target, and backup file presence; backups and the per-company journal are removed only after publication finishes. A sync is not reported as synced until publication and the database status update both succeed. Failed staging leaves originals intact and removes pre-manifest staging. A malformed manifest fails closed and requires investigation rather than being treated as success.

Fault injection results:

- Failure while creating a later staged file: passed; original targets remain unchanged.
- Failure after each of four individual renames across a two-file publish: passed; retry completes both outputs and preserves unrelated rows.
- Failure during recovery itself, followed by another recovery: passed; both targets converge and the manifest is removed.
- Header order and unrelated-row preservation: passed.

These are process-level exception simulations around atomic filesystem renames, not power-loss testing. No filesystem `fsync` durability claim is made. CSV readers are not coordinated by the advisory lock and can observe mixed generations while multiple target files are being replaced.

## Concurrency and recovery guarantees

The synchronizer acquires a session-level PostgreSQL advisory lock using a fixed namespace and the hash of the resolved research-root path. The lock is held on the checked-out PostgreSQL client through claim, export, publication, and status update. The `finally` block attempts to unlock; releasing/closing the PostgreSQL connection also releases a session lock if a process exits or errors. A row lock protects the company sync state during claim. Tests exercise concurrent calls from the API and a separate Node process against the same test database and research root.

This coordination only applies to processes using the **same PostgreSQL database and the same resolved shared filesystem path**. Separate databases do not share PostgreSQL advisory locks; different local filesystems do not converge. Standalone research scripts do not acquire this lock, so CSV-writing scripts must be serialized externally against the same research directory.

Startup recovery runs asynchronously after the HTTP listener starts, so filesystem unavailability does not block server startup. It scans at most 100 pending/processing jobs per invocation. **More than 100 outstanding jobs are left for a later startup or manual retry**; there is no periodic recovery worker. The module-restart integration case verifies recovery behavior, but it does not launch and terminate the complete server process.

## Skipped test accounting

The “50 skipped admin integration tests” count is a labeling mix-up. The 50 skipped tests are the **read-only discovery** suite. The admin suite has 36 integration cases: those passed when run with the disposable write database and are skipped in the default backend test command because that command has no disposable write-database URL.

The default backend run reported **31 passed, 86 skipped**:

- **50 discovery cases** in `backend/src/test/integration/discovery.integration.test.ts` are guarded by `describe.skipIf(!ATLAS_IT_READ_DATABASE_URL)`. They cover:
  - Listing/pagination: first-page totals and summary fields; complete pagination without duplicates; empty page beyond the end; invalid page sizes 101 and 0; invalid page 0 and nonnumeric page; rejected `limit`; missing primary headquarters and country list.
  - Search: public names; legal names; comparison with independent SQL; literal LIKE wildcards; empty search.
  - Filters: industry slug/ID; subcategory; country; location text; business type; employee range/founded-year range; verification status; independent identity status; profile documentation; combined AND filters; valid-but-empty filters; invalid business type, employee range, country, verification status, industry slug, reversed founded-year range, nonnumeric founded year, and misspelled filter parameter.
  - Sorting: name both directions; founded year with unknown values last; employee-range order; verification-status strength; identity/documentation sorting; invalid sort field.
  - Company profile: Stripe headquarters edge case; Amazon headquarters/offices; contacts/legal name/field evidence status; identity basis and missing fields; related records returned once; unknown/malformed IDs.
  - Taxonomy/options: industry counts; industry lookup; subcategories; filter-option counts.
  - Authentication configuration: admin routes unavailable without an auth secret.
- **36 admin cases** in `backend/src/test/integration/admin.integration.test.ts` are guarded by `describe.skipIf(!ATLAS_IT_WRITE_DATABASE_URL)`. They cover seven authentication cases (active login, uniform credential failure, input/body validation, token rejection, token revocation, route authentication, and rate limiting) and company management: create/enqueue, CSV-import non-enqueue, concurrency/restart recovery, failure/retry, complete manual entry, Facilio preservation, duplicate detection/prevention, seven invalid-company payloads, classification validation, transaction rollback, company/profile/source/identity/location/product/contact/classification updates, verification review, field-evidence review, and related-record consistency.

The targeted integration run supplied `ATLAS_IT_WRITE_DATABASE_URL` only: **36 admin cases passed; the 50 discovery cases remained skipped** because no read database URL was supplied. No discovery integration tests were run against the live verification database, in line with the instruction to run additional tests only against a positively identified disposable database.

### Exact skipped-case inventory

The 50 discovery cases are:

1. Returns the first page with accurate totals and summary fields.
2. Pages through every company exactly once.
3. Returns an empty page past the end with the real total.
4–8. Rejects invalid pagination: `page_size=101`, `page_size=0`, `page=0`, `page=abc`, and `limit=10`.
9. Reports a missing primary headquarters as null and lists every location country.
10. Matches public names case-insensitively.
11. Matches legal names that differ from the public name.
12. Matches the same companies as an independent SQL search.
13. Treats LIKE wildcards literally.
14. Returns an empty result for a term nothing matches.
15. Filters by industry slug and by industry ID identically.
16. Filters by subcategory.
17. Filters by country across all location types.
18. Filters by location text (city, region, or country).
19. Filters by business type, case-insensitively, with OR inside one filter.
20. Filters by company size and founded-year range.
21. Filters by verification status.
22. Filters by identity status independently of research status.
23. Filters by profile documentation recomputed from stored fields.
24. Combines filters with AND semantics.
25. Returns an empty result for well-formed values that match nothing.
26–33. Rejects invalid filters: `business_type=Unicorn`, `employee_range=100-200`, `country=GBR`, `verification_status=approved`, `industry=Bad Slug`, reversed founded-year bounds, nonnumeric `founded_from`, and misspelled `industy=fintech`.
34. Sorts by name in both directions.
35. Sorts by founded year with unknown years last.
36. Sorts by employee-range bucket order, not text order.
37. Sorts by verification-status strength.
38. Sorts by identity status and profile documentation.
39. Rejects fields outside the sort allowlist.
40. Returns Stripe's two headquarters without a primary and keeps empty values empty.
41. Returns Amazon's primary HQ1, additional HQ2, and operating offices.
42. Returns contacts, legal name, and field evidence that keeps its own status.
43. Returns the identity conclusion with its basis and lists missing data.
44. Returns every related record exactly once for every company.
45. Returns 404 for an unknown company and 400 for a malformed ID.
46. Lists all industries with subcategories and company counts from the database.
47. Retrieves one industry by slug or ID, and returns 404/400 otherwise.
48. Lists subcategories, optionally for one industry.
49. Returns filter options whose counts match the data.
50. Does not expose admin routes when authentication is not configured.

The 36 admin cases skipped by the default backend run (and passed by the disposable-database run) are:

1. Logs in an active admin without exposing the password hash.
2. Answers wrong passwords, unknown users, and inactive users identically.
3. Validates login input and request bodies.
4. Rejects missing, malformed, tampered, foreign, and expired tokens.
5. Revokes tokens when an admin is deactivated or its password changes.
6. Requires authentication on every admin route.
7. Rate-limits repeated failed logins per client and per e-mail.
8. Creates a company with classification, profile, and business types in one transaction.
9. Enqueues CSV work in the same transaction as a company mutation.
10. Does not enqueue an export for a CSV-originated database transaction.
11. Serializes concurrent retries and recovers pending work after a module restart.
12. Records a failed sync and retries without duplicating the saved company.
13. Supports the complete manual-entry payload atomically.
14. Preserves Facilio while writing a synthetic company into existing research CSV relationships.
15. Returns possible duplicates and blocks exact duplicates.
16. Prevents duplicate companies by public name and website host.
17–23. Rejects invalid company input cases 0–6.
24. Rejects two primary classifications before writing.
25. Rolls back the whole create when a database constraint fails.
26. Updates company fields and refuses verification changes through the generic update.
27. Updates profile fields and validates them.
28. Adds a research source and rejects a duplicate source URL.
29. Records an identity conclusion only with a linked source and leaves research status alone.
30. Manages locations with one primary HQ, additional HQs, and evidence-protected deletion.
31. Manages products and services with duplicate prevention.
32. Manages public business contacts.
33. Replaces business types and classifications, moving the primary role safely.
34. Records verification reviews only with evidence for upgrades.
35. Reviews field evidence of the same company only.
36. Keeps every related record consistent with the company.

## Final verification

| Check | Result |
| --- | --- |
| CSV publication unit tests | 12 passed |
| Backend default tests | 31 passed, 86 skipped, 0 failed |
| Frontend tests | 35 passed, 0 skipped, 0 failed |
| Admin integration suite on disposable DB | 36 passed, 50 read-only discovery tests skipped, 0 failed |
| Backend and frontend TypeScript checks | Passed |
| Backend and frontend production builds | Passed |
| `git diff --check` | Passed |
| Research-root `.atlas-sync` remnants | None found |

## Database and dataset preservation

Read-only post-test counts:

| Database | Companies | Sync rows | Migrations |
| --- | ---: | ---: | ---: |
| `project_atlas_1000_api_test` (disposable) | 1,000 | 0 | 10 |
| `project_atlas_1000_verify` (live verification DB) | 1,001 | 1 | 8 |

The admin integration suite fingerprints the disposable database before and after each run, removes only its run-specific synthetic records, and asserts the fingerprints match. The synthetic Facilio regression case verifies preservation of existing Facilio CSV rows in a temporary research-root copy. No live company records or live CSV files were modified, and no migration was applied to the live verification database.

Git status currently lists numerous modified research CSVs and other files. Those changes were already present in the dirty worktree from earlier work; this review did not run research exporters or edit those dataset files. Since there is no clean baseline in this worktree, the repository-wide diff alone cannot independently prove when each pre-existing CSV modification originated. The synchronization integration tests copy the dataset to a temporary directory and clean it afterward.

The reviewed `.env.example` contains placeholder connection fields, not live credentials. Test credentials/secrets are generated ephemerally at runtime; no real credential value was introduced in the files reviewed.

## Remaining risks and recommended follow-up

1. **Recovery backlog cap:** one startup pass processes at most 100 jobs. Add scheduled or paginated background recovery before relying on startup recovery for large backlogs.
2. **Reader consistency:** a multi-file publish is not atomic; consumers needing a coherent snapshot must pause reads during recovery or adopt a generation/snapshot protocol.
3. **Filesystem topology:** deployment must use a shared research mount and identical resolved path on every API instance; advisory locks do not coordinate across databases or with standalone scripts.
4. **Crash durability:** fault injection covers process exceptions around rename boundaries, not sudden host/power loss or filesystem durability semantics.
5. **Migration rollout:** migrations 009 and 010 are present in the disposable DB only. Apply migrations through the controlled deployment process before deploying code that depends on their columns/triggers.

No Phase 02 Task 02 work was started. No commit, push, deployment, live migration, or live CSV synchronization occurred during this review.
