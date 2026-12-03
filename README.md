# CHOCOMAN

Handmade-chocolate shop: a fast static website, products managed from an admin page, orders sent through WhatsApp.
No server of your own to run.

```
customers ──> static website (Netlify / your domain) ──reads──> Supabase (products, photos)
you       ──> /admin/ page ─────────────────────writes (signed in)──┘
orders    ──> WhatsApp message to your number (unchanged)
```

## Read this first

| You want to... | Read |
|---|---|
| Set it up (once, ~30 min) | `docs/SETUP.md` |
| Add / change products day to day | `docs/MANAGING-PRODUCTS.md` |
| See what was wrong and what changed | `docs/AUDIT-BEFORE.md`, `docs/AUDIT-AFTER.md`, `docs/CHANGELOG.md` |

## Quick start (developer)

```bash
npm install            # optional bundler (esbuild)
npm run dev            # http://localhost:8000  (works with no database: uses data/catalog.json)
npm run build          # fetches the catalogue, regenerates pages, writes dist/  <- deploy this folder
```

## Layout

```
js/config.js           the one file to edit: domain, Supabase URL + public key
js/lib/                catalogue store, cart, order message, validation (no DOM framework)
js/ui/, js/pages/      Preact components and one entry file per page
js/vendor/ui.js        Preact + hooks + htm, bundled (14 KB, vendored: no CDN)
admin/                 the admin page (index.html, admin.js, images.js)
supabase/schema.sql    database, security rules, storage; seed.sql = your current products
scripts/build.mjs      generated blocks, SEO tags, CSP, sitemap, product pages, dist/
partials/              header + footer (edit here, then npm run build)
data/catalog.json      fallback snapshot of the catalogue (written by the build)
product/<id>/          generated static page per product (do not edit by hand)
qa/                    tests (see qa/README.md)
```

HTML between `<!-- @name:start -->` and `<!-- @name:end -->` is **generated**; edit `partials/`, `scripts/build.mjs` or the content outside the markers.

## Principles kept from the original

Same visual design and CSS, same cart and WhatsApp ordering flow, no payment or customer data stored by you, works without JavaScript for reading the catalogue.
