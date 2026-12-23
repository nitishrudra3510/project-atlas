# Phase 03 Section A closure — Facilio correction plan (for approval)

Date: 2026-12-21. Status: **proposal only. Nothing has been written to the database.**

Company: Facilio, `2f48bd69-e493-46e8-9fe3-7780b98875cf`, in `project_atlas_1000_verify`. Its record was re-read on 2026-12-21 and is unchanged since the [Section A report](PHASE_03_SECTION_A_DATABASE_QUALITY_REPORT.md#6-facilio-review-resolves-the-task-04-concerns-dq-1-and-dq-2).

## 1. Evidence used

All pages were retrieved on 2026-12-21. Facilio's robots.txt allows them, including for `Claude-User`. The client name sent was generic. Script-rendered content was read with headless Chrome.

| Ref | Source | Relevant content |
|---|---|---|
| E1 | `https://facilio.com/` (200) | Title "Agentic AI Platform for Facilities Management \| Facilio". Structured data: name "Facilio", logo `https://facilio.com/images/logo.webp`, sameAs `https://www.linkedin.com/company/facilio-inc/`. No e-mail address |
| E2 | `https://facilio.com/about/` (200; already a source, `f8f012c7-…`) | "When we started Facilio in 2017, our mission was…"; "250+ Team members"; links `linkedin.com/company/facilio-inc`. No e-mail address |
| E3 | `https://facilio.com/contact/` (200; already a source, `0d7257e2-…`) | Contact form; no e-mail address in the delivered or rendered page |
| E4 | `https://facilio.com/careers/` (200) | The careers page |
| E5 | `https://facilio.com/images/logo.webp` | HTTP 200, `image/webp` |
| E6 | GLEIF `lei-records?filter[fulltext]=Facilio` | 0 records |
| E7 | Wikidata search for "Facilio" | One hit, Q17229647 "Japan Facilio" (`https://www.j-facilio.com/`), a different company. No item has `facilio.com` as its official website |
| E8 | `https://facilio.com/privacy-policy/` | Only `dpo@facilio.com` (data-protection contact), not `sales@` |

**Rule applied.** The [verification methodology](research/reports/verification_methodology.md) treats identity and profile facts differently:

- **Identity** needs an independent source (Wikidata or GLEIF). Facilio's own site cannot establish its identity.
- **Profile facts** may come from the company's own disclosure (marked `official_disclosure`), as for the other 1,000 companies. Examples: founding year, size category, logo and the LinkedIn link on its own site.
- **Legal name** comes only from a registry.
- **LinkedIn** is never used as a source.

## 2. Proposed changes, field by field

| # | Field | Current value | Proposed value | Evidence | Reason | Clear / mark instead? |
|---|---|---|---|---|---|---|
| 1 | Identity status | `verified`, basis "See text below" | `unverified`, basis: "Official website facilio.com names the company (checked 2026-12-21). No independent source: no GLEIF record; no Wikidata item for facilio.com (Q17229647 is Japan Facilio, a different company). Identity cannot be verified under the project rule." | E1, E6, E7 | The identity rule needs an independent source; the basis was a placeholder | Not `rejected`: nothing indicates a false record |
| 2 | Research status | `verified` | `partially_verified`, note listing these corrections, source E2 | E2; the record's own note says the legal entity and staff figures need checking | Verified needs supported important facts and no open conflict | — |
| 3 | Founded year | 2017, basis "Official disclosure: … About page" | Unchanged | E2: "When we started Facilio in 2017" | Supported by the company's own statement, as for 344 other companies | Keep |
| 4 | Legal name | "Facilio" | Empty | E6: no registry record | Legal names come only from a registry; this repeats the public name | Clear |
| 5 | Company size | 201–500, basis "Third-party: LinkedIn company profile", stated "250+ employees" | 201–500, basis "Official disclosure: Facilio About page – https://facilio.com/about/", stated "250+ team members" | E2: "250+ Team members" | Same category, now from an accessible official source. 250+ is not near a category limit, so 201–500 applies under the size rule | Keep the value, replace the basis |
| 6 | Logo | `https://www.linkedin.com/company/facilio-inc/` (a web page), source `https://facilio.com/about/` | `https://facilio.com/images/logo.webp`, source `https://facilio.com/` | E1, E5 | The stored value is not an image | Replace |
| 7 | LinkedIn | `https://www.linkedin.com/company/facilio-inc` | Unchanged | E1, E2 link to it | Allowed: a link published on the company's own site (LinkedIn itself not opened) | Keep |
| 8 | Careers page | `https://facilio.com/about/` | `https://facilio.com/careers/` | E4 | The stored value is the About page | Replace |
| 9 | E-mail `sales@facilio.com` | Contact row; evidence row `a4804276-…` `verified` (admin, 2026-12-18 16:42) | Keep the contact. Set its evidence to `unverified`, with a note that keeps the earlier review: "Not found on facilio.com (home, about, contact, careers, privacy; rendered) on 2026-12-21. Previously marked verified by the administrator account on 2026-12-18 16:42:50 +05:30." | E1–E4, E8 | Cannot be confirmed today | Alternative: leave it verified. Deleting the contact is refused by design while evidence cites it |
| 10 | Classification | Primary Business Consulting / Technology Transformation Consulting; secondary SaaS / Developer Tools; secondary SaaS / Cloud Platform Products; none cites a source | Primary **Real Estate and Construction / Property Technology**; secondary **AI and Emerging Technology / AI Agents and Automation**; both citing E2 (`f8f012c7-…`) | E1 ("Agentic AI Platform for Facilities Management"), E2, the stored description ("cloud-based software for facility management and property operations"), offerings (Atom Suite of AI Agents, Connected Buildings, Connected CMMS) | No consulting on the site; it is software for property operations. "Property Technology: digital products focused on property … management, or real-estate operations" is the most specific fit. B2B SaaS applies only "when no more specific category applies" | Replaces all three rows |
| 11 | New sources | — | Add E1 (home page) and E4 (careers page) as official-website sources, accessed 2026-12-21, each with a statement of what it supports | E1, E4 | Needed to cite #6 and #8 | — |

**Not changed:**

- **Offerings and contact page:** supported.
- **Business types:** B2B, B2B2C, Product-based. Plausible, but they have no evidence row (see section 3).
- **Fields the schema cannot evidence:** detailed description, mission, activities, customers, specialisations, ownership, product website.
- **No headquarters is added:** none is stated on the pages read.

**Result after the changes:**

- **Identity:** the public label becomes "Identity Not Verified".
- **Documentation:** 9 of 12 fields, still "partially documented" (legal name, headquarters and phone missing).
- **Directory:** the company count stays 1,001, and the identity counts become 999 verified and 2 unverified.

## 3. A gap in the supported admin mechanisms

The admin API cannot attach field evidence to an existing profile value or business type. Evidence is created only when a location, offering or contact is added, or when a whole company is created. After the corrections, founded year, size, logo, LinkedIn and business types will therefore still lack field-evidence rows.

**Option A (recommended): stay within the API.**

- Record the support at claim level instead: the new and existing sources each get a `company_source_evidence` statement naming the facts they support (for example "Founded 2017; 250+ team members; LinkedIn link").
- The Section A audit will still list these five fields as "no field evidence".
- A small API addition to attach field evidence to profile fields would close this. It would be a separate code task.

**Option B: write the five evidence rows directly with SQL.** The rows would match what the importer writes (`official_disclosure`, `pending`, the correct source). This is not an existing admin mechanism, so it needs your explicit approval.

## 4. How the changes would be applied

**Who acts.** Every admin write records the acting administrator. Choose one:

1. **(Recommended)** Create a dedicated account in `project_atlas_1000_verify` with the existing `npm run admin:create` (display name "Section A data correction", e-mail `section-a-correction@example.invalid`, random password stored owner-only in `~/.project-atlas/`). Make the calls below through the API, and afterwards deactivate the account with one `UPDATE admin_users SET is_active = false WHERE email = 'section-a-correction@example.invalid'`. That statement is the only direct write, and it also needs approval. The history then shows clearly who made the corrections.
2. You sign in with your own account and enter the changes in the admin interface yourself, following this table. I then run the verification only.

**API calls, in order.** All are under `/api/admin/companies/2f48bd69-e493-46e8-9fe3-7780b98875cf`:

| Step | Call | Body (abridged) |
|---|---|---|
| 1 | `POST /sources` | E1: name "Facilio home page", `company_website`, url `https://facilio.com/`, platform "Official company website", accessed 2026-12-21, supports "Company name; logo https://facilio.com/images/logo.webp; LinkedIn link", quality `high` |
| 2 | `POST /sources` | E4: "Facilio careers page", url `https://facilio.com/careers/`, supports "Careers page", quality `high` |
| 3 | `PATCH /profile` | `official_logo_url`, `official_logo_source_url`: `https://facilio.com/`, `careers_page_url`, `employee_range_basis`, `employee_count_as_stated` (rows 5, 6, 8) |
| 4 | `PATCH` (company) | `legal_name: null` |
| 5 | `PUT /classifications` | Two rows (row 10), each with `evidence_source_id` E2 |
| 6 | `PATCH /field-evidence/a4804276-…` | `verification_status: unverified`, note (row 9) |
| 7 | `PUT /identity` | `status: unverified`, basis (row 1), `source_id` E2 |
| 8 | `POST /verifications` | `partially_verified`, `source_id` E2, note listing every change in this plan and its evidence |

**What gets written:**

- **Audit trail:** steps 7 and 8 add two rows to `company_verifications`, so the history records the conclusion and the list of changes. The existing history rows and evidence rows are kept.
- **Lost on update:** steps 3 and 4 change only `updated_at`, and step 6 replaces the reviewer and review date. That is why the step 6 note records the earlier review.
- **CSV files:** each step triggers the existing CSV synchronisation, which rewrites Facilio's rows in `research/companies/*.csv`, `research/sources/*.csv` and `research/verification/verification_history.csv`. Other rows are kept.

## 5. Backup, verification and rollback

**Before:**

1. **Database:** custom-format `pg_dump` of `project_atlas_1000_verify` to `~/.project-atlas/` (owner-only). Restore it into a temporary database and compare every table fingerprint; stop if anything differs.
2. **CSV files:** archive copy of `research/companies`, `research/sources` and `research/verification`, with a checksum.
3. **Facilio record:** save the full record (all related rows) as JSON, and take per-table fingerprints.

**After:**

1. Every changed field equals its approved value. Every existing evidence row and history row is still present.
2. **The other 1,000 companies are unchanged:** per-table fingerprints of all rows not belonging to Facilio are identical. The only other change is the new admin account.
3. Rerun `research/scripts/audit_section_a.py` and `db:import --verify-only`. The CSVs must equal the database. The known field-evidence rule failure is expected until the code fix below.
4. **CSV files:** only Facilio's rows differ from the archive.
5. **Website:** Facilio's page shows "Identity Not Verified" and the new classification.

**Rollback:**

- **Preferred:** reverse through the same API with the saved values: identity and research status (a new history entry), profile fields, legal name, classifications, evidence status.
- **If that is not possible:** restore the dump into a new database, copy Facilio's rows back from it, and restore the CSV archive. Restoring the whole database over the live one is used only if the fingerprints show no other change since the backup.

## 6. Importer verification failure (no code changed)

**Cause.** `db:import --verify-only` runs the integrity rule "field evidence never inherits company status (none verified)" as `SELECT id FROM company_field_evidence WHERE verification_status <> 'pending'`. Its purpose is to stop imported evidence from carrying a reviewed status. It cannot tell such rows from evidence an administrator reviewed through `PATCH …/field-evidence/:id`. That endpoint records the reviewer (`reviewed_by`) and, for `verified`, the time (`verified_at`). Facilio's five reviewed rows therefore fail the rule, and every live database where an admin reviews evidence will fail it too.

**Facts that make a narrow fix safe:**

- The importer never writes `reviewed_by` or `verified_at`; neither column is in its mapping. Imported rows always have `reviewed_by IS NULL`.
- The database already requires `verified_at` for `verified` rows (`company_field_evidence_verified_at_check`).
- `reviewed_by` is set to NULL only if the reviewing admin account is deleted. The proposed rule then fails, which is the safe direction.
- Current data: 8,886 rows `pending`, no reviewer; 5 rows `verified` with a reviewer and date.

**Proposed change.** One rule in `backend/src/db/import-research.ts`:

```ts
{ name: "field evidence leaves 'pending' only through a recorded administrator review",
  sql: "SELECT id FROM company_field_evidence WHERE verification_status <> 'pending' AND reviewed_by IS NULL" },
```

**Tests:** an integration test on the disposable write database that:

- reviews one evidence row through the API and expects `--verify-only` to pass that rule;
- sets a row to `verified` without a reviewer and expects it to fail;
- rejects a CSV row with a non-pending status, as now.

Imported rows remain unable to carry a reviewed status, so the rule is not weakened. Not implemented: awaiting your approval with the rest of this plan.

## 7. Decisions needed

1. Approve the field changes in section 2, all or a subset (for example without #9).
2. Who acts: the dedicated account plus its deactivation (option 1), or you in the admin interface (option 2).
3. Field evidence for profile fields: option A (API only) or option B (direct SQL rows).
4. Approve the importer rule change and its tests (section 6), separately from the data changes.
