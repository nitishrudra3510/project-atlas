# Research methodology

## Objective and coverage design

Build a traceable, international business-research dataset across the 20 assignment sectors, prioritizing primary company sources and evidence-backed fields. The initial plan is five distinct candidates per sector (100 total) across India, the United States, the United Kingdom, continental Europe, the UAE, Singapore, Australia, and other relevant markets. This is a target, not a quota: inaccessible or insufficiently evidenced candidates are excluded rather than replaced with guesses.

The taxonomy distinguishes operating industry from business maturity. A startup is classified by its actual business; the startup-support sector is reserved for accelerators, venture studios, and related services. Companies may have a primary and evidenced secondary classification in the research export.

## Inclusion and exclusion

Include a business only when a source directly accessed for this research establishes an identifiable operating organization and a defensible activity. Exclude fictional or duplicate organizations, unsupported search-result-only identities, personal profiles, and listings without credible company identification.

## Source and fact rules

Prefer official company about, product, service, locations, contact, and legal pages. Use registries, regulatory filings, official announcements, and reputable institutional sources to corroborate facts such as legal entity, founding year, size, or ownership. Directories are discovery aids, not sufficient evidence for important facts. Do not bypass login or other access controls.

Each source record keeps an exact URL, title, source type, publisher, access date, and concise fact coverage/evidence note. A fetched homepage can support identity and broad description but does not support a founding year, employee count, office address, or product that is not actually stated there. Record inaccessible pages as limitations; do not claim to have visited them.

For location research, distinguish four outcomes: (1) a source explicitly supports one or more location records; (2) an accessible page discloses no specific location; (3) an official route is inaccessible, redirects away from the location content, or returns an unrendered/dynamic directory; and (4) research remains incomplete because no adequate location evidence was found. A source-level result that discloses no location is not proof that the company has no public offices. A failed route, office count, operating-market list, or general contact form does not support a specific location. Record the exact inspected URL, access date, and limitation; keep unsupported locations unknown.

### Research platforms and registry evidence

Each assignment platform was evaluated for access before use; the platform-level decisions and the per-company coverage are generated in the quality report.

- **LinkedIn** is not used: its robots.txt disallows all automated access (`User-agent: *` / `Disallow: /`) and its notice prohibits automated access without permission.
- **Crunchbase, Clutch, GoodFirms and Product Hunt** returned HTTP 403 bot challenges; access controls are not bypassed.
- **Google Maps** returns no listing data without JavaScript, and its terms do not permit scraping, so it is not used.
- **Startup India** returned only an application shell for the one Indian startup in scope.
- **Wellfound** and the **Y Combinator company directory** are used where a profile exists. Their locations and sizes are self-reported and sometimes stale or conflicting (for example a Wellfound location that contradicts an official principal place of business), so they are corroboration only and never the sole basis for a location row.
- The **GLEIF LEI register** is used as an additional credible source (registry type). Its headquarters field is self-reported by the legal entity and validated by its LEI issuer. A GLEIF headquarters is accepted only when the record is an exact legal-name match for the group parent (or the brand's primary operating entity) and the address is not a registered-agent address. Records that are lapsed and conflict with an official source, that give a registered-agent or offshore registered-office address, or that belong to a subsidiary are kept as documented sources with no headquarters row. Lapsed records that are otherwise consistent are accepted with `medium` quality.
- A registered office named in an official source is recorded as a location named "registered office", not as a headquarters, unless the source also calls it a headquarters. A "principal place of business" or "principal executive offices" statement in an official document is treated as a headquarters statement.
- A city named only as a region (for example "Silicon Valley" or "Puget Sound") is not used as a locality; the locality stays blank and the region name is kept in the location name.

When a newly found headquarters matches an existing location row, that row is reclassified in place (same ID) with a `corrected_in_run` marker and a `correction_note` that records the previous values. Duplicate rows are not added.

The current database migration enforces at most one headquarters row per company. If an official source explicitly identifies multiple headquarters, do not misclassify another headquarters as an operating office or silently discard its designation. Record the evidence and flag the representation conflict. Migration 003 later added `location_type`. In run `part4-run1` the officially documented additional headquarters were exported with `location_type = 'headquarters'` and `is_headquarters = false`: Amazon HQ2 (Arlington), and Stripe's San Francisco and Dublin headquarters. Stripe has no primary headquarters row, because it names two equal global headquarters. Earlier notes keep their original text, with a dated update appended.

### Company-profile research (Part 3)

Every company was revisited individually on 2026-12-17. The official homepage, the existing official source page, a contact page, and any history, facts or at-a-glance page linked from the official site were fetched, after a robots.txt check for every host. Values were taken from visible text, `application/ld+json` organization data or page markup, and every chosen value was then checked again against the saved page.

- **LinkedIn:** an official LinkedIn URL is recorded only when the company's own website links to it (footer link or structured-data `sameAs`). LinkedIn was not accessed. A LinkedIn link that appears only on a third-party profile is not treated as official.
- **Logos:** recorded only when the official site declares the image as its organization logo in structured data, or when the site header, footer or markup references a logo image on the company's own domain or asset CDN. Client logos, anniversary variants and photographs are excluded. Every logo URL was requested and returned an image (HTTP 200). Files are not downloaded or redistributed. Inline-SVG logos have no stable URL and are left empty.
- **Contacts:** the official contact page is recorded if it returned HTTP 200. Email addresses and phone numbers are recorded only when published by the company for a role or office (general enquiries, headquarters switchboard, press, investor relations or sales), and each carries a label saying which contact it is. Addresses of named individuals are never collected. Localized consumer-support pages are not used as a global contact page.
- **Founded year:** recorded only from an explicit official statement (for example "founded in", "established", "Date founded", "foundingDate", "traces its roots to", or a formation by merger), quoted in the evidence notes with any predecessor or merger context. A copyright range, a product-launch year or a "since YEAR" statement unrelated to the company's own start is not used. If no official statement exists, a Y Combinator or Wellfound value is recorded as a third-party value (`founded_year_basis`). Conflicts are recorded in `limitations`.
- **Employee range:**
  - The exact source wording is preserved in `employee_count_as_stated`, and the category in `employee_range` uses 1-10, 11-50, 51-200, 201-500, 501-1,000, 1,001-5,000, 5,001-10,000 or 10,001+.
  - An approximate or exact figure maps to the category that contains it.
  - A lower-bound figure ("N+", "over N") is not categorised if it lies within 20% of a category's upper limit, because it may belong to the next category.
  - Figures covering only part of the workforce (lawyers only, holding company only) or an ambiguous scope are not categorised.
  - Third-party team sizes (Y Combinator directory) are used only when no official figure exists, and are labelled in `employee_range_basis`. Uncorroborated Wellfound size bands are noted but not used.
- **Business type:** a controlled vocabulary (B2B, B2C, B2B2C, SaaS, Marketplace, Service-based, Product-based, Hybrid, Consulting, Manufacturer, Platform business, Retail, Public service) is classified from the official description. Existing values are preserved.
- **Products and services:** additional offerings are recorded under the names used in the official navigation or on official pages, typed as product or service. The original primary offering and its ID are unchanged.
- **Registry legal name:** `companies.legal_name` is filled only from an exact parent-entity GLEIF record already cited as a source. Subsidiary or ambiguous records (Stripe, Amazon, OpenAI, IKEA, Pentagram, Cushman & Wakefield) are not used. Registration numbers are not exported.
- **Blocked sites:** sites whose robots.txt disallows generic crawlers, or that serve robots.txt or pages behind a bot challenge, were not fetched. These are EPAM, ManpowerGroup, BCG, Tata Motors, Udemy and C.H. Robinson (robots), and Revolut, Schneider Electric, Etsy's main site and Zillow (HTTP 403). The reason is recorded for every field left empty.
- **Upgrade rule:** a company is upgraded from PARTIALLY_VERIFIED to VERIFIED only if all of these are evidenced by official sources and no conflict is recorded:
  - a headquarters row
  - the founded year
  - the employee category
  - the business type
  - the LinkedIn link
  - the logo
  - the contact page

  Each change is recorded in `verification_status_change_note`.

## Verification, duplicates, privacy

Use the assignment levels: VERIFIED requires official identity plus supporting evidence for important collected facts and no unresolved material conflict; PARTIALLY_VERIFIED means credible identity with material gaps; UNVERIFIED means evidence is insufficient; REJECTED is reserved for unsuitable or duplicate candidates. Source quality is tracked separately from company verification.

Normalize names by lowercasing and removing punctuation/spacing differences for comparison. Normalize website hosts by lowercasing and dropping `www.` and default ports. Review same-name/different-domain and same-domain/different-name cases manually. Preserve genuine subsidiaries as separate entities only when the evidence establishes distinct businesses; document uncertain relationships.

Collect only public business contacts published by the organization. Do not collect personal employee contact information.

## Data quality and limitations

Use empty values for unavailable facts. Employee ranges, founding years, logos, LinkedIn URLs, and physical locations are included only when supported by accessed evidence. A public company or recognizable brand alone is not adequate support for specific profile fields.

The current schema lacks multiple requested profile fields, a primary/secondary classification flag, and the `PARTIALLY_VERIFIED` state; the supplements and proposed minimal migration are documented in the data dictionary. Source records can be linked to companies through verification history, but cannot independently state field-level support except in notes.

## Expansion toward 1,000

Treat this work as a staged first milestone, not completion of the 1,000-company objective. Continue country-by-industry batches, deduplicate before entry, use official sources first, and publish counts from validated rows only. Add more only while source quality remains adequate.

## Research execution record

The final access log, source counts, coverage totals, accessible-source limitations, and per-field completeness are generated in the accompanying reports after validation. Figures must be derived from the exported records, not estimated.
