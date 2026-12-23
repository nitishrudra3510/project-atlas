# Verification methodology

Project Atlas answers two separate questions about a company:

1. **Identity:** is this a genuine company, and is it the one the record describes?
2. **Profile documentation:** how many of its profile facts have been found and sourced?

A genuine company with little public information is *verified* and *limited*. It is not "partially verified". The website shows the two answers as two labels.

## Identity

| Status | Website label | Meaning |
| --- | --- | --- |
| `verified` | Verified Company | Both conditions below hold |
| `unverified` | Identity Not Verified | At least one condition does not hold; nothing is claimed about the company being false |
| `rejected` | Identity Rejected | A reviewer concluded the record is false or describes another entity. No imported record has this status |

**Two conditions, both required:**

1. The official website was retrieved and names the company.
2. A source the company does not control ties the website or the legal entity to that name. This is either
   - a Wikidata item with the same official website and a matching name, or
   - an active GLEIF record with a matching legal name.

A company website alone is never enough, because anyone can publish one.

Every match was also read individually during the research, not accepted on name comparison alone. Matches that described a branch, product, former owner or another business with the same name were refused; they are listed with reasons in `research/expansion/identity_overrides.txt`.

**What it does not prove.** Identity verification does not confirm each profile fact, the company's solvency, or its registration status. Wikidata is edited by volunteers, so it counts as corroboration of the official website, not as proof by itself.

**Sites that block scripts.** Eleven of the original 100 sites could not be read by the script on 2026-12-18. Their identity rests on the pages inspected on 2026-12-17 and an independent source. No block was bypassed.

## Profile documentation

Twelve fields count: legal name, description, products or services, business type, headquarters, founded year, company size, logo, LinkedIn page, contact page, business e-mail and business phone.

| Level | Website label | Fields missing |
| --- | --- | ---: |
| `fully_documented` | Profile Fully Documented | 0 |
| `partially_documented` | Profile Partially Documented | 1–6 |
| `limited_information` | Limited Public Information | 7 or more |

The database view `company_profile_documentation` works this out from stored data, so the label cannot disagree with the profile. "Documented" means that a value with a source is stored. It does not mean that someone has reviewed the field: each field-evidence row has its own status, and all imported rows are `pending`.

## How facts are accepted

| Fact | Rule |
| --- | --- |
| Description, offering | Written from the retrieved homepage or the Wikidata description; marketing claims left out |
| Legal name | Active GLEIF record that clearly belongs to the company itself |
| Headquarters | Original 100: official pages and registry. Added companies: Wikidata or GLEIF. Registered-agent addresses are refused |
| Founded year | The company's own statement first, otherwise Wikidata. "Since YYYY" counts only when Wikidata agrees. Where sources disagree, the field stays blank or the conflict is recorded |
| Company size | A figure on the official site, or a dated Wikidata figure from 2018 or later. Left blank when the wording does not settle one category |
| Logo | Image address published by the official site or its structured data, checked to return an image |
| LinkedIn | Only the link on the company's own website; LinkedIn itself was not opened |
| E-mail, phone | General business contacts published by the company; no personal contacts |

Each value names its source, the basis (official, registry or third party) and the access date.

## Original research status

`companies.verification_status` keeps the status from the first research stage (33 `verified`, 67 `partially_verified`) for audit purposes. It mixed identity with completeness, so the website no longer uses it as the main label. Added companies have `partially_verified`, because their profile facts have not been reviewed one by one.

## Reviewing a company

An administrator records an identity conclusion under *Verification* on the company's edit page. `verified` needs an accessed source of that company. Each conclusion is added to the verification history, and the original research status is left unchanged.
