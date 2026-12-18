# Source evaluation

Prefer primary sources such as official registries, regulatory filings, and company websites. Record publication and access dates where available, and preserve the source URL and publisher in `research_sources`.

The company evidence sidecar (`company_source_evidence.csv`, imported into the `company_source_evidence` table) associates source IDs with company IDs. `company_field_evidence.csv` records which source supports which field value, location, offering or contact. The generated `source_url_http_audit.csv` records an automated URL response check; 403, 404, or network errors must be reviewed rather than interpreted as proof that a source is invalid or valid.
