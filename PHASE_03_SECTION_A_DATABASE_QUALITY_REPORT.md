# Phase 03 Section A — Database Quality Report (A2, A3, A4)

Date: 2026-12-21. Database: `project_atlas_1000_verify` (PostgreSQL 17.12, migrations 001–012), read in `REPEATABLE READ READ ONLY` transactions only.

## 1. Result in brief

| Requirement | Result | Complete? |
|---|---|---|
| A2 Verify all 1,001 records | 1,001 of 1,001 checked. 999 have a verified identity and every stored value backed by evidence. 1 (Instrument) is correctly "Identity Not Verified". 1 (Facilio) is labelled verified on evidence that does not meet the identity rule and has unsupported or wrong values | Checks complete; **the Facilio record still needs correcting** (a database write, outside this task) |
| A3 Duplicates and incomplete records | No duplicate companies. 30 related pairs, each decided "keep both" with a reason. Completeness measured for every record. URL audit reconciled: 40 + 2 rows fully explained | Complete |
| A4 Classifications | All 1,001 use valid industries and subcategories: one primary each, subcategory always inside its industry, evidence source present. All 1,000 research records match their research decision. One misclassification found (Facilio), with a recommended correction | Complete; correction recommended, not applied |

**Section A is therefore not fully closed.** Every check has an evidence-backed result. However, the database still presents Facilio as a "Verified Company" with unsupported values until an administrator applies the corrections in section 7. No data was changed by this work, as instructed.

## 2. Method and coverage

| Source | Use |
|---|---|
| Phase 03 Task 01 inventory and Task 04 register | Baseline; not repeated |
| `research/scripts/audit_section_a.py` (new, read-only) | Checks every company in one database snapshot. Writes a status per company and every finding. Reuses the existing name and domain helpers of the research scripts |
| `npm run db:import -- --verify-only` (existing, read-only) | All 13 tables compared with the CSV exports, plus the integrity rules |
| `research/scripts/detect_duplicates.py` (existing) | Research-level duplicate checks with Wikidata parent and alias data |
| Live checks on 2026-12-21 | Every company homepage requested once. Facilio's own pages, Wikidata and GLEIF read for Facilio |
| Research records | `research-candidates.json`, review files and decision ledgers in `research/expansion/` |

**Coverage:** 1,001 of 1,001 companies (1,000 imported research records plus Facilio). Every company row, profile, classification, business type, location, offering, contact, source link and field-evidence row was read.

**Network rules:**

- **Agent name:** a generic name (`company-research-check/1.0`), with no personal or project data sent.
- **robots.txt:** checked for that agent and for `Claude-User`. Disallowed pages were not requested.
- **Blocks:** blocked responses were recorded, never bypassed.

**Per-company output:** `research/reports/section_a_company_status.csv`, one row per company: identity, independent sources, research status, documentation level, missing fields, homepage check, issues and quality status.

## 3. A2 — Verification of all 1,001 records

### 3.1 What was checked for every company

| Check | Rule | Result |
|---|---|---|
| Required fields | Public name, valid `http(s)` website, description, profile row, exactly one primary classification | 1,001 pass |
| Website ownership | At least one accessed official-website (or company filing) source | 1,001 pass. Amazon's official sources are on `aboutamazon.com` and `amazon.jobs`; it also has Wikidata Q3884 and two GLEIF records. Accepted after review |
| Identity rule | Identity "verified" needs an official source and an independent source (Wikidata or GLEIF), and a real basis text | 999 pass; Facilio fails (section 6); Instrument is correctly "unverified" |
| Stored values backed by evidence | Every legal name, founded year, size, logo, LinkedIn, contact page, e-mail, phone, business type, location and offering has a field-evidence row from a source of the same company, with the same value | Pass for 1,000 companies; Facilio fails for 9 kinds of value |
| Valid values | URLs `http(s)`; logo not a web page; LinkedIn URLs of the company/school/showcase form; e-mail and phone formats; founded year 1500–2026; size basis stated | Pass except Facilio's logo, which is a LinkedIn page |
| Size from LinkedIn | The research never used LinkedIn | Only Facilio's size is based on LinkedIn |
| Database equals the exports | `db:import --verify-only` | 35 of 36 checks pass; all 13 tables equal their CSVs. The one failure is explained in 3.3 |

Four logo addresses (DP World, Google DeepMind, Nutanix, Moody's) did not look like image files. They were requested and all four return images (`image/svg+xml` or `image/png`), so they are valid.

### 3.2 Verification status of every company

| Quality status | Companies |
|---|---:|
| Verified identity; all stored values supported | 999 |
| Identity not verified (Instrument: no independent source; already labelled so) | 1 |
| Identity evidence insufficient (Facilio) | 1 |
| **Total** | **1,001** |

| Stored status | Values |
|---|---|
| Identity | 1,000 verified (including Facilio), 1 unverified |
| Original research status | 967 partially verified, 34 verified (33 original + Facilio) |
| Field evidence | 8,886 imported rows `pending` (sourced, not individually reviewed); 5 Facilio rows `verified` by an administrator on 2026-12-18 |

### 3.3 Verified, unverified and unsupported information

- **Verified (reviewed by a person):** 5 field-evidence rows, all Facilio's.
- **Supported (sourced, awaiting review):** every other stored value of the 1,000 research companies has a field-evidence row citing an accessed source of the same company. The importer's check confirms that no evidence row cites another company's source.
- **Unsupported or wrong:** only Facilio's values (section 6).
- **Importer check failure.** `db:import --verify-only` fails one rule: "field evidence never verified". The rule expects freshly imported data, and it is tripped by Facilio's five administrator-reviewed rows. This is a limitation of the verification tool, not a data error. Running `--verify-only` against any database where administrators have reviewed evidence will fail the same way.

### 3.4 Homepages today (2026-12-21)

| Outcome | Companies |
|---|---:|
| Reachable (HTTP 200) | 658: 626 at once, 32 after a second request with curl (Python's client had failed on them); Philips redirects to its regional site `philips.co.in` |
| Not requested: robots.txt disallows the generic agent or `Claude-User` | 333 |
| Blocked: 403 (6), bot challenge (Persistent Systems → `perfdrive.com`), redirect loop (Simon Property Group) | 8 |
| Not confirmed: no usable answer to scripts (NTT DATA 404, Cardinal Health no response) | 2 |
| **Total** | **1,001** |

For the 343 companies not confirmed today, identity rests on the official pages read during the research (2026-12-17/18) and on Wikidata or GLEIF. Blocked responses are not evidence that a website is gone, so no record was marked invalid because of them.

## 4. A3 — Duplicates and incomplete records

### 4.1 Duplicates

| Check | Scope | Result |
|---|---|---|
| Exact duplicates: same normalised name, website host, registrable domain, legal name, registration number, LinkedIn page, Wikidata item, LEI | 1,001 (database) | **0** |
| Name without legal form, alternative name equal to another name, names ≥ 90% similar | 1,001 (database) | 1 pair: Preply / Reply (similar spelling only) |
| Research checks: 12 keys including Wikidata parent company and aliases | 1,000 research records | 29 pairs |
| Facilio against every other company (name, website, LinkedIn) | 1,001 | No match |

**All 30 related pairs are decided "keep both"**, with reasons, in `research/expansion/duplicate_decisions.txt`; the latest result is in `research/expansion/duplicate_findings.csv`. They are:

- **Subsidiaries with their own brand, website and business:** for example Accenture / Avanade, Flipkart / Myntra, Intel / Mobileye, Siemens / Siemens Healthineers.
- **Separately listed group companies:** for example Adani Group / Adani Green Energy.
- **Investors and their holdings:** Temasek / Singapore Airlines, Olam, ST Engineering.
- **Similar names only:** Preply / Reply, and Freshfields / Slaughter and May (both nicknamed "Magic Circle").

Company identifiers are in `duplicate_findings.csv`. Reply is `0ffaca19-4b6f-5ceb-85a7-1f4043b11918` and Preply `69271d70-77e6-547c-82b9-224ea746dd40`.

No pair describes the same company, so nothing needs merging.

### 4.2 Completeness

**Required fields:** all 1,001 records have them. Two records (DHL Group and Google DeepMind) lack the optional business type.

**Profile documentation** (twelve fields, derived by the database view):

| Level | Companies |
|---|---:|
| Fully documented (12/12) | 1 (ServiceNow) |
| Partially documented (6–11) | 944 |
| Limited information (≤ 5) | 56 |

**Missing fields across 1,001 companies:**

| Field | Missing | Field | Missing |
|---|---:|---|---:|
| Business phone | 902 | Contact page | 235 |
| Business e-mail | 832 | Founded year | 110 |
| Company size | 755 | Headquarters | 91 |
| Legal name (registry) | 607 | Business type | 2 |
| Logo | 417 | Description | 0 |
| LinkedIn page | 262 | Products or services | 0 |

The reasons are documented in `research/reports/missing_information.md`. A missing value means that no accessed source settled it; nothing was estimated.

### 4.3 URL audit reconciliation (from Task 01)

| Item | Result |
|---|---|
| Audit rows | 3,618: 3,616 with a research slug, 2 without |
| Matched to a company's source in PostgreSQL | 3,576 |
| **40 unmatched rows** | All 40 are location-research attempts recorded in `research-candidates.json`, across 36 companies that all exist in PostgreSQL. They returned 404 (35), 403, a timeout, or pages without usable data (Startup India application shell; KPMG and C.H. Robinson redirects to a homepage or a not-found page). They were never evidence, so they correctly have no source row |
| **2 unresolved slugs** | Both are `facilio` rows (`https://facilio.com/about/`, `https://facilio.com/contact/`). Facilio was added through the admin interface and is not in the candidate file. Both URLs equal Facilio's two source rows in PostgreSQL |

No company is missing and nothing is corrupt.

## 5. A4 — Industry and subcategory validation

| Check | Result |
|---|---|
| Taxonomy in PostgreSQL equals the research taxonomy | 20 industries and 178 subcategories; `db:import --verify-only` reports no differences |
| Every company has exactly one primary classification | 1,001 of 1,001 |
| Every subcategory belongs to its recorded industry | 1,003 of 1,003 rows (enforced by a foreign key and confirmed) |
| Every classification cites an accessed source of the same company | 1,000 companies yes; Facilio's 3 rows have no evidence source |
| Primary classification equals the research decision | 1,000 of 1,000 research records |
| Secondary classifications | 2, both Facilio's |
| Industry spread (primary) | 50 per industry, except Startups 49, Business Consulting 51 (includes Facilio) and Other Business Sectors 51 |
| Subcategories without companies | 13 of 178 (listed in `research/reports/dataset_statistics.md`); a coverage gap, not an error |
| Rare business-type and industry combinations read by hand | 7: EcoVadis (SaaS, business consulting), Procore, Buildium, RealPage (SaaS, real estate and construction), Guesty, SevenRooms, Navan (SaaS, hospitality and tourism). All are consistent with their descriptions; no change recommended |

**How the research decisions were made:**

- **The 900 added companies:** each one's subcategory came from the subcategory it was researched under, and was confirmed line by line in `research/expansion/reviewed_*.txt`. Six lines override it with a different subcategory.
- **The original 100:** their classifications were read against independent descriptions in the 2026-12-18 audit (`research/reports/existing_company_audit.md`).

**One invalid classification: Facilio.** Its primary classification is Business Consulting → Technology Transformation Consulting ("business-led technology transformation advisory"). Facilio's own pages, read on 2026-12-21, describe software products and never mention consulting. The stored offerings are three products (Atom suite of AI agents, Connected Buildings, Connected CMMS), and its business types are B2B and Product-based. Its secondary "Developer Tools" is also unsupported. Recommended correction in section 7.

## 6. Facilio review (resolves the Task 04 concerns DQ-1 and DQ-2)

Company `2f48bd69-e493-46e8-9fe3-7780b98875cf`, added through the admin interface on 2026-12-18. Sources read on 2026-12-21:

- `https://facilio.com/` (HTTP 200)
- `https://facilio.com/about/` (200)
- `https://facilio.com/contact/` (200)
- `https://facilio.com/careers/` (200)
- Wikidata search API
- GLEIF `lei-records` full-text search

Facilio's robots.txt allows these requests.

**Identity**

| Question | Evidence | Conclusion |
|---|---|---|
| Official website names the company? | Home page title "Agentic AI Platform for Facilities Management \| Facilio"; structured data names "Facilio" | Yes |
| Independent source? | GLEIF: 0 records. Wikidata: no item has `facilio.com` as its website. The only search hit, Q17229647, is "Japan Facilio" (`j-facilio.com`), a different company | **None** |
| Stored basis | `identity_basis` is the placeholder "See text below". The review note cites the official website and the LinkedIn profile. The research never opened LinkedIn | Does not meet the rule |

**Conclusion:** Facilio appears to be a genuine company. Under the project's rule, however, its identity is **not independently established**. The correct status is "Identity Not Verified" (not "Rejected") until a Wikidata item, GLEIF record or other accepted registry source is found.

**Profile values**

| Field | Stored value | Evidence found 2026-12-21 | Conclusion |
|---|---|---|---|
| Founded year | 2017 | About page: "When we started Facilio in 2017" | Supported; field evidence missing |
| Company size | 201–500 ("250+ employees", basis LinkedIn) | No figure on Facilio's pages; LinkedIn not used | Unsupported |
| Logo | `https://www.linkedin.com/company/facilio-inc/` | A LinkedIn page, not an image. The home page's structured data gives `https://facilio.com/images/logo.webp` (returns `image/webp`) | Wrong value |
| LinkedIn | `https://www.linkedin.com/company/facilio-inc` | Linked from Facilio's home, About and Careers pages | Supported; field evidence missing |
| Careers page | `https://facilio.com/about/` | The careers page is `https://facilio.com/careers/` (200) | Wrong value |
| Legal name | "Facilio" | No registry record | Unsupported (the rule allows registry names only) |
| E-mail | `sales@facilio.com` (evidence verified by an admin 2026-12-18) | Not present in the pages' HTML today; it may be rendered by script | Not confirmed today |
| Contact page, offerings (3) | — | Pages exist; the three product names appear on the site | Supported |
| Business types (B2B, B2B2C, Product-based) | — | No field evidence | Unsupported |
| Detailed description, mission, activities, customers, specialisations, ownership, product website | — | The schema has no field-evidence type for these | Unsupported by design |
| Headquarters, phone | missing | — | Incomplete |
| Research status | `verified` | The record's own note says the legal entity and employee figures need verification | Should be `partially_verified` |

## 7. Outstanding issues and recommended corrections

None of these was applied: database writes were out of scope. Each can be made through the existing admin API by an administrator, citing Facilio's accessed sources.

| # | Correction | How | Evidence |
|---|---|---|---|
| 1 | Facilio identity → `unverified`, basis: "Official website names the company; no Wikidata item or GLEIF record found (checked 2026-12-21)" | `PUT /api/admin/companies/:id/identity` | Section 6 |
| 2 | Facilio research status → `partially_verified` | `POST …/verifications` with the About-page source | Section 6 |
| 3 | Facilio logo → `https://facilio.com/images/logo.webp`, logo source the home page; add evidence | `PATCH …/profile`, source for the home page | Home page structured data |
| 4 | Facilio careers page → `https://facilio.com/careers/` | `PATCH …/profile` | Careers page, HTTP 200 |
| 5 | Facilio company size, its basis and stated figure → empty | `PATCH …/profile` | No accessible source |
| 6 | Facilio legal name → empty | `PATCH …/companies/:id` | No registry record |
| 7 | Facilio founded year and LinkedIn: add field evidence from the About and home pages | Add the home page as a source; record evidence | Section 6 |
| 8 | Facilio classification → primary Real Estate and Construction / Property Technology ("digital products for real-estate operations"); optional secondary AI and Emerging Technology / AI Agents and Automation (Atom suite of AI agents). Remove Technology Transformation Consulting, Developer Tools and Cloud Platform Products. Cite the About page | `PUT …/classifications` | Section 5 |
| 9 | Facilio e-mail: re-check on the contact page in a browser; remove if not published | Manual check | Section 6 |
| 10 | Importer `--verify-only`: allow administrator-reviewed field evidence on live databases | Code change in a later task | Section 3.3 |
| 11 | Instrument: search again for an independent source (no change while none exists) | Research | `research/reports/existing_company_audit.md` |
| 12 | 343 homepages not confirmed today | No action needed. Identity rests on the 2026-12-17/18 pages and Wikidata/GLEIF; recheck from a browser if required | Section 3.4 |

**Effect on the issues register.**

- **DQ-1 (Facilio identity):** the decision now has its evidence. It stays open until correction 1 is applied.
- **DQ-2 (Facilio values):** confirmed and itemised. It stays open until corrections 3–9 are applied.
- **New item (correction 10):** the importer's verification limitation is a new finding for the register.
- `docs/KNOWN_LIMITATIONS_AND_ISSUES.md` was not changed, because no issue was resolved by this work.

## 8. Files and confirmation

| File | Change |
|---|---|
| `PHASE_03_SECTION_A_DATABASE_QUALITY_REPORT.md` | This report |
| `research/reports/section_a_company_status.csv` | New: status of all 1,001 companies |
| `research/scripts/audit_section_a.py` | New: the read-only audit used here; rerun with `python3 research/scripts/audit_section_a.py --database <name> --out <dir> [--check-websites]` |
| `research/expansion/duplicate_findings.csv` | Regenerated by the existing duplicate script; same 29 pairs, 0 unresolved |

**Confirmation:**

- Every database statement was a `SELECT` inside a read-only transaction. No INSERT, UPDATE, DELETE, migration or schema change. The company row fingerprint is unchanged (1,001 rows).
- No application code changed.
- Nothing was committed, pushed or deployed.
