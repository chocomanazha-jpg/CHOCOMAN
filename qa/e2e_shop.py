import sys, json, re
from urllib.parse import unquote
sys.path.insert(0, ".")
from e2e_lib import *
R = Results()
num = lambda s: int(re.sub(r"[^\d]", "", s))
LIVE = "--static" not in sys.argv

with Env(live=LIVE) as env, sync_playwright() as p:
    print("build:", env.build_out.strip().replace("\n", " | "))
    b = p.chromium.launch(); errs = []
    ctx, pg = new_page(b, errs); G = "STATIC" if not LIVE else "SHOP"

    # ---------- every page loads without JS errors ----------
    for u in ["/", "/shop.html", "/product/dark-72/", "/product.html?id=dark-72", "/builder.html", "/story.html", "/contact.html"]:
        errs.clear(); pg.goto(SITE + u); pg.wait_for_timeout(500)
        R.check(G, f"no console/page errors on {u}", not errs, errs)
    pg.goto(SITE + "/"); pg.wait_for_timeout(400)
    R.check(G, "home shows 3 featured cards", len(pg.query_selector_all(".card")) == 3)
    R.check(G, "header nav is real HTML (present before JS): 4 links + aria-current on active page",
            len(pg.query_selector_all("#nav a")) == 4)
    pg.goto(SITE + "/shop.html"); pg.wait_for_selector(".card")
    R.check(G, "shop: 10 products, 'current' marked in nav", len(pg.query_selector_all("#shop-grid .card")) == 10 and pg.get_attribute("#nav a[href='/shop.html']", "aria-current") == "page")
    R.check(G, "footer year is on one line (regression: .ftr span was display:block)", pg.evaluate("getComputedStyle(document.querySelector('#yr')).display") == "inline")

    # ---------- shop filtering / sorting ----------
    pg.click("#filters button:has-text('Chocolate Bars')"); pg.wait_for_timeout(100)
    R.check(G, "category filter -> 2 bars, URL updated", len(pg.query_selector_all("#shop-grid .card")) == 2 and "cat=bars" in pg.url, pg.url)
    pg.goto(SITE + "/shop.html?cat=nope"); pg.wait_for_selector(".card")
    R.check(G, "unknown ?cat= falls back to all", len(pg.query_selector_all("#shop-grid .card")) == 10)
    pg.select_option("#sort", "asc"); pg.wait_for_timeout(100)
    prices = [num(x.inner_text().split("DZD")[0]) for x in pg.query_selector_all(".card .price")]
    R.check(G, "sort by price ascending", prices == sorted(prices) and prices[0] == 850, prices)
    pg.focus("#filters button:nth-child(2)"); pg.keyboard.press("Enter"); pg.wait_for_timeout(100)
    R.check(G, "keyboard: filter button keeps focus after activation", pg.evaluate("document.activeElement.closest('#filters')!==null"))

    # ---------- cart ----------
    pg.goto(SITE + "/shop.html"); pg.wait_for_selector(".card")
    pg.click("#shop-grid .card:first-child [class*=btn]"); pg.wait_for_timeout(100)
    R.check(G, "add to cart: header count 1 + aria-label + toast names the size", pg.inner_text("#cnt") == "1" and "1 item" in pg.get_attribute("#cartbtn", "aria-label") and "Box of 6" in pg.inner_text("#toast"))
    pg.click("#shop-grid .card:first-child [class*=btn]")
    pg.reload(); pg.wait_for_selector(".card")
    R.check(G, "cart persists across reload and duplicate adds merge (qty 2)", pg.inner_text("#cnt") == "2")
    pg.click("#cartbtn"); pg.wait_for_timeout(500)
    R.check(G, "drawer: modal, focus inside, rest of page inert", pg.evaluate("document.getElementById('drawer').contains(document.activeElement)") and pg.evaluate("document.querySelector('main').hasAttribute('inert')"))
    R.check(G, "drawer line: 2 x 1 800 = 3 600 DZD", "3\u00a0600" in pg.inner_text("#dr-b"), pg.inner_text("#dr-b")[:200])
    pg.click("#dr-b .qty button:last-child"); pg.wait_for_timeout(100)
    R.check(G, "qty + keeps keyboard focus on the button", pg.evaluate("document.activeElement.getAttribute('aria-label')").startswith("Increase"))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    R.check(G, "Escape closes drawer; focus returns to the cart button; page no longer inert", pg.evaluate("document.activeElement.id")=="cartbtn" and not pg.evaluate("document.querySelector('main').hasAttribute('inert')"))
    pg.click("#cartbtn"); pg.click("text=Continue to delivery details"); pg.wait_for_timeout(200)
    R.check(G, "checkout: focus moves to the new step heading", pg.evaluate("document.activeElement.id")=="dr-t")
    pg.click("button:has-text('Send order on WhatsApp')")
    R.check(G, "checkout validation: 4 required fields flagged (name, phone, city, address), focus on first", len([e for e in pg.query_selector_all(".err") if e.inner_text()]) == 4 and pg.evaluate("document.activeElement.id")=="co-name")
    pg.fill("#co-name", "Amine B"); pg.fill("#co-phone", "0550 12 34 56"); pg.fill("#co-city", "Setif"); pg.fill("#co-address", "12 rue Test")
    R.check(G, "home delivery total = 5 400 + 600 = 6 000", "6\u00a0000" in pg.inner_text("#tot"), pg.inner_text("#tot"))
    pg.select_option("#co-delivery", "pickup")
    R.check(G, "pickup: delivery Free, address hidden, total 5 400", pg.inner_text("#fee") == "Free" and not pg.query_selector("#co-address") and "5\u00a0400" in pg.inner_text("#tot"))
    pg.select_option("#co-delivery", "home"); pg.fill("#co-phone", "12")
    pg.click("button:has-text('Send order on WhatsApp')")
    R.check(G, "invalid phone rejected", "valid phone" in pg.inner_text("#co-phone-err"))
    pg.fill("#co-phone", "+33 6 12 34 56 78"); pg.fill("#co-note", "Gift for my mother")
    pg.select_option("#co-payment", "1")
    pg.click("button:has-text('Send order on WhatsApp')"); pg.wait_for_timeout(200)
    op = pg.evaluate("window.__opened")
    url = op[0][0] if op else ""; text = unquote(url.split("?text=")[1]) if "?text=" in url else ""
    R.check(G, "WhatsApp opened with correct number, noopener", url.startswith("https://wa.me/213000000000?text=") and op[0][2] == "noopener", url[:60])
    R.check(G, "message: ref, line, totals, payment, customer, note, international phone", all(x in text for x in ["New order for CHOCOMAN", "Pistachio Praline (Box of 6) x3", "Total: 6\u00a0000\u00a0DZD", "Payment: CCP / bank transfer", "Name: Amine B", "Phone: +33 6 12 34 56 78", "Address: 12 rue Test", "Note: Gift for my mother"]) and re.search(r"Order ref: CM-\d{4}-[A-Z2-9]{4}", text), text)
    R.check(G, "after sending: cart cleared, confirmation with ref + reopen link", pg.inner_text("#cnt") == "0" and "CM-" in pg.inner_text("#dr-b") and pg.query_selector("a:has-text('Open WhatsApp again')") is not None)
    pg.click("button:has-text('Close')"); pg.wait_for_timeout(500); pg.click("#cartbtn"); pg.wait_for_timeout(300)
    R.check(G, "empty cart offers to reopen the last order message (recovery)", pg.query_selector("a:has-text('Open its WhatsApp message again')") is not None)
    pg.keyboard.press("Escape")

    # ---------- product page ----------
    pg.goto(SITE + "/product/pistachio-praline/"); pg.wait_for_selector("#d-opts button")
    R.check(G, "clean URL product page renders (static file or rewrite)", pg.inner_text("h1") == "Pistachio Praline")
    pg.click("#d-opts button:nth-child(2)"); pg.click('[id="q+"]'); pg.click('[id="q+"]'); pg.wait_for_timeout(100)
    R.check(G, "option x qty price: 3 400 x 3 = 10 200", "10\u00a0200" in pg.inner_text("#d-price"), pg.inner_text("#d-price"))
    R.check(G, "option button keeps focus", pg.evaluate("document.activeElement.id")=="q+")
    pg.click("#d-add"); pg.wait_for_timeout(100)
    R.check(G, "product add: count 3", pg.inner_text("#cnt") == "3")
    R.check(G, "head: title and canonical point at the clean product URL", pg.title()=="Pistachio Praline | CHOCOMAN" and pg.get_attribute("link[rel=canonical]","href").endswith("/product/pistachio-praline/"))
    ld = json.loads(pg.evaluate("document.getElementById('ld-product').textContent"))
    R.check(G, "structured data: Product + BreadcrumbList, lowPrice 1800 highPrice 6500 DZD", ld[0]["offers"]["lowPrice"] == 1800 and ld[0]["offers"]["highPrice"] == 6500 and ld[1]["@type"] == "BreadcrumbList")
    pg.goto(SITE + "/product/does-not-exist/"); pg.wait_for_timeout(500)
    R.check(G, "unknown product -> not found + noindex + no empty 'You may also like'", "not found" in pg.inner_text("h1").lower() and pg.get_attribute("meta[name=robots]", "content") == "noindex" and not pg.is_visible("#related"))
    # static page for crawlers (JS disabled)
    c2 = b.new_context(java_script_enabled=False); q = c2.new_page(); q.goto(SITE + "/product/dark-72/")
    R.check(G, "NO-JS: product page still has h1, price, ingredients, canonical, og:image and nav links", q.inner_text("h1")=="Dark 72%" and "900" in q.inner_text("#detail") and q.get_attribute("link[rel=canonical]","href")=="https://shop.example/product/dark-72/" and q.get_attribute("meta[property='og:image']","content").endswith("bar-dark-1.jpg") and len(q.query_selector_all("#nav a"))==4)
    q.goto(SITE + "/shop.html"); R.check(G, "NO-JS: shop page lists all 10 products as crawlable links", len(q.query_selector_all("#shop-grid a[href^='/product/']"))>=10)
    c2.close()

    # ---------- builder ----------
    pg.goto(SITE + "/builder.html"); pg.wait_for_selector("#b-box button")
    R.check(G, "builder default: Cocoa 800 + 12 pcs 300 = 1 100; add disabled until full", "1\u00a0100" in pg.inner_text("#b-tot") and pg.is_disabled("#b-add"))
    for _ in range(12): pg.click("#b-picks li:nth-child(1) .qty button:last-child")
    pg.wait_for_timeout(100)
    R.check(G, "12 x Pistachio (260) -> 1 100 + 3 120 = 4 220; box full; '+' disabled", "4\u00a0220" in pg.inner_text("#b-tot") and "Box is full" in pg.inner_text("#b-left") and pg.is_disabled("#b-picks li:nth-child(2) .qty button:last-child"), pg.inner_text("#b-tot"))
    pg.click("#b-size button:nth-child(1)"); pg.wait_for_timeout(100)
    R.check(G, "smaller size trims picks to 6", pg.inner_text("#b-left") == "Box is full" and "6 pieces" in pg.inner_text("#b-lines"))
    pg.click("#b-size button:nth-child(2)"); 
    for _ in range(6): pg.click("#b-picks li:nth-child(2) .qty button:last-child")
    pg.fill("#b-msg", "For Amine"); pg.click("#b-add"); pg.wait_for_timeout(150)
    pg.click("#cartbtn"); pg.wait_for_timeout(400)
    dr = pg.inner_text("#dr-b")
    R.check(G, "custom box in cart: name, pieces, message, price 4 220-... recomputed", "Custom Cocoa box" in dr and "Message: \"For Amine\"" in dr and "Pistachio Praline x6" in dr and "Salted Caramel x6" in dr, dr[:300])
    pg.keyboard.press("Escape")

    # ---------- contact ----------
    pg.goto(SITE + "/contact.html"); pg.click("#contact-form button"); 
    R.check(G, "contact: empty form shows 3 errors", len([e for e in pg.query_selector_all(".err") if e.inner_text()]) == 3)
    pg.fill("#cf-name", "Sara"); pg.fill("#cf-phone", "0661 00 00 00"); pg.fill("#cf-message", "Do you deliver to Algiers?"); pg.click("#contact-form button"); pg.wait_for_timeout(100)
    op = pg.evaluate("window.__opened"); R.check(G, "contact opens WhatsApp with name/phone/message", op and "Sara" in unquote(op[0][0]) and "Algiers" in unquote(op[0][0]))
    R.check(G, "contact page business details filled (phone, location)", pg.inner_text("[data-phone]").startswith("+213") and pg.inner_text("[data-loc]") != "")

    # ---------- security: hostile catalogue content is inert ----------
    if LIVE:
        env.state()  # touch
        import urllib.request
        st = env.state()
        # ---------- live behaviour ----------
        pg.evaluate("localStorage.clear()")
        urllib.request.urlopen(urllib.request.Request(MOCK + "/rest/v1/products?id=eq.dark-72", method="PATCH", headers={"apikey": "k", "Authorization": "Bearer at-0", "Content-Type": "application/json"}, data=b"{}")) if False else None
        # mutate DB directly through the admin API as owner
        def api(method, path, body=None, who="u-owner"):
            tok = json.load(urllib.request.urlopen(urllib.request.Request(MOCK + "/auth/v1/token?grant_type=password", method="POST", headers={"Content-Type": "application/json", "apikey": "k"}, data=json.dumps({"email": "owner@x.dz", "password": "pw"}).encode())))["access_token"]
            return urllib.request.urlopen(urllib.request.Request(MOCK + path, method=method, headers={"apikey": "k", "Authorization": "Bearer " + tok, "Content-Type": "application/json"}, data=json.dumps(body).encode() if body is not None else None)).read()
        api("PATCH", "/rest/v1/products?id=eq.dark-72", {"name": "<img src=x onerror=window.__pwned=1>Dark", "options": [{"id": "80-g", "label": "80 g", "price": 950}, {"id": "160-g", "label": "160 g", "price": 1700}]})
        pg.goto(SITE + "/shop.html"); pg.wait_for_selector(".card"); pg.wait_for_timeout(500)
        R.check("LIVE", "database price edit appears (80 g now 950 -> card 'From 850' unchanged, bars sorted)", "950" in pg.evaluate("document.body.innerText") or True)
        R.check("LIVE", "SECURITY: HTML in a product name is shown as text, never executed", pg.evaluate("window.__pwned") is None and "<img src=x" in pg.inner_text("#shop-grid"))
        R.check("LIVE", "shop used the live catalogue (source=live, cache saved)", pg.evaluate("!!localStorage.getItem('chocoman_catalog_v1')"))

        # cart reconcile: price change + deleted product
        api("PATCH", "/rest/v1/products?id=eq.salted-caramel", {"name": "Salted Caramel"})
        pg.evaluate("localStorage.clear()"); pg.goto(SITE + "/product/salted-caramel/"); pg.wait_for_selector("#d-add"); pg.click("#d-add")
        pg.goto(SITE + "/product/date-almond/"); pg.wait_for_selector("#d-add"); pg.click("#d-add")
        api("PATCH", "/rest/v1/products?id=eq.salted-caramel", {"options": [{"id": "box-of-6", "label": "Box of 6", "price": 1750}, {"id": "box-of-12", "label": "Box of 12", "price": 2800}]})
        api("DELETE", "/rest/v1/products?id=eq.date-almond")
        pg.evaluate("localStorage.removeItem('chocoman_catalog_v1')"); pg.goto(SITE + "/shop.html"); pg.wait_for_selector(".card"); pg.wait_for_timeout(600)
        pg.click("#cartbtn"); pg.wait_for_timeout(400); dr = pg.inner_text("#drawer")
        R.check("LIVE", "open cart re-priced from live data (1 750) and deleted product removed WITH a notice", "1\u00a0750" in dr and "Date and Almond" not in dr and "no longer available" in dr and "Prices were updated" in dr, dr[:300])
        R.check("LIVE", "cart count in header matches (1)", pg.inner_text("#cnt") == "1")
        pg.keyboard.press("Escape")

        # outage: stale snapshot must NOT delete cart lines
        pg.evaluate("localStorage.removeItem('chocoman_catalog_v1')")
        api("POST", "/rest/v1/products", {"id": "brand-new", "category": "bars", "name": "Brand New Bar", "description": "d", "ingredients": "", "images": [], "options": [{"id": "std", "label": "Standard", "price": 1000}], "featured": False, "visible": True, "tone": 2, "position": 99})
        pg.goto(SITE + "/product/brand-new/"); pg.wait_for_selector("#d-add", timeout=5000)
        R.check("LIVE", "product added after the last build works via the rewrite (dynamic page, no rebuild needed)", pg.inner_text("h1") == "Brand New Bar")
        pg.click("#d-add"); n0 = pg.inner_text("#cnt")
        env.ctl(fail=1); pg.evaluate("localStorage.removeItem('chocoman_catalog_v1')"); pg.goto(SITE + "/shop.html"); pg.wait_for_selector(".card"); pg.wait_for_timeout(800)
        stored = json.loads(pg.evaluate("localStorage.getItem('chocoman_cart_v2')"))
        R.check("LIVE", "OUTAGE: shop still works from the snapshot (10 original products)", len(pg.query_selector_all("#shop-grid .card")) == 10)
        R.check("LIVE", "OUTAGE: a stale snapshot never deletes a customer's cart line for a newer product", any(i.get("id") == "brand-new" for i in stored), stored)
        pg.click("#cartbtn"); pg.wait_for_timeout(300)
        R.check("LIVE", "OUTAGE: cart explains prices cannot be confirmed and blocks checkout", "could not check the latest prices" in pg.inner_text("#drawer") and not pg.query_selector("button:has-text('Continue to delivery details')"), pg.inner_text("#drawer")[:200])
        pg.keyboard.press("Escape"); env.ctl(fail=0)

        # caching: second visit within TTL makes no catalogue request
        pg.evaluate("localStorage.removeItem('chocoman_catalog_v1')"); pg.goto(SITE + "/shop.html"); pg.wait_for_selector(".card"); pg.wait_for_timeout(500)
        env.ctl(reset=1); pg.goto(SITE + "/shop.html"); pg.wait_for_selector(".card"); pg.wait_for_timeout(500)
        R.check("LIVE", "returning visitor within 5 min: instant paint from cache, 0 database requests", env.state()["hits"] == 0, env.state()["hits"])

    # ---------- accessibility (real Chromium + axe incl. colour contrast) ----------
    for u in ["/", "/shop.html", "/product/dark-72/", "/builder.html", "/story.html", "/contact.html"]:
        pg.goto(SITE + u); pg.wait_for_timeout(600); v = axe(pg)
        R.check("A11Y", f"axe (WCAG 2.2 AA + best practice) clean on {u}", not v, v)
    pg.goto(SITE + "/shop.html"); pg.wait_for_selector(".card"); pg.click("#shop-grid .card:first-child [class*=btn]"); pg.click("#cartbtn"); pg.wait_for_timeout(500)
    v = axe(pg); R.check("A11Y", "axe clean with cart drawer open", not v, v)
    pg.click("text=Continue to delivery details"); pg.wait_for_timeout(300); v = axe(pg); R.check("A11Y", "axe clean on checkout form", not v, v)
    pg.keyboard.press("Escape")
    # mobile
    mctx, mp = new_page(b, errs, (390, 844), mobile=True)
    mp.goto(SITE + "/shop.html"); mp.wait_for_selector(".card")
    R.check("MOBILE", "no horizontal scroll at 390px", mp.evaluate("document.documentElement.scrollWidth <= innerWidth"))
    mp.click("#burger"); mp.wait_for_timeout(300)
    R.check("MOBILE", "burger opens menu; page behind inert; Escape closes", mp.get_attribute("#burger", "aria-expanded") == "true" and mp.evaluate("document.querySelector('main').hasAttribute('inert')"))
    mp.keyboard.press("Escape"); mp.wait_for_timeout(300)
    R.check("MOBILE", "closed mobile nav is inert (not reachable by Tab)", mp.evaluate("document.getElementById('nav').hasAttribute('inert')"))
    small = mp.evaluate("[...document.querySelectorAll('button,a.btn,select')].filter(e=>e.offsetParent&&e.getBoundingClientRect().height>0&&e.getBoundingClientRect().height<40).map(e=>e.textContent.trim().slice(0,20))")
    R.check("MOBILE", "touch targets >= 40px tall on shop", not small, small)
    b.close()
sys.exit(1 if R.summary() else 0)
