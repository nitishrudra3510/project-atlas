"""Compares each of the original 100 records with freshly collected evidence, field by field.

Prints findings for a person to decide on; it never edits a record.
  python3 research/scripts/audit_existing_companies.py --work DIR [--refresh-urls]
"""
import argparse, concurrent.futures as cf, json, urllib.parse, urllib.request, urllib.robotparser
from pathlib import Path
from assess_identity import Evidence, similar
from collect_company_evidence import AGENT, ROOT, fetch, host_of, leads, norm, registrable
import extract_company_facts as facts


def probe(url, kind):
    """HTTP status of one stored URL, honouring robots.txt."""
    parts = urllib.parse.urlsplit(url)
    status, _, text = fetch(f"https://{parts.netloc}/robots.txt", timeout=12, accept="*/*")
    if status == 200 and "<html" not in text[:500].lower():
        rp = urllib.robotparser.RobotFileParser(); rp.parse(text.splitlines())
        if not rp.can_fetch(AGENT, url): return "robots_disallowed"
    status, _, _ = fetch(url, timeout=25, limit=200_000, accept="*/*")
    return status


def main():
    parser = argparse.ArgumentParser(); parser.add_argument("--work", type=Path, required=True); parser.add_argument("--refresh-urls", action="store_true")
    args = parser.parse_args(); ev_all = Evidence(args.work); places = ev_all.wd["places"]
    records = json.loads((ROOT / "companies" / "research-candidates.json").read_text())[:100]; rows = {r["slug"]: r for r in leads()[:100]}
    cache = args.work / "existing_urls.json"; status = json.loads(cache.read_text()) if cache.exists() else {}
    if args.refresh_urls:
        urls = {}
        for c in records:
            for s in [{"url": c["source_url"]}, *c.get("location_sources", []), *c.get("profile_sources", [])]: urls[s["url"]] = "source"
            for k in ("official_logo_url", "public_contact_url"):
                if c.get(k): urls.setdefault(c[k], k)
        todo = {u: k for u, k in urls.items() if u not in status}
        with cf.ThreadPoolExecutor(16) as pool:
            for url, code in zip(todo, pool.map(lambda i: probe(*i), todo.items())): status[url] = code
        cache.write_text(json.dumps(status, indent=1)); print("URLs probed", len(status))
    out = []
    for c in records:
        ev = ev_all.load(rows[c["slug"]]); ev["wikidata_url"] = f"https://www.wikidata.org/wiki/{ev['qid']}"; item = ev["item"]; home = ev["pages"].get("home", {}); notes = []
        add = lambda field, text: notes.append({"field": field, "finding": text})
        if ev["problems"]: add("identity", "; ".join(ev["problems"]))
        if not ev["qid"]: add("identity", "no Wikidata item on the official domain")
        hq = next((l for s in c.get("location_sources", []) for l in s["locations"] if l["is_headquarters"]), None) or ({"locality": c.get("headquarters_city", ""), "country_code": c["headquarters_country_code"]} if c.get("headquarters_country_code") else None)
        wd, reg, note = facts.headquarters(ev, places)
        fresh = wd or ((reg["city"], reg["country"]) if reg else None)
        if hq and wd and hq["country_code"] != wd[1]: add("headquarters", f"recorded {hq['locality']}, {hq['country_code']}; Wikidata {wd[0]}, {wd[1]}")
        elif hq and wd and not similar(hq["locality"], wd[0]): add("headquarters_city", f"recorded {hq['locality']}; Wikidata {wd[0]}")
        if not hq and fresh: add("headquarters_missing", f"fresh evidence: {fresh} {'GLEIF' if reg else 'Wikidata'}")
        year, basis, where, why, clash = facts.founded(ev); old = c.get("founded_year")
        wd_years = sorted({int(x["v"][1:5]) for x in item.get("P571", []) if x["v"][0] == "+"})
        if old and wd_years and int(old) not in wd_years: add("founded_year", f"recorded {old} ({c.get('founded_year_basis', '')[:40]}); Wikidata {wd_years}")
        if not old and (year or clash): add("founded_year_missing", f"fresh: {year} {basis} {why} {clash}")
        staff = facts.employees(ev)
        if c.get("employee_range") and staff and staff[0] != c["employee_range"]: add("employee_range", f"recorded {c['employee_range']} ({c.get('employee_count_as_stated', '')[:60]}); fresh {staff[1]}")
        if not c.get("employee_range") and staff: add("employee_range_missing", f"fresh {staff[0]}: {staff[1]} [{staff[2]}]")
        link = facts.linkedin(ev)
        if link and c.get("official_linkedin_url") and link[0].lower().rstrip("/") != c["official_linkedin_url"].lower().rstrip("/"): add("linkedin", f"recorded {c['official_linkedin_url']}; site now links {link[0]}")
        if link and not c.get("official_linkedin_url"): add("linkedin_missing", link[0])
        if not c.get("official_logo_url") and facts.logo(ev): add("logo_missing", facts.logo(ev)[0])
        if not c.get("public_contact_url") and facts.contacts(ev).get("page"): add("contact_missing", facts.contacts(ev)["page"])
        if ev["gleif"]:
            legal = ev["gleif"]["entity"]["legalName"]["name"]
            if c.get("legal_name") and norm(legal) != norm(c["legal_name"]): add("legal_name", f"recorded {c['legal_name']}; LEI named by Wikidata gives {legal}")
            if not c.get("legal_name"): add("legal_name_missing", f"{legal} ({ev['gleif']['lei']})")
        bad = {}
        for s in [{"url": c["source_url"]}, *c.get("location_sources", []), *c.get("profile_sources", [])]:
            if status.get(s["url"], 200) != 200: bad[s["url"]] = status[s["url"]]
        if bad: add("sources", f"not 200 today: {bad}")
        for k in ("official_logo_url", "public_contact_url"):
            if c.get(k) and status.get(c[k], 200) != 200: add(k, f"{c[k]} -> {status[c[k]]}")
        out.append({"slug": c["slug"], "identity": ev["identity"], "qid": ev["qid"], "lei": (ev["gleif"] or {}).get("lei"), "wikidata": item.get("desc", ""), "host": ev["host"], "findings": notes})
    (args.work / "existing_audit.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
    for r in out: print(f"{r['slug']} [{r['identity']}] {r['qid']} <{r['wikidata'][:45]}>", *[f"\n   {n['field']}: {n['finding'][:260]}" for n in r["findings"]])


if __name__ == "__main__": main()
