# CHOCOMAN: second audit (after changes) and comparison

Same methods as `AUDIT-BEFORE.md`: real Chromium, mobile profile, CPU 4x, Slow 4G; axe-core in a real browser; static crawl; screenshots.
In addition, the changes are covered by an automated test suite that was written for this work and run on both the readable source and the
bundled `dist/` output that actually gets deployed.

## Verification summary

| Suite | What it proves | Result |
|---|---|---|
| `qa/rls-test.sql` (real PostgreSQL 16) | Who can read/write what; data-integrity rules | **36 / 36** |
| `qa/e2e_shop.py` (live-data mode) | Shop, cart, checkout, WhatsApp message, product/builder/contact pages, live updates, outage behaviour, XSS, no-JS pages, axe on every page + open drawer + checkout, mobile | **68 / 68** (source) and **68 / 68** (`dist/`) |
| `qa/e2e_shop.py --static` | Same with no database configured (snapshot only) | **58 / 58** |
| `qa/e2e_admin.py` | Login, roles, add/edit/duplicate/hide/delete/reorder products, photo upload pipeline, categories, box builder, settings, axe on admin screens | **44 / 44** (source) and **44 / 44** (`dist/`) |

Bugs these suites found **in my own new code** (all fixed before delivery; listed because they are the honest record of what testing was for):

1. The saved catalogue copy was stored normalised and normalised again on read, which silently emptied the box builder for returning visitors.
2. The cart drawer could miss the first catalogue update (subscribed after it arrived) and stay on "Loading your cart".
3. Editing a photo's description then saving **deleted that photo's files** from storage (identity-vs-copy comparison).
4. `<aside role="dialog">` and a missing skip-link target in the admin (axe).
5. Price-change notices never fired because the unit price was not recorded when an item was added.
6. A stale snapshot could have deleted a customer's cart line for a product added after the snapshot (guarded: only live data may delete).

## Comparison

### Functionality / business

| | Before | After |
|---|---|---|
| Change a price or add a product | Edit code and redeploy | Admin page, live in seconds |
| Renaming an option breaks open carts | Yes (silently) | No (stable IDs); deleted items removed **with a notice** |
| Price shown in cart after an admin price change | Stale until the customer re-adds | Re-priced automatically, with a notice |
| Order reference | None | `CM-MMDD-XXXX` |
| WhatsApp did not open | Order lost once the drawer is closed | Recoverable for 24 h |
| Customers abroad | Cannot check out | Can (`+` numbers) |
| Footer copyright | Broken over 3 lines | Fixed |
| Works if the database is down | n/a | Yes (saved copy, then snapshot); stale data never deletes cart lines |

### SEO (static crawl; the "before" folder vs the built `dist/`)

| Check | Before | After |
|---|---|---|
| Pages with a real `<header>`/`<nav>` in static HTML | 0 / 6 | **16 / 16** |
| Product pages with their own title, canonical, Open Graph image | 0 (generic "Product") | **10 / 10** |
| Pages with JSON-LD in the static HTML | 1 | **11** (home + every product, Product + Breadcrumb) |
| Product links crawlable without JS | Sitemap only | Shop grid, home, related products |
| Pages with a canonical | 5 / 6 | 15 / 16 (the generic fallback page is intentionally excluded) |
| Placeholder domain edits needed | many, by hand | 1 setting + `npm run build` |
| Broken internal links, sitemap 404s, invalid JSON-LD, images without alt, duplicate ids | 0 | 0 |
| WhatsApp/Facebook link preview of a product | Generic | Name, description, photo |

### Security

| Check | Before | After |
|---|---|---|
| Content-Security-Policy | none (impossible as written) | strict, on all 16 pages + `_headers` |
| Inline `on*=` handlers / inline `style=` | 6 / 3 | **0 / 0** |
| `innerHTML` / `eval` / `document.write` in own JS | 22 occurrences (string templates) | **0** |
| Third-party origins | 2 (Google Fonts) | **0** |
| Security headers | none | `_headers`: nosniff, referrer policy, permissions policy, HSTS, frame-ancestors |
| Product text from a database is XSS-safe | n/a | Tested: `<img onerror>` in a product name renders as text, never runs |
| Who can change prices | anyone with repo access | Only signed-in admins; enforced by the database (tested as anon, signed-in stranger, editor, owner) |
| Customer personal data stored by you | none | none (unchanged) |

### Accessibility (real browser, axe WCAG 2.2 A/AA + best practice)

| | Before | After |
|---|---|---|
| Violations, 6 storefront pages | 0 | 0 |
| Cart drawer open / checkout form | `aside role=dialog` defect (axe) | 0 / 0 |
| Admin: login, products, categories, builder, settings | n/a | 0 on each |
| Touch targets of text buttons | <40 px | ≥ 44 px (verified at 390 px) |
| Closed mobile menu reachable by Tab | no | no (kept) |

### Performance (lab, same script, same throttling, all pages)

| Page | Requests | Transfer KB | FCP ms | LCP ms | CLS | TBT ms |
|---|---|---|---|---|---|---|
| Home | 8 → 13 | 79.6 → 130.3 | 828 → 864 | 828 → 1280 | 0 → 0 | 119 → 186 |
| Shop | 8 → 13 | 70.1 → 125.3 | 852 → 744 | 852 → 744 | 0 → 0 | 0 → 59 |
| Product (generic page) | 8 → 12 | 69.3 → 122.9 | 820 → 872 | 1004 → 1416 | 0 → 0 | 0 → 29 |
| Box builder | 9 → 12 | 75.5 → 130.2 | 872 → 908 | 872 → 908 | 0 → 0 | 6 → 16 |
| Story | 8 → 13 | 73.8 → 125.8 | 836 → 824 | 836 → 824 | 0 → 0 | 4 → 100 |
| Contact | 8 → 10 | 71.6 → 118.3 | 836 → 864 | 836 → 864 | 0 → 0 | 0 → 28 |

**Read this table honestly.** Performance is roughly **unchanged, not improved**, and a few numbers are slightly worse:

* JavaScript: 15.3 KB gzip before, 15–18 KB after (Preact adds ~6 KB; minification and bundling offset the rest). Time until the cart is interactive: about 1.05 s before, about 1.2 s after.
* Transfer roughly doubled **in this lab only because the 52 KB of fonts are now first-party and therefore counted**. In the "before" runs Google Fonts was blocked (no internet in the lab), so those ~50 KB plus two extra DNS/TLS handshakes are missing from the before column. A real visitor pays them in both versions; this lab cannot show that. I did not run a Lighthouse/WebPageTest comparison on a live host, so a real-world gain from removing the third-party origins is expected but **not measured**.
* Home LCP is later because the real web font swapping in re-registers the heading as a new LCP candidate; the before run never had that swap. Preloading the heading font fixes LCP but delays first paint (tested: it trades about 150 ms of first paint for it); I chose the earlier first paint.
* Layout shift stays at 0 on every page (space is reserved for script-rendered regions).
* Where it **is** better: pages no longer depend on JavaScript to show navigation, products and product details; and the image pipeline means a 6 MB phone photo is served as a ~75 KB WebP (a 3000 px test photo became 75 / 301 / 841 KB variants at 480 / 960 / 1600 px).

### Code quality

| | Before | After |
|---|---|---|
| Files | 5 global scripts (~1,470 lines, incl. the product data) | 24 small ES modules incl. the admin (~1,800 lines) + 1 vendored 14 KB runtime |
| Rendering | string concatenation + 30 manual `esc()` | Preact components (auto-escaped); hand-written focus helper removed |
| Header/footer | duplicated by JS at runtime | one partial each, synced into pages by the build |
| Duplicated custom-box price formula | builder and cart each had one | single `customUnit()` |
| Catalogue data | embedded in code | database + validated snapshot |
| Tests | jsdom harness, 52 checks, no real browser | real Chromium + real Postgres, 206 checks (36 + 68 + 58 + 44) |

## Why Preact + htm (the library choice)

* The existing code already was "state → HTML string → innerHTML → patch focus by hand". A tiny declarative library removes the two things that were fragile (manual escaping, manual focus rescue) without changing the design.
* **Preact + htm = 6 KB gzip, no build step needed to develop** (write JS directly, reload). React/Vue/Svelte would add a compiler or 3-8x the size for a site with one cart and one grid; Alpine.js would put logic inside HTML attributes and needs a CSP-unsafe build for strict CSP.
* Because there is no `eval`, it works under a strict Content-Security-Policy.
* It is vendored (`js/vendor/ui.js`), so there is no CDN dependency and no supply-chain surprise at runtime.

## Residual risks and limits (please read)

1. **Not tested against your real Supabase project.** The sandbox cannot reach the internet. What *was* tested: the SQL (schema, seed, every policy) on a real PostgreSQL 16 with Supabase's `auth`/`storage` pieces stubbed, and the browser code against a mock that reproduces the documented Supabase endpoints. Expect to spend 20-30 minutes on first setup (`docs/SETUP.md`) and to run the checklist at its end.
2. **The admin's sign-in code is hand-written** (about 120 lines against Supabase's documented auth endpoints) rather than the official client library, to keep the dependency count at zero. It is covered by the tests, but the official `supabase-js` is the alternative if you prefer a vendor-maintained client.
3. **Browsers tested: Chromium only.** The code targets ES2020 and uses `inert` (all browsers since 2023). I did not test Safari or Firefox; do a quick pass on an iPhone before launch, especially photo upload (Safari cannot encode WebP in some versions; the admin falls back to JPEG automatically, but that path is untested).
4. **Static pages go stale until the next build.** Visitors always get fresh prices (the browser refreshes from the database), but the pre-rendered HTML for crawlers and link previews only updates when `npm run build` runs. On Netlify, set the build hook so it rebuilds automatically (`docs/SETUP.md` §5). A product created after the last build still works immediately (rewrite to the dynamic page), it just has generic social tags until the next build.
5. **Clean product URLs need a rewrite rule** (`_redirects` handles Netlify). On other hosts add the equivalent or set `cleanUrls: false` in `js/config.js`.
6. **No photos were in the zip**, so every image area shows the original's toned placeholder panel. The shop is built to show real photos as soon as they are uploaded; static page images (hero, story) in `assets/images/` should be compressed by hand to ~200 KB (I did not process files I was not given).
7. **Orders remain unauthenticated WhatsApp text**, as before: anyone can type any message. You confirm every order with the customer. Prices in the message are computed in the customer's browser. That is inherent in a no-backend WhatsApp checkout and is unchanged.
8. **Privacy:** the last order (including name, phone and address) is kept in the customer's own browser for 24 h for recovery. It never leaves their device. Mention it in a privacy note if you publish one.
9. The free Supabase tier **pauses projects after about a week with no activity** (check current terms). A live shop makes a request per visit, so it stays active; if it ever pauses, the shop keeps working from its saved copy and snapshot, and only the admin page is unavailable until you resume the project.
10. English-only. For an Algerian audience, French and Arabic (with right-to-left layout) are the most valuable next UX step. Not attempted here; the structure (settings in the database, text in components) leaves room for it.
