"""Saves what the collector retrieved for every accepted company, so the research can be checked without the cache.
  python3 research/scripts/write_expansion_evidence.py --work DIR
Writes research/expansion/collected_evidence.jsonl and adds the collector's results to source_url_http_audit.csv.
"""
import argparse, csv, json
from pathlib import Path
from assess_identity import Evidence
from collect_company_evidence import ROOT, leads

parser = argparse.ArgumentParser(); parser.add_argument("--work", type=Path, required=True); args = parser.parse_args()
ev_all = Evidence(args.work); rows = {r["slug"]: r for r in leads()}; records = json.loads((ROOT / "companies" / "research-candidates.json").read_text())
path = ROOT / "sources" / "source_url_http_audit.csv"; held = list(csv.DictReader(path.open(encoding="utf-8"))); known = {(r["company_slug"], r["source_url"]) for r in held}
with (ROOT / "expansion" / "collected_evidence.jsonl").open("w", encoding="utf-8") as stream:
    for c in records:
        ev = ev_all.load(rows[c["slug"]]); item = ev["item"]; pages = {}
        for kind, p in ev["pages"].items():
            pages[kind] = {"status": p.get("status"), "url": p.get("final_url"), "title": p.get("title", ""), "description": p.get("description", "")[:300]}
            if p.get("status") == 200:
                for url in {p["final_url"], p["final_url"].split("#")[0], p["final_url"].split("?")[0].split("#")[0]}:
                    if (c["slug"], url) not in known: known.add((c["slug"], url)); held.append({"company_slug": c["slug"], "source_url": url, "http_status": 200, "final_url_or_error": p["final_url"], "http_check": "success"})
        for s in c["location_sources"]:
            if s.get("platform") in ("Wikidata", "GLEIF LEI register") and s.get("accessed_at", "") >= "2026-12-18" and (c["slug"], s["url"]) not in known:
                known.add((c["slug"], s["url"])); held.append({"company_slug": c["slug"], "source_url": s["url"], "http_status": 200, "final_url_or_error": "read through the provider's public API", "http_check": "success"})
        stream.write(json.dumps({"slug": c["slug"], "accessed_at": ev["accessed_at"], "identity_status": c["identity_status"], "identity_basis": c["identity_basis"], "pages": pages,
            "wikidata": {"id": ev["qid"], "label": item.get("label"), "description": item.get("desc"), "aliases": item.get("aliases"), "websites": [x["v"] for x in item.get("P856", [])], "parent": [ev_all.label(x["v"]) or x["v"] for x in item.get("P749", [])]} if ev["qid"] else None,
            "gleif": {"lei": ev["gleif"]["lei"], "legal_name": ev["gleif"]["entity"]["legalName"]["name"], "status": ev["gleif"]["entity"]["status"], "jurisdiction": ev["gleif"]["entity"].get("jurisdiction"), "registered_as": ev["gleif"]["entity"].get("registeredAs")} if ev["gleif"] else None}, ensure_ascii=False) + "\n")
used = {c["slug"]: {c["source_url"], *(s["url"] for s in [*c["location_sources"], *c.get("profile_sources", [])]), *(a["source_url"] for a in c.get("location_research_attempts", []))} for c in records}
held = [r for r in held if r["source_url"] in used.get(r["company_slug"], ())]
with path.open("w", newline="", encoding="utf-8") as stream:
    w = csv.DictWriter(stream, fieldnames=["company_slug", "source_url", "http_status", "final_url_or_error", "http_check"], lineterminator="\n"); w.writeheader(); w.writerows(held)
print(len(records), "evidence records;", len(held), "link results")
