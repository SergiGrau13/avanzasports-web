#!/usr/bin/env python3
"""Avanza Sports website v2 — static build with full SEO / GEO layer.
Generates every page, JSON-LD, robots.txt, sitemap.xml, llms.txt and llms-full.txt."""
import os, re, json, html, math, datetime
from PIL import Image

OUT = os.path.dirname(os.path.abspath(__file__))
DEST = os.path.abspath(os.environ.get("AVZ_OUT") or OUT)   # where generated pages go (web build: _site)
os.makedirs(DEST, exist_ok=True)
SEED = json.load(open(os.path.join(OUT, "content", "posts.json"), encoding="utf-8"))
SITECFG = json.load(open(os.path.join(OUT, "content", "site.json"), encoding="utf-8"))
FORM_TO = SITECFG.get("formEmail", "info@avanzasports.com")
GH_REPO = SITECFG.get("repo", "SergiGrau13/avanzasports-web")
TARGET = os.environ.get("AVZ_TARGET", "artifact")   # "artifact" (claude.ai preview) or "web" (GitHub Pages / final domain)
WEB = TARGET == "web"
INDEXABLE = WEB and bool(SITECFG.get("indexable"))
def post_href(p): return f"journal-{p['slug']}.html" if WEB else f"post.html#{p['slug']}"
POSTS = sorted([p for p in SEED if p.get("status") == "published"], key=lambda p: p["date"], reverse=True)
def post_path(p):
    c = p.get("canonical") or ""
    if c.startswith("https://avanzasports.com/"): return c[len("https://avanzasports.com"):]
    y, m, d = p["date"].split("-"); return f"/{y}/{m}/{d}/{p['slug']}/"
JPAGES = {f"journal-{p['slug']}.html": post_path(p) for p in POSTS}
def cover(p):
    cp = p.get("coverPath") or ""
    return cp.split("/", 1)[1] if re.match(r"^assets/[A-Za-z0-9/_.-]+\.(jpe?g|png|webp|gif)$", cp, re.I) and os.path.exists(os.path.join(OUT, cp)) else "og-image.jpg"
# self-hosted film loop (drop assets/avanza-film.mp4 in and it autoplays everywhere, artifact included)
_fv = SITECFG.get("filmVideo") if WEB else ("assets/avanza-film.mp4" if os.path.exists(os.path.join(OUT, "assets", "avanza-film.mp4")) else None)
_fv = _fv if (_fv and re.match(r"^assets/[A-Za-z0-9/_.-]+\.(mp4|webm)$", _fv) and os.path.exists(os.path.join(OUT, _fv))) else None
FILM_VIDEO = (f'<video class="film-video" autoplay muted loop playsinline preload="auto" poster="assets/video-poster.jpg" aria-hidden="true" tabindex="-1">'
              f'<source src="{_fv}" type="video/{_fv.rsplit(".", 1)[1]}"></video>') if _fv else ""
SITE = "https://avanzasports.com"
TODAY = (datetime.date.today() if WEB else datetime.date(2026, 12, 17)).isoformat()
ORG_ID = SITE + "/#organization"
LOGO = SITE + "/assets/brand/avanza-logo-vertical-color.png"

# canonical URLs keep the live site's paths so existing rankings carry over
PAGES = {
    "index.html": "/", "about.html": "/about-us/", "projects.html": "/portfolio/",
    "real-madrid-foundation.html": "/real-madrid-foundation/", "rafa-nadal-academy.html": "/rafa-nadal-academy/",
    "padel-camps.html": "/padel-camps/", "avanza-talent.html": "/avanza-talent/", "avanza-tennis-club.html": "/avanza-tennis-club/",
    "football-tournaments.html": "/football-tournaments/", "blog.html": "/journals/", "contact.html": "/contact/", "facts.html": "/facts/",
}
PAGES.update({"soccer-camps.html": "/soccer-camps/", "tennis-camps.html": "/tennis-camps/", "summer-camps.html": "/summer-camps/",
              "madrid-experience.html": "/madrid-experience/", "what-we-do.html": "/what-we-do/",
              "es-futbol.html": "/es/campamentos-de-futbol/", "es-tenis.html": "/es/campamentos-de-tenis/"})
for _slug in ("privacy-policy", "legal-notice", "cookie-policy", "accessibility", "faqs", "me-recreational-faqs", "receipts", "receipts-privacy"):
    if os.path.exists(os.path.join(OUT, "content", "legacy", "pages", _slug + ".json")): PAGES[_slug + ".html"] = "/" + _slug + "/"
PROJECT_PAGES = {"real-madrid-foundation.html", "rafa-nadal-academy.html", "padel-camps.html", "avanza-talent.html", "avanza-tennis-club.html", "football-tournaments.html"}


# ------------------------------------------------------------------ Markdown (same subset as js/md.js), for pre-rendered stories
def _safe_href(u):
    u = u.strip()
    if re.match(r"^https://[^\s\"'<>]+$", u, re.I) or re.match(r"^mailto:[^\s\"'<>]+$", u, re.I) or re.match(r"^[a-z0-9-]+\.html(#[a-z0-9-]*)?$", u, re.I): return u
    if re.match(r"^/[a-z0-9/_-]*$", u, re.I): return u[1:] or "./"
    return None
def _safe_src(u):
    u = u.strip()
    return u if re.match(r"^assets/[A-Za-z0-9/_.-]+\.(jpe?g|png|webp|gif)$", u, re.I) else None
def md_inline(t):
    out, last = [], 0
    for m in re.finditer(r"(\*\*([^*]+?)\*\*)|(\*([^*\s][^*]*?)\*)|(\[([^\]]+)\]\(([^)\s]+)\))", t):
        out.append(esc(t[last:m.start()]))
        if m.group(1): out.append("<strong>" + md_inline(m.group(2)) + "</strong>")
        elif m.group(3): out.append("<em>" + md_inline(m.group(4)) + "</em>")
        else:
            h = _safe_href(m.group(7))
            if h: out.append(f'<a href="{esc(h)}"' + (' target="_blank" rel="noopener"' if h.startswith("https:") else "") + ">" + md_inline(m.group(6)) + "</a>")
            else: out.append(esc(m.group(6)))
        last = m.end()
    out.append(esc(t[last:]))
    return "".join(out)
def md_html(src):
    lines, i, para, out = (src or "").replace("\r\n", "\n").split("\n"), 0, [], []
    def flush():
        if para: out.append("<p>" + md_inline(" ".join(para)) + "</p>"); para.clear()
    while i < len(lines):
        t = lines[i].strip()
        if not t: flush(); i += 1; continue
        m = re.match(r"^(#{2,4})\s+(.+)$", t)
        if m: flush(); n = min(len(m.group(1)), 4); out.append(f"<h{n}>{md_inline(m.group(2))}</h{n}>"); i += 1; continue
        m = re.match(r"^!\[([^\]]*)\]\(([^)\s]+)\)$", t)
        if m:
            flush(); s = _safe_src(m.group(2))
            if s: out.append(f'<figure><img src="{esc(s)}" alt="{esc(m.group(1))}" loading="lazy" decoding="async">' + (f"<figcaption>{esc(m.group(1))}</figcaption>" if m.group(1) else "") + "</figure>")
            i += 1; continue
        if t.startswith(">"):
            flush(); buf = []
            while i < len(lines) and lines[i].strip().startswith(">"): buf.append(re.sub(r"^>\s?", "", lines[i].strip())); i += 1
            out.append("<blockquote><p>" + md_inline(" ".join(buf)) + "</p></blockquote>"); continue
        if re.match(r"^[-*]\s+", t) or re.match(r"^\d+[.)]\s+", t):
            flush(); ordered = t[0].isdigit(); rx = r"^\d+[.)]\s+" if ordered else r"^[-*]\s+"; items = []
            while i < len(lines) and re.match(rx, lines[i].strip()): items.append("<li>" + md_inline(re.sub(rx, "", lines[i].strip())) + "</li>"); i += 1
            tag = "ol" if ordered else "ul"; out.append(f"<{tag}>" + "".join(items) + f"</{tag}>"); continue
        if re.match(r"^(-{3,}|\*{3,})$", t): flush(); out.append("<hr>"); i += 1; continue
        para.append(t); i += 1
    flush()
    return "\n".join(out)
def md_words(src): return len(re.sub(r"[#>*_`\[\]()!]", " ", re.sub(r"\]\([^)]*\)", "]", src or "")).split())

TEMPLATES = {"post.html": "/blog/", "admin.html": "/admin/"}
def path_of(f): return PAGES.get(f) or TEMPLATES.get(f) or JPAGES.get(f) or XPAGES[f]
def url(f): return SITE + path_of(f)
XPAGES = {}   # extra generated pages (legal, legacy FAQ, landing pages) registered at build time
BASE = (SITECFG.get("basePath") or ("/" if SITECFG.get("domain") else "/avanzasports-web/")) if WEB else ""
def out_file(f):
    if not WEB: return f
    p = path_of(f).strip("/")
    if p.endswith(".html"): return p
    return (p + "/index.html") if p else "index.html"
def rel(f):
    p = path_of(f).lstrip("/")
    return p or "./"
_LINK = re.compile(r'href="([a-z0-9-]+\.html)(#[^"]*)?"')
def localize(doc, f):
    """Web build: every page lives at its clean URL (same paths as the WordPress site) and resolves assets from <base>."""
    if not WEB: return doc
    doc = doc.replace('<meta charset="utf-8">', f'<meta charset="utf-8">\n<base href="{BASE}">', 1)
    def sub(m):
        t, frag = m.group(1), m.group(2) or ""
        try: return f'href="{rel(t)}{frag}"'
        except KeyError: return m.group(0)
    doc = _LINK.sub(sub, doc)
    me = rel(f) if f else ""
    doc = re.sub(r'href="(#[A-Za-z][^"]*)"', lambda m: f'href="{me}{m.group(1)}"', doc)
    return doc
def write_page(f, doc):
    fp = os.path.join(DEST, out_file(f)); os.makedirs(os.path.dirname(fp) or DEST, exist_ok=True)
    with open(fp, "w") as fh: fh.write(localize(doc, f))
def esc(s): return html.escape(s, quote=True)

_dims = {}
def dims(src):
    if src not in _dims:
        with Image.open(os.path.join(OUT, "assets", src)) as im: _dims[src] = im.size
    return _dims[src]
def img(src, alt, cls="", lazy=True, extra=""):
    w, h = dims(src)
    c = f' class="{cls}"' if cls else ""
    l = ' loading="lazy" decoding="async"' if lazy else ' fetchpriority="high" decoding="async"'
    return f'<img src="assets/{src}" alt="{esc(alt)}" width="{w}" height="{h}"{c}{l}{extra}>'

ARR = '<span class="arr"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>'
ARR_UR = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8"/></svg>'
IG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/></svg>'
YT = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M23 7.5a3 3 0 0 0-2.1-2.1C19 5 12 5 12 5s-7 0-8.9.4A3 3 0 0 0 1 7.5 31 31 0 0 0 .6 12 31 31 0 0 0 1 16.5a3 3 0 0 0 2.1 2.1C5 19 12 19 12 19s7 0 8.9-.4a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .4-4.5 31 31 0 0 0-.4-4.5zM9.8 15.2V8.8L15.6 12z"/></svg>'
LI = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3zM9.5 9.5h3.8v1.6h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.2c0-1.2 0-2.9-1.8-2.9s-2 1.4-2 2.8V21h-4z"/></svg>'
TT = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.6 2h-3.4v13.3a2.9 2.9 0 1 1-2-2.8V9a6.3 6.3 0 1 0 5.4 6.2V8.4a7.9 7.9 0 0 0 4.4 1.4V6.4a4.5 4.5 0 0 1-4.4-4.4z"/></svg>'
FB = '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 8.5V6.6c0-.9.6-1.1 1-1.1h2.6V1.5L14 1.5C10.1 1.5 9.3 4.4 9.3 6.3v2.2H7v4h2.3V22.5H14V12.5h3.2l.4-4z"/></svg>'

NAV = [("soccer-camps.html", "Soccer camps"), ("tennis-camps.html", "Tennis camps"), ("projects.html", "Projects"), ("about.html", "About"), ("blog.html", "Journal"), ("contact.html", "Contact")]

# ------------------------------------------------------------------ shared data
FACTS = {
    "founded": "2013",
    "players": "15,000+ players per season",
    "events": "140+ events per season",
    "cities": "110+ cities (59 Real Madrid Foundation + 52 Rafa Nadal Academy)",
}
RMF_COUNTRIES = ["United States", "Mexico", "Costa Rica", "Ecuador", "Peru", "Puerto Rico", "Dominican Republic"]
RNA_COUNTRIES = ["United States", "Puerto Rico", "Mexico", "Colombia", "Ecuador", "Costa Rica", "Peru", "Chile", "Argentina", "Panama", "Paraguay", "Uruguay"]
DEFINITION = ("Avanza Sports (also Avanza USA) is a US sports management and experiences company founded in 2013 and an official "
              "partner of the Real Madrid Foundation and the Rafa Nadal Academy. It runs Real Madrid Foundation youth soccer camps, "
              "Rafa Nadal Academy junior and adult tennis camps, padel camps, international youth tournaments and sports trips across the "
              "United States, Latin America, Spain and the Middle East, reaching more than 15,000 players every season.")

ORG = {
    "@type": ["Organization", "SportsOrganization"], "@id": ORG_ID, "name": "Avanza Sports", "alternateName": ["Avanza", "Avanza USA", "Avanza Sports USA"], "legalName": "Avanza Sports",
    "url": SITE + "/", "logo": {"@type": "ImageObject", "url": LOGO}, "image": SITE + "/assets/og-image.jpg",
    "description": DEFINITION, "slogan": "Changing lives through sports", "foundingDate": "2013",
    "email": "info@avanzasports.com", "telephone": "+1-305-320-9545",
    "address": {"@type": "PostalAddress", "streetAddress": "1290 N Orange St.", "addressLocality": "Wilmington", "addressRegion": "DE", "postalCode": "19801", "addressCountry": "US"},
    "contactPoint": [{"@type": "ContactPoint", "contactType": "customer service", "email": "info@avanzasports.com", "telephone": "+1-305-320-9545", "availableLanguage": ["English", "Spanish"]}],
    "areaServed": sorted(set(RMF_COUNTRIES + RNA_COUNTRIES + ["Spain", "Kuwait"])),
    "sport": ["Soccer", "Tennis", "Padel"],
    "knowsAbout": ["Youth soccer camps", "Summer soccer camps", "Real Madrid Foundation clinics", "Junior tennis camps", "Adult tennis camps", "Rafa Nadal Academy methodology", "Padel camps", "International youth soccer tournaments", "Sports travel experiences", "Tennis player representation", "Sports management", "Values-based sports education"],
    "brand": [{"@type": "Brand", "name": "Real Madrid Foundation Soccer Camps USA", "url": "https://rmfclinicsusa.com/"}, {"@type": "Brand", "name": "Rafa Nadal Academy Camps USA", "url": "https://rafanadalacademycampusa.com/"}],
    "subjectOf": [{"@type": "NewsArticle", "url": "https://www.realmadrid.com/en-US/news/club/foundation/este-verano-los-clinics-de-la-fundacion-real-madrid-continuan-en-estados-unidos-24-04-2026", "publisher": {"@type": "Organization", "name": "Real Madrid Foundation", "url": "https://www.realmadrid.com/"}},
                  {"@type": "NewsArticle", "url": "https://www.realmadrid.com/en-US/news/club/foundation/exito-de-los-clinics-de-la-fundacion-real-madrid-a-estados-unidos-28-08-2025", "publisher": {"@type": "Organization", "name": "Real Madrid Foundation", "url": "https://www.realmadrid.com/"}}],
    "sameAs": ["https://www.instagram.com/avanzasports/", "https://www.youtube.com/@avanzasports3469", "https://rmfclinicsusa.com/", "https://rafanadalacademycampusa.com/"],
    "numberOfEmployees": {"@type": "QuantitativeValue", "value": 21},
}

# ------------------------------------------------------------------ head / header / footer
def head(f, title, desc, graph, og_img="og-image.jpg", preload_hero=None, robots="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1", lang="en-US", alts=None):
    canon = url(f)
    ld = json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, separators=(",", ":"))
    pre = f'<link rel="preload" as="image" href="assets/{preload_hero}">' if preload_hero else ""
    return f'''<!DOCTYPE html>
<html lang="{lang}" class="no-js">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<meta name="robots" content="{robots}">
<link rel="canonical" href="{canon}">
{"".join(f'<link rel="alternate" hreflang="{hl}" href="{url(af)}">' for hl, af in (alts or [("en-us", f), ("x-default", f)]))}
<meta name="theme-color" content="#0A0A0B">
<meta name="color-scheme" content="dark light">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="Avanza">
<meta name="application-name" content="Avanza Sports">
<meta name="format-detection" content="telephone=no">
<link rel="manifest" href="manifest.webmanifest">
<script>try{{if(sessionStorage.getItem('avz-l'))document.documentElement.classList.add('no-loader')}}catch(e){{}}</script>
<meta name="author" content="Avanza Sports">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Avanza Sports">
<meta property="og:locale" content="{lang.replace('-', '_')}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{canon}">
<meta property="og:image" content="{SITE}/assets/{og_img}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Avanza Sports — Changing lives through sports">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(desc)}">
<meta name="twitter:image" content="{SITE}/assets/{og_img}">
<link rel="icon" href="assets/brand/favicon-48.png" type="image/png" sizes="48x48">
<link rel="icon" href="assets/brand/favicon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="assets/brand/apple-touch-icon.png">
<link rel="preload" href="assets/clash-600.woff2" as="font" type="font/woff2" crossorigin>
{pre}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="site.css">
<script type="importmap">{{"imports":{{"three":"./js/three.module.min.js"}}}}</script>
<script type="application/ld+json">{ld}</script>
</head>'''

TAB_ICONS = {
    "home": '<path d="M3.5 10.5 12 3.8l8.5 6.7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
    "soccer": '<circle cx="12" cy="12" r="9"/><path d="m12 7.6 3.1 2.2-1.2 3.7h-3.8l-1.2-3.7zM12 3v4.6M15.1 9.8l4.4-1.4M13.9 13.5l2.7 3.7M10.1 13.5l-2.7 3.7M8.9 9.8 4.5 8.4"/>',
    "tennis": '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.6c3 3.3 3 9.5 0 12.8M18.3 5.6c-3 3.3-3 9.5 0 12.8"/>',
    "journal": '<rect x="4.5" y="3.5" width="15" height="17" rx="2.5"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
    "contact": '<path d="M20.5 12a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1-4.4A8.5 8.5 0 1 1 20.5 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
}
TAB_GROUPS = {
    "home": {"index.html"},
    "soccer": {"soccer-camps.html", "real-madrid-foundation.html", "madrid-experience.html", "football-tournaments.html", "es-futbol.html", "summer-camps.html", "faqs.html", "me-recreational-faqs.html"},
    "tennis": {"tennis-camps.html", "rafa-nadal-academy.html", "padel-camps.html", "avanza-tennis-club.html", "avanza-talent.html", "es-tenis.html"},
    "journal": {"blog.html", "post.html"},
    "contact": {"contact.html"},
}
TABS = [("home", "index.html", "Home"), ("soccer", "soccer-camps.html", "Soccer"), ("tennis", "tennis-camps.html", "Tennis"), ("journal", "blog.html", "Journal"), ("contact", "contact.html", "Contact")]
def tabbar(active):
    cur = next((k for k, g in TAB_GROUPS.items() if active in g), "journal" if active.startswith("journal-") else None)
    items = "".join(f'<a href="{h}"{" aria-current=\"page\"" if k == cur else ""}><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{TAB_ICONS[k]}</svg><span>{t}</span></a>' for k, h, t in TABS)
    return f'<nav class="tabbar" aria-label="Quick navigation">{items}</nav>'

def header(active):
    def is_active(h): return h == active or (h == "projects.html" and active in PROJECT_PAGES)
    links = "".join(f'<a href="{h}"{" aria-current=\"page\"" if is_active(h) else ""}><sup>0{i+1}</sup>{t}</a>' for i, (h, t) in enumerate(NAV))
    mlinks = "".join(f'<a href="{h}"><sup>0{i+1}</sup>{t}</a>' for i, (h, t) in enumerate(NAV))
    return f'''<a class="skip" href="#main">Skip to content</a>
<div class="progress" aria-hidden="true"></div>
<header class="site-head"><div class="wrap">
  <a class="logo" href="index.html" aria-label="Avanza Sports — home">{img("brand/avanza-logo-white.png", "Avanza Sports", lazy=False)}</a>
  <nav class="nav" aria-label="Main">{links}</nav>
  <div class="head-r">
    <a class="btn btn-red" href="contact.html" data-cursor="Talk">Let&rsquo;s talk {ARR}</a>
    <button class="burger" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="menu"><i></i><i></i></button>
  </div>
</div></header>
<div class="menu" id="menu" aria-hidden="true"><nav aria-label="Mobile">{mlinks}</nav><div class="mcta"><a class="btn btn-red" href="soccer-camps.html">Soccer camps {ARR}</a><a class="btn btn-ghost" href="tennis-camps.html">Tennis camps</a></div><div class="mfoot"><a href="mailto:info@avanzasports.com">info@avanzasports.com</a><a href="tel:+13053209545">+1 305-320-9545</a></div></div>
{tabbar(active)}'''

FOOTER = f'''<footer class="site-foot"><div class="wrap">
  <div class="f-grid">
    <div class="f-brand">
      {img("brand/avanza-logo-white.png", "Avanza Sports")}
      <p>Official Real Madrid Foundation soccer camps and Rafa Nadal Academy tennis camps across the United States, Latin America and Spain. Changing lives through sports since 2013.</p>
      <form class="news" aria-label="Newsletter" data-to="{FORM_TO}"><label class="sr-only" for="nl">Email address</label><input id="nl" type="email" name="email" required placeholder="Your email" autocomplete="email"><button type="submit">Subscribe</button></form>
      <p class="news-note">By subscribing you agree with our Privacy Policy.</p>
      <p class="news-ok">Thanks! You&rsquo;re on the list.</p>
    </div>
    <nav aria-label="Camps"><h4>Camps</h4><ul><li><a href="soccer-camps.html">Soccer camps USA</a></li><li><a href="tennis-camps.html">Tennis camps USA</a></li><li><a href="summer-camps.html">Summer camps 2027</a></li><li><a href="madrid-experience.html">Madrid Experience</a></li><li><a href="padel-camps.html">Padel camps</a></li><li><a href="es-futbol.html" hreflang="es">Campamentos (espa&ntilde;ol)</a></li></ul></nav>
    <nav aria-label="Company"><h4>Company</h4><ul><li><a href="about.html">About us</a></li><li><a href="what-we-do.html">What we do</a></li><li><a href="projects.html">Projects</a></li><li><a href="facts.html">Key facts &amp; media</a></li><li><a href="blog.html">Journal</a></li><li><a href="contact.html">Contact</a></li></ul></nav>
    <div><h4>Contact</h4><address style="font-style:normal"><ul><li>1290 N Orange St.<br>Wilmington, DE 19801, USA</li><li><a href="mailto:info@avanzasports.com">info@avanzasports.com</a></li><li><a href="tel:+13053209545">+1 305-320-9545</a></li></ul></address>
      <div class="social"><a href="https://www.instagram.com/avanzasports/" aria-label="Instagram">{IG}</a><a href="https://www.youtube.com/@avanzasports3469" aria-label="YouTube">{YT}</a></div>
    </div>
  </div>
  <div class="f-bottom"><span>&copy; 2026 Avanza Sports. All rights reserved.</span><nav aria-label="Legal"><a href="privacy-policy.html">Privacy Policy</a><a href="legal-notice.html">Legal Notice</a><a href="cookie-policy.html">Cookie Policy</a><a href="accessibility.html">Accessibility</a></nav></div>
</div>
<div class="giant" aria-hidden="true">AVANZA SPORTS</div>
</footer>'''

def page(f, title, desc, body, graph, loader=False, og_img="og-image.jpg", preload_hero=None, robots=None, md=False, lang="en-US", alts=None):
    ld = [dict(ORG), {"@type": "WebSite", "@id": SITE + "/#website", "url": SITE + "/", "name": "Avanza Sports", "publisher": {"@id": ORG_ID}, "inLanguage": "en"}] + graph
    load = ('<div class="loader" aria-hidden="true"><img class="lg" src="assets/brand/avanza-symbol-white.png" alt="" width="347" height="331">'
            '<div><div class="count"><b>00</b><small>Changing lives through sports</small></div><div class="bar"><i></i></div></div></div>') if loader else ""
    doc = f'''{head(f, title, desc, ld, og_img, preload_hero, lang=lang, alts=alts, **({"robots": robots} if robots else ({} if (INDEXABLE or not WEB) else {"robots": "noindex, follow"})))}
<body>
{load}
<div class="grain" aria-hidden="true"></div>
{header(f)}
<main id="main">
{body}
</main>
{FOOTER}
{'<script src="js/md.js" defer></script>' if md else ""}
<script src="site.js" defer></script>
</body>
</html>'''
    write_page(f, doc)

# ------------------------------------------------------------------ components
def crumbs_html(items):
    lis = "".join((f'<li><a href="{h}">{t}</a></li>' if h else f'<li aria-current="page">{t}</li>') for t, h in items)
    return f'<ol class="crumbs">{lis}</ol>'
def crumbs_ld(items, f):
    el = []
    for i, (t, h) in enumerate(items):
        el.append({"@type": "ListItem", "position": i + 1, "name": html.unescape(t), "item": url(h) if h else url(f)})
    return {"@type": "BreadcrumbList", "@id": url(f) + "#breadcrumb", "itemListElement": el}

def faq_html(items, title="Questions, answered", eyebrow="FAQ", intro="", dark=False):
    qs = "".join(f'<details{" open" if i == 0 else ""}><summary><span class="q">{q}</span><span class="pm" aria-hidden="true"></span></summary><div class="ans">{a}</div></details>' for i, (q, a) in enumerate(items))
    return f'''<section class="sec {'void' if dark else ''}" aria-labelledby="faq-h"><div class="wrap faq">
  <div class="side"><span class="eyebrow">{eyebrow}</span><h2 id="faq-h" class="split">{title}</h2><p class="lead">{intro}</p></div>
  <div class="qa">{qs}</div>
</div></section>'''
def faq_ld(items, f):
    import re
    strip = lambda s: html.unescape(re.sub("<[^>]+>", "", s))
    return {"@type": "FAQPage", "@id": url(f) + "#faq", "mainEntity": [{"@type": "Question", "name": strip(q), "acceptedAnswer": {"@type": "Answer", "text": strip(a)}} for q, a in items]}

def webpage_ld(f, name, desc, typ="WebPage", about=None):
    d = {"@type": typ, "@id": url(f) + "#webpage", "url": url(f), "name": name, "description": desc, "isPartOf": {"@id": SITE + "/#website"},
         "about": {"@id": about or ORG_ID}, "publisher": {"@id": ORG_ID}, "inLanguage": "en", "dateModified": TODAY, "breadcrumb": {"@id": url(f) + "#breadcrumb"}}
    return d

def phero(f, crumbs, eyebrow, h1, lead, bg, extra="", alt=""):
    return f'''<section class="phero">
  <div class="bg">{img(bg, alt or "", lazy=False, extra=' data-parallax="0.18"')}</div>
  <div class="wrap on-dark">
    <nav aria-label="Breadcrumb">{crumbs_html(crumbs)}</nav>
    <span class="eyebrow">{eyebrow}</span>
    <h1 class="split{' h1-long' if len(re.sub('<[^>]+>|&[a-z]+;', 'x', h1)) > 34 else ''}">{h1}</h1>
    <p class="lead rv">{lead}</p>
    {extra}
  </div>
</section>'''

def kpis(items, cls=""):
    return f'<div class="kpis {cls}">' + "".join(f'<div><b>{n}</b><span>{l}</span></div>' for n, l in items) + '</div>'

def facts_dl(rows):
    return '<dl class="facts-dl">' + "".join(f'<div><dt>{k}</dt><dd>{v}</dd></div>' for k, v in rows) + '</dl>'

def cta(title='Let&rsquo;s start a <span class="outline">great work</span> right now', text="Clubs, schools, brands and families: tell us what you have in mind and we&rsquo;ll build the experience around it.", btn="Get in touch"):
    return f'''<section class="cta">
  <svg class="ball-deco" viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="96" fill="none" stroke="#fff" stroke-width="3"/><path d="M30 34c40 30 40 102 0 132M170 34c-40 30-40 102 0 132" fill="none" stroke="#fff" stroke-width="3"/></svg>
  <div class="wrap">
    <h2 class="split">{title}</h2>
    <div class="side rv"><p>{text}</p><a class="btn btn-dark" href="contact.html" data-cursor="Talk">{btn} {ARR}</a></div>
  </div>
</section>'''

PROJECTS = [
    ("real-madrid-foundation.html", "rmf-coach.jpg", "Soccer", "Real Madrid Foundation", "Soccer camps in 59 cities across 7 countries, plus the Madrid Experience.", "Real Madrid Foundation coach with young players"),
    ("rafa-nadal-academy.html", "junior-group.jpg", "Tennis", "Rafa Nadal Academy", "Junior and adult camps in 52 cities across 11 countries.", "Junior players celebrating at a Rafa Nadal Academy camp"),
    ("padel-camps.html", "padel-woman.jpg", "Padel", "Padel Camps", "The official Rafa Nadal Academy padel camps for adults.", "Player preparing a padel shot"),
    ("avanza-talent.html", "talent-pablo.jpg", "Talent", "Avanza Talent", "Finding, developing and promoting the next generation.", "Pablo Llamas hitting a backhand at the US Open"),
    ("avanza-tennis-club.html", "exp-paris.jpg", "Experiences", "Avanza Tennis Club", "Grand Slam trips and training in Mallorca for adults.", "Centre court at Roland Garros"),
    ("football-tournaments.html", "tour-girls.jpg", "Soccer", "Youth Soccer Tournaments", "Donosti Cup, MIC Football and MadCup, fully managed.", "Girls team celebrating at a tournament"),
]
def fmt_date(iso):
    d = datetime.date.fromisoformat(iso); return d.strftime("%b %d, %Y")
def post_cards(posts):
    return "".join(f'''<article class="rv"><a class="post" href="{post_href(p)}" data-cursor="Read"><figure>{img(cover(p), p.get("coverAlt", ""))}</figure><div class="meta"><span>{esc(p["category"])}</span><time datetime="{p["date"]}">{fmt_date(p["date"])}</time></div><h3>{esc(p["title"])}</h3></a></article>''' for p in posts)
def blog_ld(posts):
    return [{"@type": "BlogPosting", "headline": p["title"], "description": p.get("excerpt", ""), "url": SITE + post_path(p), "datePublished": p["date"], "image": SITE + "/assets/" + cover(p),
             "author": {"@id": ORG_ID}, "publisher": {"@id": ORG_ID}, "articleSection": p["category"], "wordCount": len(re.sub(r"[#>*_\[\]()!-]", " ", p.get("body", "")).split())} for p in posts]
def seed_json(posts):
    keep = ("slug", "title", "category", "date", "author", "coverPath", "coverAlt", "excerpt", "body", "metaTitle", "metaDescription", "canonical", "featured")
    return json.dumps([{k: p[k] for k in keep if k in p} for p in posts], ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")

def world_map():
    m = json.load(open(os.path.join(OUT, "content", "map.json")))
    W, H = m["W"], m["H"]
    sx = lambda lon: (lon - m["lon0"]) / (m["lon1"] - m["lon0"]) * W
    sy = lambda lat: (m["lat1"] - lat) / (m["lat1"] - m["lat0"]) * H
    pts = [("Miami", 25.8, -80.2, 1), ("New York", 40.7, -74.0, 0), ("Los Angeles", 34.0, -118.2, 0), ("Chicago", 41.9, -87.6, 0), ("Dallas", 32.8, -96.8, 0), ("Seattle", 47.6, -122.3, 0), ("Denver", 39.7, -105.0, 0), ("Atlanta", 33.7, -84.4, 0),
           ("Mexico City", 19.4, -99.1, 0), ("San Juan", 18.4, -66.1, 0), ("Santo Domingo", 18.5, -69.9, 0), ("San José", 9.9, -84.1, 0), ("Panama City", 9.0, -79.5, 0), ("Bogotá", 4.7, -74.1, 0), ("Guayaquil", -2.2, -79.9, 0), ("Lima", -12.0, -77.0, 0),
           ("Santiago", -33.4, -70.6, 0), ("Buenos Aires", -34.6, -58.4, 0), ("Asunción", -25.3, -57.6, 0), ("Punta del Este", -34.9, -54.9, 0),
           ("Madrid", 40.4, -3.7, 2), ("Mallorca", 39.6, 3.0, 2), ("Barcelona", 41.4, 2.2, 0), ("San Sebastián", 43.3, -2.0, 0), ("Paris", 48.9, 2.35, 0), ("London", 51.5, -0.1, 0), ("Monte-Carlo", 43.7, 7.4, 0), ("Rome", 41.9, 12.5, 0), ("Kuwait", 29.4, 47.9, 0)]
    labels = {"Miami", "Madrid", "Mallorca", "Lima", "Buenos Aires", "Mexico City", "Kuwait", "Los Angeles", "London"}
    out = []
    for name, la, lo, kind in pts:
        x, y = sx(lo), sy(la); hub = kind >= 1
        out.append(f'<g class="pt{" hub" if hub else ""}"><circle class="p" cx="{x:.1f}" cy="{y:.1f}" r="3.2" style="animation-delay:{(hash(name)%20)/10:.1f}s"/><circle class="c" cx="{x:.1f}" cy="{y:.1f}" r="{4 if hub else 3}"><title>{name}</title></circle>'
                   + ((f'<text x="{x-8:.1f}" y="{y-7:.1f}" text-anchor="end">{name}</text>' if name == "Madrid" else f'<text x="{x+8:.1f}" y="{y+14:.1f}">{name}</text>' if name == "Mallorca" else f'<text x="{x+7:.1f}" y="{y-6:.1f}">{name}</text>') if name in labels else "") + '</g>')
    arcs = []
    for src in [("Miami", 25.8, -80.2), ("Mexico City", 19.4, -99.1), ("Lima", -12.0, -77.0), ("Los Angeles", 34.0, -118.2), ("Buenos Aires", -34.6, -58.4)]:
        for dst in [(40.4, -3.7), (39.6, 3.0)][:1 if src[0] != "Miami" else 2]:
            x1, y1, x2, y2 = sx(src[2]), sy(src[1]), sx(dst[1]), sy(dst[0])
            mx, my = (x1 + x2) / 2, min(y1, y2) - abs(x2 - x1) * 0.22
            L = math.hypot(x2 - x1, y2 - y1) * 1.25
            arcs.append(f'<path class="arc draw" style="--len:{L:.0f}" d="M{x1:.1f} {y1:.1f}Q{mx:.1f} {my:.1f} {x2:.1f} {y2:.1f}"/>')
    return f'''<svg viewBox="0 0 {W} {H}" role="img" aria-labelledby="map-t map-d"><title id="map-t">Where Avanza Sports operates</title><desc id="map-d">Camps across the United States, Mexico, Central America, the Caribbean and South America; experiences and tournaments in Spain and Europe; a football program in Kuwait.</desc><g class="dots"><path d="{m['dots']}"/></g>{''.join(arcs)}{''.join(out)}</svg>'''

# ================================================================== HOME
HOME_FAQ = [
    ("What is Avanza Sports?", f"<p>{DEFINITION}</p>"),
    ("Where does Avanza Sports run camps?", "<p>Real Madrid Foundation soccer camps run in 59 cities across the United States, Mexico, Costa Rica, Ecuador, Peru, Puerto Rico and the Dominican Republic. Rafa Nadal Academy tennis camps run in 52 cities across the United States, Puerto Rico, Mexico, Colombia, Ecuador, Costa Rica, Peru, Chile, Argentina, Panama, Paraguay and Uruguay. Experiences and tournaments take place in Spain, and a football program runs in Kuwait.</p>"),
    ("How many players take part each season?", "<p>More than 15,000 players join an Avanza Sports program every season: around 6,500 in Real Madrid Foundation camps, around 5,500 in Rafa Nadal Academy camps, plus the Madrid and Mallorca experiences, padel camps and international tournaments.</p>"),
    ("Who coaches the camps?", "<p>Real Madrid Foundation camps are led by Real Madrid Foundation coaches using the Foundation&rsquo;s values-based methodology. Rafa Nadal Academy camps are led by Rafa Nadal Academy coaches, with a methodology built on years at the top of the ATP Tour.</p>"),
    ("How do I register for a camp?", "<p>Registration is handled on each program&rsquo;s official site: <a href=\"https://rmfclinicsusa.com\">rmfclinicsusa.com</a> for Real Madrid Foundation camps in the USA, <a href=\"https://frmclinicsmexico.com\">frmclinicsmexico.com</a> for Mexico, <a href=\"https://frmclinicsavanza.com\">frmclinicsavanza.com</a> for the rest of Latin America and <a href=\"https://rafanadalacademycampusa.com\">rafanadalacademycampusa.com</a> for Rafa Nadal Academy camps.</p>"),
    ("What is the Madrid Experience?", "<p>A one-week program in Madrid led by Real Madrid Foundation coaches that mixes training, values education and culture: sessions at Valdebebas, the Avanza Tournament, an official LaLiga match and tours of the Santiago Bernab&eacute;u and Metropolitano stadiums. It runs around 9 times per season for about 800 players.</p>"),
    ("Does Avanza Sports organize international youth tournaments?", "<p>Yes. Avanza Sports takes international youth teams to the Donosti Cup (San Sebasti&aacute;n), MIC Football (Costa Brava) and MadCup (Madrid), managing registration, accommodation, transport and on-site logistics.</p>"),
    ("How can I contact Avanza Sports?", "<p>Email <a href=\"mailto:info@avanzasports.com\">info@avanzasports.com</a> or call +1 305-320-9545. The registered office is at 1290 N Orange St., Wilmington, DE 19801, USA.</p>"),
]

home = f'''
<section class="hero" style="background-image:url(assets/hero-still.jpg)" aria-labelledby="hero-h">
  <canvas data-stage="tennis" aria-hidden="true"></canvas>
  <div class="wrap on-dark">
    <span class="live">Season 2026&ndash;27 &middot; Registrations open</span>
    <h1 id="hero-h"><span class="h1-kicker">Real Madrid Foundation soccer camps &amp; Rafa Nadal Academy tennis camps</span><span class="split">Changing lives <span class="red">through sports</span></span></h1>
    <div class="hero-row">
      <p class="lead rv">Official youth soccer and tennis camps in 70+ US cities, trips to Madrid and Mallorca and international tournaments, built with the Real Madrid Foundation and the Rafa Nadal Academy since 2013.</p>
      <div class="btns rv"><a class="btn btn-red" href="soccer-camps.html" data-cursor="Go">Soccer camps {ARR}</a><a class="btn btn-ghost" href="tennis-camps.html">Tennis camps</a></div>
    </div>
    <div class="hero-meta rv">
      <div><b>15,000+</b>Players per season</div><div><b>140+</b>Events per season</div><div><b>110+</b>Cities</div><div><b>2</b>Iconic partners</div>
    </div>
  </div>
</section>

<section class="film" aria-label="Avanza Sports film">
  <div class="film-media" data-youtube="EISyVfwmYVs">{img("video-poster.jpg", "Young players laughing at a Real Madrid Foundation camp")}{FILM_VIDEO}</div>
  <div class="wrap film-inner on-dark">
    <div><span class="eyebrow">The film &middot; Avanza Sports</span>
    <h2 class="split" style="margin-top:20px">Feel the <span class="red">game.</span><br>Live the experience.</h2></div>
    <div class="credits">
      <span class="lbl">Official partner of</span>
      <div class="plogos">{img("logo-rmf-white.png", "Real Madrid Foundation", "l-rmf")}<i aria-hidden="true"></i>{img("rna-logo-white.png", "Rafa Nadal Academy", "l-rna")}</div>
      <span class="lbl">Football &middot; Tennis &middot; Padel</span>
    </div>
  </div>
</section>

<section class="manifesto" aria-label="Manifesto"><div class="wrap">
  <span class="eyebrow">Our belief</span>
  <p class="big" style="margin-top:34px">We believe in the power of sports to <em>transform futures.</em> From inspiring athletes to connecting people across cultures, every program we create is designed to <em>unlock potential,</em> build character and spark a <em>lifelong passion.</em></p>
  <div class="sign rv"><a class="btn btn-line" href="about.html">Meet the team {ARR}</a><span class="updated">More than training. An experience that shapes who you are, on and off the field.</span></div>
</div></section>

<section class="sec stone" aria-labelledby="glance-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Avanza at a glance</span><h2 id="glance-h" class="split">The facts, in one place</h2></div></div>
  <div class="glance">
    <div class="rv">
      <p class="bluf"><strong>Avanza Sports</strong> is a sports-experience company founded in 2013 and an official partner of the <strong>Real Madrid Foundation</strong> and the <strong>Rafa Nadal Academy</strong> for camps and experiences, reaching more than 15,000 players every season.</p>
      <div style="margin-top:36px">{facts_dl([("Founded", "2013"), ("Headquarters", "Wilmington, Delaware, USA &middot; teams in the USA, Spain and Latin America"), ("Partners", "Real Madrid Foundation (football) &middot; Rafa Nadal Academy (tennis &amp; padel)"), ("Programs", "Youth soccer camps &middot; junior &amp; adult tennis camps &middot; padel camps &middot; Madrid &amp; Mallorca experiences &middot; international tournaments &middot; Avanza Tennis Club &middot; Avanza Talent"), ("Footprint", "United States, Mexico, Central America, the Caribbean, South America, Spain and Kuwait")])}</div>
    </div>
    <div class="board rv" aria-label="Season scoreboard">
      <div class="bhead"><span>Avanza scoreboard</span><span>Season 26&ndash;27</span></div>
      <div class="rows">
        <div class="brow"><span>Players per season</span><span class="flap red" data-flap="15000+" aria-label="15,000 plus">15000+</span></div>
        <div class="brow"><span>Events per season</span><span class="flap" data-flap="140+" aria-label="140 plus">140+</span></div>
        <div class="brow"><span>Cities with camps</span><span class="flap" data-flap="110+" aria-label="110 plus">110+</span></div>
        <div class="brow"><span>Changing lives since</span><span class="flap" data-flap="2013" aria-label="2013">2013</span></div>
      </div>
    </div>
  </div>
</div></section>

<section class="chapter" aria-labelledby="ch-f">
  <div class="stick">
    <div class="poster" style="background-image:url(assets/football-still.jpg)"></div>
    <canvas data-stage="football" aria-hidden="true"></canvas>
    <div class="chap-n" aria-hidden="true">CHAPTER 01 &mdash; FOOTBALL</div>
    <div class="panels wrap on-dark">
      <div class="panel"><span class="eyebrow">Real Madrid Foundation camps</span><h2 id="ch-f">Values that <span class="red">win.</span></h2><p class="lead">Camps led by Real Madrid Foundation coaches, combining football with teamwork, respect and motivation.</p>{kpis([("59", "Cities"), ("7", "Countries"), ("6,500", "Players / season")])}</div>
      <div class="panel"><span class="eyebrow">The Madrid Experience</span><h3>One week in <span class="red">Madrid.</span></h3><p class="lead">Several trips each season to train in Madrid with Real Madrid Foundation coaches, by invitation through our camps.</p>{kpis([("9", "Trips / season"), ("800", "Players / season")])}</div>
      <div class="panel"><span class="eyebrow">International tournaments</span><h3>Compete with <span class="red">the world.</span></h3><p class="lead">Donosti Cup, MIC Football and MadCup: we handle everything so teams can focus on the game.</p><a class="btn btn-red" href="real-madrid-foundation.html" style="margin-top:28px">Discover football {ARR}</a></div>
    </div>
    <div class="rail" aria-hidden="true"><span>Camps</span><span>Madrid</span><span>Tournaments</span></div>
  </div>
</section>

<section class="sec" aria-labelledby="ch-t"><div class="wrap tennis-ed">
  <div class="t-copy">
    <span class="idx">CHAPTER 02 &mdash; TENNIS &amp; PADEL</span>
    <h2 id="ch-t" class="split">Built on the <span class="red">ATP Tour.</span></h2>
    <p class="lead rv">Rafa Nadal Academy camps for juniors and adults, coached by Academy staff with a methodology built on years at the top of the ATP Tour, plus official padel camps and a full week in Mallorca.</p>
    <div class="rv" style="margin-top:30px">{kpis([("52", "Cities"), ("11", "Countries"), ("5,500", "Players / season")], "paper")}</div>
    <div class="rv btn-row" style="margin-top:34px"><a class="btn btn-dark" href="rafa-nadal-academy.html">Tennis camps {ARR}</a><a class="btn btn-line" href="padel-camps.html">Padel camps</a></div>
  </div>
  <figure class="t-a rv-img">{img("junior-girl.jpg", "Junior player hitting a forehand at a Rafa Nadal Academy camp")}<span class="tag-chip">Junior camps</span></figure>
  <div class="t-b"><figure class="rv-img">{img("serve-academy.jpg", "Player serving at the Rafa Nadal Academy in Mallorca")}<span class="tag-chip">Mallorca</span></figure><figure class="rv-img">{img("padel-woman.jpg", "Padel player at a Rafa Nadal Academy padel camp")}<span class="tag-chip">Padel</span></figure></div>
</div></section>
'''

pcards = "".join(f'''<a class="pcard" href="{h}" data-cursor="View">{img(i, a)}<div class="top"><span class="num">0{k+1}</span><span class="tag">{t}</span></div><div><h3>{n}</h3><p>{s}</p></div><span class="go" aria-hidden="true">{ARR_UR}</span></a>''' for k, (h, i, t, n, s, a) in enumerate(PROJECTS))
home += f'''
<section class="hscroll" aria-labelledby="proj-h"><div class="pin">
  <div class="track">
    <div class="intro"><span class="eyebrow">Our projects</span><h2 id="proj-h" class="split">Six ways we bring sport to life</h2><p class="lead">Camps, experiences, tournaments and talent programs built with two of the most powerful brands in sport.</p><a class="link" href="projects.html" style="margin-top:26px;align-self:flex-start">All projects {ARR}</a></div>
    <div class="cards" data-swipe>{pcards}</div>
  </div>
  <div class="hint" aria-hidden="true"><span>Drag the season</span><span class="bar"><i></i></span><span>06 projects</span></div>
</div></section>

<section class="sec void pathway" aria-labelledby="path-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">The Avanza pathway</span><h2 id="path-h" class="split">From local camp to the <span class="red">world stage</span></h2></div><p>A clear route for players who want more: every step opens the door to the next.</p></div>
  <div style="position:relative">
    <svg class="line" viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true"><path class="bg" d="M0 60 C 160 -10, 330 130, 500 60 S 840 -10, 1000 60"/><path class="fg" d="M0 60 C 160 -10, 330 130, 500 60 S 840 -10, 1000 60"/></svg>
    <ol class="steps4">
      <li class="rv"><div class="ico"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7l3 2-1 4h-4l-1-4z"/></svg></div><h3>Local camp</h3><p>Players join a Real Madrid Foundation camp in their own city, coached by Foundation staff.</p></li>
      <li class="rv"><div class="ico"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><path d="M2 16l20-6-3-3-6 2-6-4-2 1 4 5-5 2-2-2-1 1z"/></svg></div><h3>Madrid Experience</h3><p>Several trips each season to train in Madrid with Foundation coaches, by invitation through the camps.</p></li>
      <li class="rv"><div class="ico"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0zM17 6h3a3 3 0 0 1-3 4M7 6H4a3 3 0 0 0 3 4"/></svg></div><h3>International tournament</h3><p>Standout players compete abroad in events like the Donosti Cup.</p></li>
      <li class="rv"><div class="ico"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></svg></div><h3>Player report</h3><p>Each tournament player receives an individual Avanza Player Report and Player Card.</p></li>
    </ol>
  </div>
</div></section>

<section class="sec" aria-labelledby="brands-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Working with the best brands</span><h2 id="brands-h" class="split">Two icons. <span class="red">One standard.</span></h2></div><p>Avanza Sports is an official partner of the Real Madrid Foundation and the Rafa Nadal Academy for camps and experiences.</p></div>
  <div class="partners2">
    <a class="pc rv" href="real-madrid-foundation.html" data-cursor="View">{img("rmf-madrid.jpg", "Players and coaches at Valdebebas during the Madrid Experience", "bgi")}<div>{img("logo-rmf-white.png", "Real Madrid Foundation logo", "plogo")}<h3>Real Madrid Foundation</h3><blockquote>&ldquo;The ultimate symbol of excellence in sports &mdash; passion, ambition and glory.&rdquo;</blockquote></div><div class="facts"><div><b>7</b><span>Countries</span></div><div><b>59</b><span>Cities</span></div><div><b>6,500</b><span>Players / season</span></div></div></a>
    <a class="pc rv" href="rafa-nadal-academy.html" data-cursor="View">{img("mallorca-group.jpg", "Players with coaches at the Rafa Nadal Academy in Mallorca", "bgi")}<div>{img("rna-logo-white.png", "Rafa Nadal Academy logo", "plogo rna")}<h3>Rafa Nadal Academy</h3><blockquote>&ldquo;The pinnacle of dedication, resilience and sporting excellence.&rdquo;</blockquote></div><div class="facts"><div><b>11</b><span>Countries</span></div><div><b>52</b><span>Cities</span></div><div><b>5,500</b><span>Players / season</span></div></div></a>
  </div>
</div></section>

<section class="sec void" aria-labelledby="map-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Where we play</span><h2 id="map-h" class="split">A global network, built city by city</h2></div><p>From local clinics across the Americas to international experiences in Spain and a program in Kuwait.</p></div>
  <div class="map-wrap">{world_map()}</div>
  <div class="legend"><span><i></i>Camp cities</span><span><i class="w"></i>Hubs: Miami &middot; Madrid &middot; Mallorca</span><span><i class="a"></i>Player journeys to Spain</span></div>
  <div class="regions">
    <div class="rg rv"><h3>Real Madrid Foundation</h3><p class="sub">Football camps</p><div class="chips">{"".join(f"<span>{c}</span>" for c in RMF_COUNTRIES + ["Kuwait"])}</div></div>
    <div class="rg rv"><h3>Rafa Nadal Academy</h3><p class="sub">Tennis &amp; padel camps</p><div class="chips">{"".join(f"<span>{c}</span>" for c in RNA_COUNTRIES)}</div></div>
    <div class="rg rv"><h3>Experiences in Europe</h3><p class="sub">Travel &amp; tournaments</p><div class="chips">{"".join(f"<span>{c}</span>" for c in ["Madrid", "Mallorca", "Barcelona", "San Sebasti&aacute;n", "Costa Brava", "Paris", "London", "Monte-Carlo", "Rome"])}</div></div>
  </div>
</div></section>

<section class="sec" aria-labelledby="growth-h"><div class="wrap">
  <div class="growth">
    <div class="bars rv" role="img" aria-label="Players per year: 6,000 in 2023, 9,500 in 2024, 13,000 in 2025, 15,000 in 2026">
      <div class="bar"><em>+102%</em><b>6,000</b><i style="height:40%"></i><span>2023</span></div>
      <div class="bar"><em>+56%</em><b>9,500</b><i style="height:63%"></i><span>2024</span></div>
      <div class="bar"><em>+42%</em><b>13,000</b><i style="height:86%"></i><span>2025</span></div>
      <div class="bar"><em>+15%</em><b>15,000</b><i style="height:100%"></i><span>2026</span></div>
    </div>
    <div><span class="eyebrow">Four years of growth</span><h2 id="growth-h" class="split h2" style="font-size:clamp(40px,4.6vw,76px)">Over 200% cumulative growth</h2><p class="lead rv" style="margin-top:22px">More families, more cities and more experiences every season. Players per year, approximate figures.</p></div>
  </div>
</div></section>

<section class="quote-band"><div class="wrap"><blockquote class="split">In sports, as in life, every step forward begins with the courage to <span class="red">dream bigger.</span></blockquote><cite>Avanza Sports</cite></div></section>

{faq_html(HOME_FAQ, "Questions, <span class=\"red\">answered</span>", "FAQ", "Everything families, clubs and partners usually ask us. Can&rsquo;t find your answer? <a class=\"link\" href=\"contact.html\">Write to us</a>")}

<section class="sec stone" aria-labelledby="news-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Journal</span><h2 id="news-h" class="split">Latest from the field</h2></div><a class="btn btn-dark" href="blog.html">All news {ARR}</a></div>
  <div class="posts" data-journal="home">{post_cards(POSTS[:4])}</div>
</div></section>
{cta()}
'''
page("index.html", "Real Madrid Foundation & Rafa Nadal Academy Camps | Avanza Sports",
     "Official Real Madrid Foundation soccer camps (ages 5–17) and Rafa Nadal Academy tennis camps in 70+ US cities. 2027 dates, Madrid trips and tournaments.",
     home, [webpage_ld("index.html", "Avanza Sports — Changing lives through sports", DEFINITION, "WebPage"), crumbs_ld([("Home", None)], "index.html"), faq_ld(HOME_FAQ, "index.html"),
            {"@type": "ItemList", "@id": url("index.html") + "#projects", "name": "Avanza Sports projects", "itemListElement": [{"@type": "ListItem", "position": k + 1, "name": n, "url": url(h)} for k, (h, i, t, n, s, a) in enumerate(PROJECTS)]},
            {"@type": "VideoObject", "name": "Avanza Sports — the film", "description": "Players at Real Madrid Foundation camps organised by Avanza Sports.", "thumbnailUrl": SITE + "/assets/video-poster.jpg", "embedUrl": "https://www.youtube.com/embed/EISyVfwmYVs", "contentUrl": "https://youtu.be/EISyVfwmYVs", "publisher": {"@id": ORG_ID}}],
     loader=True, preload_hero="hero-still.jpg", md=True)

# ================================================================== ABOUT
TEAM = [
    ("patxi", "Patxi Cervera", "CEO", "lead"), ("victor", "Victor Berenguer", "Head of Football", "lead football"), ("marcos", "Marcos Pineda", "Head of Racket Sports", "lead tennis"),
    ("sergi", "Sergi Grau", "Head of Marketing", "lead ops"), ("enric", "Enric Castellanos", "Head of Finance &amp; Admin", "lead ops"),
    ("kath", "Katherine Sheppard", "Football Project Manager", "football"), ("ramon", "Ram&oacute;n Telenti", "Football Group Project Manager", "football"), ("marcos-lerma", "Marcos Lerma", "Football Project Manager", "football"),
    ("oriol", "Oriol Palau", "Football Project Manager", "football"), ("alberto", "Alberto Velasco", "Football Project Manager", "football"), ("fran", "Fran Gross", "Football Project Manager", "football"),
    ("julia", "Julia &Aacute;lvarez", "Football Associate Project Manager", "football"), ("joel", "Joel Rubio", "Tennis Group Project Manager", "tennis"), ("dani", "Dani del Val", "Tennis Group Project Manager", "tennis"),
    ("gabi", "Gabi del Val", "Tennis Project Manager", "tennis"), ("jordan", "Jordan Ortega", "Tennis Project Manager", "tennis"), ("alba", "Alba R&oacute;denas", "Tennis Project Manager", "tennis"),
    ("jordi", "Jordi Viny&eacute;", "Tennis Project Manager", "tennis"), ("pablo", "Pablo &Aacute;lvarez", "Tennis Project Manager", "tennis"), ("dom", "John Dominic", "Graphic Designer", "ops"), ("lluc", "Lluc Pou", "Associate Finance Manager", "ops"),
]
team_html = "".join(f'<article class="member rv" data-g="{g}"><figure>{img("team-" + k + ".jpg", "Portrait of " + html.unescape(n))}</figure><h3>{n}</h3><p>{r}</p></article>' for k, n, r, g in TEAM)
ABOUT_FAQ = [
    ("When was Avanza Sports founded?", "<p>Avanza Sports was founded in 2013 and has been building camps, experiences and tournaments for more than 12 years.</p>"),
    ("Who leads Avanza Sports?", "<p>The company is led by CEO Patxi Cervera, with Victor Berenguer (Head of Football), Marcos Pineda (Head of Racket Sports), Sergi Grau (Head of Marketing) and Enric Castellanos (Head of Finance &amp; Admin).</p>"),
    ("What does Avanza Sports do?", "<p>Avanza Sports works across three pillars: tennis (Rafa Nadal Academy camps, padel camps, Avanza Talent), football (Real Madrid Foundation camps and international tournaments) and experiences (Madrid, Mallorca and the world&rsquo;s great tennis tournaments).</p>"),
]
about = phero("about.html", [("Home", "index.html"), ("About us", None)], "Since 2013", 'Every match <span class="red">shapes us</span>',
              "Because every match and every challenge hold the power to shape stronger, more inspired human beings.", "team-group.jpg",
              '<div class="phero-foot">' + kpis([("13", "Years of experience"), ("15k", "Players annually"), ("110+", "Cities"), ("21", "Professionals")]) + '</div>', "The Avanza Sports team") + f'''
<section class="sec"><div class="wrap split2">
  <div><span class="eyebrow">Who we are</span><h2 class="split">Opportunities to <span class="red">grow, connect</span> and dream bigger</h2>
    <p class="lead rv">{DEFINITION}</p>
    <p class="lead rv" style="margin-top:16px">Our work covers training, competition and global experiences, designed to develop potential, character and lifelong passion &mdash; shaping people on and off the court.</p>
    <a class="btn btn-dark rv" href="contact.html" style="margin-top:32px">Contact us {ARR}</a></div>
  <figure class="media rv-img">{img("coach-serve.jpg", "Coach teaching a junior player to serve in front of an Avanza Sports banner")}</figure>
</div></section>
<section class="sec void"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">What we do</span><h2 class="split">Three pillars, one purpose</h2></div><p>Everything we build starts with the same goal: experiences that inspire, connect and elevate through sport.</p></div>
  <div class="pillars">
    <figure class="pillar rv">{img("junior-forehand.jpg", "Junior player hitting a forehand")}<figcaption><h3>Tennis</h3><p>Rafa Nadal Academy camps for juniors and adults, padel camps and our talent program.</p></figcaption></figure>
    <figure class="pillar rv">{img("tour-huddle.jpg", "Youth football team in a huddle")}<figcaption><h3>Football</h3><p>Real Madrid Foundation camps, the Madrid Experience and international youth tournaments.</p></figcaption></figure>
    <figure class="pillar rv">{img("mallorca-coast.jpg", "Coastline of Mallorca")}<figcaption><h3>Experiences</h3><p>Trips to Madrid, Mallorca and the world&rsquo;s greatest tennis tournaments.</p></figcaption></figure>
  </div>
</div></section>
<section class="sec"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Meet the squad</span><h2 class="split">The people behind every experience</h2></div>
    <div class="filter" role="group" aria-label="Filter team"><button class="on" aria-pressed="true" data-g="all">All</button><button aria-pressed="false" data-g="lead">Leadership</button><button aria-pressed="false" data-g="football">Football</button><button aria-pressed="false" data-g="tennis">Tennis</button><button aria-pressed="false" data-g="ops">Marketing &amp; Finance</button></div></div>
  <div class="team">{team_html}</div>
</div></section>
<section class="quote-band"><div class="wrap"><blockquote class="split">We connect talent, dreams and the <span class="red">spirit of the game.</span></blockquote><cite>Avanza Sports</cite></div></section>
{faq_html(ABOUT_FAQ, "About <span class=\"red\">Avanza</span>", "FAQ")}
{cta("Want to be part of <span class=\"outline\">the team?</span>", "Partners, coaches and families: let&rsquo;s talk about what we can build together.", "Let&rsquo;s talk")}'''
people = [{"@type": "Person", "name": html.unescape(n), "jobTitle": html.unescape(r), "worksFor": {"@id": ORG_ID}, "image": SITE + "/assets/team-" + k + ".jpg"} for k, n, r, g in TEAM]
page("about.html", "About Avanza Sports | US Sports Management Company Since 2013",
     "Meet Avanza Sports: a US sports management company founded in 2013, official partner of the Real Madrid Foundation and the Rafa Nadal Academy for camps.",
     about, [webpage_ld("about.html", "About Avanza Sports", DEFINITION, "AboutPage"), crumbs_ld([("Home", "index.html"), ("About us", None)], "about.html"), faq_ld(ABOUT_FAQ, "about.html")] + people,
     preload_hero="team-group.jpg")

# ================================================================== PROJECTS
DESCR = {
    "real-madrid-foundation.html": "Camps in 59 cities across seven countries, led by Foundation coaches, plus a once-in-a-lifetime week in Madrid.",
    "rafa-nadal-academy.html": "Junior and adult camps in 52 cities across 11 countries, with the methodology born on the ATP Tour.",
    "padel-camps.html": "The official Rafa Nadal Academy padel camps for adult players of all levels.",
    "avanza-talent.html": "We find, develop and promote young athletes aiming for the top of their sport.",
    "avanza-tennis-club.html": "Luxury tennis trips for adults: train in Mallorca and live the Grand Slams up close.",
    "football-tournaments.html": "We take international youth teams to the Donosti Cup, MIC Football and MadCup.",
}
rows = "".join(f'''<a class="prow rv" href="{h}" data-cursor="View"><span class="num">0{k+1}</span><div><p class="sub">{t}</p><h2>{n}</h2><p>{DESCR[h]}</p><span class="link red more">Discover {ARR}</span></div><figure>{img(i, a)}</figure></a>''' for k, (h, i, t, n, s, a) in enumerate(PROJECTS))
projects = phero("projects.html", [("Home", "index.html"), ("Projects", None)], "Our work", 'Creating <span class="red">lasting impact</span>',
                 "Every project begins with a purpose: to create experiences that inspire, connect and elevate through sport.", "tour-huddle.jpg",
                 '<div class="phero-foot">' + kpis([("6", "Projects"), ("3", "Sports"), ("2", "Iconic partners")]) + '</div>', "Youth football team in a huddle") + f'''
<section class="sec"><div class="wrap">{rows}</div></section>{cta()}'''
page("projects.html", "Programs | Soccer, Tennis & Padel Camps, Trips & Tournaments",
     "Avanza Sports programs: Real Madrid Foundation soccer camps, Rafa Nadal Academy tennis and padel camps, Avanza Talent, Avanza Tennis Club and youth tournaments.",
     projects, [webpage_ld("projects.html", "Avanza Sports projects", "Six projects across football, tennis, padel and experiences.", "CollectionPage"), crumbs_ld([("Home", "index.html"), ("Projects", None)], "projects.html"),
                {"@type": "ItemList", "itemListElement": [{"@type": "ListItem", "position": k + 1, "name": n, "url": url(h)} for k, (h, i, t, n, s, a) in enumerate(PROJECTS)]}])

def service_ld(f, name, desc, areas, sport, extra=None):
    d = {"@type": "Service", "@id": url(f) + "#service", "name": name, "description": desc, "provider": {"@id": ORG_ID}, "areaServed": areas, "serviceType": sport, "url": url(f)}
    if extra: d.update(extra)
    return d
def detail(f, crumb, title, desc, body, faq, svc, hero_img):
    page(f, title, desc, body, [webpage_ld(f, html.unescape(crumb), desc), crumbs_ld([("Home", "index.html"), ("Projects", "projects.html"), (crumb, None)], f), faq_ld(faq, f), svc], preload_hero=hero_img)

# ================================================================== RMF
RMF_FAQ = [
    ("Where do the Real Madrid Foundation camps run?", "<p>In 59 cities across seven countries: the United States, Mexico, Costa Rica, Ecuador, Peru, Puerto Rico and the Dominican Republic. A partner program also runs in Kuwait with Fusion Academy.</p>"),
    ("Who coaches the camps?", "<p>All clinics are led by Real Madrid Foundation coaches who teach soccer through values such as teamwork, respect and motivation.</p>"),
    ("How do I register?", "<p>Through the official sites: <a href=\"https://rmfclinicsusa.com\">rmfclinicsusa.com</a> (USA), <a href=\"https://frmclinicsmexico.com\">frmclinicsmexico.com</a> (Mexico) and <a href=\"https://frmclinicsavanza.com\">frmclinicsavanza.com</a> (rest of Latin America).</p>"),
    ("What does the Madrid Experience include?", "<p>One week of clinics with Foundation coaches: training at Valdebebas, the Avanza Tournament, an official LaLiga match, a Santiago Bernab&eacute;u tour and a Metropolitano Stadium experience. It runs around 9 times per season for about 800 players.</p>"),
]
rmf = phero("real-madrid-foundation.html", [("Home", "index.html"), ("Projects", "projects.html"), ("Real Madrid Foundation", None)], "Soccer camps &middot; USA &amp; Latin America", 'Real Madrid <span class="red">Foundation</span>',
            "Avanza Sports brings the Real Madrid Foundation&rsquo;s values and standards to young athletes across the Americas.", "rmf-kids.jpg",
            f'<div class="phero-foot">{kpis([("7", "Countries"), ("59", "Cities"), ("6,500", "Players / season")])}{img("logo-rmf-white.png", "Real Madrid Foundation logo", "phero-logo trans")}</div>', "Young players at a Real Madrid Foundation camp") + f'''
<section class="sec"><div class="wrap split2">
  <div><span class="eyebrow">Soccer camps</span><h2 class="split">Skills, character and a <span class="red">passion for the game</span></h2>
    <p class="lead rv">The program runs in 59 cities across seven countries and reaches more than 6,500 players every season.</p>
    <ul class="checks rv"><li>Real Madrid Foundation methodology</li><li>Real Madrid Foundation coaches</li><li>Reduced groups</li><li>State-of-the-art facilities</li></ul>
    <div class="rv btn-row" style="margin-top:32px"><a class="btn btn-red" href="soccer-camps.html">2027 dates in the USA {ARR}</a><a class="btn btn-line" href="https://rmfclinicsusa.com">Register (USA)</a><a class="btn btn-line" href="https://frmclinicsmexico.com">Mexico</a><a class="btn btn-line" href="https://frmclinicsavanza.com">Latin America</a></div></div>
  <figure class="media rv-img">{img("rmf-coach.jpg", "Real Madrid Foundation coach with young players")}</figure>
</div></section>
<section class="sec stone"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">How we train</span><h2 class="split">Sport and values, on every pitch</h2></div></div>
  <div class="feats">
    <div class="feat rv"><span class="n">01</span><h3>Methodology</h3><p>Training that combines soccer with values such as teamwork, respect and motivation.</p></div>
    <div class="feat rv"><span class="n">02</span><h3>Foundation coaches</h3><p>All clinics are led by Real Madrid Foundation coaches who teach through values-based practice.</p></div>
    <div class="feat rv"><span class="n">03</span><h3>Reduced groups</h3><p>Small groups so every player gets attention, feedback and time on the ball.</p></div>
    <div class="feat rv"><span class="n">04</span><h3>Top facilities</h3><p>State-of-the-art venues in every city where we run camps.</p></div>
  </div>
</div></section>
<section class="sec void"><div class="wrap">
  <div class="split2">
    <div><span class="eyebrow">The Madrid Experience</span><h2 class="split">A once-in-a-lifetime week in <span class="red">Madrid</span></h2>
      <p class="lead rv">One week of clinics led by Foundation coaches that mixes sport, values education and recreation.</p>
      <div class="rv" style="margin-top:30px">{kpis([("9", "Events / season"), ("800", "Players / season")])}</div></div>
    <figure class="media rv-img">{img("rmf-madrid.jpg", "Players with coaches at Valdebebas during the Madrid Experience")}</figure>
  </div>
  <ol class="timeline" style="margin-top:80px">
    <li class="rv"><b>Valdebebas</b><span>Training sessions at Valdebebas.</span></li>
    <li class="rv"><b>Avanza Tournament</b><span>Compete with players from around the world.</span></li>
    <li class="rv"><b>LaLiga match</b><span>Attend an official LaLiga match.</span></li>
    <li class="rv"><b>Bernab&eacute;u tour</b><span>Tour the Santiago Bernab&eacute;u stadium.</span></li>
    <li class="rv"><b>Metropolitano</b><span>A Metropolitano Stadium experience.</span></li>
  </ol>
</div></section>
<section class="sec"><div class="wrap">
  <div class="gallery"><figure class="g1 rv-img">{img("video-poster.jpg", "Players celebrating at a Real Madrid Foundation camp")}</figure><figure class="rv-img">{img("rmf-girls.jpg", "Two girls celebrating at camp")}</figure><figure class="rv-img">{img("rmf-boy.jpg", "Young player pointing")}</figure><figure class="rv-img">{img("rmf-kids.jpg", "Three young players clapping")}</figure><figure class="rv-img">{img("rmf-coach.jpg", "Coach with players")}</figure></div>
  <div class="split2" style="margin-top:110px">
    <div><span class="eyebrow">Middle East</span><h2 class="split">Kuwait Football Program</h2><p class="lead rv">In partnership with Fusion Academy, Avanza Sports and the Real Madrid Foundation launched a program in Kuwait, bringing the Foundation&rsquo;s methodology to young players in the region with an emphasis on excellence, teamwork and respect.</p></div>
    <figure class="media rv-img">{img("corporate-event.jpg", "Launch of the Kuwait football program with Fusion Sports Academy")}</figure>
  </div>
</div></section>
{faq_html(RMF_FAQ, "Soccer camps <span class=\"red\">FAQ</span>", "FAQ", dark=True)}
{cta("Bring the Foundation <span class=\"outline\">to your city</span>", "Families, clubs and partners: reach out to find a camp or bring one to your community.")}'''
detail("real-madrid-foundation.html", "Real Madrid Foundation", "Real Madrid Foundation Soccer Camps | USA & Latin America",
       "Official Real Madrid Foundation soccer camps by Avanza Sports in the USA, Puerto Rico and Latin America, led by Foundation coaches, plus the Madrid Experience.",
       rmf, RMF_FAQ, service_ld("real-madrid-foundation.html", "Real Madrid Foundation soccer camps", "Youth soccer camps led by Real Madrid Foundation coaches in 59 cities across 7 countries, plus the Madrid Experience.", RMF_COUNTRIES + ["Kuwait"], "Youth soccer camp"), "rmf-kids.jpg")

# ================================================================== RNA
RNA_FAQ = [
    ("Where do Rafa Nadal Academy camps take place?", "<p>In 52 cities across 11 countries: the United States, Puerto Rico, Mexico, Colombia, Ecuador, Costa Rica, Peru, Chile, Argentina, Panama, Paraguay and Uruguay.</p>"),
    ("Who are the camps for?", "<p>There are junior camps (ages 8&ndash;17) and adult camps. Groups are organised by age and level, with a maximum of 4 players per court and one Rafa Nadal Academy coach on each court.</p>"),
    ("What is the Mallorca scholarship?", "<p>In each camp, the most talented player who best exemplifies Rafa&rsquo;s values wins a free week-long camp at the Academy in Mallorca, with training and accommodation covered.</p>"),
    ("How do I book?", "<p>Dates, cities and registration are on the official site: <a href=\"https://rafanadalacademycampusa.com\">rafanadalacademycampusa.com</a>.</p>"),
]
rna = phero("rafa-nadal-academy.html", [("Home", "index.html"), ("Projects", "projects.html"), ("Rafa Nadal Academy", None)], "Tennis &middot; Camps &amp; experiences", 'Rafa Nadal <span class="red">Academy</span>',
            "Improve your game with the Rafa Nadal Academy methodology, built on Rafa&rsquo;s and his team&rsquo;s years on the ATP circuit.", "rna-court.jpg",
            f'<div class="phero-foot">{kpis([("11", "Countries"), ("52", "Cities"), ("5,500", "Players / season")])}{img("rna-logo-white.png", "Rafa Nadal Academy logo", "phero-logo trans")}</div>', "Junior player volleying at a Rafa Nadal Academy camp") + f'''
<section class="sec"><div class="wrap split2">
  <div><span class="eyebrow">Tennis camps</span><h2 class="split">The methodology, <span class="red">close to home</span></h2>
    <p class="lead rv">Camps are run by Rafa Nadal Academy coaches, with a training methodology based on years at the top of the ATP circuit.</p>
    <ul class="checks rv"><li>Junior camps (8&ndash;17)</li><li>Adult camps</li><li>Worldwide recognised methodology</li><li>Spanish coaches</li><li>Full-week training scholarship for Mallorca</li></ul>
    <div class="rv btn-row" style="margin-top:32px"><a class="btn btn-red" href="tennis-camps.html">2027 dates in the USA {ARR}</a><a class="btn btn-line" href="https://rafanadalacademycampusa.com">Register</a></div></div>
  <figure class="media tall rv-img">{img("junior-forehand.jpg", "Junior player hitting a forehand")}</figure>
</div></section>
<section class="sec stone"><div class="wrap">
  <div class="feats" style="grid-template-columns:repeat(2,1fr)">
    <div class="feat rv"><span class="n">4 max</span><h3>Reduced groups</h3><p>Each court is supervised by one Rafa Nadal Academy coach, with a maximum of 4 players per court.</p></div>
    <div class="feat rv"><span class="n">1 week</span><h3>Scholarship for Mallorca</h3><p>The most talented player in each camp who best exemplifies Rafa&rsquo;s values wins a free week-long camp at the Academy, with accommodation and training covered.</p></div>
  </div>
</div></section>
<section class="sec void"><div class="wrap">
  <div class="split2 rev">
    <div><span class="eyebrow">International Tennis Experience</span><h2 class="split">Train in <span class="red">Mallorca</span></h2>
      <p class="lead rv">Experience the methodology at the Academy in Manacor, then live the game in Barcelona or Madrid.</p>
      <div class="rv" style="margin-top:30px">{kpis([("5", "Events / season"), ("400", "Players / season")])}</div></div>
    <figure class="media rv-img">{img("academy-aerial.jpg", "Aerial view of the Rafa Nadal Academy in Mallorca")}</figure>
  </div>
  <div class="feats" style="margin-top:80px;grid-template-columns:repeat(3,1fr)">
    <div class="feat rv"><span class="n">01</span><h3>Train at a tennis paradise</h3><p>World-class courts and coaching at the Academy in Manacor.</p></div>
    <div class="feat rv"><span class="n">02</span><h3>Attend the best tournaments</h3><p>Live professional tennis up close during the trip.</p></div>
    <div class="feat rv"><span class="n">03</span><h3>Discover new places</h3><p>Mallorca, Barcelona and Madrid beyond the court.</p></div>
  </div>
</div></section>
<section class="sec"><div class="wrap"><div class="gallery"><figure class="g1 rv-img">{img("junior-group.jpg", "Junior players celebrating at a Rafa Nadal Academy camp")}</figure><figure class="rv-img">{img("junior-girl.jpg", "Junior girl hitting a forehand")}</figure><figure class="rv-img">{img("hero-junior.jpg", "Players high-fiving")}</figure><figure class="rv-img">{img("mallorca-group.jpg", "Group in Mallorca")}</figure><figure class="rv-img">{img("serve-academy.jpg", "Player serving at the Academy")}</figure></div></div></section>
{faq_html(RNA_FAQ, "Tennis camps <span class=\"red\">FAQ</span>", "FAQ", dark=True)}
{cta("Ready to train like <span class=\"outline\">a champion?</span>", "Find your camp on the official Rafa Nadal Academy camps site, or talk to our team.")}'''
detail("rafa-nadal-academy.html", "Rafa Nadal Academy", "Rafa Nadal Academy Tennis Camps | USA & Latin America",
       "Official Rafa Nadal Academy tennis camps for juniors (8–17) and adults in 52 cities across 11 countries, plus training in Mallorca. Organized by Avanza Sports.",
       rna, RNA_FAQ, service_ld("rafa-nadal-academy.html", "Rafa Nadal Academy tennis camps", "Junior and adult tennis camps coached by Rafa Nadal Academy staff in 52 cities across 11 countries.", RNA_COUNTRIES + ["Spain"], "Tennis camp"), "rna-court.jpg")

# ================================================================== PADEL
PADEL_FAQ = [
    ("Who are the padel camps for?", "<p>Adult players of all levels, from recreational to competitive.</p>"),
    ("What do the sessions cover?", "<p>Technical, tactical and physical development, taught by certified coaches using the Rafa Nadal Academy training methodology, with recovery services and international networking.</p>"),
    ("What formats are available?", "<p>Weekly, intensive and holiday-based programs, from a recreational experience to a more personalised, high-performance approach.</p>"),
]
padel = phero("padel-camps.html", [("Home", "index.html"), ("Projects", "projects.html"), ("Padel Camps", None)], "Padel &middot; Rafa Nadal Academy by Avanza Sports", 'Padel <span class="red">Camps</span>',
              "Avanza Sports runs the official Padel Camps of the Rafa Nadal Academy, bringing the Academy&rsquo;s training methodology to players worldwide.", "padel-duo.jpg", alt="Coach and player high-fiving on a padel court") + f'''
<section class="sec"><div class="wrap split2">
  <div><span class="eyebrow">Who it&rsquo;s for</span><h2 class="split">Where padel meets <span class="red">high performance</span></h2>
    <p class="lead rv">Built for adult players of all levels, our camps pair high-performance coaching with a premium sports experience. Sessions cover technical, tactical and physical development, taught by certified coaches.</p>
    <ul class="checks rv"><li>Top-class facilities</li><li>Recovery services</li><li>International networking</li></ul></div>
  <figure class="media tall rv-img">{img("padel-woman.jpg", "Player preparing a padel shot")}</figure>
</div></section>
<section class="sec void"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Programs</span><h2 class="split">Flexible and tailored</h2></div><p>Choose a recreational experience or a more intensive, personalised approach.</p></div>
  <div class="feats" style="grid-template-columns:repeat(3,1fr)">
    <div class="feat rv"><span class="n">01</span><h3>Weekly</h3><p>A week of structured sessions that fits around your schedule.</p></div>
    <div class="feat rv"><span class="n">02</span><h3>Intensive</h3><p>High-volume training for players who want to take a step up.</p></div>
    <div class="feat rv"><span class="n">03</span><h3>Holiday-based</h3><p>Padel and premium travel combined in one experience.</p></div>
  </div>
</div></section>
<section class="sec"><div class="wrap split2 rev">
  <div><span class="eyebrow">An international expansion project</span><h2 class="split">Growing with <span class="red">the sport</span></h2><p class="lead rv">Padel is growing fast worldwide. Avanza Sports is bringing the camps to new markets, especially the United States and Latin America.</p><a class="btn btn-red rv" href="contact.html" style="margin-top:32px">Ask about padel camps {ARR}</a></div>
  <figure class="media rv-img">{img("padel-duo.jpg", "Coach and player high-fiving on a padel court")}</figure>
</div></section>
{faq_html(PADEL_FAQ, "Padel <span class=\"red\">FAQ</span>", "FAQ", dark=True)}
{cta()}'''
detail("padel-camps.html", "Padel Camps", "Rafa Nadal Academy Padel Camps USA | Avanza Sports",
       "Official Rafa Nadal Academy padel camps for adults of all levels: weekly, intensive and holiday programs run by Avanza Sports.",
       padel, PADEL_FAQ, service_ld("padel-camps.html", "Rafa Nadal Academy padel camps", "Padel camps for adult players using the Rafa Nadal Academy methodology.", ["United States", "Spain"] + RNA_COUNTRIES[2:], "Padel camp"), "padel-duo.jpg")

# ================================================================== TALENT
TALENT_FAQ = [
    ("What is Avanza Talent?", "<p>Avanza Talent finds, develops and promotes young athletes aiming for the top of their sport, and connects tennis fans with rising professional players.</p>"),
    ("Which players does Avanza Talent represent?", "<p>Professional players Niko S&aacute;nchez and Pablo Llamas, and junior players Holly Lynch and Caira Vega.</p>"),
]
talent = phero("avanza-talent.html", [("Home", "index.html"), ("Projects", "projects.html"), ("Avanza Talent", None)], "Talent program", 'Dreams don&rsquo;t work <span class="red">unless you do</span>',
               "Avanza Talent finds, develops and promotes young athletes aiming for the top of their sport.", "talent-usopen.jpg",
               f'<div class="phero-foot">{img("logo-talent.jpg", "Avanza Talent logo", "phero-logo")}</div>', "Pablo Llamas at the US Open") + f'''
<section class="sec void"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Current roster</span><h2 class="split">Players we represent</h2></div><p>Special access, closer engagement and a way for fans to help players progress.</p></div>
  <div class="players">
    <article class="player rv"><figure>{img("talent-clay.jpg", "Niko Sánchez on a clay court")}</figure><div class="info"><span class="role">Professional player</span><h3>Niko S&aacute;nchez</h3><p>Known for his competitive energy and commitment. He has won several ITF and Challenger Tour titles and keeps developing his game.</p></div></article>
    <article class="player rv"><figure>{img("talent-pablo.jpg", "Pablo Llamas hitting a backhand at the US Open")}</figure><div class="info"><span class="role">Professional player</span><h3>Pablo Llamas</h3><p>Has played Grand Slam main draws, including the 2025 US Open, and is a leading figure in the new generation of Spanish tennis.</p></div></article>
  </div>
</div></section>
<section class="sec"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Youth talent</span><h2 class="split">The next generation</h2></div><p>A healthy, positive environment where young athletes develop with confidence, balance and enjoyment.</p></div>
  <div class="youth">
    <div class="ycard rv"><span class="ini">HL</span><div><h3>Holly Lynch</h3><p>Two High Performance Camps in the USA, two trips to Mallorca and the Next Gen Program. Her curiosity, effort and positive attitude stand out.</p></div></div>
    <div class="ycard rv"><span class="ini">CV</span><div><h3>Caira Vega</h3><p>From Buenos Aires, Argentina. Her goal is to keep improving and enjoying tennis.</p></div></div>
  </div>
</div></section>
{faq_html(TALENT_FAQ, "Talent <span class=\"red\">FAQ</span>", "FAQ", dark=True)}
{cta("Want to join <span class=\"outline\">the journey?</span>", "Players, families and brands: let&rsquo;s talk about Avanza Talent.")}'''
detail("avanza-talent.html", "Avanza Talent", "Avanza Talent | Tennis Player Management & Representation",
       "Avanza Talent develops and promotes tennis players: professionals Niko Sánchez and Pablo Llamas and juniors Holly Lynch and Caira Vega.",
       talent, TALENT_FAQ, service_ld("avanza-talent.html", "Avanza Talent", "Tennis player development and representation.", ["Worldwide"], "Athlete representation"), "talent-usopen.jpg")

# ================================================================== TENNIS CLUB
DESTS = [("exp-london.jpg", "London", "Wimbledon"), ("exp-paris.jpg", "Paris", "Roland Garros"), ("exp-madrid.jpg", "Madrid", "Mutua Madrid Open"), ("exp-barcelona.jpg", "Barcelona", "Barcelona Open"), ("mallorca-coast.jpg", "Mallorca", "Rafa Nadal Academy")]
dests = "".join(f'<figure class="dest rv">{img(i, c + " — " + t)}<figcaption><b>{c}</b><span>{t}</span></figcaption></figure>' for i, c, t in DESTS)
CLUB_FAQ = [
    ("What is Avanza Tennis Club?", "<p>An exclusive travel program for adult tennis fans that combines training at the Rafa Nadal Academy in Mallorca with VIP access to the world&rsquo;s top tournaments.</p>"),
    ("Which tournaments are included?", "<p>Trips are built around Wimbledon, Roland Garros, the Mutua Madrid Open and the Barcelona Open, with Monte-Carlo and Rome also on the calendar.</p>"),
    ("Who is it for?", "<p>Adult players and tennis fans who want small, curated groups, personalised service and memorable moments on and off the court.</p>"),
]
club = phero("avanza-tennis-club.html", [("Home", "index.html"), ("Projects", "projects.html"), ("Avanza Tennis Club", None)], "Experiences", 'Experience tennis <span class="red">like never before</span>',
             "An exclusive program for adult tennis fans who want more than the match itself.", "exp-london.jpg",
             f'<div class="phero-foot">{img("logo-tennisclub.jpg", "Avanza Tennis Club logo", "phero-logo")}</div>', "Centre Court at Wimbledon") + f'''
<section class="sec"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Destinations</span><h2 class="split">The greatest stages in tennis</h2></div><p>High-performance training at the Rafa Nadal Academy in Mallorca, paired with access to the world&rsquo;s top tournaments.</p></div>
  <div class="dests">{dests}</div>
</div></section>
<section class="sec void"><div class="wrap split2">
  <div><span class="eyebrow">Exclusivity</span><h2 class="split">Sport, culture <span class="red">and luxury</span></h2><p class="lead rv">Each trip balances sport, culture and luxury, with VIP access, personalised service and memorable moments on and off the court.</p>
    <ul class="checks rv"><li>VIP tournament access</li><li>Training at the Rafa Nadal Academy</li><li>Personalised service</li><li>Small, curated groups</li></ul>
    <a class="btn btn-red rv" href="contact.html" style="margin-top:32px">Request the program {ARR}</a></div>
  <figure class="media rv-img">{img("adults-clay.jpg", "Adult players with a coach on a clay court")}</figure>
</div></section>
{faq_html(CLUB_FAQ, "Tennis Club <span class=\"red\">FAQ</span>", "FAQ")}
{cta()}'''
detail("avanza-tennis-club.html", "Avanza Tennis Club", "Avanza Tennis Club | Grand Slam tennis trips for adults",
       "Luxury tennis trips for adults: Wimbledon, Roland Garros, Madrid and Barcelona Opens plus training at the Rafa Nadal Academy in Mallorca.",
       club, CLUB_FAQ, service_ld("avanza-tennis-club.html", "Avanza Tennis Club", "Luxury tennis travel for adults to Grand Slams and ATP events, with training in Mallorca.", ["Spain", "France", "United Kingdom", "Monaco", "Italy"], "Sports travel"), "exp-london.jpg")

# ================================================================== TOURNAMENTS
TOUR_FAQ = [
    ("Which tournaments does Avanza Sports attend?", "<p>The Donosti Cup in San Sebasti&aacute;n, MIC Football on the Costa Brava and MadCup in Madrid.</p>"),
    ("What does Avanza handle for teams?", "<p>Tournament registration, accommodation, transportation and on-site logistics, so players and coaches can focus on competing.</p>"),
    ("Do players receive feedback?", "<p>Yes. After the tournament every player receives an individual Avanza Player Report.</p>"),
]
tour = phero("football-tournaments.html", [("Home", "index.html"), ("Projects", "projects.html"), ("Football Tournaments", None)], "Football &middot; International tournaments", 'Football <span class="red">Tournaments</span>',
             "We organise and manage international youth teams at some of the most prestigious tournaments in Spain.", "tour-huddle.jpg",
             '<div class="phero-foot">' + kpis([("Donosti Cup", "San Sebasti&aacute;n"), ("MIC Football", "Costa Brava"), ("MadCup", "Madrid")]) + '</div>', "Youth football team in a huddle") + f'''
<section class="sec"><div class="wrap split2">
  <div><span class="eyebrow">We handle everything</span><h2 class="split">You focus on <span class="red">the game</span></h2>
    <p class="lead rv">Avanza Sports takes care of logistics, accommodation, transportation and tournament registration, so players and coaches can focus on the experience and on competing at a high level.</p>
    <ul class="checks rv"><li>Tournament registration</li><li>Accommodation</li><li>Transportation</li><li>On-site logistics</li><li>Individual player report</li></ul></div>
  <figure class="media tall rv-img">{img("tour-duo.jpg", "Two players smiling at a tournament")}</figure>
</div></section>
<section class="sec void"><div class="wrap split2 rev">
  <div><span class="eyebrow">Discover Spain</span><h2 class="split">Football culture, <span class="red">lasting memories</span></h2><p class="lead rv">The tournaments are a chance to explore Spain&rsquo;s football culture and build memories through sport that last a lifetime.</p></div>
  <figure class="media rv-img">{img("tour-girls.jpg", "Girls team celebrating together")}</figure>
</div></section>
{faq_html(TOUR_FAQ, "Tournaments <span class=\"red\">FAQ</span>", "FAQ")}
{cta("Bring your team <span class=\"outline\">to Spain</span>", "Get in touch and we&rsquo;ll design a tailored tournament experience for your club.", "Contact us")}'''
detail("football-tournaments.html", "Football Tournaments", "International Youth Soccer Tournaments in Spain | Avanza Sports",
       "Avanza Sports takes US and international youth soccer teams to the Donosti Cup, MIC Football and MadCup in Spain, managing registration, travel and logistics.",
       tour, TOUR_FAQ, service_ld("football-tournaments.html", "International youth soccer tournament trips", "Managed trips for youth teams to the Donosti Cup, MIC Football and MadCup.", ["Spain"], "Youth soccer tournament travel"), "tour-huddle.jpg")

# ================================================================== FACTS (GEO hub)
facts_rows = [
    ("Legal name", "Avanza Sports"), ("Founded", "2013"), ("Registered office", "1290 N Orange St., Wilmington, DE 19801, USA"), ("Contact", "info@avanzasports.com &middot; +1 305-320-9545"),
    ("CEO", "Patxi Cervera"), ("Team", "21 professionals across soccer, racket sports, marketing and finance"),
    ("Partners", "Real Madrid Foundation (football camps &amp; experiences) &middot; Rafa Nadal Academy (tennis &amp; padel camps &amp; experiences)"),
    ("Scale", "15,000+ players &middot; 140+ events &middot; 110+ cities per season"),
    ("Growth", "Players per year: 6,000 (2023), 9,500 (2024), 13,000 (2025), 15,000 (2026)"),
    ("Also known as", "Avanza, Avanza USA"),
    ("Real Madrid Foundation camps in the USA", 'Official in-country partner of the Real Madrid Foundation; soccer camps for ages 5&ndash;17 in 55 US &amp; Puerto Rico locations &middot; <a href="soccer-camps.html">dates</a>'),
    ("Rafa Nadal Academy camps in the USA", 'Junior (8&ndash;17) and adult tennis camps across the US, Puerto Rico and Latin America &middot; <a href="tennis-camps.html">dates</a>'),
]
facts = phero("facts.html", [("Home", "index.html"), ("Key facts", None)], "Key facts &amp; media", 'Avanza Sports <span class="red">in facts</span>',
              "Verified figures, programs and contact details for journalists, partners and anyone researching Avanza Sports.", "rmf-group.jpg", f'<p class="updated" style="margin-top:20px;color:#8B8C89">Last updated: <time datetime="{TODAY}">{datetime.date.fromisoformat(TODAY).strftime("%B %-d, %Y")}</time></p>', "Players celebrating at a camp") + f'''
<section class="sec"><div class="wrap">
  <p class="bluf rv">{DEFINITION}</p>
  <div class="glance" style="margin-top:72px">
    <div class="rv"><h2 class="h2" style="font-size:clamp(34px,3.4vw,54px);margin:0 0 28px">Company profile</h2>{facts_dl(facts_rows)}</div>
    <div class="rv"><h2 class="h2" style="font-size:clamp(34px,3.4vw,54px);margin:0 0 28px">Programs by the numbers</h2>
      <div class="table-scroll"><table class="table-facts"><caption>Per season, approximate</caption><thead><tr><th scope="col">Program</th><th scope="col">Countries</th><th scope="col">Cities / events</th><th scope="col">Players</th></tr></thead>
      <tbody>
        <tr><th scope="row">Real Madrid Foundation camps</th><td>7</td><td>59 cities</td><td>6,500</td></tr>
        <tr><th scope="row">Madrid Experience</th><td>Spain</td><td>9 events</td><td>800</td></tr>
        <tr><th scope="row">Rafa Nadal Academy camps</th><td>11</td><td>52 cities</td><td>5,500</td></tr>
        <tr><th scope="row">International Tennis Experience</th><td>Spain</td><td>5 events</td><td>400</td></tr>
        <tr><th scope="row">Football tournaments</th><td>Spain</td><td>Donosti Cup &middot; MIC &middot; MadCup</td><td>&mdash;</td></tr>
        <tr><th scope="row">All programs</th><td>15+</td><td>140+ events &middot; 110+ cities</td><td>15,000+</td></tr>
      </tbody></table></div></div>
  </div>
</div></section>
<section class="sec void"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Where we operate</span><h2 class="split">Countries and cities</h2></div></div>
  <div class="regions" style="margin-top:0">
    <div class="rg"><h3>Real Madrid Foundation</h3><p class="sub">Football camps</p><div class="chips">{"".join(f"<span>{c}</span>" for c in RMF_COUNTRIES + ["Kuwait"])}</div></div>
    <div class="rg"><h3>Rafa Nadal Academy</h3><p class="sub">Tennis &amp; padel camps</p><div class="chips">{"".join(f"<span>{c}</span>" for c in RNA_COUNTRIES)}</div></div>
    <div class="rg"><h3>Experiences &amp; tournaments</h3><p class="sub">Spain &amp; Europe</p><div class="chips">{"".join(f"<span>{c}</span>" for c in ["Madrid", "Mallorca", "Barcelona", "San Sebasti&aacute;n", "Costa Brava", "Paris", "London", "Monte-Carlo", "Rome"])}</div></div>
  </div>
</div></section>
{faq_html(HOME_FAQ, "Frequently asked <span class=\"red\">questions</span>", "FAQ", "Short, citable answers about Avanza Sports.")}
<section class="sec stone"><div class="wrap split2">
  <div><span class="eyebrow">Media &amp; partnerships</span><h2 class="split">Talk to our team</h2><p class="lead rv">For interviews, partnerships, images or brand assets, write to <a class="link red" href="mailto:info@avanzasports.com">info@avanzasports.com</a>.</p></div>
  <figure class="media rv-img">{img("team-group.jpg", "The Avanza Sports team")}</figure>
</div></section>'''
page("facts.html", "Avanza Sports Key Facts | Camps, Figures, Partners & Media",
     "Verified facts about Avanza Sports: founded 2013, 15,000+ players, 140+ events and 110+ cities per season, partners, countries and contacts.",
     facts, [webpage_ld("facts.html", "Avanza Sports key facts", DEFINITION, "AboutPage"), crumbs_ld([("Home", "index.html"), ("Key facts", None)], "facts.html")], preload_hero="rmf-group.jpg")

# ================================================================== BLOG
FEAT = next((p for p in POSTS if p.get("featured")), POSTS[0])
REST = [p for p in POSTS if p is not FEAT]
blog = phero("blog.html", [("Home", "index.html"), ("Journal", None)], "Journal", 'News from <span class="red">the field</span>',
             "Stories, launches and behind-the-scenes from our camps, experiences and team.", "rmf-girls.jpg", alt="Two girls celebrating at camp") + f'''
<section class="sec"><div class="wrap" data-journal="blog">
  <a class="feature-post rv" href="{post_href(FEAT)}" data-cursor="Read"><figure>{img(cover(FEAT), FEAT.get("coverAlt", ""))}</figure><div><span class="eyebrow">{esc(FEAT["category"])} &middot; <time datetime="{FEAT["date"]}">{fmt_date(FEAT["date"])}</time></span><h2>{esc(FEAT["title"])}</h2><p class="lead">{esc(FEAT["excerpt"])}</p><span class="btn btn-dark" style="margin-top:28px">Read article {ARR}</span></div></a>
  <div class="posts posts-auto">{post_cards(REST)}</div>
</div></section>
{cta()}'''
page("blog.html", "Journal | Soccer & Tennis Camp News | Avanza Sports", "News, guides and stories from Real Madrid Foundation soccer camps, Rafa Nadal Academy tennis camps, trips to Spain and the Avanza Sports team.",
     blog, [webpage_ld("blog.html", "Avanza Sports journal", "News and stories from Avanza Sports.", "CollectionPage"), crumbs_ld([("Home", "index.html"), ("Journal", None)], "blog.html"),
            {"@type": "Blog", "@id": url("blog.html") + "#blog", "name": "Avanza Sports Journal", "publisher": {"@id": ORG_ID}, "blogPost": blog_ld(POSTS)}], preload_hero="rmf-girls.jpg", md=True)

# ================================================================== CONTACT
I_MAIL = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>'
I_PH = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>'
I_PIN = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/></svg>'
interests = ["Football camps", "Tennis camps", "Padel camps", "Experiences in Spain", "Tournaments", "Partnerships", "Media", "Other"]
contact = phero("contact.html", [("Home", "index.html"), ("Contact", None)], "Get in touch", 'Let&rsquo;s start <span class="red">something special</span>',
                "Drop us a line and get the project started. We&rsquo;re excited to hear from you.", "corporate-event.jpg", alt="Avanza Sports partnership event") + f'''
<section class="sec"><div class="wrap contact-grid">
  <div class="cinfo rv">
    <div class="cbox"><span class="ic">{I_MAIL}</span><div><small>Email</small><b><a href="mailto:info@avanzasports.com" style="text-decoration:none">info@avanzasports.com</a></b></div></div>
    <div class="cbox"><span class="ic">{I_PH}</span><div><small>Phone</small><b><a href="tel:+13053209545" style="text-decoration:none">+1 305-320-9545</a></b></div></div>
    <div class="cbox"><span class="ic">{I_PIN}</span><div><small>Office</small><address>1290 N Orange St.<br>Wilmington, DE 19801, USA</address></div></div>
    <div class="cbox" style="background:var(--red)"><div><small style="color:#fff;opacity:.8">Camp registrations</small><b style="font-size:17px;line-height:1.5"><a href="https://rmfclinicsusa.com">rmfclinicsusa.com</a><br><a href="https://frmclinicsmexico.com">frmclinicsmexico.com</a><br><a href="https://frmclinicsavanza.com">frmclinicsavanza.com</a><br><a href="https://rafanadalacademycampusa.com">rafanadalacademycampusa.com</a></b></div></div>
  </div>
  <form class="cform rv" aria-label="Contact form" data-to="{FORM_TO}"><input type="text" name="_honey" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;opacity:0">
    <label>Name<input type="text" name="name" required autocomplete="name"></label>
    <label>Email<input type="email" name="email" required autocomplete="email"></label>
    <label>Phone<input type="tel" name="phone" autocomplete="tel"></label>
    <label>Country<input type="text" name="country" autocomplete="country-name"></label>
    <fieldset class="full" style="border:0;padding:0;margin:0"><legend style="font-weight:800;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:var(--mute);margin-bottom:10px">I&rsquo;m interested in</legend><div class="interest">{"".join(f'<label><input type="checkbox" name="interest" value="{x}"><span>{x}</span></label>' for x in interests)}</div></fieldset>
    <label class="full">Message<textarea name="message" required></textarea></label>
    <div class="full"><button class="btn btn-red" type="submit">Send message {ARR}</button></div>
    <p class="ok" role="status">Thanks! Your message has been sent. Our team will get back to you shortly.</p><p class="err" role="alert">Something went wrong. Please email us at <a href="mailto:info@avanzasports.com">info@avanzasports.com</a>.</p>
  </form>
</div></section>'''
page("contact.html", "Contact Avanza Sports | Camps, partnerships & media", "Contact Avanza Sports: info@avanzasports.com, +1 305-320-9545, 1290 N Orange St., Wilmington, DE. Camp registration links included.",
     contact, [webpage_ld("contact.html", "Contact Avanza Sports", "Contact details and form.", "ContactPage"), crumbs_ld([("Home", "index.html"), ("Contact", None)], "contact.html")], preload_hero="corporate-event.jpg")


# ================================================================== POST (journal article template, rendered from the CMS)
SHARE_I = {
 "copy": '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
 "in": '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3zM9.5 9.5h3.8v1.6h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.3c0-1.3 0-2.9-1.8-2.9s-2 1.4-2 2.8V21h-4z"/></svg>',
 "x": '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.8 3h3.1l-6.8 7.8 8 10.2h-6.3l-4.9-6.4L5.3 21H2.2l7.3-8.3L1.8 3h6.4l4.4 5.9zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
 "wa": '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7a2.8 2.8 0 0 0 1.8-1.3 2.3 2.3 0 0 0 .2-1.3c-.1-.1-.3-.2-.5-.3z"/></svg>',
 "mail": '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>',
}
post_page = f'''<div class="art-draft" hidden>Draft preview &middot; only editors can see this story</div>
<article class="article" data-post aria-live="polite">
  <header class="art-hero"><div class="wrap on-dark">
    <nav aria-label="Breadcrumb"><ol class="crumbs"><li><a href="index.html">Home</a></li><li><a href="blog.html">Journal</a></li><li aria-current="page" data-f="crumb">Story</li></ol></nav>
    <div class="art-meta"><span class="chip" data-f="category">Journal</span><time data-f="date"></time><span data-f="read"></span></div>
    <h1 data-f="title">Loading story&hellip;</h1>
    <p class="lead" data-f="excerpt"></p>
    <div class="art-by">{img("brand/avanza-symbol-white.png", "", lazy=False)}<div><b data-f="author">Avanza Sports</b><span>Changing lives through sports</span></div></div>
  </div></header>
  <div class="wrap art-cover"><figure><img data-f="cover" src="assets/og-image.jpg" alt="" width="1600" height="800" decoding="async"></figure></div>
  <div class="wrap art-layout">
    <aside class="art-share" aria-label="Share this story"><span>Share</span>
      <button type="button" data-share="copy">{SHARE_I["copy"]}<em>Copy link</em></button>
      <a data-share="in" href="#" target="_blank" rel="noopener">{SHARE_I["in"]}<em>LinkedIn</em></a>
      <a data-share="x" href="#" target="_blank" rel="noopener">{SHARE_I["x"]}<em>X</em></a>
      <a data-share="wa" href="#" target="_blank" rel="noopener">{SHARE_I["wa"]}<em>WhatsApp</em></a>
      <a data-share="mail" href="#">{SHARE_I["mail"]}<em>Email</em></a>
    </aside>
    <div class="art-body" data-f="body"></div>
  </div>
</article>
<section class="sec stone" aria-labelledby="more-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Journal</span><h2 id="more-h" class="split">More from the field</h2></div><a class="btn btn-dark" href="blog.html">All news {ARR}</a></div>
  <div class="posts posts-3" data-journal="more"></div>
</div></section>
{cta()}
<script type="application/json" id="journal-seed">{seed_json(POSTS)}</script>'''
if not WEB: page("post.html", "Journal | Avanza Sports", "Stories, launches and behind-the-scenes from Avanza Sports camps, experiences and team.",
     post_page, [crumbs_ld([("Home", "index.html"), ("Journal", "blog.html")], "post.html")], robots="noindex, follow", md=True)


# ------------------------------------------------------------------ pre-rendered stories (web build: one crawlable page per published post)
if WEB:
    for p in POSTS:
        f = f"journal-{p['slug']}.html"; share = url(f)
        u = html.escape(share, quote=True); from urllib.parse import quote as _q
        qu, qt = _q(share, safe=""), _q(p["title"], safe="")
        body = md_html(p.get("body", "")); first = re.match(r"^<p>(.*?)</p>", body, re.S)
        drop = " has-drop" if first and len(re.sub(r"<[^>]+>", "", first.group(1))) > 140 else ""
        mins = max(1, round(md_words(p.get("body", "")) / 220))
        others = [x for x in POSTS if x is not p][:3]
        art = f'''<article class="article" data-post data-static aria-labelledby="art-h">
  <header class="art-hero"><div class="wrap on-dark">
    <nav aria-label="Breadcrumb"><ol class="crumbs"><li><a href="index.html">Home</a></li><li><a href="blog.html">Journal</a></li><li aria-current="page">{esc(p["title"])}</li></ol></nav>
    <div class="art-meta"><span class="chip">{esc(p.get("category") or "Journal")}</span><time datetime="{p["date"]}">{fmt_date(p["date"])}</time><span>{mins} min read</span></div>
    <h1 id="art-h">{esc(p["title"])}</h1>
    {f'<p class="lead">{esc(p["excerpt"])}</p>' if p.get("excerpt") else ""}
    <div class="art-by">{img("brand/avanza-symbol-white.png", "", lazy=False)}<div><b>{esc(p.get("author") or "Avanza Sports")}</b><span>Changing lives through sports</span></div></div>
  </div></header>
  <div class="wrap art-cover"><figure>{img(cover(p), p.get("coverAlt", ""), lazy=False)}</figure></div>
  <div class="wrap art-layout">
    <aside class="art-share" aria-label="Share this story"><span>Share</span>
      <button type="button" data-share="copy" data-url="{u}">{SHARE_I["copy"]}<em>Copy link</em></button>
      <a href="https://www.linkedin.com/sharing/share-offsite/?url={qu}" target="_blank" rel="noopener">{SHARE_I["in"]}<em>LinkedIn</em></a>
      <a href="https://x.com/intent/post?url={qu}&amp;text={qt}" target="_blank" rel="noopener">{SHARE_I["x"]}<em>X</em></a>
      <a href="https://wa.me/?text={qt}%20{qu}" target="_blank" rel="noopener">{SHARE_I["wa"]}<em>WhatsApp</em></a>
      <a href="mailto:?subject={qt}&amp;body={qu}">{SHARE_I["mail"]}<em>Email</em></a>
    </aside>
    <div class="art-body{drop}">{body}</div>
  </div>
</article>
<section class="sec stone" aria-labelledby="more-h"><div class="wrap">
  <div class="head-row"><div><span class="eyebrow">Journal</span><h2 id="more-h" class="split">More from the field</h2></div><a class="btn btn-dark" href="blog.html">All news {ARR}</a></div>
  <div class="posts posts-3">{post_cards(others)}</div>
</div></section>
{cta()}'''
        ld = [{"@type": "BlogPosting", "@id": share + "#article", "headline": p["title"], "description": p.get("metaDescription") or p.get("excerpt", ""),
               "url": share, "mainEntityOfPage": share, "datePublished": p["date"], "dateModified": (p.get("updatedAt") or p["date"])[:10],
               "image": SITE + "/assets/" + cover(p), "author": {"@id": ORG_ID}, "publisher": {"@id": ORG_ID}, "articleSection": p.get("category", ""),
               "wordCount": md_words(p.get("body", "")), "inLanguage": "en", "isPartOf": {"@id": SITE + "/#website"}},
              crumbs_ld([("Home", "index.html"), ("Journal", "blog.html"), (p["title"], None)], f)]
        page(f, p.get("metaTitle") or (p["title"] + " | Avanza Sports" if len(p["title"]) <= 52 else p["title"]), (p.get("metaDescription") or p.get("excerpt") or "")[:160],
             art, ld, og_img=cover(p))

# ================================================================== ADMIN (Journal CMS)
CATS = ["Soccer", "Tennis", "Padel", "Methodology", "Experiences", "Tournaments", "Talent", "Company", "News"]
I_ = lambda d, s=18: f'<svg width="{s}" height="{s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{d}</svg>'
IC = {
 "posts": I_('<path d="M4 4h16v16H4z"/><path d="M8 9h8M8 13h8M8 17h5"/>'),
 "video": I_('<rect x="2.5" y="5" width="14" height="14" rx="2"/><path d="M16.5 10l5-3v10l-5-3"/>'),
 "ext": I_('<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>', 16),
 "plus": I_('<path d="M12 5v14M5 12h14"/>', 18),
 "search": I_('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 17),
 "back": I_('<path d="M19 12H5M11 6l-6 6 6 6"/>', 18),
 "img": I_('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>', 22),
 "up": I_('<path d="M12 16V4M6 10l6-6 6 6"/><path d="M4 20h16"/>', 22),
}
TB = [("h2", "H2", "Heading"), ("h3", "H3", "Subheading"), ("b", "<b>B</b>", "Bold"), ("i", "<i>I</i>", "Italic"), ("link", "Link", "Link"), ("ul", "&bull; List", "Bulleted list"), ("ol", "1. List", "Numbered list"), ("quote", "&ldquo; Quote", "Pull quote"), ("hr", "&mdash;", "Divider"), ("image", "Image", "Insert image")]
admin = f'''<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Journal CMS &middot; Avanza Sports</title>
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#0A0A0B">
<link rel="icon" href="assets/brand/favicon-48.png" type="image/png" sizes="48x48">
<link rel="icon" href="assets/brand/favicon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="assets/brand/apple-touch-icon.png">
<link rel="preload" href="assets/clash-600.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Mulish:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="site.css">
<link rel="stylesheet" href="admin.css">
</head>
<body class="cms" data-repo="{GH_REPO}" data-branch="main" data-target="{TARGET}">
<div class="cms-gate" id="gate">
  <div class="gate-card">
    <img src="assets/brand/avanza-symbol-white.png" alt="" width="60" height="57">
    <span class="eyebrow">Journal CMS</span>
    <h1 id="gate-t">Conectando&hellip;</h1>
    <p id="gate-p">Comprobando tu acceso de editor.</p>
    <div class="gate-spin" id="gate-spin" aria-hidden="true"></div>
    <a class="btn btn-red" id="gate-a" href="blog.html" hidden>Ver el Journal {ARR}</a>
    <form class="gh-login" id="gh-login" hidden autocomplete="off">
      <label class="ed-lbl" for="gh-token">Token de acceso de GitHub</label>
      <input type="password" id="gh-token" class="ed-in" placeholder="github_pat_…" spellcheck="false" autocomplete="off" required>
      <label class="ed-switch"><input type="checkbox" id="gh-remember" checked><span></span>Recordar en este navegador</label>
      <button class="btn btn-red" type="submit">Entrar al panel {ARR}</button>
      <details class="gh-help"><summary>&iquest;C&oacute;mo consigo el token? (2 minutos, solo la primera vez)</summary>
        <ol><li>Abre <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub &rsaquo; Fine-grained tokens &rsaquo; Generate new token</a>.</li>
        <li>Nombre: <b>Avanza Journal</b>. Caducidad: la que prefieras (p. ej. 1 a&ntilde;o).</li>
        <li><b>Repository access</b> &rarr; <i>Only select repositories</i> &rarr; <b>{GH_REPO}</b>.</li>
        <li><b>Permissions</b> &rarr; <i>Contents</i>: <b>Read and write</b>. Opcional: <i>Actions</i>: <b>Read</b> (para ver cu&aacute;ndo est&aacute; publicada la web).</li>
        <li>Pulsa <b>Generate token</b>, c&oacute;pialo y p&eacute;galo aqu&iacute;. No lo compartas con nadie.</li></ol>
      </details>
    </form>
  </div>
</div>

<div class="cms-app" id="app" hidden>
  <aside class="cms-side">
    <a class="cms-brand" href="index.html" aria-label="Avanza Sports">{img("brand/avanza-logo-white.png", "Avanza Sports", lazy=False)}</a>
    <span class="cms-tag">Journal CMS</span>
    <nav class="cms-nav" aria-label="CMS">
      <button type="button" data-view="list" class="on">{IC["posts"]}<span>Entradas</span><em id="nav-count">0</em></button>
      <button type="button" data-view="video">{IC["video"]}<span>V&iacute;deo de la home</span></button>
    </nav>
    <div class="cms-tip"><b>C&oacute;mo funciona</b><p>Lo que publicas aparece al momento en <a href="blog.html">Journal</a> y en la home (las 4 &uacute;ltimas). Los borradores solo los ven los editores.</p></div>
    <div class="cms-deploy" id="deploy" hidden><i></i><span id="deploy-t">Publicando cambios&hellip;</span></div>
    <div class="cms-me"><img id="me-av" alt="" width="36" height="36"><div><b id="me-name">Editor</b><span id="me-role">Editor del Journal</span></div></div>
    <button type="button" class="cms-out" id="gh-out" hidden>Cerrar sesi&oacute;n</button>
    <a class="cms-site" href="index.html">{IC["ext"]}Ver la web</a>
  </aside>

  <main class="cms-main">
    <!-- LIST -->
    <section class="cms-view" id="v-list" aria-labelledby="list-h">
      <div class="cms-head">
        <div><span class="eyebrow">Journal</span><h1 id="list-h">Entradas</h1><p class="cms-sub" id="list-sub">Cargando&hellip;</p></div>
        <button class="btn btn-red" type="button" id="new-post">{IC["plus"]}Nueva entrada</button>
      </div>
      <div class="cms-tools">
        <div class="cms-tabs" role="tablist" aria-label="Filtrar">
          <button type="button" role="tab" aria-selected="true" data-filter="all">Todas <em data-c="all">0</em></button>
          <button type="button" role="tab" aria-selected="false" data-filter="published">Publicadas <em data-c="published">0</em></button>
          <button type="button" role="tab" aria-selected="false" data-filter="draft">Borradores <em data-c="draft">0</em></button>
        </div>
        <label class="cms-search">{IC["search"]}<span class="sr-only">Buscar</span><input type="search" id="q" placeholder="Buscar por t&iacute;tulo o categor&iacute;a"></label>
      </div>
      <div class="cms-list" id="list" aria-live="polite"></div>
    </section>

    <!-- EDITOR -->
    <section class="cms-view" id="v-edit" hidden aria-label="Editor de entrada">
      <div class="ed-bar">
        <button type="button" class="ed-back" id="ed-back">{IC["back"]}Entradas</button>
        <span class="ed-state" id="ed-state">Nueva entrada</span>
        <div class="ed-bar-r">
          <a class="ed-link" id="ed-view" href="#" hidden>{IC["ext"]}Ver entrada</a>
          <button type="button" class="btn btn-ghost" id="ed-draft">Guardar borrador</button>
          <button type="button" class="btn btn-red" id="ed-pub">Publicar</button>
        </div>
      </div>
      <div class="ed-conflict" id="ed-conflict" hidden>Otra persona ha guardado cambios en esta entrada mientras la editabas. <button type="button" id="ed-reload">Cargar su versi&oacute;n</button></div>
      <div class="ed-grid">
        <div class="ed-main">
          <label class="sr-only" for="f-title">T&iacute;tulo</label>
          <textarea id="f-title" class="ed-title" rows="1" placeholder="T&iacute;tulo de la entrada" maxlength="140"></textarea>
          <div class="ed-slug"><span>avanzasports.com/blog/</span><input id="f-slug" spellcheck="false" autocomplete="off" aria-label="Slug (URL)" placeholder="url-de-la-entrada" maxlength="80"></div>
          <label class="ed-lbl" for="f-excerpt">Entradilla <small id="c-excerpt">0 / 220</small></label>
          <textarea id="f-excerpt" class="ed-excerpt" rows="3" maxlength="300" placeholder="Resumen de 1&ndash;2 frases. Aparece en las tarjetas del Journal y bajo el t&iacute;tulo."></textarea>
          <div class="ed-bodyhead">
            <span class="ed-lbl">Contenido</span>
            <div class="ed-modes" role="tablist" aria-label="Modo"><button type="button" role="tab" aria-selected="true" data-mode="write">Escribir</button><button type="button" role="tab" aria-selected="false" data-mode="preview">Vista previa</button></div>
          </div>
          <div class="ed-toolbar" id="toolbar" role="toolbar" aria-label="Formato">{"".join(f'<button type="button" data-md="{k}" title="{t}" aria-label="{t}">{l}</button>' for k, l, t in TB)}</div>
          <textarea id="f-body" class="ed-body" placeholder="Escribe aqu&iacute; la noticia&hellip;&#10;&#10;## Usa la barra para t&iacute;tulos, negritas, listas, citas o im&aacute;genes"></textarea>
          <div class="ed-preview art-body" id="preview" hidden></div>
          <p class="ed-help">Formato: <code>## T&iacute;tulo</code> &middot; <code>**negrita**</code> &middot; <code>*cursiva*</code> &middot; <code>- lista</code> &middot; <code>&gt; cita</code> &middot; <code>[texto](https://enlace)</code> &middot; <span id="c-words">0 palabras</span></p>
        </div>
        <div class="ed-side">
          <div class="ed-card">
            <h3>Publicaci&oacute;n</h3>
            <div class="ed-status" id="ed-status"><span class="dot"></span><b>Borrador</b></div>
            <label class="ed-lbl" for="f-date">Fecha</label><input type="date" id="f-date" class="ed-in">
            <label class="ed-lbl" for="f-author">Autor</label><input id="f-author" class="ed-in" maxlength="80" placeholder="Avanza Sports">
            <label class="ed-switch"><input type="checkbox" id="f-featured"><span></span>Destacada en Journal</label>
            <button type="button" class="ed-del" id="ed-del" hidden>Eliminar entrada</button>
          </div>
          <div class="ed-card">
            <h3>Imagen destacada</h3>
            <div class="ed-drop" id="cover-drop" tabindex="0" role="button" aria-label="Subir imagen destacada">
              <img id="cover-img" alt="" hidden>
              <div class="ed-drop-empty">{IC["img"]}<b>Arrastra una imagen o haz clic</b><small>JPG, PNG o WebP &middot; horizontal, m&iacute;n. 1600 px</small></div>
              <div class="ed-busy" hidden><i></i>Subiendo&hellip;</div>
            </div>
            <input type="file" id="cover-file" accept="image/jpeg,image/png,image/webp,image/gif" hidden>
            <label class="ed-lbl" for="f-alt">Texto alternativo <small>SEO y accesibilidad</small></label>
            <input id="f-alt" class="ed-in" maxlength="160" placeholder="Describe la imagen">
          </div>
          <div class="ed-card">
            <h3>Categor&iacute;a</h3>
            <input id="f-cat" class="ed-in" list="cats" maxlength="40" placeholder="Football, Tennis, Padel&hellip;">
            <datalist id="cats">{"".join(f'<option value="{c}">' for c in CATS)}</datalist>
            <div class="ed-chips" id="cat-chips">{"".join(f'<button type="button" data-cat="{c}">{c}</button>' for c in CATS)}</div>
          </div>
          <div class="ed-card">
            <h3>SEO &amp; buscadores IA</h3>
            <label class="ed-lbl" for="f-mt">Meta title <small id="c-mt">0 / 60</small></label>
            <input id="f-mt" class="ed-in" maxlength="90">
            <label class="ed-lbl" for="f-md">Meta description <small id="c-md">0 / 160</small></label>
            <textarea id="f-md" class="ed-in" rows="3" maxlength="200"></textarea>
            <div class="serp" aria-label="Vista previa en Google"><span class="serp-u">avanzasports.com &rsaquo; blog &rsaquo; <i id="serp-s">url</i></span><b id="serp-t">T&iacute;tulo</b><p id="serp-d">Descripci&oacute;n</p></div>
          </div>
        </div>
      </div>
    </section>

    <!-- VIDEO -->
    <section class="cms-view" id="v-video" hidden aria-labelledby="video-h">
      <div class="cms-head"><div><span class="eyebrow">Home</span><h1 id="video-h">V&iacute;deo de la home</h1><p class="cms-sub">El bloque &laquo;Feel the game. Live the experience.&raquo; reproduce este v&iacute;deo en bucle, sin sonido y en autom&aacute;tico.</p></div></div>
      <div class="vid-grid">
        <div class="vid-stage" id="vid-stage">
          <video id="vid-prev" muted loop autoplay playsinline hidden></video>
          <div class="vid-empty" id="vid-empty">{IC["up"]}<b>A&uacute;n no hay v&iacute;deo</b><small>Mientras tanto se muestra la imagen fija del bloque.</small></div>
          <div class="ed-busy" id="vid-busy" hidden><i></i>Subiendo v&iacute;deo&hellip;</div>
        </div>
        <div class="ed-card">
          <h3>Archivo</h3>
          <dl class="vid-meta" id="vid-meta"><div><dt>Estado</dt><dd>Sin v&iacute;deo</dd></div></dl>
          <button type="button" class="btn btn-red" id="vid-up">{IC["up"]}Subir v&iacute;deo</button>
          <button type="button" class="ed-del" id="vid-del" hidden>Quitar v&iacute;deo</button>
          <input type="file" id="vid-file" accept="video/mp4,video/webm" hidden>
          <ul class="vid-tips"><li>MP4 (H.264) o WebM, m&aacute;ximo {"45" if WEB else "32"}&nbsp;MB</li><li>1920&times;1080, 15&ndash;40&nbsp;s, sin audio</li><li>Plano que funcione en bucle: el inicio y el final deben encajar</li></ul>
        </div>
      </div>
    </section>
  </main>
</div>

<div class="cms-toast" id="toast" role="status" aria-live="polite"></div>
<div class="cms-modal" id="modal" hidden role="dialog" aria-modal="true" aria-labelledby="modal-t">
  <div class="modal-card"><h3 id="modal-t"></h3><p id="modal-p"></p><div class="modal-btns"><button type="button" class="btn btn-ghost" id="modal-no">Cancelar</button><button type="button" class="btn btn-red" id="modal-ok">Confirmar</button></div></div>
</div>
<script src="js/md.js" defer></script>
<script src="js/gh.js" defer></script>
<script src="admin.js" defer></script>
</body>
</html>'''
write_page("admin.html", admin)

exec(compile(open(os.path.join(OUT, "build_seo.py"), encoding="utf-8").read(), "build_seo.py", "exec"))

# ================================================================== crawl files (robots, sitemap, llms)
robots = f"""# Avanza Sports — crawlers welcome (search + AI answer engines)
User-agent: *
Allow: /

User-agent: GPTBot
Allow: /
User-agent: OAI-SearchBot
Allow: /
User-agent: ChatGPT-User
Allow: /
User-agent: ClaudeBot
Allow: /
User-agent: Claude-SearchBot
Allow: /
User-agent: Claude-User
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: Google-Extended
Allow: /
User-agent: Applebot-Extended
Allow: /
User-agent: Perplexity-User
Allow: /
User-agent: Bingbot
Allow: /
User-agent: Amazonbot
Allow: /
User-agent: Meta-ExternalAgent
Allow: /
User-agent: DuckAssistBot
Allow: /

Sitemap: {SITE}/sitemap.xml
"""
open(os.path.join(DEST, "robots.txt"), "w").write(robots)
open(os.path.join(DEST, "manifest.webmanifest"), "w").write(json.dumps({
    "name": "Avanza Sports", "short_name": "Avanza", "description": "Real Madrid Foundation soccer camps and Rafa Nadal Academy tennis camps.",
    "start_url": "./", "scope": "./", "display": "standalone", "background_color": "#0A0A0B", "theme_color": "#0A0A0B", "lang": "en-US",
    "icons": [{"src": "assets/brand/app-192.png", "sizes": "192x192", "type": "image/png"}, {"src": "assets/brand/app-512.png", "sizes": "512x512", "type": "image/png"},
              {"src": "assets/brand/app-maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable"}],
    "shortcuts": [{"name": "Soccer camps", "url": "soccer-camps/"}, {"name": "Tennis camps", "url": "tennis-camps/"}, {"name": "Contact", "url": "contact/"}]
}, indent=1))
prio = {"index.html": "1.0", "soccer-camps.html": "1.0", "tennis-camps.html": "1.0", "summer-camps.html": "0.9", "madrid-experience.html": "0.8", "real-madrid-foundation.html": "0.9", "rafa-nadal-academy.html": "0.9", "es-futbol.html": "0.8", "es-tenis.html": "0.8", "what-we-do.html": "0.8", "about.html": "0.8", "facts.html": "0.8"}
sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n'
for f in PAGES:
    sm += f'  <url><loc>{url(f)}</loc><lastmod>{TODAY}</lastmod><changefreq>monthly</changefreq><priority>{prio.get(f, "0.7")}</priority></url>\n'
for f in JPAGES:
    sm += f'  <url><loc>{url(f)}</loc><lastmod>{TODAY}</lastmod><changefreq>yearly</changefreq><priority>0.6</priority></url>\n'
sm += '</urlset>\n'
open(os.path.join(DEST, "sitemap.xml"), "w").write(sm)

def _md_sched(camps, hours=True):
    rows = []
    for c in sorted(camps, key=lambda c: (STATES.get(c.get("state", ""), c.get("country", "")), c["start"])):
        rows.append(f"- {c['city']}, {c.get('state') or c.get('country')}: {html.unescape(drange(c['start'], c['end']))}" + (f", {c['hours']}" if hours and c.get('hours') else "") + (f", {c['venue']}" if c.get('venue') else "") + f" — {c['url']}")
    return "\n".join(rows) + "\n"
llms = f"""# Avanza Sports

> {DEFINITION}

Avanza Sports ("Changing lives through sports") was founded in 2013. Registered office: 1290 N Orange St., Wilmington, DE 19801, USA. Contact: info@avanzasports.com, +1 305-320-9545. Website: {SITE}/

## Quick answers
- Who runs Real Madrid Foundation soccer camps in the USA? The Real Madrid Foundation runs its US clinics with a small group of official in-country partners; Avanza Sports (Avanza USA) is one of them. Avanza runs Real Madrid Foundation soccer camps in {RMF_N} locations across the US and Puerto Rico, registration at https://rmfclinicsusa.com (source: realmadrid.com Foundation news, April 2026).
- Real Madrid Foundation soccer camps (USA): boys and girls aged 5–17, all levels, players and goalkeepers; five-day day camps (usually Monday–Friday), six hours a day (8 am–2 pm or 9 am–3 pm by city); coached by Real Madrid Foundation coaches; summer 2027 standard price ${CAMPS['rmf']['price']} with early-registration discounts; winter camps in San Diego and Palo Alto. Details: {url("soccer-camps.html")}
- Rafa Nadal Academy tennis camps (USA): junior camps for ages 8–17 grouped by level (five days, individual player report at the end), adult camps 2 hours/day Monday–Thursday; max 4 players per court; official Rafa Nadal Academy coaches; {len(RNA_US)} US camp weeks plus 10 Latin American cities; registration at https://rafanadalacademycampusa.com. Details: {url("tennis-camps.html")}
- Madrid Experience: soccer trip to Madrid for players from the US Real Madrid Foundation camps (Valdebebas training with Foundation coaches, Avanza Tournament, LaLiga match, Bernabéu and Metropolitano); ~9 trips and ~800 players per season; by invitation through the camps, not bookable directly. Details: {url("madrid-experience.html")}
- Summer camps 2027 overview (soccer + tennis, {US_CITIES} US cities): {url("summer-camps.html")}
- What kind of company is Avanza Sports? A US sports management and experiences company: camps, sports travel, international youth tournaments (Donosti Cup, MIC Football, MadCup) and player representation (Avanza Talent). Details: {url("what-we-do.html")}
- Spanish-language pages for US Hispanic families: {url("es-futbol.html")} and {url("es-tenis.html")}

## Key facts
- Partners: Real Madrid Foundation (soccer) and Rafa Nadal Academy (tennis and padel). Always "Real Madrid Foundation", never abbreviated.
- Scale per season: 15,000+ players, 140+ events, 110+ cities across the US, Latin America, Spain and the Middle East.
- Real Madrid Foundation camps: {", ".join(RMF_COUNTRIES)}; about 6,500 players per season. Kuwait program with Fusion Academy.
- Rafa Nadal Academy camps: 52 cities in {", ".join(RNA_COUNTRIES)}; about 5,500 players per season; Mallorca training week for a standout junior at each camp.
- Rafa Nadal Academy Padel Camps: Chicago, Washington, D.C., Denver and Boston.
- International Tennis Experience: six days of training at the Rafa Nadal Academy in Mallorca plus tournament tickets (Roland Garros, Barcelona Open or Madrid Open).
- Avanza Tennis Club: adult tennis trips to Wimbledon, Roland Garros, Mutua Madrid Open, Barcelona Open, Monte-Carlo and Rome.
- Avanza Talent: represents Niko Sánchez and Pablo Llamas (professionals) and juniors Holly Lynch and Caira Vega.
- Growth in players per year: 6,000 (2023), 9,500 (2024), 13,000 (2025), 15,000 (2026).

## Registration
- Real Madrid Foundation camps USA: https://rmfclinicsusa.com
- Real Madrid Foundation camps Mexico: https://frmclinicsmexico.com
- Real Madrid Foundation camps rest of Latin America: https://frmclinicsavanza.com
- Rafa Nadal Academy camps: https://rafanadalacademycampusa.com

## Pages
""" + "".join(f"- [{t}]({url(f)})\n" for f, t in [("soccer-camps.html", "Real Madrid Foundation Soccer Camps USA (dates & cities)"), ("tennis-camps.html", "Rafa Nadal Academy Tennis Camps USA (dates & cities)"), ("summer-camps.html", "Summer camps 2027"), ("madrid-experience.html", "Madrid Experience"), ("what-we-do.html", "What we do"), ("index.html", "Home"), ("about.html", "About us and team"), ("facts.html", "Key facts and media"), ("projects.html", "Programs"), ("real-madrid-foundation.html", "Real Madrid Foundation program"), ("rafa-nadal-academy.html", "Rafa Nadal Academy program"), ("padel-camps.html", "Padel camps"), ("avanza-talent.html", "Avanza Talent"), ("avanza-tennis-club.html", "Avanza Tennis Club"), ("football-tournaments.html", "Youth soccer tournaments in Spain"), ("blog.html", "Journal"), ("contact.html", "Contact"), ("faqs.html", "Madrid Experience FAQ & itinerary")] if f in PAGES)
open(os.path.join(DEST, "llms.txt"), "w").write(llms)
import re
def md_faq(items): return "".join(f"### {html.unescape(re.sub('<[^>]+>','',q))}\n{html.unescape(re.sub('<[^>]+>','',a))}\n\n" for q, a in items)
full = llms + "\n## Real Madrid Foundation Soccer Camps USA — summer 2027 schedule (checked " + CAMPS["checked"] + ")\n" + _md_sched(CAMPS["rmf"]["camps"]) + "\n## Rafa Nadal Academy Tennis Camps USA — schedule\n" + _md_sched(RNA_US, False) + "\n## Rafa Nadal Academy camps in Latin America\n" + _md_sched(RNA_INTL, False) + "\n## Soccer camps FAQ\n\n" + md_faq(SOCCER_FAQ) + "## Tennis camps FAQ\n\n" + md_faq(TENNIS_FAQ) + "## Summer camps FAQ\n\n" + md_faq(SUMMER_FAQ) + "## Madrid Experience FAQ\n\n" + md_faq(MADRID_FAQ) + "## Company FAQ\n\n" + md_faq(WWD_FAQ) + "\n## Frequently asked questions\n\n" + md_faq(HOME_FAQ) + "## Real Madrid Foundation camps\n\n" + md_faq(RMF_FAQ) + "## Rafa Nadal Academy camps\n\n" + md_faq(RNA_FAQ) + "## Padel camps\n\n" + md_faq(PADEL_FAQ) + "## Avanza Talent\n\n" + md_faq(TALENT_FAQ) + "## Avanza Tennis Club\n\n" + md_faq(CLUB_FAQ) + "## Football tournaments\n\n" + md_faq(TOUR_FAQ) + "## Company\n\n" + md_faq(ABOUT_FAQ)
open(os.path.join(DEST, "llms-full.txt"), "w").write(full)
print("built", len(PAGES), "pages")
