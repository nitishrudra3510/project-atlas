# Research workspace

This area is reserved for documented research methodology and source/classification notes. Record source URLs, access dates, and licensing or attribution requirements when adding research.

- [`sources/`](sources/README.md) — source evaluation conventions
- [`industry-classification/`](industry-classification/README.md) — industry taxonomy conventions
- [`companies/`](companies/README.md) — company research record conventions
- [`industries/`](industries/industry_classification.md) — 20-industry taxonomy and classification guide
- [`reports/company_research_quality_report.md`](reports/company_research_quality_report.md) — generated coverage, completeness, access, and import-readiness results
- [`data-dictionary/company_data_dictionary.md`](data-dictionary/company_data_dictionary.md) — schema mapping and known data gaps

- [`expansion/`](expansion/README.md) — leads, reviews, rejections and evidence of the expansion to 1,000 companies

## Reports

| Report | Content |
| --- | --- |
| [Dataset statistics](reports/dataset_statistics.md) | Industries, countries, source coverage, field completeness |
| [Missing information](reports/missing_information.md) | Gaps, their causes, and companies with limited information |
| [Data quality](reports/company_research_quality_report.md) | Result of the dataset validation |
| [Audit of the original 100](reports/existing_company_audit.md) | Classification and changes per company |
| [Duplicate detection](reports/duplicate_detection_report.md) | Compared keys and decided pairs |
| [Rejected records](reports/rejected_records_report.md) | Leads and matches that were refused |
| [PostgreSQL import](reports/postgresql_import_report.md) | Row counts and checks |
| [Verification methodology](reports/verification_methodology.md) | Identity, documentation, and rules for each fact |
| [Research methodology](reports/research_methodology.md) | General research rules |

The exports are loaded with `npm run db:import`. The company export builder replaces rows owned by its candidate IDs and retains rows for other company/source IDs, so website-entered records remain in the shared research CSVs. The research validator likewise preserves URL-audit rows for non-candidate company slugs. Do not add unverified or fabricated company facts.
