# CHOCOMAN: initial audit (before changes)

Scope: the delivered folder `chocoman-audited` (6 HTML pages, 2 CSS files, 7 JS files, ~140 KB, no `assets/images`).
Method: full read of every file; real-browser lab runs in Chromium (mobile viewport, CPU 4x slower, "Slow 4G" 1.6 Mbps / 150 ms);
axe-core 4 (WCAG 2.2 A/AA + best practice, **including colour contrast**) in that real browser; a crawl of the static HTML;
visual screenshots at 1280 px and 390 px.

> **Context.** The folder name and the `qa/` test harness show an earlier audit pass had already been applied. It shows:
> the code is better than a typical raw site (re-pricing on load, inert backdrop for the cart drawer, focus management, escaped output,
> noindex handling, 52 passing checks in its own harness). So the findings below are mostly **architectural** and **business-process**
> problems, plus a few real defects that remained. Nothing here is padded; where something was already good, it says so.

Severity: **Critical** = loses money/data or blocks the business · **High** = serious for the business or search visibility · **Medium** = real but bounded · **Low** = polish.

## Measured baseline

| Metric (lab, throttled, mobile) | Result |
|---|---|
| Requests per page | 8–9 (3–4 are 404s for the missing product photos) |
| Transfer per page | 69–80 KB |
| JavaScript | 5 classic scripts, 47.8 KB raw / **15.3 KB gzip**, on every page |
| First/Largest Contentful Paint | 820–870 ms / 828–1004 ms |
| Cumulative Layout Shift | 0.000 |
| Total Blocking Time | 0–119 ms |
| axe violations (real browser, incl. contrast) | **0** on all 6 pages |
| Time until the cart script is live | ~1.05 s |
| Third-party origins | `fonts.googleapis.com`, `fonts.gstatic.com` (blocked in the sandbox, so *not* in these numbers) |

So raw speed was **not** the problem. The problems are below.

## 1. Product management and architecture

| # | Sev | Finding | Fix |
|---|---|---|---|
| A-1 | **High** | All products, prices, box-builder options and business details are hard-coded in `js/products.js`. Changing a price means editing code and redeploying. Clients cannot manage anything. | Supabase database + admin page (see `docs/SETUP.md`). |
| A-2 | **High** | Cart lines are identified by the option **label** (e.g. "Box of 12"). `sanitize()` silently deletes any saved line whose label no longer exists. Harmless with fixed data, but once products are editable, renaming an option would silently empty customers' carts. | Options get stable IDs; renaming never breaks carts. Lines for deleted items are removed **with a visible notice**. |
| A-3 | Medium | Custom-box lines save their computed price in `localStorage` and trust it on reload (range-checked only). Stale after a price change; editable by the customer. Impact is limited (the order goes to WhatsApp where you confirm), but it is a trust-the-client pattern. | Only IDs and quantities are stored; every price is recomputed from the catalogue on each render. |
| A-4 | Medium | The cart is emptied the instant "Send order" is pressed. If WhatsApp did not open (common inside the Instagram/Facebook in-app browsers, a major traffic source) and the drawer is closed, the customer's order and message are gone. | The last order message is kept for 24 h and offered again from the empty cart; the confirmation always shows an "Open WhatsApp again" link. |
| A-5 | Medium | Orders have no reference number, so you cannot tell two similar orders apart or refer to one on the phone. | `Order ref: CM-1129-7KQ3` in every message. |

## 2. Functionality and logic

| # | Sev | Finding | Fix |
|---|---|---|---|
| F-1 | Medium | Phone validation accepts only Algerian mobiles. Customers abroad ordering a gift for family (a core use case for a gift chocolatier) cannot complete checkout. | Also accepts international `+` numbers. |
| F-2 | Low | **Visible bug:** the footer copyright breaks onto three lines (`©` / `2026` / `CHOCOMAN…`). Cause: `.ftr span { display:block }` also hits the year `<span>`. Confirmed in screenshots. | Scoped CSS fix. |
| F-3 | Low | "Add to cart" on a card adds the cheapest option silently; the toast did not say which size. | Toast names the size: "Pistachio Praline (Box of 6) added". |
| F-4 | Info | Delivery is one flat fee for all of Algeria. Not changed (business decision), but the fee is now editable in the admin; a per-wilaya table would be the next step. | Fee editable; documented. |

## 3. SEO

| # | Sev | Finding | Fix |
|---|---|---|---|
| S-1 | **High** | Product pages are rendered in the browser. The static `product.html` has the generic title "Product \| CHOCOMAN", no canonical and generic social tags. Crawlers that do not run JavaScript, **and WhatsApp/Facebook link previews (which never run JS)**, see no product. For a business that sells over WhatsApp this matters directly: a shared product link shows no name or photo. | A static page per product is generated at build time with its own title, description, canonical, Open Graph image and Product + Breadcrumb structured data. |
| S-2 | **High** | The header, navigation and footer exist only after JavaScript runs: **0** `<header>`/`<nav>` elements in the static HTML of every page. | Real header/footer markup in each page, kept in sync from one partial. |
| S-3 | Medium | The shop grid is JS-rendered; without JS, product links are discoverable only through the sitemap. | Product cards are pre-rendered into the HTML as real links. |
| S-4 | Medium | Canonical/OG/sitemap use the placeholder `YOUR-DOMAIN.dz` and must be replaced by hand in many places. | One `domain` setting in `js/config.js`; the build rewrites everything. |
| S-5 | Low | Structured data only on the home page; product structured data was injected at runtime. | Static for every product (11 pages carry JSON-LD, up from 1). |

Already good: unique titles and descriptions, 5 of 6 pages with canonical, sitemap and robots present, sensible heading structure, `noscript` fallback, no broken internal links.

## 4. Accessibility

axe found **0** violations on all pages in the closed state. Defects found by exercising the UI:

| # | Sev | Finding | Fix |
|---|---|---|---|
| X-1 | Medium | The cart drawer is `<aside role="dialog">`. `dialog` is not an allowed role for `aside` (axe `aria-allowed-role`); it only shows when the drawer is open. | `<div role="dialog">`. |
| X-2 | Medium | Text buttons ("Close", "Remove", "Back to cart") are shorter than 40 px: too small for touch (WCAG 2.2 target size). The original uses the same `.link` style rule; the shortfall was measured on the refactored build before the fix. | Minimum 44 px height. |
| X-3 | Low | When a step changes (cart → delivery details), the clicked button disappears and focus must be rescued by a hand-written helper (`keepFocus`, ~30 lines). It works, but it is the kind of code that breaks silently when the markup changes. | Rendering library diffs the DOM, so focus survives naturally; the step heading receives focus on step change. |

Already good: skip link, labelled form fields with `aria-describedby` errors, `aria-live` on counters, inert page behind the drawer, Escape handling, reduced-motion support, contrast passes.

## 5. Security

| # | Sev | Finding | Fix |
|---|---|---|---|
| Z-1 | **High (becomes critical with a database)** | Output is built by string concatenation and protected by a hand-written `esc()` at **30 call sites**. Safe today because the data is hard-coded. The moment product text comes from a database that several people can edit, forgetting one `esc()` is a stored-XSS hole. | A rendering library that escapes everything by default; no `innerHTML` anywhere in the code; data is also validated on load (URLs limited to `https`/relative, numbers range-checked). |
| Z-2 | Medium | No Content-Security-Policy, and none is possible as written: inline `onload` handler (fonts), inline script, 3 inline `style` attributes. Third-party fonts are a tracking surface. | Strict CSP (no inline handlers or styles; one hashed inline line), fonts self-hosted, no third-party requests at all. |
| Z-3 | Medium | No security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS, frame protection). Host-dependent. | Generated `_headers` file (Netlify) and equivalent snippet for other hosts. |
| Z-4 | Info | No backend means no server-side attack surface, no stored customer data and no payment data. This is a genuine strength of the original and is **preserved**: orders still never touch a server of yours. | Unchanged. |

## 6. Performance and code quality

| # | Sev | Finding | Fix |
|---|---|---|---|
| P-1 | Medium (High at scale) | **Images:** no `srcset`/`sizes`, no WebP, no size limits. The delivered zip had no photos, but once the owner uploads phone photos (3–8 MB) every visitor downloads them. | The admin resizes uploads in the browser to 480/960/1600 px WebP and the shop serves them with `srcset`. |
| P-2 | Medium | Google Fonts: two extra origins (DNS + TLS) before text can render in the real font. | Self-hosted WOFF2 (52 KB, Latin), `font-display: swap`, cached for a year. |
| P-3 | Low | Five classic scripts share globals and depend on load order; no modules. | ES modules with explicit imports. |
| P-4 | Low | Header and footer markup lives in JavaScript, so it is invisible to the HTML and repeated per page by code. | Partials, injected into the pages by the build. |
| P-5 | Low | No caching or compression configuration shipped. | Generated cache rules (`_headers`). |
| Q-1 | Info | Good: consistent naming, comments, small modules, a test harness. The weaknesses are Z-1 and the load-order coupling. | |

## Summary

| Area | Verdict before |
|---|---|
| Product management | **Not possible without a developer** |
| Performance | Fast for what it ships; image pipeline missing |
| Code quality | Good, with fragile string templating |
| Functionality | Solid; 6 real defects (A-2…A-5, F-1, F-2) |
| SEO | Weak for product pages and no-JS crawlers |
| Accessibility | Clean on axe; 2 defects found by exercising the UI |
| Security | Safe **today**, would not stay safe with editable content |
| UX | Good design; the gaps are the edge cases above |
