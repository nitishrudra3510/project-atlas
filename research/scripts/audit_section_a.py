"""Phase 03 Section A: read-only quality audit of every company in PostgreSQL.

  python3 research/scripts/audit_section_a.py --database <name> --out <dir> [--check-websites]

Reads one REPEATABLE READ READ ONLY snapshot with psql (connection from the local socket or
PGHOST/PGUSER; no password is passed on the command line) and writes:
  <out>/company_status.csv   one row per company: identity, evidence, completeness and quality status
  <out>/findings.json        every finding, duplicate group and classification result
With --check-websites it also requests each company homepage once (robots.txt honoured for the
generic agent and for Claude-User; blocked pages are recorded, never bypassed).
Nothing is written to the database.
"""
import argparse, csv, json, re, subprocess, sys, urllib.parse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from assess_identity import core  # noqa: E402
from collect_company_evidence import ROOT, host_of, norm, registrable  # noqa: E402

PLACEHOLDER = re.compile(r"^\s*(see (text|below)|tbd|todo|n/?a|-)\b", re.I)
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$", re.I)
INDEPENDENT = {"Wikidata", "GLEIF LEI register"}

SNAPSHOT = r"""
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT json_build_object(
 'companies', (SELECT json_agg(row_to_json(c)) FROM (SELECT id, display_name, legal_name, website, description, registration_number,
     registration_country_code, verification_status, identity_status, identity_basis, identity_checked_at, normalized_name,
     alternative_names, parent_company_id, created_at::date AS created FROM companies) c),
 'profiles', (SELECT json_agg(row_to_json(p)) FROM company_profiles p),
 'documentation', (SELECT json_agg(row_to_json(d)) FROM company_profile_documentation d),
 'classifications', (SELECT json_agg(json_build_object('company_id', cs.company_id, 'role', cs.classification_role, 'industry', i.slug,
     'industry_id', i.id, 'subcategory', s.slug, 'sub_industry_id', s.industry_id, 'evidence_source_id', cs.evidence_source_id))
     FROM company_subcategories cs LEFT JOIN industries i ON i.id = cs.industry_id LEFT JOIN subcategories s ON s.id = cs.subcategory_id),
 'taxonomy', json_build_object('industries', (SELECT json_agg(slug) FROM industries), 'subcategories', (SELECT count(*) FROM subcategories)),
 'business_types', (SELECT json_agg(row_to_json(b)) FROM company_business_types b),
 'locations', (SELECT json_agg(json_build_object('id', id, 'company_id', company_id, 'location_type', location_type, 'country_code', country_code, 'primary', is_headquarters)) FROM company_locations),
 'offerings', (SELECT json_agg(json_build_object('id', id, 'company_id', company_id, 'name', name)) FROM products_services),
 'contacts', (SELECT json_agg(json_build_object('id', id, 'company_id', company_id, 'type', contact_type, 'value', value)) FROM company_contacts),
 'source_evidence', (SELECT json_agg(json_build_object('company_id', e.company_id, 'source_id', e.source_id, 'access', e.access_status,
     'platform', s.platform, 'type', s.source_type, 'url', s.url)) FROM company_source_evidence e JOIN research_sources s ON s.id = e.source_id),
 'field_evidence', (SELECT json_agg(json_build_object('company_id', company_id, 'field', field_name, 'value', field_value, 'source_id', source_id,
     'location_id', location_id, 'product_service_id', product_service_id, 'contact_id', contact_id, 'status', verification_status)) FROM company_field_evidence)
);
COMMIT;
"""


def load(database):
    out = subprocess.run(["psql", "--no-psqlrc", "-X", "-At", "-v", "ON_ERROR_STOP=1", "-d", database, "-c", SNAPSHOT.replace("\n", " ")],
                         capture_output=True, text=True, check=True).stdout
    return json.loads(next(line for line in out.splitlines() if line.startswith("{")))


def http_url(value):
    try:
        u = urllib.parse.urlparse(value or "")
        return u.scheme in ("http", "https") and "." in (u.hostname or "")
    except ValueError:
        return False


def check_websites(companies, cache):
    import socket, threading, urllib.robotparser, urllib.request
    socket.setdefaulttimeout(20)  # robots.txt reads have no timeout of their own
    lock = threading.Lock()
    done = json.loads(cache.read_text()) if cache.exists() else {}
    agent = "company-research-check/1.0"

    def one(c):
        url = c["website"]
        if url in done: return url, done[url]
        try:
            robots = urllib.robotparser.RobotFileParser(urllib.parse.urljoin(url, "/robots.txt")); robots.read()
            if not (robots.can_fetch(agent, url) and robots.can_fetch("Claude-User", url)): return url, "robots_disallowed"
        except Exception:
            pass  # no readable robots.txt: the homepage itself may be requested
        try:
            request = urllib.request.Request(url, headers={"User-Agent": agent, "Accept": "text/html"})
            with urllib.request.urlopen(request, timeout=20) as response:
                return url, f"{response.status} {registrable(host_of(response.geturl()))}"
        except urllib.error.HTTPError as error:
            return url, str(error.code)
        except Exception as error:
            return url, type(error).__name__

    with ThreadPoolExecutor(12) as pool:
        for n, (url, status) in enumerate(pool.map(one, companies), 1):
            with lock:
                done[url] = status
                if n % 50 == 0: cache.write_text(json.dumps(done, indent=0))  # an interrupted run resumes
    cache.write_text(json.dumps(done, indent=0))
    return done


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--database", required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--check-websites", action="store_true")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    db = load(args.database)
    C = db["companies"]; by_id = {c["id"]: c for c in C}
    group = lambda rows: defaultdict(list, {k: v for k, v in _group(rows).items()})
    prof = {p["company_id"]: p for p in db["profiles"]}; docs = {d["company_id"]: d for d in db["documentation"]}
    cls, bt, loc, off, con, sev, fev = (group(db[k] or []) for k in ("classifications", "business_types", "locations", "offerings", "contacts", "source_evidence", "field_evidence"))
    candidates = {c["slug"]: c for c in json.loads((ROOT / "companies" / "research-candidates.json").read_text())}
    cand_by_host = {host_of(c["website"]): c for c in candidates.values()}
    web = check_websites(C, args.out / "website_check.json") if args.check_websites else {}
    findings, rows = [], []
    flag = lambda c, kind, field, detail: findings.append({"company_id": c["id"], "company": c["display_name"], "kind": kind, "field": field, "detail": detail})

    for c in C:
        cid, p, d = c["id"], prof.get(c["id"]), docs.get(c["id"])
        sources = [s for s in sev[cid] if s["access"] == "accessed"]
        fe = defaultdict(list)
        for e in fev[cid]: fe[e["field"]].append(e)
        # Required fields and validity
        if not (c["display_name"] or "").strip(): flag(c, "missing_required", "display_name", "")
        if not http_url(c["website"]): flag(c, "invalid", "website", c["website"])
        if not (c["description"] or "").strip(): flag(c, "missing_required", "description", "")
        if not p: flag(c, "missing_required", "profile", "no profile row")
        primaries = [x for x in cls[cid] if x["role"] == "primary"]
        if len(primaries) != 1: flag(c, "classification", "primary", f"{len(primaries)} primary classifications")
        # Website ownership: an accessed official source on the company's own domain
        own = [s for s in sources if s["type"] in ("company_website", "filing")]
        if not own: flag(c, "unsupported", "website", "no accessed official-website source")
        elif not any(registrable(host_of(s["url"])) == registrable(host_of(c["website"])) for s in own):
            flag(c, "review", "website", "official sources are on other domains: " + ", ".join(sorted({registrable(host_of(s["url"])) for s in own})))
        # Identity rule: official website plus an independent source (Wikidata or GLEIF)
        independent = sorted({s["platform"] for s in sources if s["platform"] in INDEPENDENT})
        if c["identity_status"] == "verified":
            if not (c["identity_basis"] or "").strip() or PLACEHOLDER.match(c["identity_basis"]) or len(c["identity_basis"].strip()) < 25:
                flag(c, "invalid", "identity_basis", repr(c["identity_basis"]))
            if not own or not independent:
                flag(c, "identity_evidence_insufficient", "identity_status", "verified without " + ("an official-website source" if not own else "an independent source (Wikidata or GLEIF)"))
        # Every stored value needs field evidence from this company's own sources
        own_sources = {s["source_id"] for s in sources}
        for e in fev[cid]:
            if e["source_id"] not in own_sources: flag(c, "unsupported", e["field"], "evidence cites a source not accessed for this company")
        if p:
            for field, value in (("founded_year", p["founded_year"]), ("employee_range", p["employee_range"]), ("official_logo_url", p["official_logo_url"]),
                                 ("official_linkedin_url", p["official_linkedin_url"]), ("public_contact_url", p["public_contact_url"])):
                if value is None: continue
                ev = fe.get(field, [])
                if not ev: flag(c, "unsupported", field, f"value {value!r} has no field evidence")
                elif not any(str(x["value"]).strip().rstrip("/").lower() == str(value).strip().rstrip("/").lower() for x in ev):
                    flag(c, "evidence_mismatch", field, f"stored {value!r}, evidence {[x['value'] for x in ev]}")
            for field in ("careers_page_url", "product_website_url", "detailed_description", "mission_vision", "ownership_type"):
                if p.get(field): flag(c, "unsupported", field, f"value {str(p[field])[:80]!r}: no field-evidence type exists for this field")
            for field in ("main_business_activities", "target_customers", "specializations"):
                if p.get(field): flag(c, "unsupported", field, f"{len(p[field])} values: no field-evidence type exists for this field")
            logo = p["official_logo_url"]
            if logo and (not http_url(logo) or "linkedin.com" in (host_of(logo) or "")):
                flag(c, "invalid", "official_logo_url", f"{logo!r} is not an image address")
            li = p["official_linkedin_url"]
            if li and not re.match(r"^https?://([a-z]{2,3}\.)?(www\.)?linkedin\.com/(company|school|showcase)/[^/?#]+/?$", li, re.I):
                flag(c, "invalid", "official_linkedin_url", li)
            if p["founded_year"] is not None and not 1500 <= p["founded_year"] <= 2026: flag(c, "invalid", "founded_year", p["founded_year"])
            if p["employee_range"] and not p.get("employee_range_basis"): flag(c, "unsupported", "employee_range_basis", "range without a stated basis")
            if p["employee_range_basis"] and "linkedin" in p["employee_range_basis"].lower():
                flag(c, "unsupported", "employee_range", "basis is LinkedIn, which the research does not access")
        if c["legal_name"] and not fe.get("legal_name"): flag(c, "unsupported", "legal_name", f"{c['legal_name']!r} without registry evidence")
        if bt[cid] and not fe.get("business_type"): flag(c, "unsupported", "business_type", "no field evidence")
        if not bt[cid]: flag(c, "incomplete", "business_type", "no business type recorded")
        for x in loc[cid]:
            if not any(e["location_id"] == x["id"] for e in fe.get("location", [])): flag(c, "unsupported", "location", x["id"])
        for x in off[cid]:
            if not any(e["product_service_id"] == x["id"] for e in fe.get("product_service", [])): flag(c, "unsupported", "product_service", x["name"])
        for x in con[cid]:
            if not any(e["contact_id"] == x["id"] for e in fe.get("public_" + x["type"], [])): flag(c, "unsupported", "public_" + x["type"], x["value"])
            if x["type"] == "email" and not EMAIL.match(x["value"]): flag(c, "invalid", "public_email", x["value"])
            if x["type"] == "phone" and not 8 <= len(re.sub(r"\D", "", x["value"])) <= 15: flag(c, "invalid", "public_phone", x["value"])
        if web:
            status = web.get(c["website"], "")
            if not status.startswith("200"): flag(c, "website_check", "website", status)
            elif status.split()[1] != registrable(host_of(c["website"])): flag(c, "website_check", "website", f"redirects to another domain: {status}")
        mine = [f for f in findings if f["company_id"] == cid]
        kinds = {f["kind"] for f in mine}
        if c["identity_status"] != "verified": quality = "Identity not verified"
        elif "identity_evidence_insufficient" in kinds: quality = "Identity evidence insufficient"
        elif kinds & {"invalid", "unsupported", "evidence_mismatch", "missing_required", "classification"}: quality = "Verified identity; data issues"
        else: quality = "Verified identity; all stored values supported"
        rows.append({"company_id": cid, "company": c["display_name"], "website": c["website"], "in_research_candidates": "yes" if host_of(c["website"]) in cand_by_host else "no",
                     "identity_status": c["identity_status"], "independent_sources": ";".join(independent), "research_status": c["verification_status"],
                     "documentation": d["documentation_status"] if d else "", "documented_fields": d["documented_fields"] if d else "",
                     "missing_fields": ";".join(d["missing_fields"]) if d else "", "website_check": web.get(c["website"], "not run"),
                     "issues": ";".join(sorted(f"{f['kind']}:{f['field']}" for f in mine)), "quality_status": quality})

    # A3 duplicates: stable identifiers, names, websites
    qid = lambda cid: {m.group(0) for s in sev[cid] for m in [re.search(r"Q\d+$", s["url"])] if s["platform"] == "Wikidata" and m}
    lei = lambda cid: {s["url"].rsplit("/", 1)[-1] for s in sev[cid] if s["platform"] == "GLEIF LEI register"}
    keys = {"normalized name": lambda c: {c["normalized_name"]}, "name without legal form": lambda c: {core(c["display_name"])},
            "legal name": lambda c: {norm(c["legal_name"])} if c["legal_name"] else set(), "website host": lambda c: {host_of(c["website"])},
            "website domain": lambda c: {registrable(host_of(c["website"]))}, "LinkedIn page": lambda c: {(prof.get(c["id"]) or {}).get("official_linkedin_url", "") or ""} - {""},
            "Wikidata item": lambda c: qid(c["id"]), "LEI": lambda c: lei(c["id"]),
            "registration": lambda c: {f"{c['registration_country_code']}:{c['registration_number']}"} if c["registration_number"] else set(),
            "alternative name equals a name": lambda c: {core(n) for n in c["alternative_names"] or []}}
    pairs = defaultdict(set)
    for label, key in keys.items():
        seen = defaultdict(set)
        for c in C:
            for k in key(c) - {"", None}: seen[(label, k.rstrip("/").lower())].add(c["id"])
        if label == "alternative name equals a name":
            names = defaultdict(set)
            for c in C: names[core(c["display_name"])].add(c["id"])
            for (lab, k), ids in seen.items():
                for a in ids:
                    for b in names.get(k, ()):
                        if a != b: pairs[tuple(sorted((a, b)))].add(f"{lab}: {k}")
            continue
        for (lab, k), ids in seen.items():
            ids = sorted(ids)
            for i in range(len(ids)):
                for j in range(i + 1, len(ids)): pairs[(ids[i], ids[j])].add(f"{lab}: {k}")
    cores = sorted((core(c["display_name"]), c["id"]) for c in C)
    for i, (a, ida) in enumerate(cores):
        for b, idb in cores[i + 1:]:
            if len(a) >= 4 and SequenceMatcher(None, a, b).ratio() >= 0.9 and a != b: pairs[tuple(sorted((ida, idb)))].add(f"similar names: {a} / {b}")
    for c in C:
        parent = c.get("parent_company_id")
        if parent: pairs[tuple(sorted((c["id"], parent)))].add("parent company link")
    slug_of = {}
    for c in C:
        cand = cand_by_host.get(host_of(c["website"]))
        slug_of[c["id"]] = cand["slug"] if cand else None
    decided = {frozenset(l.split("|")[:2]): l.split("|")[2:] for l in (ROOT / "expansion" / "duplicate_decisions.txt").read_text().splitlines() if l and l[0] != "#"}
    dupes = []
    for (a, b), why in sorted(pairs.items(), key=lambda x: (by_id[x[0][0]]["display_name"], by_id[x[0][1]]["display_name"])):
        decision = decided.get(frozenset((slug_of[a], slug_of[b])))
        dupes.append({"a": by_id[a]["display_name"], "a_id": a, "b": by_id[b]["display_name"], "b_id": b, "shared": sorted(why),
                      "decision": decision[0] if decision else "not yet decided", "reason": decision[1] if decision else ""})

    # A4 classifications
    industries = set(db["taxonomy"]["industries"]); cls_findings = []
    for c in C:
        rows_c = cls[c["id"]]
        subs = [x["subcategory"] for x in rows_c]
        if len(subs) != len(set(subs)): cls_findings.append((c, "duplicate subcategory"))
        for x in rows_c:
            if x["industry"] not in industries or x["subcategory"] is None: cls_findings.append((c, f"unknown taxonomy value {x}"))
            if x["sub_industry_id"] != x["industry_id"]: cls_findings.append((c, f"subcategory {x['subcategory']} is not in industry {x['industry']}"))
            if not x["evidence_source_id"]: cls_findings.append((c, f"{x['role']} classification {x['subcategory']} has no evidence source"))
            elif x["evidence_source_id"] not in {s["source_id"] for s in sev[c["id"]] if s["access"] == "accessed"}:
                cls_findings.append((c, f"{x['role']} classification {x['subcategory']} cites a source not accessed for this company"))
        cand = candidates.get(slug_of[c["id"]] or "")
        primary = next((x for x in rows_c if x["role"] == "primary"), None)
        if cand and primary and cand.get("subcategory") != primary["subcategory"]:
            cls_findings.append((c, f"primary {primary['subcategory']} differs from the research record ({cand.get('subcategory')})"))
        if not cand and primary: cls_findings.append((c, f"no research record; primary {primary['industry']}/{primary['subcategory']} needs review"))
    # Business type and industry combinations that are rare enough to read by hand
    combo = Counter((t["business_type"], next((x["industry"] for x in cls[t["company_id"]] if x["role"] == "primary"), None)) for t in db["business_types"])
    review = []
    for t in db["business_types"]:
        ind = next((x["industry"] for x in cls[t["company_id"]] if x["role"] == "primary"), None)
        if (t["business_type"] == "Manufacturer" and ind in {"it-software-development", "saas-technology-products", "digital-marketing-advertising", "business-consulting", "legal-professional-services", "hr-recruitment", "education-edtech"}) or \
           (t["business_type"] == "Consulting" and ind in {"manufacturing-industrial", "e-commerce-retail", "logistics-supply-chain"}) or \
           (t["business_type"] == "SaaS" and ind in {"business-consulting", "legal-professional-services", "real-estate-construction", "hospitality-tourism", "manufacturing-industrial"} and combo[(t["business_type"], ind)] <= 3):
            c = by_id[t["company_id"]]; review.append({"company": c["display_name"], "company_id": c["id"], "business_type": t["business_type"], "industry": ind, "description": c["description"]})

    with (args.out / "company_status.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(sorted(rows, key=lambda r: r["company"].lower()))
    summary = {"companies": len(C), "taxonomy": db["taxonomy"] | {"industries": len(industries)}, "quality_status": Counter(r["quality_status"] for r in rows),
               "identity": Counter(c["identity_status"] for c in C), "documentation": Counter(r["documentation"] for r in rows),
               "missing_fields": Counter(m for r in rows for m in r["missing_fields"].split(";") if m),
               "finding_kinds": Counter((f["kind"], f["field"]) for f in findings).most_common(), "duplicate_pairs": len(dupes),
               "undecided_pairs": sum(d["decision"] == "not yet decided" for d in dupes), "classification_findings": len(cls_findings),
               "website_check": Counter(v.split()[0] if v[:1].isdigit() else v for v in web.values()) if web else "not run"}
    (args.out / "findings.json").write_text(json.dumps({"summary": summary, "findings": findings, "duplicates": dupes,
        "classification_findings": [{"company": c["display_name"], "company_id": c["id"], "finding": f} for c, f in cls_findings],
        "type_industry_review": review}, indent=1, default=str), encoding="utf-8")
    print(json.dumps(summary, indent=1, default=str))


def _group(rows):
    out = defaultdict(list)
    for r in rows: out[r["company_id"]].append(r)
    return out


if __name__ == "__main__":
    main()
