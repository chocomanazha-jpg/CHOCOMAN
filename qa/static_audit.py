"""Static SEO / security / hygiene audit of a built site folder. Usage: python3 static_audit.py <folder> [label]
Serves the folder, crawls every internal link from the sitemap/pages, and checks each HTML page."""
import sys, os, re, json, threading, socketserver, http.server, functools, urllib.request, urllib.error, urllib.parse
from html.parser import HTMLParser
root = os.path.abspath(sys.argv[1]); label = sys.argv[2] if len(sys.argv) > 2 else root
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def send_head(self):
        p = urllib.parse.urlparse(self.path).path
        if p.startswith("/product/") and not os.path.exists(root + p): self.path = "/product.html"     # same rewrite as _redirects
        return super().send_head()
srv = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(H, directory=root)); srv.daemon_threads = True
BASE = f"http://127.0.0.1:{srv.server_address[1]}"; threading.Thread(target=srv.serve_forever, daemon=True).start()
def get(u):
    try: r = urllib.request.urlopen(BASE + u); return r.status, r.read().decode("utf8", "replace")
    except urllib.error.HTTPError as e: return e.code, ""
class P(HTMLParser):
    def __init__(s): super().__init__(); s.tags = []; s.title = ""; s._t = False; s.ids = []; s.links = []; s.ld = []; s._ld = False; s.h1 = 0; s.imgs = []; s.inline_style = 0; s.handlers = 0; s.ext = []; s.meta = {}; s.canon = None; s.lang = None; s.noscript = 0; s.inline_script = 0
    def handle_starttag(s, t, a):
        a = dict(a); s.tags.append(t)
        if t == "html": s.lang = a.get("lang")
        if t == "title": s._t = True
        if t == "h1": s.h1 += 1
        if "id" in a: s.ids.append(a["id"])
        if "style" in a: s.inline_style += 1
        s.handlers += sum(1 for k in a if k.startswith("on"))
        if t == "a" and a.get("href"): s.links.append(a["href"])
        if t == "img": s.imgs.append(a)
        if t == "meta": s.meta[a.get("name") or a.get("property") or a.get("http-equiv")] = a.get("content")
        if t == "link" and a.get("rel") == "canonical": s.canon = a.get("href")
        if t == "script" and a.get("type") == "application/ld+json": s._ld = True
        elif t == "script" and not a.get("src"): s.inline_script += 1
        for k in ("src", "href"):
            v = a.get(k, "")
            if re.match(r"https?://", v) and t in ("script", "link", "img") and "YOUR-DOMAIN" not in v: s.ext.append(v)
    def handle_endtag(s, t):
        if t == "title": s._t = False
        if t == "script": s._ld = False
    def handle_data(s, d):
        if s._t: s.title += d
        if s._ld and d.strip(): s.ld.append(d)
pages = ["index.html", "shop.html", "builder.html", "story.html", "contact.html", "product.html"]
if os.path.isdir(root + "/product"): pages += [f"product/{d}/index.html" for d in sorted(os.listdir(root + "/product"))]
R = {}; broken = set(); seen_links = set(); no_alt = 0; dup_ids = 0; bad_ld = 0; titles = {}; descs = {}
for pg in pages:
    st, h = get("/" + pg); p = P(); p.feed(h)
    for k, v in [("title", p.title.strip()), ("desc", p.meta.get("description"))]: pass
    titles.setdefault(p.title.strip(), []).append(pg); descs.setdefault(p.meta.get("description"), []).append(pg)
    dup_ids += len(p.ids) - len(set(p.ids)); no_alt += sum(1 for i in p.imgs if "alt" not in i)
    for l in p.ld:
        try: json.loads(l)
        except Exception: bad_ld += 1
    for l in p.links:
        if l.startswith(("#", "mailto:", "tel:", "https://", "http://", "javascript:")): continue
        u = urllib.parse.urljoin("/" + pg, l).split("#")[0]
        if u in seen_links: continue
        seen_links.add(u); s2, _ = get(u.split("?")[0] if not u.startswith("/product.html") else u)
        if s2 >= 400: broken.add(u)
    R[pg] = dict(st=st, lang=p.lang, title=bool(p.title.strip()), desc=bool(p.meta.get("description")), canon=bool(p.canon), og=bool(p.meta.get("og:title") and p.meta.get("og:image")), tw=bool(p.meta.get("twitter:card")), h1=p.h1, ld=len(p.ld), nav=sum(1 for l in p.links if l in ("/shop.html", "shop.html")), inline_style=p.inline_style, handlers=p.handlers, ext=p.ext, csp=bool(p.meta.get("Content-Security-Policy")), robots=p.meta.get("robots"), inline_script=p.inline_script)
n = len(pages); idx = [p for p in pages if not p.startswith("admin")]
def cnt(k): return sum(1 for p in pages if R[p][k])
sm = get("/sitemap.xml")[1]; sm_urls = re.findall(r"<loc>([^<]+)</loc>", sm)
sm_bad = [u for u in sm_urls if get(urllib.parse.urlparse(u).path)[0] >= 400]
robots = get("/robots.txt")[1]
js_src = ""
for d, _, fs in os.walk(root):
    if "node_modules" in d or "/qa" in d or "/dist" in d: continue
    for f in fs:
        if f.endswith((".js", ".mjs")) and "vendor" not in d and "/js/b" not in d: js_src += open(os.path.join(d, f), errors="ignore").read()
out = {
 "pages crawled": n,
 "pages with unique <title>": sum(1 for t, ps in titles.items() if t and len(ps) == 1 for _ in ps),
 "pages with meta description": cnt("desc"),
 "pages with canonical": cnt("canon"),
 "pages with Open Graph (title+image)": cnt("og"),
 "pages with exactly one <h1> in static HTML": sum(1 for p in pages if R[p]["h1"] == 1),
 "pages with real nav links in static HTML (no JS)": sum(1 for p in pages if R[p]["nav"] >= 1),
 "pages with JSON-LD": cnt("ld"),
 "invalid JSON-LD blocks": bad_ld,
 "images without alt attribute": no_alt,
 "duplicate element ids": dup_ids,
 "broken internal links": len(broken),
 "sitemap URLs": len(sm_urls), "sitemap URLs that 404": len(sm_bad),
 "robots.txt has Sitemap line": "Sitemap:" in robots,
 "inline style= attributes (blocks strict CSP)": sum(R[p]["inline_style"] for p in pages),
 "inline on*= event handlers": sum(R[p]["handlers"] for p in pages),
 "inline <script> blocks": sum(R[p]["inline_script"] for p in pages),
 "third-party resources loaded": sorted({urllib.parse.urlparse(u).netloc for p in pages for u in R[p]["ext"]}),
 "pages with a CSP (meta)": cnt("csp"),
 "_headers file present": os.path.exists(root + "/_headers"),
 "innerHTML / eval / document.write in own JS": len(re.findall(r"innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function", js_src)),
 "localStorage keys read as trusted data without validation": "n/a (see code review)",
}
print(f"=== {label} ==="); [print(f"{k}: {v}") for k, v in out.items()]
if broken: print("BROKEN:", sorted(broken)[:8])
json.dump(out, open(f"/tmp/static_{label}.json", "w"), indent=1)
