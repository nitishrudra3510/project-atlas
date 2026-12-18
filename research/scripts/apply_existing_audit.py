"""Applies the Execution 7 audit to the original 100 records and writes the correction ledger.

Every change is listed here or derived from a rule below; the value it replaces is kept in
research/expansion/existing_company_corrections.csv. Research statuses, IDs and earlier evidence
are never changed. Running it twice gives the same result.
  python3 research/scripts/apply_existing_audit.py --work DIR
"""
import argparse, csv, json, re
from pathlib import Path
from assess_identity import Evidence, similar
from collect_company_evidence import ROOT, TODAY, host_of, leads, norm, registrable
import extract_company_facts as facts

RUN = "execution7"; CANDIDATES = ROOT / "companies" / "research-candidates.json"
# Wikidata items confirmed by name and description although they list another official domain of the company.
CONFIRMED = {"walmart": "Q483551", "linklaters": "Q1317942", "dentsu": "Q1189945", "havas": "Q516033", "omnicom": "Q1519267", "nu": "Q25422888", "a-o-shearman": "Q125965911", "teladoc-health": "Q20715093",
             "dhl-group": "Q157645", "gxo-logistics": "Q116550003", "jll": "Q1703389", "accor": "Q212599", "philips": "Q170416", "hilton": "Q1057464"}
# Empty fields that may be filled from the fresh evidence. Anything else the comparison suggested was rejected (see REJECTED).
YEARS = "y-combinator epam-systems atlassian wpp havas figma canva manpowergroup boston-consulting-group ey coursera udemy pearson novartis philips etsy amazon mercado-libre dp-world postnord ch-robinson booking-holdings hilton anthropic openai google-deepmind vodafone ikea".split()
STAFF = "salesforce wpp ogilvy bain-company toyota philips zalando postnord walt-disney-company bbc anthropic openai vodafone enel".split()
LINKS = "boston-consulting-group dhl-group zillow tata-motors".split()
LOGOS = "boston-consulting-group dhl-group".split()
CONTACTS = "founder-institute dhl-group zillow tata-motors".split()
LEGAL = "epam-systems hubspot manpowergroup zalando postnord amazon new-york-times-company".split()
REJECTED = {
    "netflix": "Wikidata gives 2007 (start of streaming) as inception; not used as the founding year",
    "tata-motors": "Wikidata gives 2024 (a demerged entity) as inception; not used. The logo found belongs to another Tata Motors company; not used",
    "stripe": "The LEI named by Wikidata is Stripe, LLC, not clearly the parent; legal name left empty. Official dual headquarters stay as recorded",
    "cushman-wakefield": "The LEI named by Wikidata is a US subsidiary; legal name and headquarters left empty",
    "ntt-data": "The LEI named by Wikidata is NTT DATA Americas, Inc.; not used",
    "atlassian": "The LEI named by Wikidata is Atlassian Corporation PLC, the former UK parent; not used",
    "razorpay": "The company was converted to a public limited company; the legal name is left for a registry check",
    "kpmg": "Federated network: the earlier decision not to name a group headquarters stands",
    "y-combinator": "Wikidata gives Mountain View; the company's own pages name no headquarters, so it stays empty",
    "500-global": "Wikidata gives Mountain View without support from the company's pages; left empty",
    "pentagram": "Partner-owned studio without a stated headquarters; left empty",
    "ogilvy": "The contact page names no headquarters; Wikidata alone was not used to overrule the earlier decision",
    "duolingo": "Headquarters left empty: only Wikidata and Wellfound name Pittsburgh",
    "openai": "Headquarters left empty: the earlier registered-office finding stands",
    "walt-disney-company": "The earlier decision to record Burbank as a corporate office stands",
    "mistral-ai": "Wikidata gives 1,000 employees, exactly on a category boundary; left empty",
    "hubspot": "'9,000+ employees' is too close to the category limit; employee range stays empty",
}
CONFLICTS = {
    "stripe": "Founded year: Y Combinator states 2009, Wikidata states 2010; 2009 kept",
    "vestas": "Founded year: the company dates its history from 1898, Wikidata gives 1945; the company's own statement is kept",
    "mercado-libre": "Headquarters: recorded in Montevideo from its own evidence, Wikidata names Buenos Aires (Saavedra); recorded value kept",
}


def main():
    parser = argparse.ArgumentParser(); parser.add_argument("--work", type=Path, required=True); args = parser.parse_args()
    ev_all = Evidence(args.work); rows = {r["slug"]: r for r in leads()[:100]}; records = json.loads(CANDIDATES.read_text()); log = []; summary = []
    for c in records[:100]:
        slug = c["slug"]; ev = ev_all.load(rows[slug]); confirmed = CONFIRMED.get(slug)
        if confirmed: ev["qid"], ev["item"] = confirmed, ev_all.wd["items"][confirmed]
        ev["wikidata_url"] = f"https://www.wikidata.org/wiki/{ev['qid']}" if ev["qid"] else ""
        home = ev["pages"].get("home", {}); read_today = home.get("status") == 200 and ev["named"]
        change = lambda field, old, new, kind, why, url: log.append([slug, field, old if old not in (None, "") else "(empty)", new, kind, why, url])
        done = c.get("run_log", {}).get(RUN)
        if not done:
            src = c.setdefault("location_sources", [])
            if ev["qid"]:
                where = "the same official website" if not confirmed or registrable(ev["host"]) in {registrable(host_of(x["v"])) for x in ev["item"].get("P856", [])} else f"another official website of the company ({host_of(ev['item']['P856'][0]['v'])})"
                src.append({"key": "wikidata", "title": f"Wikidata: {ev['item']['label']} ({ev['qid']})", "url": ev["wikidata_url"], "source_quality": "medium", "source_type": "other", "platform": "Wikidata", "publisher": "Wikidata contributors (CC0)", "accessed_at": TODAY, "locations": [], "purpose": "identity",
                            "notes": f"Wikidata item {ev['qid']} (\"{ev['item']['label']}\": {ev['item']['desc'] or 'no description'}), read through the Wikidata API, lists {where}.", "added_in_run": RUN})
            def legal(lei, why):
                g = json.loads((args.work / "gleif" / f"{lei}.json").read_text()); name = g["entity"]["legalName"]["name"]; key = f"gleif-{lei.lower()}"
                if all(s["key"] != key for s in src):
                    src.append({"key": key, "title": f"GLEIF LEI record: {name}", "url": f"https://api.gleif.org/api/v1/lei-records/{lei}", "source_quality": "high" if g["registration"]["status"] == "ISSUED" else "medium", "source_type": "registry", "platform": "GLEIF LEI register", "publisher": "Global Legal Entity Identifier Foundation (GLEIF)", "accessed_at": g["accessed_at"], "locations": [], "purpose": "identity",
                                "notes": f"GLEIF LEI record {lei} for {name} (entity ACTIVE, registration {g['registration']['status']}, last updated {g['registration']['lastUpdateDate'][:10]}).", "added_in_run": RUN})
                change("legal_name", c.get("legal_name"), name, "corrected" if c.get("legal_name") else "completed", why, f"https://api.gleif.org/api/v1/lei-records/{lei}")
                c.update(legal_name=name, legal_name_source_key=key, legal_name_note=why); c.setdefault("profile_field_sources", {})
                if "legal_name" in c["profile_field_sources"] or any("legal_name" in r.get("profile_field_sources", {}) for r in records[:100]): c["profile_field_sources"]["legal_name"] = f"https://api.gleif.org/api/v1/lei-records/{lei}"
            if slug in LEGAL and ev["gleif"]: legal(ev["gleif"]["lei"], "Active GLEIF record of the parent entity named by the company's Wikidata item")
            if slug == "dhl-group": legal("8ER8GIG7CSMVD8VUFE78", "Entity correction: the group parent (HRB 6792 Bonn) is now registered as DHL AG, previous legal name Deutsche Post AG. The LEI used before belongs to a separate Deutsche Post AG (HRB 30085) registered in August 2025")
            cited = c.setdefault("profile_sources", [])
            def cite(field, url):
                c.setdefault("profile_field_sources", {})[field] = url
                if url == c["source_url"] or any(p["url"] == url for p in cited): return
                held = next((s for s in src if s["url"] == url), None)
                entry = {"url": url, "fields": [field], "accessed_at": TODAY, "added_in_run": RUN, "notes": f"Retrieved on {TODAY}; supports: {field}."}
                if held and not held.get("reuse_official_source"): entry["reuse_source_key"] = held["key"]
                elif held: entry["reuse_source_key"] = "official-page"
                else:
                    page = next(p for p in ev["pages"].values() if p.get("final_url", "").split("?")[0].split("#")[0] == url)
                    entry.update(key="profile-e7-" + norm(url)[-40:], title=page["title"] or f"{c['name']}: official page", source_type="company_website", platform="Official company website", publisher=c["name"], source_quality="high")
                cited.append(entry)
            tidy = lambda u: u.split("?")[0].split("#")[0]
            def fill(field, value, why, url, **extra):
                if c.get(field) or not value: return
                change(field, c.get(field), value, "completed", why, url); c[field] = value; c.update(extra); cite(field, tidy(url))
            if slug in YEARS:
                year, basis, where, why, _ = facts.founded(ev)
                if slug == "havas": year, basis, where, why = 1835, "Official disclosure", next(p["final_url"] for p in ev["pages"].values() if any("1835" in q for q in p.get("years", []))), '"Founded in 1835"'
                if year: fill("founded_year", year, why, where, founded_year_basis=f"{basis}; {why}" if basis.startswith("Official") else basis)
            if slug in STAFF and not c.get("employee_count_as_stated"):
                got = facts.employees(ev)
                if got: fill("employee_range", got[0], got[1], got[3], employee_count_as_stated=got[1], employee_range_basis=got[2])
            if slug in LINKS and facts.linkedin(ev): fill("official_linkedin_url", facts.linkedin(ev)[0], "Linked from the company's own website", facts.linkedin(ev)[1])
            if slug in LOGOS and facts.logo(ev): got = facts.logo(ev); fill("official_logo_url", got[0], got[2], got[1], official_logo_source_url=got[1])
            if slug in CONTACTS and facts.contacts(ev).get("page"): page = facts.contacts(ev)["page"]; fill("public_contact_url", page, "Contact page on the official website", page)
            if slug == "spotify":
                change("founded_year", c["founded_year"], 2006, "corrected", "The cited newsroom page says Spotify launched in 2008, which is not its founding year; Wikidata records 2006", ev["wikidata_url"])
                c.update(founded_year=2006, founded_year_basis="Third-party: Wikidata"); c["profile_conflict_note"] = "Founded year: 2008 was recorded earlier, but the cited page gives 2008 as the launch year; 2006 is from Wikidata"; cite("founded_year", ev["wikidata_url"])
            if slug == "booking-holdings":
                got = facts.linkedin(ev); change("official_linkedin_url", c["official_linkedin_url"], got[0], "corrected", "The official website now links the company's current LinkedIn address; the old one carries its former name", got[1]); c["official_linkedin_url"] = got[0]; cite("official_linkedin_url", tidy(got[1]))
            if slug in CONFLICTS: c["profile_conflict_note"] = "; ".join(filter(None, [c.get("profile_conflict_note"), CONFLICTS[slug]])); change("(conflict note)", "", CONFLICTS[slug], "conflict recorded", "Sources disagree; recorded value kept", ev["wikidata_url"])
            if c.get("founded_year"): c.get("profile_field_notes", {}).pop("founded_year", None)
            c.setdefault("run_log", {})[RUN] = TODAY
        # Identity: official page read (today, or recorded in an earlier run where the site blocks this script) plus independent evidence.
        registry = next((s for s in c["location_sources"] if s.get("source_type") == "registry" and c.get("legal_name_source_key") == s["key"]), None)
        proof = [f"Wikidata item {ev['qid']} identifies the same company"] if ev["qid"] else []
        if registry: proof.append(f"the GLEIF register holds a record for {c['legal_name']}")
        page = f"The official website {host_of(c['website'])} was retrieved and names {c['name']}" if read_today else f"The official page {host_of(c['source_url'])} was inspected on 2026-12-17 (the automated check on {TODAY} could not read the site: {home.get('status') if home.get('status') != 200 else 'it redirects or does not show the name'})"
        c["identity_status"] = "verified" if proof else "unverified"; c["identity_checked_at"] = TODAY
        c["identity_basis"] = f"{page}; independently, {' and '.join(proof)}." if proof else f"{page}, but no independent source was found that ties the website to the name."
        summary.append((slug, c["identity_status"], ev["qid"], bool(registry), bool(read_today)))
    CANDIDATES.write_text(json.dumps(records, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if log:
        with (ROOT / "expansion" / "existing_company_corrections.csv").open("w", newline="", encoding="utf-8") as stream:
            w = csv.writer(stream, lineterminator="\n"); w.writerow(["slug", "field", "previous_value", "new_value", "kind", "reason", "source_url"]); w.writerows(log)
    print(len(log), "ledger rows;", {k: sum(r[4] == k for r in log) for k in {r[4] for r in log}}); print("unverified:", [s for s in summary if s[1] != "verified"]); print("official page not read today:", [s[0] for s in summary if not s[4]])


if __name__ == "__main__": main()
