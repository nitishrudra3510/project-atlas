"""Compares every exported company with every other one. Each hit needs a recorded decision, otherwise this fails.
  python3 research/scripts/detect_duplicates.py
Decisions: research/expansion/duplicate_decisions.txt (slug|slug|decision|reason). Output: duplicate_findings.csv.
"""
import csv, json, sys
from difflib import SequenceMatcher
from itertools import combinations
from assess_identity import core
from collect_company_evidence import ROOT, host_of, norm, registrable

records = json.loads((ROOT / "companies" / "research-candidates.json").read_text()); facts = {r["slug"]: r for r in map(json.loads, (ROOT / "expansion" / "collected_evidence.jsonl").open())}
path = ROOT / "expansion" / "duplicate_decisions.txt"
decided = {frozenset(p[:2]): p[2:] for p in (l.strip().split("|") for l in path.read_text(encoding="utf-8").splitlines() if l and l[0] != "#")} if path.exists() else {}
hits = {}
def group(kind, key_of):
    seen = {}
    for c in records:
        for key in key_of(c) or ():
            if key: seen.setdefault(key, set()).add(c["slug"])
    for key, slugs in seen.items():
        for pair in combinations(sorted(slugs), 2): hits.setdefault(pair, []).append(f"{kind}: {key}")
wd = lambda c: facts[c["slug"]]["wikidata"] or {}; lei = lambda c: facts[c["slug"]]["gleif"] or {}
CHECKS = [
    ("public name", lambda c: {norm(c["name"])}), ("name without legal form", lambda c: {core(c["name"])}), ("legal name", lambda c: {norm(c.get("legal_name"))}),
    ("website host", lambda c: {host_of(c["website"])}), ("website domain", lambda c: {registrable(host_of(c["website"]))}), ("LinkedIn page", lambda c: {c.get("official_linkedin_url", "").lower()}),
    ("Wikidata item", lambda c: {s["url"].rsplit("/", 1)[1] for s in c["location_sources"] if s["key"] == "wikidata"}), ("LEI", lambda c: {s["url"].rsplit("/", 1)[1] for s in c["location_sources"] if s.get("platform") == "GLEIF LEI register"}),
    ("registration number", lambda c: {f"{lei(c).get('jurisdiction')} {lei(c).get('registered_as')}" if lei(c).get("registered_as") else ""}),
    ("alias equals a name", lambda c: {norm(c["name"]), *(norm(a) for a in wd(c).get("aliases") or [] if len(norm(a)) >= 4)}),
]
for kind, key_of in CHECKS: group(kind, key_of)
names = {norm(c["name"]): c["slug"] for c in records} | {norm(wd(c).get("label")): c["slug"] for c in records if wd(c)}
for c in records:
    for parent in wd(c).get("parent") or []:
        other = names.get(norm(parent))
        if other and other != c["slug"]: hits.setdefault(tuple(sorted((c["slug"], other))), []).append(f"parent company: {parent}")
keys = [(c["slug"], core(c["name"])) for c in records]
for (a, x), (b, y) in combinations(keys, 2):
    if x != y and min(len(x), len(y)) >= 5 and abs(len(x) - len(y)) <= 4 and SequenceMatcher(None, x, y).real_quick_ratio() > 0.86 and SequenceMatcher(None, x, y).ratio() > 0.86: hits.setdefault(tuple(sorted((a, b))), []).append("similar names")
rows, open_hits = [], []
for pair, why in sorted(hits.items()):
    decision = decided.get(frozenset(pair)); rows.append([*pair, "; ".join(why), *(decision or ["UNRESOLVED", ""])])
    if not decision: open_hits.append((pair, why))
with (ROOT / "expansion" / "duplicate_findings.csv").open("w", newline="", encoding="utf-8") as stream:
    w = csv.writer(stream, lineterminator="\n"); w.writerow(["company_a", "company_b", "shared_evidence", "decision", "reason"]); w.writerows(rows)
print(f"{len(records)} companies, {len(CHECKS) + 2} checks, {len(rows)} pairs to explain, {len(open_hits)} unresolved")
for h in open_hits: print("  ", h)
sys.exit(bool(open_hits))
