"""Shared harness: builds a COPY of the project wired to the mock Supabase, serves it, and gives helpers."""
import os, shutil, subprocess, time, json, urllib.request, tempfile, re
from playwright.sync_api import sync_playwright
SRC = os.environ.get("PROJECT", os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")))
MOCK_PORT, SITE_PORT = 8301, 8302
SITE = f"http://127.0.0.1:{SITE_PORT}"; MOCK = f"http://127.0.0.1:{MOCK_PORT}"
AXE = open(os.environ.get("AXE_JS", "/tmp/axe-core/axe.min.js")).read()

class Env:
    def __init__(self, live=True):
        self.live = live; self.dir = tempfile.mkdtemp(prefix="choco-"); self.procs = []
    def __enter__(self):
        shutil.copytree(SRC, self.dir + "/p", ignore=shutil.ignore_patterns("node_modules", "qa", ".git"))
        self.root = self.dir + "/p"
        shutil.copytree(SRC + "/qa", self.root + "/qa", ignore=shutil.ignore_patterns("node_modules"))
        cfg = open(self.root + "/js/config.js").read()
        cfg = cfg.replace('domain: "https://YOUR-DOMAIN.dz"', 'domain: "https://shop.example"')
        if self.live:
            cfg = cfg.replace('supabaseUrl: ""', f'supabaseUrl: "{MOCK}"').replace('supabaseKey: ""', 'supabaseKey: "anon-test-key"')
        open(self.root + "/js/config.js", "w").write(cfg)
        self.procs.append(subprocess.Popen(["node", "qa/run-mock.mjs", "data/catalog.json", str(MOCK_PORT)], cwd=self.root, stdout=subprocess.DEVNULL))
        time.sleep(0.7)
        dist = os.environ.get("DIST") == "1"
        if dist: os.symlink(SRC + "/node_modules", self.root + "/node_modules")      # esbuild for the bundled build
        r = subprocess.run(["node", "scripts/build.mjs"] + (["--dist"] if dist else []), cwd=self.root, capture_output=True, text=True); self.build_out = r.stdout + r.stderr
        self.procs.append(subprocess.Popen(["node", "scripts/dev-server.mjs", str(SITE_PORT)] + ([self.root + "/dist"] if dist else []), cwd=self.root, stdout=subprocess.DEVNULL)); time.sleep(0.7)
        return self
    def __exit__(self, *a):
        for p in self.procs: p.terminate()
        shutil.rmtree(self.dir, ignore_errors=True)
    def state(self): return json.load(urllib.request.urlopen(MOCK + "/__state"))
    def ctl(self, **kw): urllib.request.urlopen(MOCK + "/__ctl?" + "&".join(f"{k}={v}" for k, v in kw.items())).read()

class Results:
    def __init__(self): self.rows = []
    def check(self, group, name, ok, detail=""):
        self.rows.append((group, name, bool(ok), "" if ok else str(detail)[:300])); print(("PASS " if ok else "FAIL ") + f"[{group}] {name}" + ("" if ok else f"  -> {str(detail)[:200]}"))
    def summary(self):
        f = [r for r in self.rows if not r[2]]; print(f"\n===== {len(self.rows)-len(f)}/{len(self.rows)} checks passed ====="); return len(f)

def new_page(browser, errors, viewport=(1280, 900), mobile=False, **kw):
    ctx = browser.new_context(viewport={"width": viewport[0], "height": viewport[1]}, is_mobile=mobile, has_touch=mobile, **kw)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" and "Failed to load resource" not in m.text else None)
    pg.add_init_script("window.__opened=[]; window.open=(...a)=>{window.__opened.push(a);return null}")
    pg.route("**/*", lambda r: r.abort() if not (r.request.url.startswith(SITE) or r.request.url.startswith(MOCK) or r.request.url.startswith("data:") or r.request.url.startswith("blob:")) else r.continue_())
    return ctx, pg

def axe(pg):
    pg.evaluate(AXE)
    return pg.evaluate("axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa','best-practice']}}).then(r=>r.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,t:v.nodes[0].target.join(' ')})))")
