"""Shortlists collected leads for review, and turns reviewed ones into candidate records.

  shortlist <industry> --work DIR   print verified-identity leads with the evidence a reviewer needs
  apply --work DIR                  append reviewed companies (research/expansion/reviewed_*.txt) to
                                    research-candidates.json and write the evidence and rejection logs

Review line: slug|P or S|offering|business-type codes|description   (optional 6th field: other subcategory)
The first 100 records of research-candidates.json are never touched by this script.
"""
import argparse, csv, json, re
from collections import Counter
from difflib import SequenceMatcher
from pathlib import Path
from assess_identity import Evidence, core, live, similar
from collect_company_evidence import ROOT, host_of, leads, norm, registrable
import extract_company_facts as facts

CANDIDATES = ROOT / "companies" / "research-candidates.json"
TYPES = {"B": "B2B", "C": "B2C", "S": "SaaS", "M": "Marketplace", "V": "Service-based", "P": "Product-based", "K": "Consulting", "F": "Manufacturer", "L": "Platform business", "R": "Retail", "G": "Public service"}


def taxonomy():
    rows = {r["id"]: r["slug"] for r in csv.DictReader((ROOT / "industries" / "industries.csv").open())}
    return {r["slug"]: rows[r["industry_id"]] for r in csv.DictReader((ROOT / "industries" / "subcategories.csv").open())}


class Keys:
    """Every identifier two records could share. A hit is a duplicate or must be explained."""
    def __init__(self): self.seen = {}
    def of(self, lead, ev):
        item = ev["item"]; keys = {("public name", norm(lead["name"])), ("name without legal form", core(lead["name"])), ("website domain", registrable(ev["host"]))}
        if ev["qid"]: keys.add(("Wikidata item", ev["qid"]))
        if ev["gleif"]: keys |= {("LEI", ev["gleif"]["lei"]), ("legal name", norm(ev["gleif"]["entity"]["legalName"]["name"]))}
        for alias in item.get("aliases", []):
            if len(norm(alias)) >= 5: keys.add(("alias", norm(alias)))
        return {(kind, value) for kind, value in keys if value}  # names in other scripts normalise to nothing
    def clash(self, keys):
        names = {"public name", "name without legal form", "alias", "legal name"}
        for kind, value in sorted(keys):
            for other in (names if kind in names else {kind}):
                if {kind, other} == {"alias", "name without legal form"}: continue  # "Compass" is not "Compass Group"
                if kind == "alias" and other == "alias": continue  # shared aliases alone (tickers, acronyms) prove nothing
                if (other, value) in self.seen: return f"{kind} '{value}' equals {other} of", self.seen[(other, value)]
        return None
    def add(self, slug, keys):
        for key in keys: self.seen.setdefault(key, slug)


def build(lead, ev, review, places, cities):
    slug, name = lead["slug"], lead["name"]; home = ev["pages"]["home"]; today = ev["accessed_at"]
    url = home["final_url"].split("?")[0].split("#")[0]; ev["wikidata_url"] = f"https://www.wikidata.org/wiki/{ev['qid']}" if ev["qid"] else ""
    quote = home["description"] or home["text"][:240]
    record = {
        "slug": slug, "name": name, "industry": review["industry"], "subcategory": review["sub"], "website": f"https://{re.sub(r'^https?://', '', home['final_url']).split('/')[0]}/",
        "source_title": home["title"] or f"{name} homepage", "source_url": url, "official_accessed_at": today,
        "description": review["description"], "offering_type": {"P": "product", "S": "service"}[review["type"]], "offering_name": review["offering"], "offering_description": "",
        "facts": f"Official homepage retrieved by script on {today} (HTTP 200); it names {name}. Page title: \"{home['title']}\". Site text: \"{quote[:300]}\".",
        "business_type": ";".join(TYPES[c] for c in review["codes"]), "business_type_basis": "Classified from the offering shown on the official homepage",
        "research_verification_status": "PARTIALLY_VERIFIED", "added_in_run": "execution7", "run_log": {"execution7": today}, "profile_field_notes": {},
    }
    sources, used, fields = [], {}, {}
    def cite(field, page_url): used.setdefault(page_url, []).append(field); fields[field] = page_url
    for field in ("website", "description", "business_type"): cite(field, url)
    wd, reg, note = facts.headquarters(ev, places, cities); conflicts = [note] if note else []
    if ev["gleif"]:
        g = ev["gleif"]; own = reg; reg = reg or g["entity"]["headquartersAddress"]; lines = reg.get("addressLines") or []; region = (reg.get("region") or "").split("-", 1)[-1]
        city = reg["city"] if reg["city"].isascii() or not wd else wd[0]; city = wd[0] if wd and SequenceMatcher(None, norm(wd[0]), norm(city)).ratio() > 0.85 else city  # register typing errors
        city = city.title() if city.isupper() and len(city) > 3 else city
        api_url = f"https://api.gleif.org/api/v1/lei-records/{g['lei']}"; legal = g["entity"]["legalName"]["name"]
        sources.append({"key": f"gleif-{g['lei'].lower()}", "title": f"GLEIF LEI record: {legal}", "url": api_url, "source_quality": "high" if g["registration"]["status"] == "ISSUED" else "medium",
            "notes": f"GLEIF LEI record {g['lei']} for {legal} (entity ACTIVE, registration {g['registration']['status']}, last updated {g['registration']['lastUpdateDate'][:10]}) reports headquarters address: {', '.join([*lines, reg['city'], reg.get('postalCode') or '', reg['country']])}.",
            "source_type": "registry", "platform": "GLEIF LEI register", "publisher": "Global Legal Entity Identifier Foundation (GLEIF)", "accessed_at": g["accessed_at"],
            "locations": [{"key": "headquarters-registry", "location_name": "Headquarters", "address_line_1": lines[0] if lines else "", "address_line_2": ", ".join(lines[1:]), "locality": city, "region": region, "postal_code": reg.get("postalCode") or "", "country_code": reg["country"], "is_headquarters": True, "added_in_run": "execution7"}] if own else [], **({} if own else {"purpose": "identity"})}); reg = own
        record.update(legal_name=legal, legal_name_source_key=f"gleif-{g['lei'].lower()}", legal_name_note=f"Legal name of LEI {g['lei']} in the GLEIF register."); fields["legal_name"] = api_url
    if ev["qid"]:
        place = [] if reg or not wd else [{"key": "headquarters-wikidata", "location_name": "Headquarters", "locality": wd[0], "country_code": wd[1], "is_headquarters": True, "added_in_run": "execution7"}]
        sources.append({"key": "wikidata", "title": f"Wikidata: {ev['item']['label']} ({ev['qid']})", "url": ev["wikidata_url"], "source_quality": "medium", "source_type": "other", "platform": "Wikidata", "publisher": "Wikidata contributors (CC0)", "accessed_at": today, "locations": place, **({} if place else {"purpose": "identity"}),
            "notes": f"Wikidata item {ev['qid']} (\"{ev['item']['label']}\": {ev['item']['desc'] or 'no description'}), read through the Wikidata API, lists the same official website." + (f" Headquarters (P159): {wd[0]}, {wd[1]}." if place else "")})
    record["location_sources"] = sources
    if not wd and not reg: record["headquarters_research_note"] = "Headquarters not established: the sources inspected give no unambiguous headquarters"
    if note: record["headquarters_research_note"] = note if not (wd or reg) else ""
    year, basis, where, why, clash = facts.founded(ev)
    if clash: conflicts.append(clash); record["profile_field_notes"]["founded_year"] = "sources disagree, see the conflict note"
    if year: record.update(founded_year=year, founded_year_basis=f"{basis}; {why}" if basis == "Official disclosure" else basis); cite("founded_year", where)
    staff = facts.employees(ev)
    if staff: record.update(employee_range=staff[0], employee_count_as_stated=staff[1], employee_range_basis=staff[2]); cite("employee_range", staff[3])
    link = facts.linkedin(ev)
    if link: record["official_linkedin_url"] = link[0]; cite("official_linkedin_url", link[1])
    image = facts.logo(ev)
    if image: record.update(official_logo_url=image[0], official_logo_source_url=image[1]); cite("official_logo_url", image[1])
    contact = facts.contacts(ev)
    if "page" in contact: record["public_contact_url"] = contact["page"]; cite("public_contact_url", contact["page"])
    if "email" in contact: record.update(public_email=contact["email"][0], public_email_note="General business address linked on the official website"); cite("public_email", contact["email"][1])
    # sites may show a number for the visitor's own country (these pages were read from India)
    country = next((l["country_code"] for s in sources for l in s["locations"]), None)
    if "phone" in contact and not (contact["phone"][0].startswith("+91") and country != "IN"): record.update(public_phone=contact["phone"][0], public_phone_note="Phone number linked on the official contact page"); cite("public_phone", contact["phone"][1])
    record["profile_conflict_note"] = "; ".join(conflicts)
    clean = lambda u: u.split("#")[0]; titles = {clean(p["final_url"]): p for p in ev["pages"].values() if p.get("status") == 200}
    record["profile_field_sources"] = {k: (url if clean(v).split("?")[0] == url else clean(v)) for k, v in fields.items()}
    grouped = {}
    for field, where in record["profile_field_sources"].items():
        if field != "legal_name": grouped.setdefault(where, []).append(field)
    record["profile_sources"] = []
    for where, names in grouped.items():
        entry = {"url": where, "fields": names, "accessed_at": today, "added_in_run": "execution7", "notes": f"Retrieved on {today}; supports: {', '.join(names)}."}
        if where == url: entry["reuse_source_key"] = "official-page"
        elif where == ev["wikidata_url"]: entry["reuse_source_key"] = "wikidata"
        else: entry.update(key="profile-" + norm(where)[-40:], title=(titles.get(where) or next(p for u, p in titles.items() if u.split("?")[0] == where))["title"] or f"{name}: official page", source_type="company_website", platform="Official company website", publisher=name, source_quality="high")
        record["profile_sources"].append(entry)
    record["identity_status"] = "verified"; record["identity_checked_at"] = today; record["identity_basis"] = basis_text(name, ev)
    return record


def basis_text(name, ev):
    proof = []
    if ev["qid"]: proof.append(f"Wikidata item {ev['qid']} lists the same official website")
    if ev["gleif"]: proof.append(f"the GLEIF register holds an active record for {ev['gleif']['entity']['legalName']['name']} (LEI {ev['gleif']['lei']})")
    return f"The official website {ev['host']} was retrieved and names {name}; independently, {' and '.join(proof)}."


def reviewed():
    rows = {}
    for path in sorted((ROOT / "expansion").glob("reviewed_*.txt")):
        for line in path.read_text(encoding="utf-8").splitlines():
            if line and not line.startswith("#"):
                slug, kind, offering, codes, description, *rest = [p.strip() for p in line.split("|")]
                rows[slug] = {"type": kind, "offering": offering, "codes": codes, "description": description, "sub": rest[0] if rest else None}
    return rows


def refused():
    rows = [line.split("|", 1) for line in (ROOT / "expansion" / "rejected_in_review.txt").read_text(encoding="utf-8").splitlines() if line and line[0] != "#"]
    return {slug.strip(): reason.strip() for slug, reason in rows}


def select(pool, room):
    """Equal industry shares; inside an industry the best-evidenced records win. Records headquartered in
    India, the UAE, Singapore or Australia go first, because the assignment names those markets and few leads exist."""
    def rank(c):
        hq = next((l["country_code"] for s in c["location_sources"] for l in s["locations"] if l["is_headquarters"]), None)
        fields = sum(bool(c.get(f)) for f in ("legal_name", "founded_year", "employee_range", "official_logo_url", "official_linkedin_url", "public_contact_url", "public_email", "public_phone"))
        return (hq in {"IN", "AE", "SG", "AU"}, bool(hq), bool(c.get("legal_name")), fields)
    groups = {}
    for c in pool: groups.setdefault(c["industry"], []).append(c)
    for g in groups.values(): g.sort(key=rank, reverse=True)
    cap = 0
    while cap < max(map(len, groups.values())) and sum(min(len(g), cap + 1) for g in groups.values()) <= room: cap += 1
    chosen = {c["slug"] for g in groups.values() for c in g[:cap]}; spare = sorted((g[cap] for g in groups.values() if len(g) > cap), key=rank, reverse=True)
    return chosen | {c["slug"] for c in spare[:room - len(chosen)]}


def main():
    parser = argparse.ArgumentParser(); parser.add_argument("command", choices=["shortlist", "apply", "counts"]); parser.add_argument("industry", nargs="?"); parser.add_argument("--work", type=Path, required=True); parser.add_argument("--limit", type=int, default=62); parser.add_argument("--total", type=int, default=1000, help="most companies to hold, including the original 100")
    args = parser.parse_args(); evidence = Evidence(args.work); tax = taxonomy(); rows = leads(); places = evidence.wd["places"]
    old = json.loads(CANDIDATES.read_text())[:100]; keys = Keys(); log = []
    for lead, held in zip(rows[:100], old, strict=True):
        assert lead["slug"] == held["slug"]
        mine = keys.of(lead, evidence.load(lead)) | {("Wikidata item", s["url"].rsplit("/", 1)[1]) for s in held.get("location_sources", []) if s["key"] == "wikidata"}
        mine |= {("LEI", s["key"][6:].upper()) for s in held.get("location_sources", []) if s["key"].startswith("gleif-")}
        if held.get("legal_name"): mine.add(("legal name", norm(held["legal_name"])))
        if held.get("official_linkedin_url"): mine.add(("LinkedIn page", held["official_linkedin_url"].lower()))
        keys.add(lead["slug"], mine)
    no = refused()
    reviews = reviewed(); passing, counts = {}, Counter()
    for lead in rows[100:]:
        if lead["slug"] in no: counts["rejected in review"] += 1; log.append([lead["slug"], lead["name"], lead["domain"], "rejected in review", no[lead["slug"]]]); continue
        ev = evidence.load(lead)
        if ev["identity"] != "verified":
            counts["identity not established"] += 1; log.append([lead["slug"], lead["name"], lead["domain"], "identity not established", "; ".join(ev["problems"]) or "no independent source ties the website to the name"]); continue
        mine = keys.of(lead, ev); hit = keys.clash(mine)
        if hit: counts["duplicate"] += 1; log.append([lead["slug"], lead["name"], lead["domain"], "duplicate or same entity", f"{hit[0]} {hit[1]}"]); continue
        keys.add(lead["slug"], mine); passing.setdefault(tax[lead["sub"]], []).append((lead, ev))
    if args.command == "counts":
        print(counts); print({k: len(v) for k, v in passing.items()}, sum(map(len, passing.values()))); return
    if args.command == "shortlist":
        pool = passing[args.industry]; by_sub = {}
        for lead, ev in pool: by_sub.setdefault(lead["sub"], []).append((lead, ev))
        chosen = []
        while len(chosen) < args.limit and any(by_sub.values()):
            for group in by_sub.values():
                if group and len(chosen) < args.limit: chosen.append(group.pop(0))
        for lead, ev in sorted(chosen, key=lambda c: c[0]["sub"]):
            h = ev["pages"]["home"]; about = ev["pages"].get("about", {}); say = h["description"] or about.get("description") or h["text"]
            print(f"{lead['slug']} [{lead['sub']}] {h['title'][:60]} :: {say[:150]} <{ev['item'].get('desc', '')[:50]}>")
        return
    added = []
    for industry, pool in passing.items():
        for lead, ev in pool:
            review = reviews.get(lead["slug"])
            if not review: log.append([lead["slug"], lead["name"], lead["domain"], "not selected", "identity evidence is sufficient; not needed, or not reviewed, for the target"]); continue
            review["sub"] = review["sub"] or lead["sub"]; review["industry"] = tax[review["sub"]]; added.append(build(lead, ev, review, places, evidence.wd["settlement"]))
    chosen = select(added, args.total - len(old)); held_back = [a for a in added if a["slug"] not in chosen]; added = [a for a in added if a["slug"] in chosen]
    log += [[a["slug"], a["name"], host_of(a["website"]), "reviewed, not needed", "passed every check; left out because the target was reached with better-evidenced records in its industry"] for a in held_back]
    shared = {u for u, n in Counter(c.get("official_linkedin_url", "").lower() for c in [*old, *added]).items() if u and n > 1}
    for a in added:  # a subsidiary's site may link its parent's page; keep the link only on the company it names
        if a.get("official_linkedin_url", "").lower() in shared and core(a["name"]) != norm(a["official_linkedin_url"].rsplit("/", 1)[1]):
            where = a["profile_field_sources"].pop("official_linkedin_url"); a.pop("official_linkedin_url"); a["profile_field_notes"]["official_linkedin_url"] = "the website links a page that belongs to a related company"
            for s in a["profile_sources"]:
                if s["url"] == where: s["fields"].remove("official_linkedin_url"); s["notes"] = s["notes"].replace(", official_linkedin_url", "").replace("official_linkedin_url, ", "")
            a["profile_sources"] = [s for s in a["profile_sources"] if s["fields"]]
    unknown = set(reviews) - {a["slug"] for a in held_back} - {a["slug"] for a in added}
    if unknown: print("reviewed but not accepted:", sorted(unknown))
    CANDIDATES.write_text(json.dumps([*old, *added], indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    with (ROOT / "expansion" / "leads_not_accepted.csv").open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream, lineterminator="\n"); writer.writerow(["slug", "name", "domain", "outcome", "reason"]); writer.writerows(sorted(log))
    print(f"{len(old)} existing + {len(added)} added = {len(old) + len(added)}; not accepted {Counter(r[3] for r in log)}")


if __name__ == "__main__": main()
