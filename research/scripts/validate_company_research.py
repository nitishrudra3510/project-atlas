import concurrent.futures
import csv
import json
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RESEARCH = ROOT / "research"
COMPANIES = RESEARCH / "companies"
SOURCES = RESEARCH / "sources"
INPUT = COMPANIES / "research-candidates.json"

DATABASE_EXPORTS = {
    "companies.csv": [
        "id",
        "legal_name",
        "display_name",
        "registration_number",
        "registration_country_code",
        "website",
        "description",
        "verification_status",
        "identity_status",
        "identity_basis",
        "identity_checked_at",
    ],
    "company_locations.csv": [
        "id",
        "company_id",
        "location_name",
        "address_line_1",
        "address_line_2",
        "locality",
        "region",
        "postal_code",
        "country_code",
        "is_headquarters",
        "location_type",
    ],
    "company_offerings.csv": ["id", "company_id", "name", "description", "offering_type"],
    "company_business_types.csv": ["company_id", "business_type"],
    "company_contacts.csv": ["id", "company_id", "location_id", "contact_type", "value", "label"],
    "company_subcategories.csv": ["company_id", "industry_id", "subcategory_id"],
}
SOURCE_EXPORTS = {
    "research_sources.csv": [
        "id",
        "name",
        "source_type",
        "url",
        "publisher",
        "published_at",
        "accessed_at",
        "notes",
    ],
    "verification_history.csv": [
        "id",
        "company_id",
        "source_id",
        "reviewed_by",
        "status",
        "notes",
        "verified_at",
    ],
    "company_field_evidence.csv": [
        "id",
        "company_id",
        "field_name",
        "field_value",
        "source_id",
        "location_id",
        "product_service_id",
        "contact_id",
        "basis",
        "evidence_notes",
        "verification_status",
        "accessed_at",
    ],
}
# Location rows added after Part 2 (additional headquarters enabled by migration 003).
LATER_LOCATION_RUNS = {"part4-run1"}
LOCATION_TYPES = {"headquarters", "regional_headquarters", "operating_office", "registered_office", "other"}
FIELD_EVIDENCE_FIELDS = {
    "display_name", "legal_name", "website", "description", "classification", "product_service", "location",
    "founded_year", "employee_range", "business_type", "official_linkedin_url", "official_logo_url",
    "public_contact_url", "public_email", "public_phone",
}
CURRENT_RUN = "part2-run2"
# Same patterns as the company_contacts CHECK constraints (migration 004).
EMAIL_PATTERN = re.compile(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", re.IGNORECASE)
PHONE_PATTERN = re.compile(r"[0-9+()./ -]{7,30}")
SOURCE_TYPES = {"registry", "company_website", "filing", "news", "other"}
OFFICIAL_PLATFORM = "Official company website"
# Platforms named in the assignment whose access was evaluated for the whole dataset.
# These were not fetched per company, so the HTTP audit never re-requests them.
PLATFORM_ACCESS_DECISIONS = [
    ("Wikidata", "Used for identity checks", "Public CC0 data read through the official query service and API in Execution 7. A volunteer-edited source: it confirms that a website and a name belong together, and its figures are labelled third-party."),
    ("GLEIF LEI register", "Used where a record exists", "Public CC0 register data read through the official API. A registry source for legal names and registered headquarters addresses."),
    ("LinkedIn", "Not used", "robots.txt for www.linkedin.com sets `User-agent: *` / `Disallow: /` and states that automated access without LinkedIn's express permission is prohibited. One public company page (HubSpot) was requested once on 2026-12-17 before robots.txt was checked; nothing from it was recorded or used."),
    ("Crunchbase", "Blocked", "Organization pages returned HTTP 403 with a Cloudflare challenge on 2026-12-17. Access controls were not bypassed."),
    ("Clutch", "Blocked", "Profile pages and robots.txt returned HTTP 403 with a Cloudflare challenge on 2026-12-17. Access controls were not bypassed."),
    ("GoodFirms", "Blocked", "Company profile pages returned HTTP 403 on 2026-12-17. Access controls were not bypassed."),
    ("Product Hunt", "Blocked", "Product pages returned HTTP 403 on 2026-12-17. Access controls were not bypassed."),
    ("Google Maps", "Not used", "Search pages return a JavaScript application with no listing data in the HTTP response, and Google's terms do not permit scraping Maps content. No Maps information was used."),
    ("Startup India", "Accessed; no usable data", "Startup profile and search pages return an application shell; company data loads client-side and was not available in the response. Only one company in the dataset (Razorpay) is an Indian startup."),
    ("Wellfound", "Used where a profile exists", "Company profiles (/company/*) are allowed by robots.txt. Locations and sizes are self-reported, sometimes stale or conflicting, and are used only as corroboration, never as the sole basis for a location row."),
    ("Y Combinator company directory", "Used for YC-funded companies", "Company pages (/companies/<slug>) are allowed by robots.txt (only /companies?* is disallowed). Used for YC-funded companies in the dataset as corroboration."),
    ("GLEIF LEI register", "Used (additional credible source)", "Open global legal-entity register (CC0); API allowed by robots.txt. Headquarters addresses are self-reported by each legal entity and validated by its LEI issuer. Accepted only for exact parent-entity matches; registered-agent, lapsed-and-conflicting, and subsidiary addresses are documented but not used as headquarters."),
]
UUID_PATTERN = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
ISO_ALPHA2_CODES = frozenset(
    """
    AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ
    BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR
    CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR
    GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU
    ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ
    LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ
    MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF
    PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI
    SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR
    TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW
    """.split()
)


INDEPENDENT_PLATFORMS = {"Wikidata", "GLEIF LEI register"}


def read_csv(path: Path) -> list[dict[str, str]]:
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


def preserve_unmanaged_audit_rows(
    existing_rows: list[dict[str, str]],
    managed_slugs: set[str],
    generated_rows: list[dict[str, str]],
) -> list[dict[str, str]]:
    """Keep URL audit records for companies outside the candidate research export."""
    return [
        *[row for row in existing_rows if row["company_slug"] not in managed_slugs],
        *generated_rows,
    ]


def write_csv(path: Path, headers: list[str], rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=headers, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def check_url(candidate: dict[str, object]) -> dict[str, object]:
    url = str(candidate["source_url"])
    request = urllib.request.Request(
        url,
        headers={
            "User-Agent": "research-link-check/1.0",
            "Range": "bytes=0-2047",
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=12) as response:
            status = response.status
            final_url = response.geturl()
    except urllib.error.HTTPError as error:
        status = error.code
        final_url = error.geturl()
    except Exception as error:
        status = type(error).__name__
        final_url = str(error)[:200]
    return {
        "company_slug": candidate["slug"],
        "source_url": url,
        "http_status": status,
        "final_url_or_error": final_url,
        "http_check": "success" if isinstance(status, int) and 200 <= status < 400 else "failed",
    }


def duplicates(values: list[str]) -> list[str]:
    counts = Counter(value.strip().casefold() for value in values if value.strip())
    return sorted(value for value, count in counts.items() if count > 1)


def main() -> None:
    errors: list[str] = []
    candidates = json.loads(INPUT.read_text(encoding="utf-8"))
    industries = read_csv(RESEARCH / "industries" / "industries.csv")
    subcategories = read_csv(RESEARCH / "industries" / "subcategories.csv")
    industry_by_slug = {row["slug"]: row for row in industries}
    subcategory_by_slug = {row["slug"]: row for row in subcategories}

    original = [c for c in candidates if c.get("added_in_run") != "execution7"]
    if len(original) != 100 or candidates[:100] != original:
        errors.append(f"The 100 original companies must stay first and complete; found {len(original)}.")
    expected_location_sources = [
        (candidate, source)
        for candidate in candidates
        for source in candidate.get("location_sources", [])
    ]
    expected_source_count = len(candidates) + sum(
        not source.get("reuse_official_source")
        for _, source in expected_location_sources
    ) + sum(
        not source.get("reuse_source_key")
        for candidate in candidates
        for source in candidate.get("profile_sources", [])
    )
    reused_profile_evidence_count = sum(
        bool(source.get("reuse_source_key"))
        for candidate in candidates
        for source in candidate.get("profile_sources", [])
    )
    expected_offering_count = len(candidates) + sum(
        len(candidate.get("additional_offerings", [])) for candidate in candidates
    )
    if len(industries) != 20:
        errors.append(f"Expected 20 parent industries, found {len(industries)}.")
    if len(subcategories) != 178:
        errors.append(f"Expected 178 subcategories, found {len(subcategories)}.")

    if len({row["slug"] for row in industries}) != len(industries):
        errors.append("Industry slugs are not unique.")
    if len({row["slug"] for row in subcategories}) != len(subcategories):
        errors.append("Subcategory slugs are not globally unique.")
    if len({row["id"] for row in industries}) != len(industries):
        errors.append("Industry IDs are not unique.")
    if len({row["id"] for row in subcategories}) != len(subcategories):
        errors.append("Subcategory IDs are not unique.")

    slug_duplicates = duplicates([str(row.get("slug", "")) for row in candidates])
    name_duplicates = duplicates(
        [
            re.sub(r"[^a-z0-9]", "", str(row.get("name", "")).casefold())
            for row in candidates
        ]
    )
    website_domains = [
        (urllib.parse.urlparse(str(row.get("website", ""))).hostname or "")
        .lower()
        .removeprefix("www.")
        for row in candidates
    ]
    source_duplicates: list[str] = []
    domain_duplicates = duplicates(website_domains)

    for candidate in candidates:
        slug = str(candidate.get("slug", ""))
        for field in (
            "slug",
            "name",
            "industry",
            "subcategory",
            "website",
            "source_title",
            "source_url",
            "description",
            "facts",
        ):
            if not str(candidate.get(field, "")).strip():
                errors.append(f"{slug or '(unknown)'} is missing required field {field}.")
        if candidate.get("industry") not in industry_by_slug:
            errors.append(f"{slug} references unknown industry {candidate.get('industry')}.")
        subcategory = subcategory_by_slug.get(str(candidate.get("subcategory", "")))
        if subcategory is None:
            errors.append(f"{slug} references unknown subcategory {candidate.get('subcategory')}.")
        elif subcategory["industry_id"] != industry_by_slug.get(
            str(candidate.get("industry", "")), {}
        ).get("id"):
            errors.append(f"{slug} has a subcategory from a different industry.")
        for field in ("website", "source_url"):
            parsed = urllib.parse.urlparse(str(candidate.get(field, "")))
            if parsed.scheme != "https" or not parsed.hostname:
                errors.append(f"{slug} has an invalid or non-HTTPS {field}.")
        if candidate.get("offering_type") not in ("product", "service"):
            errors.append(f"{slug} has an invalid offering_type.")
        country_code = candidate.get("headquarters_country_code")
        if country_code and str(country_code) not in ISO_ALPHA2_CODES:
            errors.append(f"{slug} has invalid headquarters country code {country_code}.")

    for label, duplicate_list in (
        ("slug", slug_duplicates),
        ("company name", name_duplicates),
        ("website host", domain_duplicates),
    ):
        if duplicate_list:
            errors.append(f"Duplicate {label}(s): {', '.join(duplicate_list)}.")

    companies = read_csv(COMPANIES / "companies.csv")
    locations = read_csv(COMPANIES / "company_locations.csv")
    offerings = read_csv(COMPANIES / "company_offerings.csv")
    company_subcategories = read_csv(COMPANIES / "company_subcategories.csv")
    sources = read_csv(SOURCES / "research_sources.csv")
    verifications = read_csv(RESEARCH / "verification" / "verification_history.csv")
    profiles = read_csv(COMPANIES / "company_research_profiles.csv")
    evidence = read_csv(SOURCES / "company_source_evidence.csv")
    classifications = read_csv(COMPANIES / "company_classifications.csv")
    business_type_rows = read_csv(COMPANIES / "company_business_types.csv")
    contact_rows = read_csv(COMPANIES / "company_contacts.csv")
    field_evidence = read_csv(SOURCES / "company_field_evidence.csv")
    source_duplicates = duplicates([row["url"] for row in sources])
    if source_duplicates:
        errors.append(f"Duplicate source URL(s): {', '.join(source_duplicates)}.")

    for filename, headers in {**DATABASE_EXPORTS, **SOURCE_EXPORTS}.items():
        if filename in DATABASE_EXPORTS:
            path = COMPANIES / filename
        elif filename == "verification_history.csv":
            path = RESEARCH / "verification" / filename
        else:
            path = SOURCES / filename
        with path.open(encoding="utf-8", newline="") as stream:
            actual_headers = next(csv.reader(stream), [])
        if actual_headers != headers:
            errors.append(f"{filename} headers do not match the database schema mapping.")

    if len(companies) < len(candidates):
        errors.append("Company export row count is below the candidate baseline.")
    if len(profiles) < len(candidates):
        errors.append("Research profile row count is below the candidate baseline.")
    if (
        len(sources) < expected_source_count
        or len(evidence) < expected_source_count + reused_profile_evidence_count
    ):
        errors.append("Source/evidence row count is below the candidate and profile-source baseline.")
    if len(verifications) < expected_source_count:
        errors.append("Verification history row count is below the candidate and location-source baseline.")
    if len(offerings) < expected_offering_count:
        errors.append("Offering row count is below the candidate primary and additional-offering baseline.")
    if len({row["id"] for row in offerings}) != len(offerings):
        errors.append("Offering IDs are not unique.")
    if len(company_subcategories) < len(candidates):
        errors.append("Classification row count is below the candidate baseline.")

    company_ids = {row["id"] for row in companies}
    source_ids = {row["id"] for row in sources}
    if len(company_ids) != len(companies):
        errors.append("Company IDs are not unique.")
    if len(source_ids) != len(sources):
        errors.append("Source IDs are not unique.")
    if any(not UUID_PATTERN.fullmatch(value) for value in company_ids | source_ids):
        errors.append("An exported company or source ID is not a valid UUID.")
    companies_by_name = {row["display_name"]: row for row in companies}
    profiles_by_company = {row["company_id"]: row for row in profiles}
    if len(companies_by_name) != len(companies):
        errors.append("Company export public names are not unique.")
    if any(not row["display_name"].strip() for row in companies):
        errors.append("A company row is missing its required public display name.")
    candidates_by_name = {candidate["name"]: candidate for candidate in candidates}
    for row in companies:
        candidate = candidates_by_name.get(row["display_name"], {})
        if not candidate:
            continue
        registry_keys = {
            source["key"]
            for source in candidate.get("location_sources", [])
            if source.get("source_type") == "registry"
        }
        legal_name_supported = (
            row["legal_name"] == candidate.get("legal_name", "")
            and (not row["legal_name"] or candidate.get("legal_name_source_key") in registry_keys)
        )
        if (
            not legal_name_supported
            or row["registration_number"].strip()
            or row["registration_country_code"].strip()
        ):
            errors.append(f"{row['display_name']}: legal name or registration detail is not backed by a registry source.")
    for candidate in candidates:
        expected_company_id = str(
            uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:company:{candidate['slug']}")
        )
        expected_source_id = str(
            uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"project-atlas:source:{candidate['slug']}:official-page",
            )
        )
        company = companies_by_name.get(candidate["name"])
        if company is None or company["id"] != expected_company_id:
            errors.append(f"{candidate['slug']} has an unexpected company ID.")
        elif company["website"] != candidate["website"]:
            errors.append(f"{candidate['slug']} has an unexpected company website.")
        profile = profiles_by_company.get(expected_company_id)
        if profile is None or profile["official_name"] != candidate["name"]:
            errors.append(f"{candidate['slug']} has an unexpected research-profile name.")
        if expected_source_id not in source_ids:
            errors.append(f"{candidate['slug']} has an unexpected source ID.")
    source_ids_by_company = {
        row["id"]: set()
        for row in companies
    }
    verification_source_ids_by_company = {
        row["id"]: set()
        for row in companies
    }
    for row in evidence:
        source_ids_by_company[row["company_id"]].add(row["source_id"])
    for row in verifications:
        verification_source_ids_by_company[row["company_id"]].add(row["source_id"])
    locations_by_company: dict[str, list[dict[str, str]]] = {}
    for row in locations:
        locations_by_company.setdefault(row["company_id"], []).append(row)
    for candidate in candidates:
        company_id = str(
            uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:company:{candidate['slug']}")
        )
        expected_company_location_ids: set[str] = set()
        if candidate.get("headquarters_country_code"):
            expected_company_location_ids.add(
                str(
                    uuid.uuid5(
                        uuid.NAMESPACE_URL,
                        f"project-atlas:location:{candidate['slug']}:headquarters",
                    )
                )
            )
        expected_location_source_ids = {
            str(
                uuid.uuid5(
                    uuid.NAMESPACE_URL,
                    f"project-atlas:source:{candidate['slug']}:{source['key']}",
                )
            )
            for source in candidate.get("location_sources", [])
            if not source.get("reuse_official_source")
        }
        expected_location_source_ids.update(
            {
                str(
                    uuid.uuid5(
                        uuid.NAMESPACE_URL,
                        f"project-atlas:source:{candidate['slug']}:official-page",
                    )
                )
                for source in candidate.get("location_sources", [])
                if source.get("reuse_official_source")
            }
        )
        if not expected_location_source_ids.issubset(source_ids_by_company[company_id]):
            errors.append(f"{candidate['slug']} is missing a location source association.")
        if not expected_location_source_ids.issubset(
            verification_source_ids_by_company[company_id]
        ):
            errors.append(f"{candidate['slug']} is missing a location verification-history link.")
        for source in candidate.get("location_sources", []):
            for location in source["locations"]:
                expected_company_location_ids.add(
                    str(
                        uuid.uuid5(
                            uuid.NAMESPACE_URL,
                            f"project-atlas:location:{candidate['slug']}:{location['key']}",
                        )
                    )
                )
        actual_ids = {
            row["id"] for row in locations_by_company.get(company_id, [])
        }
        if actual_ids != expected_company_location_ids:
            errors.append(
                f"{candidate['slug']} location rows do not match its supported location records."
            )
    if len({row["id"] for row in locations}) != len(locations):
        errors.append("Location IDs are not unique.")
    location_duplicates = duplicates(
        [
            "|".join(
                value.strip().casefold()
                for value in (
                    row["company_id"],
                    row["country_code"],
                    row["locality"],
                    row["address_line_1"],
                    row["address_line_2"],
                )
            )
            for row in locations
        ]
    )
    if location_duplicates:
        errors.append("Duplicate company location records were found.")
    current_run_added_location_ids = {
        str(
            uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"project-atlas:location:{candidate['slug']}:{location['key']}",
            )
        )
        for candidate in candidates
        for source in candidate.get("location_sources", [])
        for location in source["locations"]
        if location.get("added_in_run") == CURRENT_RUN
    }
    current_run_corrected_location_ids = {
        str(
            uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"project-atlas:location:{candidate['slug']}:{location['key']}",
            )
        )
        for candidate in candidates
        for source in candidate.get("location_sources", [])
        for location in source["locations"]
        if location.get("corrected_in_run") == CURRENT_RUN
    } | {
        str(
            uuid.uuid5(
                uuid.NAMESPACE_URL,
                f"project-atlas:location:{candidate['slug']}:headquarters",
            )
        )
        for candidate in candidates
        if candidate.get("headquarters_record_action") == "corrected"
    }
    if any(
        location.get("corrected_in_run") and not location.get("correction_note")
        for candidate in candidates
        for source in candidate.get("location_sources", [])
        for location in source["locations"]
    ):
        errors.append("A corrected location record has no correction note.")
    if not current_run_added_location_ids.issubset({row["id"] for row in locations}):
        errors.append("Current-run location additions are missing from the location export.")
    if any(
        sum(row["is_headquarters"] == "true" for row in company_locations) > 1
        for company_locations in locations_by_company.values()
    ):
        errors.append("A company has more than one headquarters location.")
    if any(row["company_id"] not in company_ids for row in profiles + locations + offerings):
        errors.append("A profile, location, or offering references an unknown company.")
    if any(row["company_id"] not in company_ids for row in company_subcategories):
        errors.append("A classification references an unknown company.")
    industry_ids = {row["id"] for row in industries}
    subcategory_ids = {row["id"]: row["industry_id"] for row in subcategories}
    if any(
        row["industry_id"] not in industry_ids
        or subcategory_ids.get(row["subcategory_id"]) != row["industry_id"]
        for row in company_subcategories
    ):
        errors.append("A company classification has invalid taxonomy foreign keys.")
    if any(row["source_id"] not in source_ids for row in verifications):
        errors.append("A verification references an unknown source.")
    if any(row["company_id"] not in company_ids for row in verifications):
        errors.append("A verification references an unknown company.")
    if any(row["company_id"] not in company_ids or row["source_id"] not in source_ids for row in evidence):
        errors.append("Source evidence references an unknown company or source.")
    if any(
        row["verification_status"] not in ("unverified", "pending", "partially_verified", "verified", "rejected")
        for row in companies
    ):
        errors.append("An exported company has an invalid database verification status.")
    if any(
        row["offering_type"] not in ("product", "service")
        for row in offerings
    ):
        errors.append("An offering has an invalid database offering type.")
    if any(row["is_headquarters"] not in ("true", "false") for row in locations):
        errors.append("A company location has an invalid boolean value.")
    if any(row["location_type"] not in LOCATION_TYPES for row in locations):
        errors.append("A company location has an invalid location_type.")
    if any(row["is_headquarters"] == "true" and row["location_type"] != "headquarters" for row in locations):
        errors.append("A primary headquarters row is not typed headquarters.")
    explicit_location_types = {
        str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:location:{candidate['slug']}:{location['key']}")): location.get("location_type")
        for candidate in candidates
        for source in candidate.get("location_sources", [])
        for location in source["locations"]
    }
    if any(
        row["is_headquarters"] == "false"
        and row["location_type"] == "headquarters"
        and explicit_location_types.get(row["id"]) != "headquarters"
        for row in locations
    ):
        errors.append("An additional headquarters row was inferred rather than explicitly researched.")
    research_status_by_company = {
        str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:company:{candidate['slug']}")): candidate.get(
            "research_verification_status", "PARTIALLY_VERIFIED"
        )
        for candidate in candidates
    }
    # Identity (migration 006) is a separate conclusion and needs evidence the company does not control.
    independent = {row["company_id"] for row in evidence if row["access_status"] == "accessed" and (row["source_type"] == "registry" or row["platform"] in INDEPENDENT_PLATFORMS)}
    for row in companies:
        if row["id"] not in research_status_by_company:
            continue
        if row["identity_status"] not in ("verified", "unverified", "rejected"):
            errors.append(f"{row['display_name']} has an invalid identity status.")
        if row["identity_status"] == "rejected":
            errors.append(f"{row['display_name']} is rejected and must not be exported.")
        if not row["identity_basis"].strip() or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", row["identity_checked_at"]):
            errors.append(f"{row['display_name']} identity lacks its basis or check date.")
        if row["identity_status"] == "verified" and row["id"] in research_status_by_company and row["id"] not in independent:
            errors.append(f"{row['display_name']} identity is verified without an independent source.")
    status_map = {"VERIFIED": "verified", "PARTIALLY_VERIFIED": "partially_verified", "UNVERIFIED": "unverified", "REJECTED": "rejected"}
    if any(
        row["id"] in research_status_by_company
        and row["verification_status"] != status_map[research_status_by_company[row["id"]]]
        for row in companies
    ):
        errors.append("A company database status does not match its research verification status.")

    # Business types, public contacts and field-level evidence (migrations 004-005).
    location_by_id = {row["id"]: row for row in locations}
    offering_by_id = {row["id"]: row for row in offerings}
    contact_by_id = {row["id"]: row for row in contact_rows}
    expected_business_types = {
        (company_id, value.strip())
        for candidate in candidates
        for company_id in [str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:company:{candidate['slug']}"))]
        for value in str(candidate.get("business_type", "")).split(";")
        if value.strip()
    }
    actual_business_types = {(row["company_id"], row["business_type"]) for row in business_type_rows}
    if not expected_business_types.issubset(actual_business_types):
        errors.append("Business-type export is missing candidate business types.")
    if any(row["company_id"] not in company_ids for row in business_type_rows + contact_rows + field_evidence):
        errors.append("A business type, contact, or field-evidence row references an unknown company.")
    if len(contact_by_id) != len(contact_rows):
        errors.append("Contact export IDs are not unique.")
    if any(
        row["contact_type"] not in ("email", "phone")
        or not row["label"].strip()
        or (row["contact_type"] == "email" and not EMAIL_PATTERN.fullmatch(row["value"]))
        or (row["contact_type"] == "phone" and not PHONE_PATTERN.fullmatch(row["value"]))
        or (row["location_id"] and location_by_id.get(row["location_id"], {}).get("company_id") != row["company_id"])
        for row in contact_rows
    ):
        errors.append("A contact row has an invalid type, label, email, or location.")
    if len({row["id"] for row in field_evidence}) != len(field_evidence):
        errors.append("Field-evidence IDs are not unique.")
    if len(
        {(row["company_id"], row["field_name"], row["source_id"], row["location_id"], row["product_service_id"], row["contact_id"]) for row in field_evidence}
    ) != len(field_evidence):
        errors.append("Field evidence repeats a company/field/source/record combination.")
    for row in field_evidence:
        problem = None
        if row["field_name"] not in FIELD_EVIDENCE_FIELDS:
            problem = "unknown field"
        elif row["source_id"] not in source_ids:
            problem = "unknown source"
        elif row["basis"] not in ("official_disclosure", "registry", "third_party"):
            problem = "invalid basis"
        elif row["verification_status"] != "pending":
            problem = "field status is not the unreviewed default"
        elif (row["field_name"] == "location") != bool(row["location_id"]) or (
            row["location_id"] and location_by_id.get(row["location_id"], {}).get("company_id") != row["company_id"]
        ):
            problem = "location reference"
        elif (row["field_name"] == "product_service") != bool(row["product_service_id"]) or (
            row["product_service_id"] and offering_by_id.get(row["product_service_id"], {}).get("company_id") != row["company_id"]
        ):
            problem = "offering reference"
        elif (row["field_name"] in ("public_email", "public_phone")) != bool(row["contact_id"]) or (
            row["contact_id"] and contact_by_id.get(row["contact_id"], {}).get("company_id") != row["company_id"]
        ):
            problem = "contact reference"
        if problem:
            errors.append(f"Field evidence {row['id']} has a {problem}.")
    evidenced_locations = {row["location_id"] for row in field_evidence if row["location_id"]}
    evidenced_offerings = {row["product_service_id"] for row in field_evidence if row["product_service_id"]}
    # Manual entries are synchronized as separate records and may use the existing
    # field-evidence schema without being represented in research-candidate JSON.
    for company_id in research_status_by_company:
        candidate_locations = {row["id"] for row in locations if row["company_id"] == company_id}
        candidate_offerings = {row["id"] for row in offerings if row["company_id"] == company_id}
        if not candidate_locations.issubset(evidenced_locations) or not candidate_offerings.issubset(evidenced_offerings):
            if candidate_locations or candidate_offerings:
                errors.append("A candidate location or offering is missing field-evidence support.")
    expected_profile_claims = {
        (profile["company_id"], part.split("=", 1)[0], part.split("=", 1)[1])
        for profile in profiles
        for part in profile["field_source_ids"].split("; ")
        if part and not part.startswith("products_services=")
    }
    actual_profile_claims = {
        (row["company_id"], row["field_name"], row["source_id"])
        for row in field_evidence
        if row["field_name"] not in ("location", "product_service")
    }
    if any(
        not re.fullmatch(r"[A-Z]{2}", row["country_code"])
        for row in locations
    ):
        errors.append("A company location has an invalid country code.")
    if any(
        row["status"] == "verified" and not row["verified_at"]
        for row in verifications
    ):
        errors.append("A verified company history row is missing verified_at.")
    if any(
        row["status"] not in ("pending", "unverified", "partially_verified", "verified", "rejected")
        for row in verifications
    ):
        errors.append("A verification history row has an invalid database status.")

    by_industry = Counter(str(row["industry"]) for row in candidates)
    if len(by_industry) != 20 or any(count < 5 for count in by_industry.values()):
        errors.append("Coverage must contain at least five companies in each of 20 industries.")
    # Headquarters country is derived from exported headquarters rows (not from the
    # optional candidate field), so the table always agrees with company_locations.csv.
    headquarters_country_by_company = {
        row["company_id"]: row["country_code"]
        for row in locations
        if row["is_headquarters"] == "true"
    }
    by_country = Counter(
        headquarters_country_by_company.get(
            str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:company:{row['slug']}")),
            "Not established",
        )
        for row in candidates
    )
    candidate_headquarters_count = sum(
        str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:company:{row['slug']}")) in headquarters_country_by_company
        for row in candidates
    )
    if sum(count for code, count in by_country.items() if code != "Not established") != candidate_headquarters_count:
        errors.append("Candidate headquarters-country statistics do not match candidate headquarters location rows.")
    for candidate in candidates:
        for source in candidate.get("location_sources", []):
            if source.get("source_type", "company_website") not in SOURCE_TYPES:
                errors.append(f"{candidate['slug']}:{source['key']} has an invalid source_type.")
            if source.get("source_type", "company_website") != "company_website" and not source.get("platform"):
                errors.append(f"{candidate['slug']}:{source['key']} is a non-official source without a platform.")
            if source.get("source_quality") not in ("high", "medium", "limited"):
                errors.append(f"{candidate['slug']}:{source['key']} has an invalid source_quality.")
        for attempt in candidate.get("location_research_attempts", []):
            if not attempt.get("source_url") or "http_status" not in attempt:
                errors.append(f"{candidate['slug']} has an incomplete location research attempt.")
    by_business_type = Counter(
        str(row.get("business_type") or "Not established") for row in candidates
    )
    by_research_status = Counter(
        str(row.get("research_verification_status", "PARTIALLY_VERIFIED"))
        for row in candidates
    )

    audit_targets = []
    seen_audit_targets = set()
    for candidate in candidates:
        candidate_urls = [candidate["source_url"]]
        candidate_urls.extend(
            source["url"] for source in candidate.get("location_sources", [])
        )
        candidate_urls.extend(
            attempt["source_url"]
            for attempt in candidate.get("location_research_attempts", [])
        )
        candidate_urls.extend(
            source["url"] for source in candidate.get("profile_sources", [])
        )
        for source_url in candidate_urls:
            target = (candidate["slug"], source_url)
            if target not in seen_audit_targets:
                seen_audit_targets.add(target)
                audit_targets.append(
                    {"slug": candidate["slug"], "source_url": source_url}
                )
    # Links already checked are not requested again; --check-urls forces a fresh check of every link.
    audit_path = SOURCES / "source_url_http_audit.csv"
    existing_audit_rows = read_csv(audit_path) if audit_path.exists() else []
    managed_audit_slugs = {candidate["slug"] for candidate in candidates}
    known = {} if "--check-urls" in sys.argv else {
        (row["company_slug"], row["source_url"]): row for row in existing_audit_rows
    }
    todo = [target for target in audit_targets if (target["slug"], target["source_url"]) not in known]
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as executor:
        fresh = dict(zip([(t["slug"], t["source_url"]) for t in todo], executor.map(check_url, todo), strict=True))
    generated_audit_rows = [known.get(key) or fresh[key] for key in ((t["slug"], t["source_url"]) for t in audit_targets)]
    url_audit = preserve_unmanaged_audit_rows(existing_audit_rows, managed_audit_slugs, generated_audit_rows)
    write_csv(
        SOURCES / "source_url_http_audit.csv",
        ["company_slug", "source_url", "http_status", "final_url_or_error", "http_check"],
        url_audit,
    )

    company_legal_names = sum(bool(row["legal_name"].strip()) for row in companies)
    accessed_field_counts = {
        "Official/public company name": sum(
            bool(row["display_name"].strip()) for row in companies
        ),
        "Registry legal name (optional)": company_legal_names,
        "Registration number": len(
            [row for row in companies if row["registration_number"].strip()]
        ),
        "Registration country (optional)": len(
            [row for row in companies if row["registration_country_code"].strip()]
        ),
        "Description": len([row for row in candidates if row.get("description")]),
        "Official website": len([row for row in candidates if row.get("website")]),
        "Industry and subcategory": len(
            [row for row in candidates if row.get("industry") and row.get("subcategory")]
        ),
        "Product or service offering": len(
            [row for row in candidates if row.get("offering_name")]
        ),
        "Headquarters location": len(
            {
                row["company_id"]
                for row in locations
                if row["is_headquarters"] == "true"
            }
        ),
        "Founded year": len([row for row in candidates if row.get("founded_year")]),
        "Employee range": len([row for row in candidates if row.get("employee_range")]),
        "Business model": len([row for row in candidates if row.get("business_type")]),
        "Logo URL": len([row for row in candidates if row.get("official_logo_url")]),
        "Official LinkedIn": len([row for row in candidates if row.get("official_linkedin_url")]),
        "Public contact page": len([row for row in candidates if row.get("public_contact_url")]),
        "Public business email": len([row for row in candidates if row.get("public_email")]),
        "Public business phone": len([row for row in candidates if row.get("public_phone")]),
    }
    http_successes = sum(row["http_check"] == "success" for row in url_audit)
    http_failures = len(url_audit) - http_successes
    headquarters_rows = [row for row in locations if row["is_headquarters"] == "true"]
    headquarters_company_ids = {row["company_id"] for row in headquarters_rows}
    partially_supported_headquarters = sum(
        candidate.get("headquarters_research_status") == "PARTIALLY_SUPPORTED"
        for candidate in candidates
    )
    company_name_by_id = {row["id"]: row["display_name"] for row in companies}
    additional_headquarters_rows = [
        row for row in locations if row["is_headquarters"] == "false" and row["location_type"] == "headquarters"
    ]
    additional_headquarters_companies = sorted(
        {company_name_by_id[row["company_id"]] for row in additional_headquarters_rows}
    )
    location_type_counts = Counter(row["location_type"] for row in locations)
    unknown_headquarters = (
        len(candidates)
        - len(headquarters_company_ids)
        - partially_supported_headquarters
    )
    operating_locations = [
        row for row in locations if row["location_type"] != "headquarters"
    ]
    companies_with_any_location = {row["company_id"] for row in locations}
    companies_without_location_rows = len(candidates) - len(companies_with_any_location)
    operating_locations_by_company = Counter(
        row["company_id"] for row in operating_locations
    )
    companies_with_multiple_operating_locations = sum(
        count > 1 for count in operating_locations_by_company.values()
    )
    location_sources_all = [source for _, source in expected_location_sources]
    location_source_quality = Counter(source["source_quality"] for source in location_sources_all)
    location_source_platforms = Counter(
        source.get("platform", OFFICIAL_PLATFORM) for source in location_sources_all
    )
    location_source_urls = {source["url"] for source in location_sources_all}
    source_type_counts = Counter(row["source_type"] for row in sources)
    evidence_platform_counts = Counter(row.get("platform") or OFFICIAL_PLATFORM for row in evidence)
    inspected_location_page_companies = {
        candidate["slug"]
        for candidate in candidates
        if any(
            source.get("platform", OFFICIAL_PLATFORM) == OFFICIAL_PLATFORM
            for source in candidate.get("location_sources", [])
        )
    }
    inspected_headquarters_page_companies = {
        candidate["slug"]
        for candidate in candidates
        if candidate.get("headquarters_city")
        and not candidate.get("location_sources")
    }
    added_this_run = len(current_run_added_location_ids)
    corrected_this_run = len(current_run_corrected_location_ids)
    later_run_added_location_ids = {
        str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:location:{candidate['slug']}:{location['key']}"))
        for candidate in candidates
        for source in candidate.get("location_sources", [])
        for location in source["locations"]
        if location.get("added_in_run") in LATER_LOCATION_RUNS
    }
    carried_unchanged = len(locations) - added_this_run - corrected_this_run - len(later_run_added_location_ids)
    outcome_labels = {
        1: "Evidence-backed location(s) found",
        2: "Source inspected; no specific location disclosed",
        3: "Source inaccessible or research blocked",
        4: "Research not completed",
    }
    company_outcomes = []
    for candidate in candidates:
        company_id = str(
            uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:company:{candidate['slug']}")
        )
        company_rows = locations_by_company.get(company_id, [])
        accessed_sources = candidate.get("location_sources", [])
        attempts = candidate.get("location_research_attempts", [])
        if company_rows:
            outcome = 1
        elif accessed_sources:
            outcome = 2
        elif attempts:
            outcome = 3
        else:
            outcome = 4
        if company_id in headquarters_company_ids:
            headquarters_status = "Supported"
        elif candidate.get("headquarters_research_status") == "PARTIALLY_SUPPORTED":
            headquarters_status = "Partially supported"
        else:
            headquarters_status = "Unknown"
        used_platforms = sorted(
            {OFFICIAL_PLATFORM}
            | {source.get("platform", OFFICIAL_PLATFORM) for source in accessed_sources}
        )
        other_outcomes = sorted(
            {
                f"{attempt.get('platform', OFFICIAL_PLATFORM)} ({attempt['http_status']})"
                for attempt in attempts
            }
            | {
                f"{check['platform']} ({check['outcome'].replace('_', ' ')})"
                for check in candidate.get("platform_checks", [])
            }
        )
        company_outcomes.append(
            {
                "name": candidate["name"],
                "outcome": outcome,
                "headquarters": headquarters_status,
                "rows": len(company_rows),
                "operating": sum(row["location_type"] != "headquarters" for row in company_rows),
                "used": used_platforms,
                "other": other_outcomes,
                "note": candidate.get("headquarters_research_note", "")
                if headquarters_status != "Supported"
                else "",
            }
        )
    outcome_counts = Counter(row["outcome"] for row in company_outcomes)
    platform_company_counts = Counter(
        platform for row in company_outcomes for platform in row["used"]
    )
    documented_location_reviews = {
        candidate["slug"]
        for candidate in candidates
        if candidate.get("location_sources")
        or candidate.get("location_research_attempts")
        or candidate.get("headquarters_city")
    }
    no_location_details_on_reviewed_pages = {
        candidate["slug"]
        for candidate in candidates
        if candidate.get("location_sources")
        and not candidate.get("headquarters_city")
        and not any(
            source["locations"]
            for source in candidate["location_sources"]
        )
    }
    location_access_failures = [
        (candidate["slug"], attempt)
        for candidate in candidates
        for attempt in candidate.get("location_research_attempts", [])
        if attempt.get("http_status") != 200
    ]
    verified_count = sum(
        row.get("research_verification_status", "PARTIALLY_VERIFIED") == "VERIFIED"
        for row in candidates
    )
    failed_urls = [row for row in url_audit if row["http_check"] != "success"]
    # --- Part 3 company-profile research checks -------------------------------------
    employee_buckets = {
        "1-10", "11-50", "51-200", "201-500", "501-1,000", "1,001-5,000", "5,001-10,000", "10,001+",
    }
    business_type_tags = {
        "B2B", "B2C", "B2B2C", "SaaS", "Marketplace", "Service-based", "Product-based", "Hybrid",
        "Consulting", "Manufacturer", "Platform business", "Retail", "Public service",
    }
    profile_fields = [
        ("Founded year", "founded_year"),
        ("Employee range (structured)", "employee_range"),
        ("Business type", "business_type"),
        ("Official LinkedIn URL", "official_linkedin_url"),
        ("Official logo URL", "official_logo_url"),
        ("Public contact page", "public_contact_url"),
        ("Public business email", "public_email"),
        ("Public business phone", "public_phone"),
        ("Registry legal name", "legal_name"),
        ("Additional products/services", "additional_offerings"),
    ]
    evidence_source_ids_by_company: dict[str, set[str]] = {}
    for row in evidence:
        evidence_source_ids_by_company.setdefault(row["company_id"], set()).add(row["source_id"])
    for candidate in candidates:
        slug = candidate["slug"]
        company_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:company:{slug}"))
        if candidate.get("employee_range") and candidate["employee_range"] not in employee_buckets:
            errors.append(f"{slug} has a non-standard employee range category.")
        if candidate.get("employee_range") and not (
            candidate.get("employee_range_basis") and candidate.get("employee_count_as_stated")
        ):
            errors.append(f"{slug} employee range lacks its basis or original stated figure.")
        if candidate.get("founded_year") and not candidate.get("founded_year_basis") and candidate.get("profile_sources") is not None:
            errors.append(f"{slug} founded year lacks a basis.")
        for tag in str(candidate.get("business_type") or "").split(";"):
            if tag and tag not in business_type_tags:
                errors.append(f"{slug} uses an uncontrolled business-type tag: {tag}.")
        linkedin = candidate.get("official_linkedin_url", "")
        if linkedin and not re.fullmatch(r"https://www\.linkedin\.com/(company|school)/[^/?#\s]+", linkedin):
            errors.append(f"{slug} LinkedIn URL is not a canonical company/school URL.")
        email = candidate.get("public_email", "")
        if email and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", email, re.I):
            errors.append(f"{slug} public email is malformed.")
        for field in ("public_email", "public_phone"):
            if candidate.get(field) and not candidate.get(f"{field}_note"):
                errors.append(f"{slug} {field} lacks the label describing which public contact it is.")
        for source in candidate.get("profile_sources", []):
            if not source.get("reuse_source_key"):
                if source.get("source_type") not in SOURCE_TYPES:
                    errors.append(f"{slug} profile source has an invalid source_type.")
                if source.get("source_type") != "company_website" and not source.get("platform"):
                    errors.append(f"{slug} third-party profile source lacks a platform.")
                if source.get("source_quality") not in {"high", "medium", "limited"}:
                    errors.append(f"{slug} profile source has an invalid source_quality.")
            if not source.get("fields") or not source.get("accessed_at"):
                errors.append(f"{slug} profile source lacks supported fields or access date.")
        profile_urls = {source["url"] for source in candidate.get("profile_sources", [])}
        for field, url in candidate.get("profile_field_sources", {}).items():
            if field == "legal_name":
                continue
            if url not in profile_urls and url != candidate["source_url"]:
                errors.append(f"{slug} field {field} cites a URL that is not a recorded source.")
            if field != "products_services" and not candidate.get(field):
                errors.append(f"{slug} cites a source for empty field {field}.")
        for field in ("official_linkedin_url", "official_logo_url", "public_contact_url", "public_email", "public_phone", "employee_range", "additional_offerings"):
            if candidate.get(field) and field.replace("additional_offerings", "products_services") not in candidate.get("profile_field_sources", {}):
                errors.append(f"{slug} field {field} has no recorded source.")
        cited = {
            part.split("=", 1)[1]
            for part in profiles_by_company.get(company_id, {}).get("field_source_ids", "").split("; ")
            if "=" in part
        }
        if cited - evidence_source_ids_by_company.get(company_id, set()):
            errors.append(f"{slug} profile cites a source ID without a company evidence row.")
    profile_coverage = {
        label: sum(bool(candidate.get(field)) for candidate in candidates)
        for label, field in profile_fields
    }
    employee_basis_counts = Counter(
        candidate.get("employee_range_basis", "")
        for candidate in candidates
        if candidate.get("employee_range")
    )
    founded_basis_counts = Counter(
        candidate.get("founded_year_basis", "Official disclosure (Part 1)")
        for candidate in candidates
        if candidate.get("founded_year")
    )
    employee_bucket_counts = Counter(
        candidate["employee_range"] for candidate in candidates if candidate.get("employee_range")
    )
    profile_platform_counts = Counter()
    for candidate in candidates:
        platforms = set()
        for source in candidate.get("profile_sources", []):
            if source.get("reuse_source_key"):
                reused = next(
                    (s for s in candidate.get("location_sources", []) if s["key"] == source["reuse_source_key"]),
                    None,
                )
                platforms.add(reused.get("platform", OFFICIAL_PLATFORM) if reused else OFFICIAL_PLATFORM)
            else:
                platforms.add(source.get("platform", OFFICIAL_PLATFORM))
        if candidate.get("legal_name"):
            platforms.add("GLEIF LEI register")
        for platform in platforms:
            profile_platform_counts[platform] += 1
    profile_access_limited = [
        candidate["name"] for candidate in candidates if candidate.get("profile_access_limitation")
    ]
    profile_status_changes = [
        candidate for candidate in candidates if candidate.get("verification_status_change_note")
    ]
    profile_completeness_rows = []
    for candidate in candidates:
        filled = [label for label, field in profile_fields if candidate.get(field)]
        missing = [label for label, field in profile_fields if not candidate.get(field)]
        profile_completeness_rows.append((candidate["name"], len(filled), missing))

    output = [
        "# Company research quality and import-readiness report",
        "",
        "Generated by `research/scripts/validate_company_research.py` from the candidate JSON, taxonomy, and CSV exports.",
        "",
        "## Coverage",
        "",
        f"- Candidate companies: {len(candidates)}",
        f"- Parent industries: {len(industries)}",
        f"- Subcategories: {len(subcategories)}",
        f"- Research sources: {len(sources)} ({', '.join(f'{kind}={count}' for kind, count in sorted(source_type_counts.items()))}); by research platform: {', '.join(f'{platform}={count}' for platform, count in sorted(evidence_platform_counts.items()))}.",
        f"- Research verification: {verified_count} verified, {len(candidates) - verified_count} partially verified.",
        f"- Company rows with public names in `display_name`: {accessed_field_counts['Official/public company name']}/{len(companies)}.",
        f"- Registry legal names and registration numbers: {company_legal_names} and {accessed_field_counts['Registration number']} (optional; not inferred).",
        "",
        "### Headquarters and operating locations",
        "",
        f"- Company records in scope: {len(candidates)}; every company has an individually documented location outcome (see Location research outcomes).",
        f"- Companies with a source-supported headquarters row: {len(headquarters_company_ids)}.",
        f"- Companies with partially supported headquarters (multiple equal official headquarters; no primary selected): {partially_supported_headquarters}.",
        f"- Companies with unknown headquarters: {unknown_headquarters}.",
        f"- Additional official headquarters rows (location_type = headquarters, is_headquarters = false): {len(additional_headquarters_rows)} ({', '.join(additional_headquarters_companies) or 'none'}).",
        f"- Location rows by type: {', '.join(f'{kind}={count}' for kind, count in sorted(location_type_counts.items()))}.",
        f"- Companies with at least one supported location: {len(companies_with_any_location)}.",
        f"- Companies with no supported location row: {companies_without_location_rows}.",
        f"- Source-supported non-headquarters locations (operating offices, regional headquarters, registered offices): {len(operating_locations)}.",
        f"- Companies with multiple supported operating locations: {companies_with_multiple_operating_locations}.",
        f"- Location rows in generated CSV: {len(locations)}. Run {CURRENT_RUN}: {added_this_run} added, {corrected_this_run} existing rows corrected (each with a correction note), {len(later_run_added_location_ids)} additional headquarters added in {', '.join(sorted(LATER_LOCATION_RUNS))}, {carried_unchanged} carried forward unchanged; no location row was deleted.",
        "- Location records rejected due to insufficient evidence are not exported; rejected registry records are kept as documented sources with no location rows.",
        f"- Location evidence: {len(location_source_urls)} unique source URLs; by platform: {', '.join(f'{platform}={count}' for platform, count in sorted(location_source_platforms.items()))}; quality labels: {', '.join(f'{quality}={count}' for quality, count in sorted(location_source_quality.items()))}.",
        f"- Companies with an official location/contact/corporate page inspected: {len(inspected_location_page_companies)}.",
        f"- Additional companies whose official profile page explicitly supports a headquarters location: {len(inspected_headquarters_page_companies)}.",
        f"- Companies with a documented location/HQ research page or access outcome: {len(documented_location_reviews)}/{len(candidates)}.",
        f"- Location outcomes: {'; '.join(f'{outcome_labels[key]}={outcome_counts.get(key, 0)}' for key in sorted(outcome_labels))}.",
        f"- Location-page access attempts with non-200 results recorded: {len(location_access_failures)} across {len({slug for slug, _ in location_access_failures})} companies; these are not treated as proof that no locations exist.",
        "- Companies established to have no public offices: 0; no company is classified this way from silence, a failed route, or a dynamic directory.",
        "- Exact supporting URLs, platforms and access dates are recorded in the source exports.",
        f"- Source relationship checks: {'PASS' if not errors else 'FAIL'}; each exported location matches an evidenced candidate location and company/source relationship.",
        "- The current `company_locations` table has no `source_id`; supporting source relationships are retained through `company_verifications` and `company_source_evidence.csv`.",
        f"- Research gap: {companies_without_location_rows} companies still have no supported location row, and {unknown_headquarters} headquarters remain unknown. These gaps mean the sources reachable in this run did not establish a location, not that no public locations exist.",
        "",
        "| Parent industry | Candidate companies |",
        "| --- | ---: |",
    ]
    for industry in industries:
        output.append(f"| {industry['name']} | {by_industry.get(industry['slug'], 0)} |")
    output.extend(
        [
            "",
            "### Headquarters country",
            "",
            "| Country code / status | Candidate companies |",
            "| --- | ---: |",
        ]
    )
    for country, count in sorted(by_country.items()):
        output.append(f"| {country} | {count} |")
    output.extend(
        [
            "",
            "### Research status",
            "",
            "| Research status | Candidate companies |",
            "| --- | ---: |",
        ]
    )
    for status, count in sorted(by_research_status.items()):
        output.append(f"| {status} | {count} |")
    output.extend(
        [
            "",
            "### Business model tags",
            "",
            "| Recorded value | Candidate companies |",
            "| --- | ---: |",
        ]
    )
    for business_type, count in sorted(by_business_type.items()):
        output.append(f"| {business_type} | {count} |")
    output.extend(
        [
            "",
            "## Location research outcomes",
            "",
            "Outcome classes: 1 = evidence-backed location(s) found; 2 = source inspected but no specific location disclosed; 3 = source inaccessible or research blocked; 4 = research not completed. A research note alone does not count as an evidence-backed location.",
            "",
            "| Outcome | Companies |",
            "| --- | ---: |",
            *[f"| {key}. {outcome_labels[key]} | {outcome_counts.get(key, 0)} |" for key in sorted(outcome_labels)],
            "",
            "## Research platform coverage",
            "",
            "A platform is reported as used only if a page from it was actually fetched and recorded as a source. Platform-level access decisions:",
            "",
            "| Platform | Status | Basis |",
            "| --- | --- | --- |",
            *[f"| {platform} | {status} | {basis} |" for platform, status, basis in PLATFORM_ACCESS_DECISIONS],
            "",
            "| Platform recorded as a source | Companies |",
            "| --- | ---: |",
            *[f"| {platform} | {count} |" for platform, count in sorted(platform_company_counts.items())],
            "",
            "### Company-wise location outcome and platform coverage",
            "",
            "| Company | Outcome | HQ | Rows (operating) | Platforms used as sources | Other platform outcomes | HQ research note |",
            "| --- | ---: | --- | ---: | --- | --- | --- |",
            *[
                f"| {row['name']} | {row['outcome']} | {row['headquarters']} | {row['rows']} ({row['operating']}) | {'; '.join(row['used'])} | {'; '.join(row['other']) or '—'} | {row['note'].replace('|', '/') or '—'} |"
                for row in company_outcomes
            ],
            "",
            "## Company profile research (Part 3)",
            "",
            f"- Companies individually researched in the profile run: {sum(bool(c.get('profile_sources') is not None and 'part3-run1' in c.get('run_log', {})) for c in candidates)}/{len(candidates)}.",
            f"- Profile sources: {sum(len(c.get('profile_sources', [])) for c in candidates)} page citations ({sum(1 for c in candidates for s in c.get('profile_sources', []) if not s.get('reuse_source_key'))} new source records; {reused_profile_evidence_count} citations of existing source records).",
            f"- Additional offerings recorded: {sum(len(c.get('additional_offerings', [])) for c in candidates)} across {sum(bool(c.get('additional_offerings')) for c in candidates)} companies; the 100 original primary offerings and IDs are unchanged.",
            f"- Companies whose official site could not be fetched for profile research (robots.txt, HTTP 403, timeout, or client-side rendering): {len(profile_access_limited)} — {', '.join(profile_access_limited) or 'none'}.",
            "- LinkedIn URLs are recorded only when the company's own website links to the LinkedIn page; LinkedIn itself was not accessed (robots.txt disallows all generic crawlers).",
            "- Employee categories use 1-10, 11-50, 51-200, 201-500, 501-1,000, 1,001-5,000, 5,001-10,000 and 10,001+. The source's exact wording is kept in `employee_count_as_stated`. A lower-bound figure ('N+', 'over N') within 20% of a category's upper limit, a figure covering only part of the workforce (lawyers, holding company) and open-ended third-party bands are not categorised.",
            "",
            "| Profile field | Populated | Coverage |",
            "| --- | ---: | ---: |",
            *[
                f"| {label} | {count}/{len(candidates)} | {100 * count / len(candidates):.0f}% |"
                for label, count in profile_coverage.items()
            ],
            "",
            "| Founded-year basis | Companies |",
            "| --- | ---: |",
            *[f"| {basis} | {count} |" for basis, count in sorted(founded_basis_counts.items())],
            "",
            "| Employee-range basis | Companies |",
            "| --- | ---: |",
            *[f"| {basis} | {count} |" for basis, count in sorted(employee_basis_counts.items())],
            "",
            "| Employee category | Companies |",
            "| --- | ---: |",
            *[f"| {bucket} | {count} |" for bucket, count in sorted(employee_bucket_counts.items(), key=lambda item: sorted(employee_buckets, key=lambda b: int(b.split('-')[0].replace(',', '').rstrip('+'))).index(item[0]))],
            "",
            "| Platform used for profile evidence | Companies |",
            "| --- | ---: |",
            *[f"| {platform} | {count} |" for platform, count in sorted(profile_platform_counts.items())],
            "",
            "### Verification-status changes in the profile run",
            "",
            *(
                [f"- {c['name']}: {c['verification_status_change_note']}" for c in profile_status_changes]
                or ["- None. No company met the documented upgrade criteria or required a downgrade."]
            ),
            "",
            "### Company-wise profile completeness",
            "",
            f"Ten profile fields are counted: {', '.join(label for label, _ in profile_fields)}. Per-field reasons for gaps are in `company_research_profiles.csv` (`limitations`).",
            "",
            "| Company | Fields populated (of 10) | Missing |",
            "| --- | ---: | --- |",
            *[f"| {name} | {count} | {'; '.join(missing) or '—'} |" for name, count, missing in profile_completeness_rows],
            "",
            "## Field completeness",
            "",
            "| Field | Populated | Coverage |",
            "| --- | ---: | ---: |",
        ]
    )
    for field, count in accessed_field_counts.items():
        percentage = (100 * count / len(candidates)) if candidates else 0
        output.append(f"| {field} | {count}/{len(candidates)} | {percentage:.0f}% |")
    output.extend(
        [
            "",
            "## Duplicates and classification",
            "",
            f"- Duplicate slugs: {len(slug_duplicates)}.",
            f"- Duplicate company names: {len(name_duplicates)}.",
            f"- Duplicate website hosts: {len(domain_duplicates)}.",
            f"- Duplicate source URLs: {len(source_duplicates)}.",
            f"- Invalid industry/subcategory assignments: {sum('different industry' in error for error in errors)}.",
            "- Every candidate has one primary classification; no secondary classification is asserted.",
            "",
            "## Source access check",
            "",
            f"- Direct HTTP check succeeded: {http_successes}/{len(url_audit)} URLs (company and location-research pages).",
            f"- Direct HTTP check returned an error or failed: {http_failures}/{len(url_audit)} URLs.",
            "- A direct HTTP failure may reflect anti-bot controls, regional routing, or a stale URL; it is not silently treated as evidence. See `research/sources/source_url_http_audit.csv` for every audited company and location-research URL.",
            "- Page inspection outcomes and access dates are recorded in location-source notes; automated HTTP checks are a separate reachability check.",
            "",
            "| Company | HTTP result | Source URL |",
            "| --- | ---: | --- |",
        ]
    )
    for row in failed_urls:
        output.append(f"| {row['company_slug']} | {row['http_status']} | {row['source_url']} |")
    output.extend(
        [
            "",
            "## Database import readiness",
            "",
            f"**CSV mapping passes for the schema after migrations 001-006.** The {len(candidates)} source-supported official/public names populate required `companies.display_name`. `legal_name` is populated only from an exact parent-entity GLEIF record ({sum(bool(row['legal_name']) for row in companies)} companies); registration number and registration country remain empty and are not inferred.",
            "",
            "- Migration 002 makes `display_name` required, makes `legal_name` nullable, and uses the public name for generated normalization and duplicate prevention. Migrations 003-005 add location types, classification roles, `partially_verified`, profiles, business types, contacts and evidence tables; migration 006 adds the identity status and the profile-documentation view.",
            "- This validator checks CSV structure and modeled constraints; it does not apply migrations or import records. The PostgreSQL import is `npm run db:import` (see `docs/database/research-import.md`).",
            "- Research statuses map one-to-one to database statuses: VERIFIED -> verified, PARTIALLY_VERIFIED -> partially_verified, UNVERIFIED -> unverified, REJECTED -> rejected. Location- and profile-evidence history rows stay `pending` (evidence recorded, company status unchanged).",
            f"- Business types: {len(business_type_rows)} rows; public contacts: {len(contact_rows)}; field-level evidence: {len(field_evidence)} rows ({', '.join(f'{field}={count}' for field, count in sorted(Counter(row['field_name'] for row in field_evidence).items()))}). Every field-evidence row starts as `pending`; none inherits the company status.",
            "- Logo, LinkedIn, contact, and personal-contact fields are not fabricated. Public business contact fields are empty where not directly sourced.",
            "- `company_research_profiles.csv` maps to `company_profiles` (non-duplicated columns), `company_classifications.csv` to `company_subcategories`, `company_source_evidence.csv` to `company_source_evidence`; `source_url_http_audit.csv` is a research supplement only.",
            "- The remaining profile-data completeness gaps are reported above and do not violate current `companies` table constraints.",
            "",
            "## Structural validation",
            "",
            f"- Export row/foreign-key/enum/header checks: {'PASS' if not errors else 'FAIL'}.",
            f"- Location uniqueness, headquarters cardinality, country codes, and source relationships: {'PASS' if not errors else 'FAIL'}.",
            f"- Public-name mapping and post-migration company constraints: {'PASS' if not errors else 'FAIL'}.",
        ]
    )
    (RESEARCH / "reports" / "company_research_quality_report.md").write_text(
        "\n".join(output) + "\n", encoding="utf-8"
    )

    print(f"Structural validation: {'PASS' if not errors else 'FAIL'}")
    print(f"HTTP source audit: {http_successes}/{len(url_audit)} succeeded")
    print(f"Database import readiness after migrations 001-006: {'PASS' if not errors else 'FAIL'}")
    if errors:
        for error in errors:
            print(f"ERROR: {error}")
        raise SystemExit(1)


if __name__ == "__main__":
    main()
