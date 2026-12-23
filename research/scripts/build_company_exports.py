import csv
import json
import re
import uuid
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[2]
RESEARCH = ROOT / "research"
INPUT = RESEARCH / "companies" / "research-candidates.json"
ACCESS_DATE = "2026-12-17"
OFFICIAL_PLATFORM = "Official company website"
# Database enum for research_sources.source_type (migration 001).
SOURCE_TYPES = {"registry", "company_website", "filing", "news", "other"}
# Database enum for company_locations.location_type (migration 003).
LOCATION_TYPES = {"headquarters", "regional_headquarters", "operating_office", "registered_office", "other"}
# A parenthetical country/regional headquarters label, e.g. "Sydney (APJ HQ)".
REGIONAL_HQ_LABEL = re.compile(r"\((?:[^()]*\s)?(?:HQ|headquarters)\)$", re.IGNORECASE)
# Research status -> database status (migration 003 adds partially_verified).
COMPANY_STATUS = {
    "VERIFIED": "verified",
    "PARTIALLY_VERIFIED": "partially_verified",
    "UNVERIFIED": "unverified",
    "REJECTED": "rejected",
}
OFFICIAL_PLATFORMS = {OFFICIAL_PLATFORM, "Official company filing"}


def location_type(location: dict, slug: str) -> str:
    """Explicit research type, else a rule that never infers a headquarters."""
    explicit = location.get("location_type")
    if explicit is not None and explicit not in LOCATION_TYPES:
        raise ValueError(f"{slug}:{location['key']} has invalid location_type {explicit}")
    if location["is_headquarters"]:
        if explicit not in (None, "headquarters"):
            raise ValueError(f"{slug}:{location['key']} is the primary headquarters but typed {explicit}")
        return "headquarters"
    if explicit:
        return explicit
    name = location["location_name"]
    if "registered office" in name.lower():
        return "registered_office"
    if REGIONAL_HQ_LABEL.search(name):
        return "regional_headquarters"
    if re.search(r"\b(hq\d*|headquarters)\b", name, re.IGNORECASE):
        raise ValueError(f"{slug}:{location['key']} mentions a headquarters; set location_type explicitly")
    return "operating_office"


def evidence_basis(source_type: str, platform: str, basis_text: str = "") -> str:
    if basis_text:
        if basis_text.startswith("Official disclosure"):
            return "official_disclosure"
        if basis_text.startswith("Registry"):
            return "registry"
        if basis_text.startswith("Third-party"):
            return "third_party"
        raise ValueError(f"Unrecognised basis text: {basis_text}")
    if source_type == "registry":
        return "registry"
    if platform in OFFICIAL_PLATFORMS:
        return "official_disclosure"
    return "third_party"


def source_meta(source: dict, candidate: dict) -> dict[str, str]:
    """Optional per-source metadata; defaults reproduce the original exports exactly."""
    source_type = source.get("source_type", "company_website")
    if source_type not in SOURCE_TYPES:
        raise ValueError(f"{candidate['slug']}:{source['key']} has invalid source_type {source_type}")
    return {
        "source_type": source_type,
        "platform": source.get("platform", OFFICIAL_PLATFORM),
        "publisher": source.get("publisher", candidate["name"]),
        "accessed_at": source.get("accessed_at", ACCESS_DATE),
    }


def stable_id(kind: str, key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"project-atlas:{kind}:{key}"))


def preserve_unmanaged_rows(
    existing_rows: list[dict[str, str]],
    generated_rows: list[dict[str, object]],
    replace_key: str,
    replace_values: set[str],
) -> list[dict[str, object]]:
    return [
        *[row for row in existing_rows if row.get(replace_key, "") not in replace_values],
        *generated_rows,
    ]


def write_csv(
    path: Path,
    headers: list[str],
    rows: list[dict[str, object]],
    *,
    replace_key: str,
    replace_values: set[str],
) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        with path.open(encoding="utf-8", newline="") as stream:
            existing_rows = list(csv.DictReader(stream))
        rows = preserve_unmanaged_rows(existing_rows, rows, replace_key, replace_values)
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=headers, lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    candidates = json.loads(INPUT.read_text(encoding="utf-8"))
    industry_rows = list(csv.DictReader((RESEARCH / "industries" / "industries.csv").open(encoding="utf-8")))
    subcategory_rows = list(
        csv.DictReader((RESEARCH / "industries" / "subcategories.csv").open(encoding="utf-8"))
    )
    industries = {row["slug"]: row["id"] for row in industry_rows}
    subcategories = {
        row["slug"]: row for row in subcategory_rows
    }

    companies = []
    profiles = []
    locations = []
    offerings = []
    sources = []
    verifications = []
    classifications = []
    company_subcategories = []
    evidence_rows = []
    business_types = []
    contacts = []
    field_claims = []

    for candidate in candidates:
        official_accessed_at = candidate.get("official_accessed_at", ACCESS_DATE)
        company_id = stable_id("company", candidate["slug"])
        source_id = stable_id("source", f"{candidate['slug']}:official-page")
        location_sources = candidate.get("location_sources", [])
        location_source_ids = [
            source_id
            if source.get("reuse_official_source")
            else stable_id("source", f"{candidate['slug']}:{source['key']}")
            for source in location_sources
        ]
        source_headquarters = [
            location
            for source in location_sources
            for location in source["locations"]
            if location["is_headquarters"]
        ]
        location_source_id_by_key = {
            source["key"]: source_id_value
            for source, source_id_value in zip(location_sources, location_source_ids, strict=True)
        }
        location_source_id_by_key["official-page"] = source_id
        profile_sources = candidate.get("profile_sources", [])
        profile_source_ids = [
            location_source_id_by_key[source["reuse_source_key"]]
            if source.get("reuse_source_key")
            else stable_id("source", f"{candidate['slug']}:{source['key']}")
            for source in profile_sources
        ]
        source_id_by_url = {
            source["url"]: source_id_value
            for source, source_id_value in zip(profile_sources, profile_source_ids, strict=True)
        }
        source_id_by_url.setdefault(candidate["source_url"], source_id)
        for source, source_id_value in zip(location_sources, location_source_ids, strict=True):
            source_id_by_url.setdefault(source["url"], source_id_value)
        additional_offerings = candidate.get("additional_offerings", [])
        industry_id = industries[candidate["industry"]]
        subcategory = subcategories[candidate["subcategory"]]
        if subcategory["industry_id"] != industry_id:
            raise ValueError(f"{candidate['slug']} uses a subcategory from a different industry")

        research_status = candidate.get("research_verification_status", "PARTIALLY_VERIFIED")
        # The official-source review row records the research conclusion itself.
        database_status = COMPANY_STATUS[research_status]
        verification_status = database_status

        companies.append(
            {
                "id": company_id,
                "legal_name": candidate.get("legal_name", ""),
                "display_name": candidate["name"],
                "registration_number": "",
                "registration_country_code": "",
                "website": candidate["website"],
                "description": candidate["description"],
                "verification_status": database_status,
                # Identity is a separate conclusion (migration 006); it never changes the research status.
                "identity_status": candidate["identity_status"],
                "identity_basis": candidate["identity_basis"],
                "identity_checked_at": candidate["identity_checked_at"],
            }
        )

        profile_fields = {
            "company_id": company_id,
            "official_name": candidate["name"],
            "official_logo_url": candidate.get("official_logo_url", ""),
            "official_website_url": candidate["website"],
            "company_description": candidate["description"],
            "primary_industry_id": industry_id,
            "primary_subcategory_id": subcategory["id"],
            "products_offered": "; ".join(
                offering["name"]
                for offering in [
                    {"name": candidate["offering_name"], "offering_type": candidate.get("offering_type")},
                    *additional_offerings,
                ]
                if offering["offering_type"] == "product"
            ),
            "services_offered": "; ".join(
                offering["name"]
                for offering in [
                    {"name": candidate["offering_name"], "offering_type": candidate.get("offering_type")},
                    *additional_offerings,
                ]
                if offering["offering_type"] == "service"
            ),
            "headquarters_location": ", ".join(
                value
                for value in (
                    [
                        source_headquarters[0].get("locality", ""),
                        source_headquarters[0].get("region", ""),
                        source_headquarters[0].get("country_code", ""),
                    ]
                    if source_headquarters
                    else [
                        candidate.get("headquarters_city", ""),
                        candidate.get("headquarters_region", ""),
                        candidate.get("headquarters_country_code", ""),
                    ]
                )
                if value
            ),
            "other_operating_locations": "; ".join(
                location["locality"]
                for source in location_sources
                for location in source["locations"]
                if location_type(location, candidate["slug"]) != "headquarters" and location.get("locality")
            )
            or candidate.get("other_operating_locations", ""),
            "founded_year": candidate.get("founded_year", ""),
            "founded_year_basis": candidate.get("founded_year_basis", ""),
            "employee_range": candidate.get("employee_range", ""),
            "employee_range_basis": candidate.get("employee_range_basis", ""),
            "employee_count_as_stated": candidate.get("employee_count_as_stated", ""),
            "business_type": candidate.get("business_type", ""),
            "official_logo_source_url": candidate.get("official_logo_source_url", ""),
            "official_linkedin_url": candidate.get("official_linkedin_url", ""),
            "public_contact_url": candidate.get("public_contact_url", ""),
            "public_email": candidate.get("public_email", ""),
            "public_phone": candidate.get("public_phone", ""),
            "public_contact_notes": "; ".join(
                f"{label}: {candidate[key]}"
                for key, label in (("public_email_note", "Email"), ("public_phone_note", "Phone"))
                if candidate.get(key)
            ),
            "research_verification_status": research_status,
            "profile_evidence_source_ids": ";".join(
                dict.fromkeys([source_id, *location_source_ids, *profile_source_ids])
            ),
            "field_source_ids": "; ".join(
                f"{field}={source_id_by_url[url]}"
                for field, url in candidate.get("profile_field_sources", {}).items()
            ),
        }
        limitations = []
        field_notes = candidate.get("profile_field_notes", {})
        for field, label in [
            ("headquarters_city", "Headquarters"),
            ("founded_year", "Founded year"),
            ("employee_range", "Employee range"),
            ("business_type", "Business type"),
            ("official_logo_url", "Official logo URL"),
            ("official_linkedin_url", "Official LinkedIn"),
            ("public_contact_url", "Public business contact"),
            ("public_email", "Public business email"),
            ("public_phone", "Public business phone"),
        ]:
            if not candidate.get(field):
                if field == "headquarters_city" and candidate.get(
                    "headquarters_research_note"
                ):
                    limitations.append(candidate["headquarters_research_note"])
                elif field == "headquarters_city" and source_headquarters:
                    continue
                elif field in field_notes:
                    limitations.append(f"{label} not established: {field_notes[field]}")
                elif field in ("public_email", "public_phone") and "profile_sources" in candidate:
                    limitations.append(f"{label} not published on the inspected official pages")
                else:
                    limitations.append(f"{label} not established from the accessed source")
        if candidate.get("profile_conflict_note"):
            limitations.append(candidate["profile_conflict_note"])
        profile_fields["limitations"] = "; ".join(limitations)
        profiles.append(profile_fields)

        country_code = candidate.get("headquarters_country_code")
        if country_code:
            locations.append(
                {
                    "id": stable_id("location", f"{candidate['slug']}:headquarters"),
                    "company_id": company_id,
                    "location_name": "Headquarters",
                    "address_line_1": "",
                    "address_line_2": "",
                    "locality": candidate.get("headquarters_city", ""),
                    "region": candidate.get("headquarters_region", ""),
                    "postal_code": "",
                    "country_code": country_code,
                    "is_headquarters": "true",
                    "location_type": "headquarters",
                }
            )
        location_sources_by_id = (
            {stable_id("location", f"{candidate['slug']}:headquarters"): [source_id]} if country_code else {}
        )
        location_indexes = {row["id"]: index for index, row in enumerate(locations)}
        reused_location_notes = [
            source["notes"]
            for source in location_sources
            if source.get("reuse_official_source")
        ]
        combined_source_notes = " ".join([candidate["facts"], *reused_location_notes])
        for location_source, location_source_id in zip(
            location_sources, location_source_ids, strict=True
        ):
            location_url = location_source["url"]
            location_domain = urlparse(location_url).hostname.lower().removeprefix("www.")
            for location in location_source["locations"]:
                location_id = stable_id(
                    "location", f"{candidate['slug']}:{location['key']}"
                )
                location_row = {
                    "id": location_id,
                    "company_id": company_id,
                    "location_name": location["location_name"],
                    "address_line_1": location.get("address_line_1", ""),
                    "address_line_2": location.get("address_line_2", ""),
                    "locality": location.get("locality", ""),
                    "region": location.get("region", ""),
                    "postal_code": location.get("postal_code", ""),
                    "country_code": location["country_code"],
                    "is_headquarters": str(location["is_headquarters"]).lower(),
                    "location_type": location_type(location, candidate["slug"]),
                }
                if location_id in location_indexes:
                    # A later source replaces the row; only that source's evidence applies.
                    locations[location_indexes[location_id]] = location_row
                    location_sources_by_id[location_id] = [location_source_id]
                else:
                    location_sources_by_id.setdefault(location_id, []).append(location_source_id)
                    location_indexes[location_id] = len(locations)
                    locations.append(location_row)

            if location_source.get("reuse_official_source"):
                continue
            location_notes = location_source["notes"]
            meta = source_meta(location_source, candidate)
            sources.append(
                {
                    "id": location_source_id,
                    "name": location_source["title"],
                    "source_type": meta["source_type"],
                    "url": location_url,
                    "publisher": meta["publisher"],
                    "published_at": "",
                    "accessed_at": meta["accessed_at"],
                    "notes": location_notes,
                }
            )
            verifications.append(
                {
                    "id": stable_id(
                        "verification",
                        f"{candidate['slug']}:{location_source['key']}",
                    ),
                    "company_id": company_id,
                    "source_id": location_source_id,
                    "reviewed_by": "",
                    "status": "pending",
                    "notes": f"{'Identity' if location_source.get('purpose') == 'identity' else 'Location'} evidence only; overall company verification status unchanged. {location_notes}",
                    "verified_at": "",
                }
            )
            evidence_rows.append(
                {
                    "company_id": company_id,
                    "source_id": location_source_id,
                    "source_title": location_source["title"],
                    "source_url": location_url,
                    "source_domain": location_domain,
                    "source_type": meta["source_type"],
                    "accessed_at": meta["accessed_at"],
                    "information_supported": location_notes,
                    "evidence_notes": location_notes,
                    "source_quality": location_source["source_quality"],
                    "access_status": "accessed",
                    "platform": meta["platform"],
                }
            )

        location_rows_by_id = {row["id"]: row for row in locations if row["company_id"] == company_id}
        for location_id, location_source_id_values in location_sources_by_id.items():
            row = location_rows_by_id[location_id]
            for location_source_id in location_source_id_values:
                field_claims.append(
                    {
                        "slug": candidate["slug"],
                        "company_id": company_id,
                        "field_name": "location",
                        "field_value": ", ".join(
                            value
                            for value in (row["location_name"], row["address_line_1"], row["locality"], row["region"], row["country_code"])
                            if value
                        ),
                        "source_id": location_source_id,
                        "location_id": location_id,
                    }
                )

        if candidate.get("offering_name"):
            field_claims.append(
                {
                    "slug": candidate["slug"],
                    "company_id": company_id,
                    "field_name": "product_service",
                    "field_value": candidate["offering_name"],
                    "source_id": source_id,
                    "product_service_id": stable_id("offering", f"{candidate['slug']}:primary"),
                }
            )
            offerings.append(
                {
                    "id": stable_id("offering", f"{candidate['slug']}:primary"),
                    "company_id": company_id,
                    "name": candidate["offering_name"],
                    "description": candidate.get("offering_description", ""),
                    "offering_type": candidate["offering_type"],
                }
            )
        for offering in additional_offerings:
            offerings.append(
                {
                    "id": stable_id("offering", f"{candidate['slug']}:{offering['key']}"),
                    "company_id": company_id,
                    "name": offering["name"],
                    "description": offering["description"],
                    "offering_type": offering["offering_type"],
                }
            )
            field_claims.append(
                {
                    "slug": candidate["slug"],
                    "company_id": company_id,
                    "field_name": "product_service",
                    "field_value": offering["name"],
                    "source_id": source_id_by_url[offering["source_url"]],
                    "product_service_id": stable_id("offering", f"{candidate['slug']}:{offering['key']}"),
                }
            )
        for business_type in [value.strip() for value in candidate.get("business_type", "").split(";") if value.strip()]:
            business_types.append({"company_id": company_id, "business_type": business_type})
        contact_ids = {}
        for field, contact_type, note_key in (
            ("public_email", "email", "public_email_note"),
            ("public_phone", "phone", "public_phone_note"),
        ):
            if candidate.get(field):
                if not candidate.get(note_key):
                    raise ValueError(f"{candidate['slug']} has {field} without a label note")
                contact_ids[field] = stable_id("contact", f"{candidate['slug']}:{contact_type}")
                contacts.append(
                    {
                        "id": contact_ids[field],
                        "company_id": company_id,
                        "location_id": "",
                        "contact_type": contact_type,
                        "value": candidate[field],
                        "label": candidate[note_key],
                    }
                )
        for field, url in candidate.get("profile_field_sources", {}).items():
            if field == "products_services":
                continue  # recorded per offering above, from each offering's own source
            value = candidate.get(field, "")
            if not value:
                raise ValueError(f"{candidate['slug']} cites a source for empty field {field}")
            notes = ""
            if field == "founded_year":
                notes = candidate.get("founded_year_basis", "")
            elif field == "employee_range":
                notes = "; ".join(
                    part
                    for part in (
                        candidate.get("employee_range_basis", ""),
                        f"Stated: {candidate['employee_count_as_stated']}" if candidate.get("employee_count_as_stated") else "",
                    )
                    if part
                )
            field_claims.append(
                {
                    "slug": candidate["slug"],
                    "company_id": company_id,
                    "field_name": field,
                    "field_value": str(value),
                    "source_id": source_id_by_url[url],
                    "contact_id": contact_ids.get(field, ""),
                    "basis_text": candidate.get(f"{field}_basis", "")
                    if field in ("founded_year", "employee_range")
                    else "",
                    "evidence_notes": notes,
                }
            )
        for profile_source, profile_source_id in zip(profile_sources, profile_source_ids, strict=True):
            profile_url = profile_source["url"]
            profile_domain = urlparse(profile_url).hostname.lower().removeprefix("www.")
            supported = "; ".join(profile_source["fields"])
            if profile_source.get("reuse_source_key"):
                reused = next(
                    (s for s in location_sources if s["key"] == profile_source["reuse_source_key"]),
                    None,
                )
                meta = (
                    source_meta(reused, candidate)
                    if reused and not reused.get("reuse_official_source")
                    else {"source_type": "company_website", "platform": OFFICIAL_PLATFORM}
                )
                evidence_rows.append(
                    {
                        "company_id": company_id,
                        "source_id": profile_source_id,
                        "source_title": reused["title"] if reused else candidate["source_title"],
                        "source_url": profile_url,
                        "source_domain": profile_domain,
                        "source_type": meta["source_type"],
                        "accessed_at": profile_source["accessed_at"],
                        "information_supported": f"Profile fields: {supported}",
                        "evidence_notes": profile_source["notes"],
                        "source_quality": reused["source_quality"] if reused else "high",
                        "access_status": "accessed",
                        "platform": meta["platform"],
                    }
                )
                continue
            meta = source_meta(profile_source, candidate)
            sources.append(
                {
                    "id": profile_source_id,
                    "name": profile_source["title"],
                    "source_type": meta["source_type"],
                    "url": profile_url,
                    "publisher": meta["publisher"],
                    "published_at": "",
                    "accessed_at": meta["accessed_at"],
                    "notes": f"Profile evidence ({supported}). {profile_source['notes']}",
                }
            )
            verifications.append(
                {
                    "id": stable_id("verification", f"{candidate['slug']}:{profile_source['key']}"),
                    "company_id": company_id,
                    "source_id": profile_source_id,
                    "reviewed_by": "",
                    "status": "pending",
                    "notes": f"Profile evidence only; overall company verification status is recorded on the official-source row. {profile_source['notes']}",
                    "verified_at": "",
                }
            )
            evidence_rows.append(
                {
                    "company_id": company_id,
                    "source_id": profile_source_id,
                    "source_title": profile_source["title"],
                    "source_url": profile_url,
                    "source_domain": profile_domain,
                    "source_type": meta["source_type"],
                    "accessed_at": meta["accessed_at"],
                    "information_supported": f"Profile fields: {supported}",
                    "evidence_notes": profile_source["notes"],
                    "source_quality": profile_source["source_quality"],
                    "access_status": "accessed",
                    "platform": meta["platform"],
                }
            )

        parsed_url = urlparse(candidate["source_url"])
        source_domain = parsed_url.hostname.lower().removeprefix("www.")
        sources.append(
            {
                "id": source_id,
                "name": candidate["source_title"],
                "source_type": "company_website",
                "url": candidate["source_url"],
                "publisher": candidate["name"],
                "published_at": "",
                "accessed_at": official_accessed_at,
                "notes": combined_source_notes,
            }
        )
        verifications.append(
            {
                "id": stable_id("verification", f"{candidate['slug']}:official-source"),
                "company_id": company_id,
                "source_id": source_id,
                "reviewed_by": "",
                "status": verification_status,
                "notes": f"{research_status}: {combined_source_notes}",
                "verified_at": official_accessed_at if database_status == "verified" else "",
            }
        )
        company_subcategories.append(
            {
                "company_id": company_id,
                "industry_id": industry_id,
                "subcategory_id": subcategory["id"],
            }
        )
        classifications.append(
            {
                "company_id": company_id,
                "industry_id": industry_id,
                "subcategory_id": subcategory["id"],
                "classification_role": "primary",
                "evidence_source_id": source_id,
            }
        )
        evidence_rows.append(
            {
                "company_id": company_id,
                "source_id": source_id,
                "source_title": candidate["source_title"],
                "source_url": candidate["source_url"],
                "source_domain": source_domain,
                "source_type": "company_website",
                "accessed_at": official_accessed_at,
                "information_supported": combined_source_notes,
                "evidence_notes": combined_source_notes,
                "source_quality": (
                    "limited"
                    if candidate["slug"] == "jll"
                    else "high"
                    if research_status == "VERIFIED"
                    else "medium"
                ),
                "access_status": "accessed",
                "platform": OFFICIAL_PLATFORM,
            }
        )

    source_rows_by_id = {row["id"]: row for row in sources}
    platform_by_source = {row["source_id"]: row["platform"] for row in evidence_rows}
    field_evidence = {}
    for claim in field_claims:
        source_row = source_rows_by_id[claim["source_id"]]
        reference = claim.get("location_id") or claim.get("product_service_id") or claim.get("contact_id") or ""
        evidence_id = stable_id(
            "field-evidence", f"{claim['slug']}:{claim['field_name']}:{claim['source_id']}:{reference}"
        )
        if evidence_id in field_evidence:
            raise ValueError(f"Duplicate field evidence {claim['slug']}:{claim['field_name']}:{reference}")
        field_evidence[evidence_id] = {
            "id": evidence_id,
            "company_id": claim["company_id"],
            "field_name": claim["field_name"],
            "field_value": claim["field_value"],
            "source_id": claim["source_id"],
            "location_id": claim.get("location_id", ""),
            "product_service_id": claim.get("product_service_id", ""),
            "contact_id": claim.get("contact_id", ""),
            "basis": evidence_basis(
                source_row["source_type"], platform_by_source[claim["source_id"]], claim.get("basis_text", "")
            ),
            "evidence_notes": claim.get("evidence_notes", ""),
            # Field claims are sourced but not individually reviewed; never inherited from the company status.
            "verification_status": "pending",
            "accessed_at": source_row["accessed_at"],
        }

    generated_company_ids = {row["id"] for row in companies}
    generated_source_ids = {row["id"] for row in sources}

    write_csv(
        RESEARCH / "companies" / "companies.csv",
        [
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
        companies,
        replace_key="id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "companies" / "company_research_profiles.csv",
        [
            "company_id",
            "official_name",
            "official_logo_url",
            "official_website_url",
            "company_description",
            "primary_industry_id",
            "primary_subcategory_id",
            "products_offered",
            "services_offered",
            "headquarters_location",
            "other_operating_locations",
            "founded_year",
            "founded_year_basis",
            "employee_range",
            "employee_range_basis",
            "employee_count_as_stated",
            "business_type",
            "official_logo_source_url",
            "official_linkedin_url",
            "public_contact_url",
            "public_email",
            "public_phone",
            "public_contact_notes",
            "research_verification_status",
            "profile_evidence_source_ids",
            "field_source_ids",
            "limitations",
        ],
        profiles,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "companies" / "company_locations.csv",
        [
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
        locations,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "companies" / "company_business_types.csv",
        ["company_id", "business_type"],
        business_types,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "companies" / "company_contacts.csv",
        ["id", "company_id", "location_id", "contact_type", "value", "label"],
        contacts,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "sources" / "company_field_evidence.csv",
        [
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
        list(field_evidence.values()),
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "companies" / "company_offerings.csv",
        ["id", "company_id", "name", "description", "offering_type"],
        offerings,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "companies" / "company_subcategories.csv",
        ["company_id", "industry_id", "subcategory_id"],
        company_subcategories,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "companies" / "company_classifications.csv",
        [
            "company_id",
            "industry_id",
            "subcategory_id",
            "classification_role",
            "evidence_source_id",
        ],
        classifications,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "sources" / "research_sources.csv",
        [
            "id",
            "name",
            "source_type",
            "url",
            "publisher",
            "published_at",
            "accessed_at",
            "notes",
        ],
        sources,
        replace_key="id",
        replace_values=generated_source_ids,
    )
    write_csv(
        RESEARCH / "sources" / "company_source_evidence.csv",
        [
            "company_id",
            "source_id",
            "source_title",
            "source_url",
            "source_domain",
            "source_type",
            "accessed_at",
            "information_supported",
            "evidence_notes",
            "source_quality",
            "access_status",
            "platform",
        ],
        evidence_rows,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    write_csv(
        RESEARCH / "verification" / "verification_history.csv",
        [
            "id",
            "company_id",
            "source_id",
            "reviewed_by",
            "status",
            "notes",
            "verified_at",
        ],
        verifications,
        replace_key="company_id",
        replace_values=generated_company_ids,
    )
    print(
        f"Wrote {len(companies)} company rows, {len(sources)} sources, "
        f"{len(locations)} evidenced locations, {len(offerings)} offerings, "
        f"{len(business_types)} business types, {len(contacts)} contacts, and {len(field_evidence)} field-evidence rows."
    )


if __name__ == "__main__":
    main()
