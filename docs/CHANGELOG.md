# Changelog

## 2.0: database, admin page, Preact storefront

### Added
* **Admin page** (`/admin/`): products, categories, box builder, settings; roles owner/editor; photo upload with automatic resize + WebP.
* **Supabase schema** (`supabase/schema.sql`): tables, Row Level Security, data-integrity checks, storage bucket, `get_catalog()` (whole catalogue in one request); `seed.sql` with the existing products.
* **Build script** (`scripts/build.mjs`): reads the catalogue, writes `data/catalog.json` (fallback snapshot), regenerates head/header/footer/SEO tags/CSP, pre-renders product cards and one static page per product, sitemap, robots, `_headers`, `_redirects`, optional bundled `dist/`.
* Order reference in WhatsApp messages; recovery of the last order for 24 h.
* International phone numbers accepted.
* Notices when a cart line was removed (no longer sold) or re-priced.
* Static header, navigation and footer in every page; self-hosted fonts; strict Content-Security-Policy; security and caching headers.
* Dev server with the same rewrite as Netlify (`npm run dev`).
* Test suites: `qa/rls-test.sql`, `qa/e2e_shop.py`, `qa/e2e_admin.py`, `qa/static_audit.py`, `qa/mock-supabase.mjs`.

### Changed
* JavaScript rewritten as ES modules on **Preact + htm** (vendored, 6 KB gzip). Same markup, same CSS classes, same design.
* Cart stores only IDs and quantities; prices always recomputed from the catalogue; options have stable IDs instead of label matching.
* Cart drawer is a `div role="dialog"` (was an invalid `aside`); text buttons are 44 px tall; focus moves to the step heading when the checkout step changes.
* Shop sorting/filtering hides categories that have no products.
* Footer copyright fixed (was split over three lines).
* `js/products.js`, `js/header.js`, `js/footer.js`, `js/main.js`, `js/customization.js`, `js/cart.js` replaced by `js/lib`, `js/ui`, `js/pages`, `js/site.js`.

### Removed
* Hard-coded product data (now in the database; the original data is in `data/catalog.json` and `supabase/seed.sql`).
* Google Fonts (self-hosted), inline scripts/styles/handlers (except one hashed line), the old jsdom test harness.

### Compatibility notes
* The site must be served over http(s); opening `index.html` from disk no longer works (ES modules).
* Existing customer carts saved by the old version are migrated for standard products; saved custom boxes are dropped once.
* Product URLs `product.html?id=...` keep working; `/product/<id>/` is the new canonical form.
