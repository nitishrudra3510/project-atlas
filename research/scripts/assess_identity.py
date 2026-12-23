"""Identity assessment and fact extraction from collected evidence (see collect_company_evidence.py).

Identity is VERIFIED only when two things hold together:
  1. the official website was retrieved and names the company; and
  2. a source the company does not control ties the same website or legal entity to the name:
     a Wikidata item with that official website, or a GLEIF record whose legal name matches.
A company website on its own is never enough.
"""
import json, re
from collect_company_evidence import ROOT, host_of, norm, registrable

BRANCH = re.compile(r"\([A-Z][A-Za-z ]+\)$")  # "Name (Country)": usually one national office
LOCAL = re.compile(r"\b(subsidiary of|branch of|company in [A-Z][^,]+, [A-Z])")


def overrides():
    rows = [line.split("|") for line in (ROOT / "expansion" / "identity_overrides.txt").read_text(encoding="utf-8").splitlines() if line and line[0] != "#"]
    return {(slug, kind): reason for slug, kind, reason in rows}

LEGAL_SUFFIX = re.compile(r"\b(incorporated|inc|corporation|corp|company|co|limited|ltd|llc|llp|lp|plc|pte|pty|pvt|private|public|joint stock|gmbh|ag|se|sa|sas|srl|spa|s p a|bv|nv|ab|as|asa|a s|oyj|oy|kgaa|kg|holdings?|group|the|sab de cv|sarl|fzco|fz|pjsc|kk|aktiengesellschaft|aktiebolag|societe anonyme|international)\b")


def core(name):
    import unicodedata
    text = unicodedata.normalize("NFKD", (name or "").replace("ø", "o").replace("&", " and ")).encode("ascii", "ignore").decode().lower()
    text = re.sub(r"\b([a-z])\.(?=[a-z]\b)", r"\1", text); text = re.sub(r"[^a-z0-9 ]", " ", re.sub(r"[.']", "", text))
    return re.sub(r"[^a-z0-9]", "", LEGAL_SUFFIX.sub(" ", text)) or norm(name)


def similar(a, b):
    x, y = core(a), core(b)
    return bool(x and y) and (x == y or (min(len(x), len(y)) >= 4 and (x.startswith(y) or y.startswith(x))))


def live(claims):
    kept = [c for c in claims or [] if not c["ended"]]
    return [c for c in kept if c["pref"]] or kept


class Evidence:
    def __init__(self, work):
        self.work = work; self.wd = json.loads((work / "wikidata.json").read_text()); self.refused = overrides()

    def item(self, lead, hosts):
        """The Wikidata item whose official website is on the company's own domain and whose name matches."""
        ids = [q for h in {lead["domain"], *hosts} for q in self.wd["by_domain"].get(h, [])] + self.wd.get("by_search", {}).get(lead["slug"], [])
        ranked = []
        for q in dict.fromkeys(ids):
            it = self.wd["items"].get(q)
            if not it: continue
            sites = {registrable(host_of(c["v"])) for c in it.get("P856", []) if isinstance(c["v"], str)}
            if not sites & {registrable(h) for h in {lead["domain"], *hosts}}: continue
            names = [it["label"], *it["aliases"]]
            exact = any(core(n) == core(lead["name"]) for n in names); close = exact or any(similar(n, lead["name"]) for n in names)
            kinds = " ".join(self.label(c["v"]) for c in it.get("P31", [])).lower() + " " + it["desc"].lower()
            bad = re.search(r"\b(human|software|programming|app|website|product|building|video game|film|album|family name|web browser|operating system|mobile)\b", kinds) and not re.search(r"company|business|enterprise|organi[sz]ation|corporation|firm|bank|brand|agency|startup|studio|publisher|chain|airline|manufacturer|retailer|marketplace|practice|provider|platform|network|service", kinds)
            local = bool(BRANCH.search(it["label"]) or LOCAL.search(it["desc"]))
            if close and not bad: ranked.append((("P576" not in it, not local, exact, it["links"]), q))
        return max(ranked)[1] if ranked else None

    def label(self, q): return self.wd["places"].get(q, {}).get("label", "") if isinstance(q, str) else ""

    def load(self, lead):
        pages = json.loads((self.work / "official" / f"{lead['slug']}.json").read_text())
        home = pages["pages"].get("home", {}); ok = home.get("status") == 200
        result = {"slug": lead["slug"], "name": lead["name"], "pages": pages["pages"], "accessed_at": pages["accessed_at"], "problems": [], "no_hq": (lead["slug"], "hq") in self.refused, "no_logo": (lead["slug"], "logo") in self.refused, "no_founded": (lead["slug"], "founded") in self.refused}
        final = host_of(home.get("final_url", "")) if ok else lead["domain"]; result["host"] = final
        text = ""
        if ok:
            orgs = [str(o.get(k) or "") for o in home["organisations"] for k in ("name", "legalName")]
            text = " | ".join([home["title"], home["site_name"], *orgs, *home["copyright"], home["text"], home["description"]])
        else: result["problems"].append(f"official site not readable ({home.get('status')})")
        result["named"] = ok and (core(lead["name"]) in norm(text) or norm(lead["name"]) in norm(text))
        if ok and not result["named"]: result["problems"].append("official homepage does not name the company")
        result["moved"] = ok and registrable(final) != registrable(lead["domain"])
        if result["moved"]: result["problems"].append(f"website redirects to {final}")
        qid = None if (lead["slug"], "item") in self.refused else self.item(lead, {final}); item = self.wd["items"].get(qid, {}) if qid else {}
        result.update(qid=qid, item=item)
        if item.get("P576"): result["problems"].append("Wikidata records the company as dissolved")
        result["gleif"] = None
        for c in [] if (lead["slug"], "lei") in self.refused else live(item.get("P1278")):
            path = self.work / "gleif" / f"{c['v']}.json"
            if path.exists():
                g = json.loads(path.read_text()); names = [g["entity"]["legalName"]["name"], *[o["name"] for o in g["entity"].get("otherNames", []) + g["entity"].get("transliteratedOtherNames", [])]]
                if g["entity"]["status"] == "ACTIVE" and any(similar(n, m) for n in names for m in [lead["name"], item["label"]]): result["gleif"] = {"lei": c["v"], **g}; break
        result["identity"] = "verified" if result["named"] and (qid or result["gleif"]) and not result["moved"] and not item.get("P576") else "unverified"
        return result
