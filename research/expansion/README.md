# Expansion from 100 to 1,000 companies

Working files of the expansion on 2026-12-18. The rules are in the [verification methodology](../reports/verification_methodology.md).

| File | Content |
| --- | --- |
| `leads_*.txt` | Names and domains to check, by subcategory. **A lead is not evidence.** |
| `reviewed_*.txt` | Companies read and accepted for selection: offering, business type and description |
| `rejected_in_review.txt` | Leads rejected after reading the evidence, with the reason |
| `identity_overrides.txt` | Matched records or facts that were refused, with the reason |
| `leads_not_accepted.csv` | Every lead that was not added, and why |
| `collected_evidence.jsonl` | What was retrieved for each of the 1,000 companies |
| `existing_company_corrections.csv` | Every change to the original 100, with the previous value |
| `duplicate_decisions.txt`, `duplicate_findings.csv` | Decisions on pairs that share something, and the result of the last check |

## Repeat the work

Run from the repository root. `DIR` is a cache folder outside the repository.

```sh
python3 research/scripts/collect_company_evidence.py <stage> --work DIR    # official, wikidata, settlements, gleif
python3 research/scripts/build_expansion_candidates.py shortlist <industry> --work DIR
python3 research/scripts/build_expansion_candidates.py apply --work DIR
python3 research/scripts/build_company_exports.py
python3 research/scripts/write_expansion_evidence.py --work DIR
python3 research/scripts/validate_company_research.py
python3 research/scripts/detect_duplicates.py
python3 research/scripts/write_dataset_reports.py
```

Websites and Wikidata change, so a new collection can give different results. The collector follows robots.txt and records blocked pages as blocked.
