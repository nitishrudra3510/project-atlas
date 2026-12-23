"""Turns collected evidence into sourced facts for one company. Anything doubtful stays empty with the reason."""
import re, urllib.parse
from difflib import SequenceMatcher
from assess_identity import core, live, similar
from collect_company_evidence import host_of, norm, registrable

THIS_YEAR = 2026
BUCKETS = [(10, "1-10"), (50, "11-50"), (200, "51-200"), (500, "201-500"), (1000, "501-1,000"), (5000, "1,001-5,000"), (10000, "5,001-10,000")]
bucket = lambda n: next((label for top, label in BUCKETS if n <= top), "10,001+")
near_top = lambda n: any(0.8 * top <= n <= top for top, _ in BUCKETS)  # "9,000+" may already be in the next category
FOUNDED = re.compile(r"\b(?:(?:was |were )?(?:founded|established|incorporated)(?: (?:in|back in|by [^.]{3,60}? in))(?: [A-Z][a-z]+,?)?|(?:founded|established|est\.)|since(?: our founding in)?)\s*:?\s*((?:1[5-9]|20)\d\d)\b", re.I)
GENERIC_MAIL = re.compile(r"^(info|contact|contactus|contact-us|hello|hi|office|mail|enquir\w*|inquir\w*|press|media|sales|support|help|service|customer\w*|marketing|communications?|pr|reception|general|business|care)$")


def official_pages(ev): return [(k, p) for k, p in ev["pages"].items() if p.get("status") == 200 and registrable(host_of(p["final_url"])) == registrable(ev["host"])]


def founded(ev):
    """(year, basis, url, note, conflict). The company's own statement wins; a disagreement is recorded."""
    if ev.get("no_founded"): return None, "", "", "", ""
    stated, loose = [], []  # "since 2018" may describe a campaign or an office, so it only ever confirms
    for kind, page in sorted(official_pages(ev)):  # about before home
        for org in page["organisations"]:
            m = re.match(r"(\d{4})", str(org.get("foundingDate") or ""))
            if m: stated.append((int(m[1]), page["final_url"], f"foundingDate in the page's structured data: {org['foundingDate']}"))
        for quote in page["years"]:
            m = FOUNDED.search(quote)
            if m and not re.search(r"\bcopyright|©|all rights|customers? since|member since", quote, re.I): (loose if re.match("since", m[0], re.I) and "founding" not in m[0].lower() else stated).append((int(m[1]), page["final_url"], f'"{quote[:140]}"'))
    claims = live(ev["item"].get("P571")); wd = None
    for c in claims:
        when, precision = c["v"].split("|")
        if int(precision) >= 9 and when[0] == "+": wd = int(when[1:5]); break
    stated += [s for s in loose if s[0] == wd]
    years = {y for y, _, _ in stated if 1500 <= y <= THIS_YEAR}
    if wd and len({int(c["v"][1:5]) for c in claims}) > 1: wd = None if not years else wd
    if wd in years: y, url, note = next(s for s in stated if s[0] == wd); return y, "Official disclosure", url, note, ""
    if len(years) == 1 and wd:
        y, url, note = next(s for s in stated if s[0] in years)
        return None, "", "", "", f"Founded year conflict: the official page states {y} ({note}) while Wikidata records {wd}; left empty"
    if len(years) == 1:
        y, url, note = next(s for s in stated if s[0] in years); return y, "Official disclosure", url, note, ""
    if wd and not years: return wd, "Third-party: Wikidata", ev["wikidata_url"], f"Wikidata inception (P571) {wd}", ""
    if len(years) > 1: return None, "", "", "", f"Founded year conflict: official pages mention {', '.join(map(str, sorted(years)))}{f' and Wikidata {wd}' if wd else ''}; left empty"
    return None, "", "", "", ""


def employees(ev):
    claims = [c for c in ev["item"].get("P1128", []) if re.match(r"\+\d+$", str(c["v"])) and c["when"]]
    dated = sorted(((c["when"][1:5], int(c["v"][1:])) for c in claims), reverse=True)
    recent = dated[0] if dated and int(dated[0][0]) >= 2018 and dated[0][1] > 0 else None
    for _, page in sorted(official_pages(ev)):
        for org in page["organisations"]:
            value = org.get("numberOfEmployees")
            if isinstance(value, dict): value = value.get("value") or (f"{value.get('minValue')}-{value.get('maxValue')}" if value.get("minValue") and value.get("maxValue") else None)
            m = re.fullmatch(r"\s*([\d,]+)\s*(\+?|-\s*[\d,]+)\s*", str(value or ""))
            if m and "-" not in m[2] and int(m[1].replace(",", "")) > 0:
                n = int(m[1].replace(",", ""))
                if m[2] and near_top(n): continue
                return bucket(n), f"{value} (numberOfEmployees in the official page's structured data)", "Official disclosure", page["final_url"]
        for quote in page["staff"]:
            m = re.search(r"\b(\d[\d,]*)(\+?)\s+(?:(?:talented|dedicated|global|skilled|passionate|full[- ]time)\s+)?(?:employees|colleagues)\b", quote, re.I)
            if m and recent:
                n = int(m[1].replace(",", "") or 0)
                if recent[1] / 2 <= n <= recent[1] * 2 and not ((m[2] or re.search(r"(over|more than|above|exceeding|>)\s*$", quote[:m.start()], re.I)) and near_top(n)): return bucket(n), quote.strip()[:200], "Official disclosure", page["final_url"]
    if recent: return bucket(recent[1]), f"{recent[1]:,} employees ({recent[0]}, Wikidata)", f"Third-party: Wikidata, figure dated {recent[0]}", ev["wikidata_url"]
    return None


def linkedin(ev):
    slugs = [u for _, p in sorted(official_pages(ev), reverse=True) for u in p["linkedin"]]
    slugs = list(dict.fromkeys(slugs)); keys = {core(ev["name"]), norm(ev["name"]), norm(ev["host"].split(".")[-2] if registrable(ev["host"]).count(".") == 1 else ev["host"].split(".")[0])}
    for url in slugs:
        tail = norm(urllib.parse.unquote(url.rsplit("/", 1)[1]))
        if any(len(k) >= 2 and (k in tail or (len(tail) >= 4 and tail in k)) for k in keys): return url, url_page(ev, url)
    return None


def url_page(ev, url): return next(p["final_url"] for _, p in sorted(official_pages(ev), reverse=True) if url in p["linkedin"])


NOT_A_LOGO = re.compile(r"og[-_]?im|[-_/]og[-_.]|opengraph|open-graph|social|share|hero|photo|banner|award|winner|seo|author|meta-image|policies|frame[-_]|group[-_%]|gallery|family-of|yoast|screenshot|admin\.|data:|%20|favicon|apple-touch|android-|app-icon|app/smush", re.I)
IMAGE = re.compile(r"\.(svg|png|jpe?g|webp|gif|ico|ashx)\b|/image|/content/|\?", re.I)


def is_logo(url, keys):
    """A 'logo' value is kept only when the address itself points to a logo, wordmark or brand-named image file."""
    tail = urllib.parse.urlsplit(url).path.rsplit("/", 1)[-1].lower()
    if len(url) > 400 or NOT_A_LOGO.search(url.split("://", 1)[1]) or not IMAGE.search(url): return False
    return bool(re.search(r"logo|wordmark|logomark", url, re.I)) or any(len(k) >= 3 and k in norm(tail) for k in keys)


def logo(ev):
    if ev.get("no_logo"): return None
    keys = {norm(ev["host"].split(".")[0]), core(ev["name"]), norm(registrable(ev["host"]).split(".")[0])}
    for _, page in sorted(official_pages(ev), reverse=True):
        for org in page["organisations"]:
            value = org.get("logo"); value = value[0] if isinstance(value, list) and value else value
            value = value.get("url") or value.get("contentUrl") if isinstance(value, dict) else value
            if isinstance(value, str) and value.strip() and (similar(str(org.get("name") or ""), ev["name"]) or norm(str(org.get("name") or "")) in keys):
                url = urllib.parse.urljoin(page["final_url"], value.strip())
                if re.fullmatch(r"https://[^\s\"<>]+", url) and is_logo(url, keys): return url, page["final_url"], "logo in the official page's structured data"
        for url in page["logo_images"]:
            stem = norm(urllib.parse.unquote(urllib.parse.urlsplit(url).path.rsplit("/", 1)[-1]))
            if re.fullmatch(r"https://[^\s\"<>]+", url) and any(len(k) >= 3 and k in stem for k in keys) and is_logo(url, keys): return url, page["final_url"], "logo image on the official page"
    return None


def contacts(ev):
    out = {}; page = ev["pages"].get("contact", {})
    if page.get("status") == 200 and registrable(host_of(page["final_url"])) == registrable(ev["host"]): out["page"] = page["final_url"].split("?")[0]
    for _, p in sorted(official_pages(ev)):
        if p is not page and p is not ev["pages"].get("home"): continue
        for mail in p["mailto"]:
            if "email" not in out and re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", mail) and registrable(mail.split("@")[1]) == registrable(ev["host"]) and GENERIC_MAIL.match(mail.split("@")[0]): out["email"] = (mail, p["final_url"])
        if p is page:
            numbers = {re.sub(r"\D", "", t): t for t in p["tel"]}
            if len(numbers) == 1:
                tel = re.sub(r"\s+", " ", next(iter(numbers.values()))).strip()
                if re.fullmatch(r"\+?[0-9()./ -]{7,30}", tel) and 8 <= len(re.sub(r"\D", "", tel)) <= 15: out["phone"] = (tel, p["final_url"])
    return out


AGENT_TOWNS = {"wilmington", "dover", "lewes", "newark", "newcastle"}  # Delaware registered-agent addresses
AGENT_NAMES = re.compile(r"c/o|corporation trust|corporation service|csc|registered agent|ct corporation|registered office", re.I)


def headquarters(ev, places, city_of=None):
    """Returns (Wikidata city, GLEIF address, note). A GLEIF address is ignored when it is only a registered-agent
    address, and yields to Wikidata when it merely repeats the legal address and names another city."""
    if ev.get("no_hq"): return None, None, ""
    claims = live(ev["item"].get("P159")); wd = None
    home = [i for c in ev["item"].get("P17", []) for i in places.get(c["v"], {}).get("iso", [])]
    if len({c["v"] for c in claims}) == 1:
        place = places.get(claims[0]["v"], {}); iso = place.get("iso", []); country = iso[0] if len(iso) == 1 else next((i for i in home if i in iso), None)
        city = (city_of or {}).get(claims[0]["v"], place.get("label"))
        if city and country: wd = (city, country)
    g = ev["gleif"]; reg = None
    if not g: return wd, None, ""
    a, legal = g["entity"]["headquartersAddress"], g["entity"]["legalAddress"]
    if a.get("city") and re.fullmatch(r"[A-Z]{2}", a.get("country") or ""): reg = a
    if not reg: return wd, None, ""
    text = " ".join([*(a.get("addressLines") or []), a.get("addressNumber") or "", a.get("mailRouting") or ""])
    agent = (a["country"] == "US" and a.get("region") == "US-DE" and norm(a["city"]) in AGENT_TOWNS) or bool(AGENT_NAMES.search(text))
    if agent and not (wd and similar(wd[0], a["city"])): return wd, None, ""
    if not wd or similar(wd[0], a["city"]) or SequenceMatcher(None, norm(wd[0]), norm(a["city"])).ratio() > 0.85 or not a["city"].isascii(): return wd, (reg if not wd or reg["country"] == wd[1] else None), ""
    same = (a.get("addressLines"), a["city"]) == (legal.get("addressLines"), legal["city"])
    if reg["country"] != wd[1] or same: return wd, None, f"Headquarters note: GLEIF record {g['lei']} gives an address in {a['city']}, {a['country']}, while Wikidata records {wd[0]}, {wd[1]}. The GLEIF address is not used"
    return wd, reg, f"Headquarters note: Wikidata records {wd[0]}, {wd[1]}; the headquarters address in the GLEIF register is used"
