"""Automated evidence collection for leads (and the existing companies).

A lead (name + domain) proves nothing. For each one this script records only what it
actually retrieved, with the exact URL and access date:
  wikidata  - Wikidata item(s) whose official website is on the lead's domain (CC0)
  official  - robots.txt, then the official homepage, About page and Contact page
  gleif     - the GLEIF LEI record named by the Wikidata item (CC0)
robots.txt is honoured; blocked or challenged pages are recorded as blocked, never bypassed.

  python3 research/scripts/collect_company_evidence.py <stage> --work <dir>
Results are cached in <dir>, so an interrupted run resumes.
"""
import argparse, concurrent.futures as cf, gzip, html, json, re, ssl, time, unicodedata
import urllib.error, urllib.parse, urllib.request, urllib.robotparser, zlib
from datetime import date
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AGENT = "company-research-check/1.0"
TODAY = date.today().isoformat()


def norm(text):
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode().lower().replace("&", "and")
    return re.sub(r"[^a-z0-9]", "", text)


def host_of(url):
    return (urllib.parse.urlsplit(url).hostname or "").lower().removeprefix("www.")


SECOND = {"co", "com", "org", "net", "gov", "ac", "edu", "gob"}


def registrable(host):
    parts = host.split(".")
    if len(parts) > 2 and len(parts[-1]) == 2 and parts[-2] in SECOND:
        return ".".join(parts[-3:])
    return ".".join(parts[-2:])


def slugify(name):
    text = unicodedata.normalize("NFKD", name.replace("ø", "o").replace("Ø", "O").replace("&", " and ").replace("+", " ")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", text.replace("'", "")).strip("-")


def leads():
    rows, seen = [], set()
    for path in sorted((ROOT / "expansion").glob("leads_*.txt")):
        sub = ""
        for line in path.read_text(encoding="utf-8").splitlines():
            if line.startswith("@"):
                sub = line[1:].strip()
            elif line and not line.startswith("#"):
                for item in line.split(";"):
                    name, domain = item.strip().split("|")
                    slug = slugify(name)
                    if slug in seen:
                        continue
                    seen.add(slug)
                    rows.append({"slug": slug, "name": name, "domain": domain, "sub": sub, "existing": False})
    existing = json.loads((ROOT / "companies" / "research-candidates.json").read_text())[:100]
    have = {c["slug"] for c in existing}
    return [
        {"slug": c["slug"], "name": c["name"], "domain": host_of(c["website"]), "sub": c["subcategory"],
         "existing": True, "url": c["website"]} for c in existing
    ] + [r for r in rows if r["slug"] not in have]


def fetch(url, timeout=20, limit=1_500_000, accept="text/html,application/xhtml+xml"):
    request = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept": accept, "Accept-Language": "en", "Accept-Encoding": "gzip"})
    try:
        with urllib.request.urlopen(request, timeout=timeout, context=ssl.create_default_context()) as response:
            body = response.read(limit)
            if response.headers.get("Content-Encoding") == "gzip":
                body = zlib.decompressobj(31).decompress(body)
            charset = response.headers.get_content_charset() or "utf-8"
            try:
                text = body.decode(charset, "replace")
            except LookupError:
                text = body.decode("utf-8", "replace")
            return response.status, response.geturl(), text
    except urllib.error.HTTPError as error:
        return error.code, url, ""
    except Exception as error:  # noqa: BLE001 - the failure itself is the recorded outcome
        return 0, url, f"{type(error).__name__}: {error}"[:150]


def api(url, tries=5):
    for attempt in range(tries):
        status, _, text = fetch(url, timeout=70, limit=80_000_000, accept="application/json")
        if status == 200:
            try:
                return json.loads(text)
            except ValueError:
                pass
        if status == 404:
            return None
        time.sleep(4 * (attempt + 1))
    return None


class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.title, self.meta, self.links, self.text, self.ld = "", {}, [], [], []
        self.skip = 0; self.in_title = self.in_ld = False; self.href = None; self.icons = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "title" and not self.title: self.in_title = True
        elif tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key and a.get("content"): self.meta.setdefault(key, a["content"].strip())
        elif tag == "a" and a.get("href"):
            self.href = [a["href"].strip(), a.get("aria-label") or ""]; self.links.append(self.href)
        elif tag == "img" and a.get("src") and "logo" in " ".join(str(a.get(k) or "") for k in ("src", "class", "alt", "id")).lower():
            self.icons.append(a["src"].strip())
        if tag == "script":
            self.skip += 1; self.in_ld = "ld+json" in (a.get("type") or "")
            if self.in_ld: self.ld.append("")
        elif tag in ("style", "noscript", "svg", "template"): self.skip += 1

    def handle_endtag(self, tag):
        if tag == "title": self.in_title = False
        elif tag == "a": self.href = None
        if tag == "script": self.in_ld = False
        if tag in ("script", "style", "noscript", "svg", "template") and self.skip: self.skip -= 1

    def handle_data(self, data):
        if self.in_title: self.title += data
        elif self.in_ld: self.ld[-1] += data
        elif not self.skip and data.strip():
            self.text.append(data.strip())
            if self.href is not None: self.href[1] += " " + data.strip()


def organisations(page):
    found = []
    def walk(node):
        if isinstance(node, list):
            for n in node: walk(n)
        elif isinstance(node, dict):
            kind = node.get("@type"); kinds = kind if isinstance(kind, list) else [kind]
            if any(str(k).endswith(("Organization", "Corporation", "Business", "Airline", "LegalService")) for k in kinds if k): found.append(node)
            for key, value in node.items():
                if key in ("@graph", "publisher", "mainEntity", "about"): walk(value)
    for block in page.ld:
        try: walk(json.loads(block, strict=False))
        except ValueError: pass
    keep = ("name", "legalName", "url", "logo", "foundingDate", "numberOfEmployees", "address", "email", "telephone", "description", "sameAs")
    return [{k: n[k] for k in keep if k in n} for n in found[:4]]


YEARS = re.compile(r"(?:\b(?:found(?:ed|ing)|establish(?:ed|ment)|incorporated|began|start(?:ed|ing)|since|launched|born|set up|history|dates? back)\b[^.]{0,90}?\b(?:1[5-9]\d\d|20[0-2]\d)\b)", re.I)
STAFF = re.compile(r"[^.]{0,60}?\b\d[\d,.]*\+?\s*(?:k|thousand|million)?\+?\s+(?:\w+[ -]){0,3}(?:employees|people|professionals|colleagues|staff|team members|associates|experts|lawyers|consultants|engineers)\b[^.]{0,50}", re.I)
HQ = re.compile(r"[^.]{0,60}?\b(?:headquartered in|headquarters (?:is|are|in)|head office (?:is |in )|based in)\b[^.]{0,80}", re.I)
LEGAL = re.compile(r"(?:©|\(c\)|copyright)[^.|\n]{0,110}", re.I)


def describe(url, text):
    page = Page()
    try: page.feed(text)
    except Exception: pass  # noqa: BLE001 - keep what parsed
    body = " ".join(page.text)
    links = [(urllib.parse.urljoin(url, h), re.sub(r"\s+", " ", t).strip()) for h, t in page.links if not h.startswith(("javascript:", "#"))]
    def one(pattern, n): return [re.sub(r"\s+", " ", m.group(0)).strip() for m in list(pattern.finditer(body))[:n]]
    linkedin = []
    for href, _ in links:
        m = re.match(r"https?://(?:[a-z]{2,3}\.)?linkedin\.com/(company|school)/([^/?#\s]+)", href, re.I)
        if m and m.group(0) not in linkedin: linkedin.append(f"https://www.linkedin.com/{m.group(1).lower()}/{m.group(2)}")
    return {
        "title": re.sub(r"\s+", " ", html.unescape(page.title)).strip()[:200],
        "site_name": page.meta.get("og:site_name", "")[:100],
        "description": re.sub(r"\s+", " ", page.meta.get("description") or page.meta.get("og:description") or "")[:500],
        "organisations": organisations(page), "linkedin": list(dict.fromkeys(linkedin))[:4],
        "logo_images": [urllib.parse.urljoin(url, s) for s in page.icons if not s.startswith("data:")][:3],
        "years": one(YEARS, 4), "staff": one(STAFF, 4), "hq": one(HQ, 3), "copyright": one(LEGAL, 2),
        "mailto": list(dict.fromkeys(urllib.parse.unquote(h[7:].split("?")[0]).strip().lower() for h, _ in page.links if h.lower().startswith("mailto:")))[:5],
        "tel": list(dict.fromkeys(urllib.parse.unquote(h[4:]).strip() for h, _ in page.links if h.lower().startswith("tel:")))[:4],
        "text": re.sub(r"\s+", " ", body)[:1500], "length": len(body), "links": links,
    }


ABOUT = re.compile(r"^(about( us| \w+)?|who we are|our (company|story|firm|history)|company|the company|über uns|the firm|corporate( profile)?|at a glance)$", re.I)
CONTACT = re.compile(r"^(contact( us)?|get in touch|contacts|contact sales)$", re.I)


def pick(links, label, path, domain):
    same = [(h, t) for h, t in links if h.startswith("https://") and registrable(host_of(h)) == registrable(domain)]
    for h, t in same:
        if label.match(t): return h.split("#")[0]
    for h, t in same:
        if re.search(path, urllib.parse.urlsplit(h).path, re.I): return h.split("#")[0]
    return ""


def official(lead, work):
    cache = work / "official" / f"{lead['slug']}.json"
    if cache.exists(): return
    start = lead.get("url") or f"https://{'' if lead['domain'].count('.') > 1 and not lead['domain'].split('.')[-2] in SECOND else 'www.'}{lead['domain']}/"
    out = {"slug": lead["slug"], "accessed_at": TODAY, "pages": {}}
    attempts = [start] if lead.get("url") else [start, f"https://{lead['domain']}/"]
    robots = {}
    def allowed(url):
        parts = urllib.parse.urlsplit(url); base = f"https://{parts.netloc}"
        if base not in robots:
            status, _, text = fetch(base + "/robots.txt", timeout=12)
            rp = urllib.robotparser.RobotFileParser()
            if status in (401, 403): robots[base] = (False, status)
            elif status == 200 and "<html" not in text[:500].lower():
                rp.parse(text.splitlines()); robots[base] = (rp, status)
            else: robots[base] = (True, status)
        rule = robots[base][0]
        return rule if isinstance(rule, bool) else rule.can_fetch(AGENT, url)
    def visit(kind, url):
        if not allowed(url):
            out["pages"][kind] = {"url": url, "status": "robots_disallowed"}; return None
        status, final, text = fetch(url)
        record = {"url": url, "final_url": final, "status": status}
        if status == 200:
            record.update(describe(final, text))
            if re.search(r"just a moment|attention required|access denied|are you a robot|captcha|verify you are human", record["title"], re.I): record["status"] = "bot_challenge"
        else: record["error"] = text[:150]
        out["pages"][kind] = record
        return record if record["status"] == 200 else None
    home = None
    for url in dict.fromkeys(attempts):
        home = visit("home", url)
        if home or out["pages"]["home"]["status"] in ("robots_disallowed", 403): break
    if home:
        domain = host_of(home["final_url"])
        links = home["links"]
        about, contact = pick(links, ABOUT, r"/(about|about-us|company|who-we-are|our-story)(/|$|\.)", domain), pick(links, CONTACT, r"/contact", domain)
        if about and about != home["final_url"]: visit("about", about)
        if contact and contact != about: visit("contact", contact)
    for record in out["pages"].values(): record.pop("links", None)
    cache.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")


def sparql(query):
    """POST, because batched queries exceed the GET URL limit."""
    for attempt in range(5):
        request = urllib.request.Request("https://query.wikidata.org/sparql", data=urllib.parse.urlencode({"query": query}).encode(),
                                         headers={"User-Agent": AGENT, "Accept": "application/sparql-results+json"})
        try:
            with urllib.request.urlopen(request, timeout=70) as response: return json.loads(response.read())
        except Exception as error:  # noqa: BLE001 - retried, then reported by the caller
            print("sparql retry", repr(error)[:120], flush=True); time.sleep(5 * (attempt + 1))
    return None


def wikidata(rows, work, search=False):
    path = work / "wikidata.json"
    data = json.loads(path.read_text()) if path.exists() else {"by_domain": {}, "items": {}, "places": {}, "searched": []}
    save = lambda: path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    todo = [r for r in rows if r["domain"] not in data["by_domain"]]
    for i in range(0, len(todo), 40):
        batch = todo[i:i + 40]; values = []
        for r in batch:
            bare = r["domain"]
            for scheme in ("https", "http"):
                for prefix in ("www.", ""):
                    for tail in ("/", ""): values.append(f"<{scheme}://{prefix}{bare}{tail}>")
        result = sparql("SELECT ?i ?u WHERE { VALUES ?u { %s } ?i wdt:P856 ?u }" % " ".join(values))
        if result is None: print("sparql batch failed", i); continue
        for r in batch: data["by_domain"].setdefault(r["domain"], [])
        for b in result["results"]["bindings"]:
            h = b["u"]["value"].split("://")[1].removeprefix("www.").rstrip("/"); q = b["i"]["value"].rsplit("/", 1)[1]
            if h in data["by_domain"] and q not in data["by_domain"][h]: data["by_domain"][h].append(q)
        save(); time.sleep(0.5)
    missing = [r for r in rows if not data["by_domain"].get(r["domain"]) and r["slug"] not in data["searched"]]
    print("domain matches", sum(bool(v) for v in data["by_domain"].values()), "without a domain match", len(missing), flush=True)
    extra = data.setdefault("by_search", {})
    for r in missing if search else []:
        result = api("https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=en&type=item&limit=4&search=" + urllib.parse.quote(r["name"]))
        if result is None: continue
        extra[r["slug"]] = [s["id"] for s in result.get("search", [])]; data["searched"].append(r["slug"]); time.sleep(0.1)
    save()
    ids = sorted({q for v in [*data["by_domain"].values(), *extra.values()] for q in v} - set(data["items"]))
    print("items to read", len(ids), flush=True)
    props = ("P31", "P856", "P571", "P1128", "P159", "P17", "P4264", "P1278", "P1448", "P452", "P576", "P749", "P154", "P1366")
    for i in range(0, len(ids), 50):
        result = api("https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&props=labels|descriptions|aliases|claims|sitelinks&languages=en|mul&ids=" + "|".join(ids[i:i + 50]))
        if result is None: continue
        for q, e in result["entities"].items():
            if "claims" not in e: continue
            item = {"label": (e["labels"].get("en") or e["labels"].get("mul") or {}).get("value", ""), "desc": e["descriptions"].get("en", {}).get("value", ""),
                    "aliases": [a["value"] for a in e.get("aliases", {}).get("en", [])][:15], "links": len(e.get("sitelinks", {})), "enwiki": e.get("sitelinks", {}).get("enwiki", {}).get("title", "")}
            for p in props:
                vals = []
                for c in e["claims"].get(p, []):
                    if c["rank"] == "deprecated" or c["mainsnak"].get("snaktype") != "value": continue
                    v = c["mainsnak"]["datavalue"]["value"]; quals = c.get("qualifiers", {})
                    when = next((x["datavalue"]["value"]["time"] for x in quals.get("P585", []) if "datavalue" in x), "")
                    if isinstance(v, dict):
                        v = v.get("id") or (f"{v['time']}|{v['precision']}" if "time" in v else v.get("amount") or v.get("text"))
                    vals.append({"v": v, "when": when, "ended": "P582" in quals, "refs": len(c.get("references", [])), "pref": c["rank"] == "preferred"})
                if vals: item[p] = vals
            data["items"][q] = item
        save(); time.sleep(0.3)
    places = sorted({c["v"] for it in data["items"].values() for p in ("P159", "P17", "P452", "P31", "P749", "P1366") for c in it.get(p, [])} - set(data["places"]))
    print("places/labels", len(places), flush=True)
    for i in range(0, len(places), 200):
        result = sparql("SELECT ?i ?l ?iso ?c WHERE { VALUES ?i { %s } OPTIONAL { ?i rdfs:label ?l FILTER(lang(?l)='en') } OPTIONAL { ?i wdt:P17 ?k . ?k wdt:P297 ?iso } OPTIONAL { ?i wdt:P297 ?c } }" % " ".join("wd:" + p for p in places[i:i + 200]))
        if result is None: print("place batch failed", i); continue
        for b in result["results"]["bindings"]:
            q = b["i"]["value"].rsplit("/", 1)[1]; entry = data["places"].setdefault(q, {"label": b.get("l", {}).get("value", ""), "iso": []})
            code = b.get("iso", b.get("c", {})).get("value")
            if code and code not in entry["iso"]: entry["iso"].append(code)
        save(); time.sleep(0.5)


KNOWN_CITIES = {"Q334", "Q235", "Q19789", "Q19788", "Q844908", "Q770599", "Q570969", "Q69188"}  # city-states, and towns that Wikidata files under another class


def settlements(work):
    """Resolves every headquarters place to a city or town: a building or district becomes the settlement that contains it."""
    data = json.loads((work / "wikidata.json").read_text()); wanted = sorted({c["v"] for it in data["items"].values() for c in it.get("P159", [])}); found = data.setdefault("settlement", {})
    for i in range(0, len(wanted), 60):
        batch = [q for q in wanted[i:i + 60] if q not in found]
        if not batch: continue
        values = " ".join("wd:" + q for q in batch)
        here = sparql("SELECT DISTINCT ?i ?k WHERE { VALUES ?i { %s } VALUES ?k { wd:Q515 wd:Q3957 wd:Q532 wd:Q486972 wd:Q15284 wd:Q6256 wd:Q123705 wd:Q41176 } ?i wdt:P31/wdt:P279* ?k }" % values)
        up = sparql("SELECT DISTINCT ?i ?a ?l WHERE { VALUES ?i { %s } ?i wdt:P131/wdt:P131? ?a . ?a wdt:P31/wdt:P279* wd:Q515 ; rdfs:label ?l FILTER(lang(?l)='en') }" % values)
        if here is None or up is None: print("settlement batch failed", i); continue
        kinds, parents = {}, {}
        for b in here["results"]["bindings"]: kinds.setdefault(b["i"]["value"].rsplit("/", 1)[1], set()).add(b["k"]["value"].rsplit("/", 1)[1])
        for b in up["results"]["bindings"]: parents.setdefault(b["i"]["value"].rsplit("/", 1)[1], []).append(b["l"]["value"])
        for q in batch:
            k = kinds.get(q, set()); part = k & {"Q123705", "Q41176"}  # neighbourhood, building
            if q in KNOWN_CITIES: found[q] = data["places"][q]["label"]
            elif "Q6256" in k: found[q] = ""
            elif k & {"Q515", "Q3957", "Q532", "Q15284", "Q486972"} and not (part and "Q515" not in k): found[q] = data["places"].get(q, {}).get("label", "")
            else: found[q] = parents[q][0] if len(set(parents.get(q, []))) == 1 else ""
        (work / "wikidata.json").write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8"); time.sleep(0.5)
    print(len(found), "places;", sum(not v for v in found.values()), "without a single city")


def gleif(work):
    data = json.loads((work / "wikidata.json").read_text()); folder = work / "gleif"; folder.mkdir(exist_ok=True)
    wanted = sorted({c["v"] for it in data["items"].values() for c in it.get("P1278", []) if re.fullmatch(r"[A-Z0-9]{20}", str(c["v"]))})
    todo = [lei for lei in wanted if not (folder / f"{lei}.json").exists()]
    for i in range(0, len(todo), 50):  # batched to stay far below the public limit of 60 requests per minute
        result = api("https://api.gleif.org/api/v1/lei-records?page%5Bsize%5D=50&filter%5Blei%5D=" + ",".join(todo[i:i + 50]))
        for record in (result or {}).get("data", []):
            (folder / f"{record['id']}.json").write_text(json.dumps({"accessed_at": TODAY, **record["attributes"]}, ensure_ascii=False))
        time.sleep(2)
    print(len(wanted), "LEIs named by Wikidata;", sum((folder / f"{lei}.json").exists() for lei in wanted), "records retrieved")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(); parser.add_argument("stage", choices=["official", "wikidata", "settlements", "gleif", "leads"]); parser.add_argument("--work", type=Path, required=True); parser.add_argument("--search", action="store_true", help="also search Wikidata by name for leads without a domain match (slow)")
    args = parser.parse_args(); (args.work / "official").mkdir(parents=True, exist_ok=True); rows = leads()
    if args.stage == "leads": print(len(rows), "unique leads including existing")
    elif args.stage == "wikidata": wikidata(rows, args.work, args.search)
    elif args.stage == "settlements": settlements(args.work)
    elif args.stage == "gleif": gleif(args.work)
    else:
        with cf.ThreadPoolExecutor(32) as pool:
            for n, future in enumerate(cf.as_completed([pool.submit(official, r, args.work) for r in rows]), 1):
                if future.exception(): print("ERR", repr(future.exception())[:200], flush=True)
                if n % 200 == 0: print(n, flush=True)
