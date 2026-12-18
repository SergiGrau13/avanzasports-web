#!/usr/bin/env python3
"""One-time import of the WordPress content of avanzasports.com (posts, legal pages, FAQs)
so every URL that exists today keeps existing after the domain moves to this site.

Writes:
  content/legacy/posts.json         every WordPress post (Markdown subset used by the Journal)
  content/legacy/pages/<slug>.json  legal + FAQ pages
  assets/legacy/...                 their images (resized, JPEG)
Runs in GitHub Actions (internet access); standard library + Pillow only."""
import io, json, os, re, sys, time, urllib.request
from html import unescape
from html.parser import HTMLParser

SRC = "https://avanzasports.com"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = ["privacy-policy", "legal-notice", "cookie-policy", "accessibility", "faqs", "me-recreational-faqs", "receipts", "receipts-privacy"]
UA = {"User-Agent": "Mozilla/5.0 (AvanzaSports site migration)"}

def get(url, binary=False):
    for i in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                data = r.read()
                return data if binary else data.decode("utf-8", "replace")
        except Exception as e:
            print("retry", url, e); time.sleep(2 + i * 3)
    raise SystemExit("failed: " + url)

def brand(s):
    s = re.sub(r"\s+by\s+Movistar", "", s)
    s = re.sub(r"(?i)the\s+Rafa\s+Nadal\s+way", "the Rafa Nadal Academy methodology", s)
    return s

class MD(HTMLParser):
    """HTML -> the Markdown subset rendered by build.py (## headings, lists, quotes, images, links, bold, italic)."""
    BLOCK = {"p", "div", "section", "article", "header", "footer", "figure", "figcaption", "table", "tr", "td", "th", "tbody", "thead", "ul", "ol", "li", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "details", "summary", "br", "hr"}
    SKIP = {"script", "style", "noscript", "svg", "button", "form", "nav", "iframe", "select", "option"}
    def __init__(self, img_cb):
        super().__init__(convert_charrefs=True)
        self.out, self.buf, self.stack, self.skip, self.img_cb = [], [], [], 0, img_cb
        self.list_kind, self.link, self.mode, self.em = [], None, None, []
    def flush(self):
        t = re.sub(r"\s+", " ", "".join(self.buf)).strip(); self.buf = []
        t = re.sub(r"\*\*\s*\*\*", "", t).strip()
        if not t or t in ("**", "*"): return
        m = self.mode
        if m in ("h1", "h2"): self.out.append("## " + t.replace("*", ""))
        elif m == "h3" or m == "summary": self.out.append("### " + t.replace("*", ""))
        elif m in ("h4", "h5", "h6"): self.out.append("#### " + t.replace("*", ""))
        elif m == "li": self.out.append(("1. " if self.list_kind and self.list_kind[-1] == "ol" else "- ") + t)
        elif m == "blockquote": self.out.append("> " + t)
        else: self.out.append(t)
    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in self.SKIP: self.skip += 1; return
        if self.skip: return
        if tag in self.BLOCK:
            self.flush()
            if tag in ("ul", "ol"): self.list_kind.append(tag)
            if tag in ("h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "summary"): self.mode = tag
            if tag == "hr": self.out.append("---")
        elif tag in ("strong", "b"): self.buf.append("**")
        elif tag in ("em", "i"):
            ok = not a.get("class"); self.em.append(ok)
            if ok: self.buf.append("*")
        elif tag == "a":
            href = (a.get("href") or "").strip()
            if href.startswith(SRC): href = href[len(SRC):] or "/"
            self.link = href; self.buf.append("[")
        elif tag == "img":
            src = a.get("data-src") or a.get("src") or ""
            if src and not src.startswith("data:"):
                local = self.img_cb(src)
                if local: self.flush(); self.out.append(f"![{(a.get('alt') or '').strip()}]({local})")
    def handle_endtag(self, tag):
        if tag in self.SKIP: self.skip = max(0, self.skip - 1); return
        if self.skip: return
        if tag in self.BLOCK:
            self.flush()
            if tag in ("ul", "ol") and self.list_kind: self.list_kind.pop()
            if tag in ("h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote", "summary"): self.mode = None
        elif tag in ("strong", "b"): self.buf.append("**")
        elif tag in ("em", "i"):
            if self.em and self.em.pop(): self.buf.append("*")
        elif tag == "a":
            h = self.link or ""; self.link = None
            text = "".join(self.buf); i = text.rfind("[")
            label = text[i + 1:].strip()
            keep = h.startswith("https://") or h.startswith("mailto:") or h.startswith("/")
            self.buf = [text[:i] + (f"[{label}]({h})" if keep and label else label)]
    def handle_data(self, data):
        if not self.skip: self.buf.append(data)
    def result(self):
        self.flush()
        lines, prev = [], None
        for l in self.out:
            l = brand(l.strip())
            if not l or l == prev: continue
            lines.append(l); prev = l
        return "\n\n".join(lines)

def main():
    from PIL import Image
    os.makedirs(os.path.join(ROOT, "content", "legacy", "pages"), exist_ok=True)
    os.makedirs(os.path.join(ROOT, "assets", "legacy"), exist_ok=True)
    seen = {}
    def save_img(url, name):
        if url in seen: return seen[url]
        if not url.startswith("http"): url = SRC + url
        try:
            raw = get(url, binary=True)
            im = Image.open(io.BytesIO(raw)); im = im.convert("RGB")
            if im.width > 1600: im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
            rel = f"assets/legacy/{name}.jpg"
            im.save(os.path.join(ROOT, rel), "JPEG", quality=82, optimize=True, progressive=True)
            seen[url] = rel; return rel
        except Exception as e:
            print("image skipped", url, e); seen[url] = None; return None

    cats = {c["id"]: c["name"] for c in json.loads(get(SRC + "/wp-json/wp/v2/categories?per_page=100"))}
    posts = json.loads(get(SRC + "/wp-json/wp/v2/posts?per_page=100&_fields=id,slug,date,modified,link,title,excerpt,content,featured_media,categories"))
    out = []
    for p in posts:
        slug = p["slug"]; n = [0]
        def cb(src, slug=slug, n=n):
            n[0] += 1; return save_img(src, f"{slug}-{n[0]}")
        cover = None
        if p.get("featured_media"):
            try:
                m = json.loads(get(SRC + f"/wp-json/wp/v2/media/{p['featured_media']}?_fields=source_url,alt_text"))
                cover = save_img(m["source_url"], f"{slug}-cover"); alt = m.get("alt_text") or ""
            except SystemExit: alt = ""
        else: alt = ""
        conv = MD(cb); conv.feed(p["content"]["rendered"]); body = conv.result()
        title = brand(unescape(re.sub(r"<[^>]+>", "", p["title"]["rendered"]))).strip()
        body = re.sub(r"^##\s+" + re.escape(title) + r"\s*\n+", "", body)
        excerpt = brand(unescape(re.sub(r"<[^>]+>", "", p["excerpt"]["rendered"]))).strip()
        excerpt = re.sub(r"\s*\[(…|&hellip;|\.\.\.)\]\s*$", "…", re.sub(r"\s+", " ", excerpt))
        out.append({"slug": slug, "title": title, "date": p["date"][:10], "updatedAt": p["modified"][:19] + "Z",
                    "canonical": p["link"].replace("http://", "https://"), "category": ", ".join(cats.get(c, "") for c in p.get("categories", []) if cats.get(c)) or "News",
                    "coverPath": cover or "", "coverAlt": alt or title, "excerpt": excerpt[:300], "body": body, "status": "published", "author": "Avanza Sports"})
        print("post", slug, len(body))
    json.dump(out, open(os.path.join(ROOT, "content", "legacy", "posts.json"), "w"), ensure_ascii=False, indent=1)

    for slug in PAGES:
        arr = json.loads(get(SRC + f"/wp-json/wp/v2/pages?slug={slug}&_fields=slug,link,title,content,modified"))
        if not arr: print("missing page", slug); continue
        pg = arr[0]; n = [0]
        def cb(src, slug=slug, n=n):
            n[0] += 1; return save_img(src, f"page-{slug}-{n[0]}")
        conv = MD(cb); conv.feed(pg["content"]["rendered"])
        data = {"slug": slug, "title": brand(unescape(pg["title"]["rendered"])).strip(), "updatedAt": pg["modified"][:10], "canonical": pg["link"], "body": conv.result()}
        json.dump(data, open(os.path.join(ROOT, "content", "legacy", "pages", slug + ".json"), "w"), ensure_ascii=False, indent=1)
        print("page", slug, len(data["body"]))

if __name__ == "__main__":
    main()
