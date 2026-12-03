# Tests

Everything here is for development; none of it is deployed (`dist/` excludes it).

| File | Needs | Run |
|---|---|---|
| `rls-test.sql` | a throw-away local PostgreSQL | `createdb t; psql t -f stub-supabase.sql; psql t -f ../supabase/schema.sql; psql t -f ../supabase/seed.sql; psql t -f rls-test.sql` (36 PASS lines). **Never run against your real Supabase project.** |
| `e2e_shop.py` | Python 3, `pip install playwright pillow`, `playwright install chromium`, axe-core at `/tmp/axe-core/axe.min.js` (`npm i axe-core`) | `python3 e2e_shop.py` (live-data mode) · `--static` (no database) · `DIST=1 python3 e2e_shop.py` (test the bundled build; needs `npm install` first) |
| `e2e_admin.py` | same | `python3 e2e_admin.py` |
| `static_audit.py` | Python 3 | `python3 static_audit.py dist` (SEO/security hygiene crawl) |
| `mock-supabase.mjs` | Node | used by the suites; mimics Supabase's auth, REST and storage endpoints |

The E2E suites copy the project to a temp folder, point it at the mock, build it, serve it and drive Chromium; nothing in your working copy is modified.
