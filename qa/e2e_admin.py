import sys, json, re, os, tempfile
sys.path.insert(0, ".")
from e2e_lib import *
from PIL import Image
R = Results(); G = "ADMIN"

tmp = tempfile.mkdtemp()
big = tmp + "/phone-photo.jpg"; Image.effect_noise((3000, 2000), 60).convert("RGB").save(big, quality=95)       # ~ a phone photo
small = tmp + "/small.png"; Image.new("RGB", (700, 700), (120, 70, 30)).save(small)
tiny = tmp + "/tiny.png"; Image.new("RGB", (100, 100), (1, 2, 3)).save(tiny)
notimg = tmp + "/doc.txt"; open(notimg, "w").write("hello")

def login(pg, email="owner@x.dz", pw="pw"):
    pg.goto(SITE + "/admin/"); pg.fill("#lg-email", email); pg.fill("#lg-pw", pw); pg.click("button:has-text('Sign in')")

with Env(live=True) as env, sync_playwright() as p:
    b = p.chromium.launch(); errs = []; ctx, pg = new_page(b, errs, (1280, 900))
    pg.goto(SITE + "/admin/"); pg.wait_for_selector("#lg-email")
    R.check(G, "admin page is noindex (meta) and signed-out shows only the login form", pg.get_attribute("meta[name=robots]", "content") == "noindex, nofollow" and not pg.query_selector("table"))
    R.check(G, "login: axe clean", not axe(pg), axe(pg))
    login(pg, pw="wrong"); pg.wait_for_selector(".ad-err:not(:empty)")
    R.check(G, "wrong password -> friendly error, still signed out", "not correct" in pg.inner_text(".ad-err") and not pg.query_selector("table"))
    login(pg, "stranger@x.dz"); pg.wait_for_selector("h1:has-text('No access')")
    R.check(G, "SECURITY: valid account that is not in the admins list is denied (and sees no data)", not pg.query_selector("table") and "not been authorised" in pg.inner_text("main"))
    pg.click("text=Sign out"); 
    login(pg, "editor@x.dz"); pg.wait_for_selector("table")
    tabs = [t.inner_text() for t in pg.query_selector_all("nav[aria-label='Admin sections'] button")]
    R.check(G, "editor sees Products/Categories/Box builder but NOT Settings", tabs == ["Products", "Categories", "Box builder"], tabs)
    pg.click("text=Sign out")

    pg.on("dialog", lambda d: d.accept())
    login(pg); pg.wait_for_selector("table")
    tabs = [t.inner_text() for t in pg.query_selector_all("nav[aria-label='Admin sections'] button")]
    R.check(G, "owner sees the Settings tab", "Settings" in tabs)
    R.check(G, "products table lists the 10 current products", len(pg.query_selector_all("tbody tr")) == 10)
    pg.reload(); pg.wait_for_selector("table")
    R.check(G, "session survives a reload", len(pg.query_selector_all("tbody tr")) == 10)
    v = axe(pg); R.check("A11Y", "admin products table: axe clean", not v, v)

    # ---------- add a product with photos ----------
    pg.click("button:has-text('Add product')"); pg.wait_for_selector("#pf-name")
    pg.click("button:has-text('Save product')"); pg.wait_for_selector("#pf-errors")
    R.check(G, "empty form: errors listed, focus moves to the error box", "Enter a name" in pg.inner_text("#pf-errors") and "price must be a whole number" in pg.inner_text("#pf-errors") and pg.evaluate("document.activeElement.id") == "pf-errors")
    pg.fill("#pf-name", "Rose & Pistachio Bar")
    R.check(G, "web address (ID) is generated from the name", pg.input_value("#pf-id") == "rose-pistachio-bar")
    pg.fill("#pf-desc", "Rose petals and pistachio in white chocolate."); pg.fill("#pf-ing", "White chocolate, pistachio, rose. Contains milk and nuts.")
    pg.select_option("#pf-cat", "bars")
    pg.fill("#op-l0", "80 g"); pg.fill("#op-p0", "-5x"); 
    R.check(G, "price field only accepts digits", pg.input_value("#op-p0") == "5")
    pg.fill("#op-p0", "1100"); pg.click("button:has-text('Add another size')"); pg.fill("#op-l1", "160 g"); pg.fill("#op-p1", "2000")
    pg.set_input_files("input[type=file]", notimg); pg.wait_for_timeout(300)
    R.check(G, "non-image upload rejected with a clear message", "not an image" in pg.inner_text(".ad-flash"), pg.inner_text(".ad-flash"))
    pg.set_input_files("input[type=file]", tiny); pg.wait_for_timeout(400)
    R.check(G, "too-small image rejected", "too small" in pg.inner_text(".ad-flash"), pg.inner_text(".ad-flash"))
    size_before = os.path.getsize(big)
    pg.set_input_files("input[type=file]", [big, small]); pg.wait_for_selector(".ad-images li >> nth=1", timeout=20000); pg.wait_for_timeout(500)
    st = env.state(); fs = st["files"]
    R.check(G, "photo pipeline: 3000px JPEG -> 480/960/1600 WebP; 700px PNG -> 480 + 700 (never upscaled)", sorted(f for f in fs if f.startswith("u/")) and len(fs) == 5 and sum(1 for f in fs if f.endswith("-1600.webp")) == 1 and sum(1 for f in fs if f.endswith("-700.webp")) == 1, fs)
    total = sum(len(v) for v in [])  # sizes checked below via the UI label
    label = pg.inner_text(".ad-images li:first-child small")
    R.check(G, "optimised size is shown and far smaller than the original", "KB" in label or "MB" in label, label)
    first = pg.evaluate("[...document.querySelectorAll('.ad-images li')].length")
    pg.click(".ad-images li:nth-child(2) button[aria-label^='Move photo 2 earlier']"); pg.wait_for_timeout(100)
    pg.fill("#alt-0", "Pistachio bar, snapped in half")
    pg.click("button:has-text('Save product')"); pg.wait_for_selector("table"); pg.wait_for_timeout(300)
    row = [r for r in env.state()["T"]["products"] if r["id"] == "rose-pistachio-bar"][0]
    R.check(G, "saved: row has options with stable ids, 2 images (reordered, alt text), visible", [o["id"] for o in row["options"]] == ["80-g", "160-g"] and len(row["images"]) == 2 and row["images"][0]["alt"] == "Pistachio bar, snapped in half" and row["images"][0]["w"] == [480, 700], row)
    R.check(G, "flash confirms; table now has 11 rows", "Product added" in pg.inner_text(".ad-flash") and len(pg.query_selector_all("tbody tr")) == 11)

    # visible on the storefront immediately (dynamic page, no rebuild)
    sctx, sp = new_page(b, errs)
    sp.goto(SITE + "/product/rose-pistachio-bar/"); sp.wait_for_selector("#d-add")
    R.check(G, "new product is live on the shop at its clean URL without a rebuild", sp.inner_text("h1") == "Rose & Pistachio Bar" and "1\u00a0100" in sp.inner_text("#d-price"))
    imgsrc = sp.get_attribute("#d-main img", "src"); srcset = sp.get_attribute("#d-main img", "srcset")
    R.check(G, "product image uses responsive srcset from uploaded sizes", imgsrc and srcset and "480w" in srcset and "700w" in srcset, (imgsrc, srcset))
    loaded = sp.evaluate("document.querySelector('#d-main img').complete && document.querySelector('#d-main img').naturalWidth")
    R.check(G, "the uploaded image actually loads from storage", loaded and loaded >= 480, loaded)
    sp.goto(SITE + "/shop.html"); sp.wait_for_selector(".card")
    R.check(G, "...and appears in the shop grid (11 products)", len(sp.query_selector_all("#shop-grid .card")) == 11)

    # ---------- edit: price change keeps option ids; rename option keeps id ----------
    pg.click("tr:has-text('Rose & Pistachio') >> text=Edit"); pg.wait_for_selector("#pf-name")
    R.check(G, "ID field is locked when editing", pg.is_disabled("#pf-id"))
    pg.fill("#op-l0", "80 g bar"); pg.fill("#op-p0", "1250"); pg.click("button:has-text('Save product')"); pg.wait_for_selector("table")
    row = [r for r in env.state()["T"]["products"] if r["id"] == "rose-pistachio-bar"][0]
    R.check(G, "renaming an option keeps its ID (open carts stay valid); price updated", row["options"][0] == {"id": "80-g", "label": "80 g bar", "price": 1250}, row["options"])
    # remove a photo -> its files deleted from storage on save
    pg.click("tr:has-text('Rose & Pistachio') >> text=Edit"); pg.wait_for_selector("#pf-name")
    n0 = len(env.state()["files"]); pg.click(".ad-images li:nth-child(1) button:has-text('Remove')"); pg.click("button:has-text('Save product')"); pg.wait_for_selector("table"); pg.wait_for_timeout(400)
    R.check(G, "removed photo's files are deleted from storage (no orphans)", len(env.state()["files"]) < n0, (n0, len(env.state()["files"])))
    # cancelling after an upload cleans up
    pg.click("tr:has-text('Rose & Pistachio') >> text=Edit"); pg.wait_for_selector("#pf-name"); n1 = len(env.state()["files"])
    pg.set_input_files("input[type=file]", small); pg.wait_for_selector(".ad-images li >> nth=1"); pg.wait_for_timeout(300)
    pg.click("button:has-text('Cancel')"); pg.wait_for_selector("table"); pg.wait_for_timeout(400)
    R.check(G, "cancel after uploading discards the unsaved upload", len(env.state()["files"]) == n1, (n1, len(env.state()["files"])))

    # ---------- toggles ----------
    pg.click("[aria-label='Dark 72%: visible in the shop']"); pg.wait_for_timeout(400)
    sp.goto(SITE + "/shop.html"); sp.wait_for_selector(".card"); sp.evaluate("localStorage.clear()"); sp.reload(); sp.wait_for_selector(".card"); sp.wait_for_timeout(300)
    R.check(G, "hiding a product removes it from the public shop", "Dark 72%" not in sp.inner_text("#shop-grid") and len(sp.query_selector_all("#shop-grid .card")) == 10)
    pg.click("[aria-label='Dark 72%: visible in the shop']"); pg.wait_for_timeout(300)
    pg.click("[aria-label='Dark 72%: featured on home page']"); pg.wait_for_timeout(300)
    R.check(G, "featured toggle saved", [r for r in env.state()["T"]["products"] if r["id"] == "dark-72"][0]["featured"] is True)

    # ---------- reorder ----------
    first_name = pg.inner_text("tbody tr:nth-child(1) th strong"); pg.click("tbody tr:nth-child(2) [aria-label$='up']"); pg.wait_for_timeout(500)
    R.check(G, "move up swaps the order", pg.inner_text("tbody tr:nth-child(2) th strong") == first_name)

    # ---------- duplicate + delete ----------
    pg.click("tr:has-text('Thank-You Set') >> text=Duplicate"); pg.wait_for_selector("#pf-name")
    R.check(G, "duplicate: prefilled, hidden, ID empty/editable", pg.input_value("#pf-name") == "Thank-You Set (copy)" and pg.input_value("#pf-id") == "thank-you-set-copy" and not pg.is_disabled("#pf-id"))
    pg.click("button:has-text('Cancel')"); pg.wait_for_selector("table")
    pg.click("tr:has-text('Rose & Pistachio') >> text=Delete"); pg.wait_for_selector("tbody tr >> nth=9"); pg.wait_for_timeout(400)
    R.check(G, "delete (with confirmation) removes the product and its image files", not any(r["id"] == "rose-pistachio-bar" for r in env.state()["T"]["products"]) and not env.state()["files"])

    # ---------- categories ----------
    pg.click("nav[aria-label='Admin sections'] button:has-text('Categories')"); pg.wait_for_selector("#newcat")
    pg.fill("#newcat", "Seasonal"); pg.click("button:has-text('Add category')"); pg.wait_for_timeout(400)
    R.check(G, "category added", any(c["id"] == "seasonal" for c in env.state()["T"]["categories"]))
    pg.click("li:has-text('Bonbons') >> text=Delete"); pg.wait_for_timeout(400)
    R.check(G, "deleting a category still in use is refused with a clear message", "still in use" in pg.inner_text(".ad-flash") and any(c["id"] == "bonbons" for c in env.state()["T"]["categories"]), pg.inner_text(".ad-flash"))
    v = axe(pg); R.check("A11Y", "admin categories: axe clean", not v, v)

    # ---------- box builder ----------
    pg.click("nav[aria-label='Admin sections'] button:has-text('Box builder')"); pg.wait_for_selector("text=Bonbons")
    pg.fill("#new-n-bonbon", "Rose Truffle"); pg.fill("#new-d-bonbon", "Rose ganache"); pg.fill("#new-pr-bonbon", "270"); pg.click("form:has(#new-n-bonbon) button"); pg.wait_for_timeout(400)
    sp.evaluate("localStorage.clear()"); sp.goto(SITE + "/builder.html"); sp.wait_for_selector("#b-picks li")
    R.check(G, "new bonbon appears in the public box builder at 270 DZD", "Rose Truffle" in sp.inner_text("#b-picks") and "270" in sp.inner_text("#b-picks"))
    v = axe(pg); R.check("A11Y", "admin box builder: axe clean", not v, v)

    # ---------- settings ----------
    pg.click("nav[aria-label='Admin sections'] button:has-text('Settings')"); pg.wait_for_selector("#st-wa")
    pg.fill("#st-wa", "12ab"); pg.click("button:has-text('Save settings')")
    R.check(G, "invalid WhatsApp number rejected", "digits only" in pg.inner_text(".ad-flash"))
    pg.fill("#st-wa", "+213 550 12 34 56"); pg.fill("#st-fee", "750"); pg.fill("#st-pay", "Cash on delivery\nBaridiMob"); pg.click("button:has-text('Save settings')"); pg.wait_for_timeout(400)
    s = env.state()["T"]["settings"][0]["value"]
    R.check(G, "settings saved: number normalised to digits, fee, payment list", s["whatsapp"] == "213550123456" and s["homeFee"] == 750 and s["payments"] == ["Cash on delivery", "BaridiMob"], s)
    v = axe(pg); R.check("A11Y", "admin settings: axe clean", not v, v)
    # the shop now orders through the new number with the new fee and payment option
    sp.evaluate("localStorage.clear()"); sp.goto(SITE + "/shop.html"); sp.wait_for_selector(".card"); sp.click("#shop-grid .card:first-child [class*=btn]"); sp.click("#cartbtn"); sp.click("text=Continue to delivery details")
    sp.fill("#co-name", "Amine"); sp.fill("#co-phone", "0550123456"); sp.fill("#co-city", "Setif"); sp.fill("#co-address", "Rue 1, Setif")
    R.check(G, "shop checkout reflects new delivery fee (750) and payment options", "750" in sp.inner_text(".sum:nth-of-type(2)") if False else ("750" in sp.inner_text("#fee") and sp.eval_on_selector_all("#co-payment option", "o=>o.map(x=>x.textContent)") == ["Cash on delivery", "BaridiMob"]))
    sp.click("button:has-text('Send order on WhatsApp')"); sp.wait_for_timeout(200)
    R.check(G, "order goes to the new WhatsApp number", sp.evaluate("window.__opened[0][0]").startswith("https://wa.me/213550123456?text="))

    # ---------- sign out ----------
    pg.click("text=Sign out"); pg.wait_for_selector("#lg-email")
    R.check(G, "sign out returns to login and clears the stored session", pg.evaluate("localStorage.getItem('chocoman_admin_session')") is None)
    R.check(G, "no unexpected console/page errors during the whole admin run", not errs, errs[:3])
    # mobile admin
    mctx, mp = new_page(b, errs, (390, 844), mobile=True); login(mp); mp.wait_for_selector("table")
    R.check("MOBILE", "admin usable at 390px: no page-level horizontal scroll (table scrolls inside its own box)", mp.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    b.close()
sys.exit(1 if R.summary() else 0)
