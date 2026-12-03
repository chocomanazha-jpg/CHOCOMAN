# Setup guide (about 30 minutes, once)

You need: a free Supabase account, a free Netlify account (or your own hosting), and Node.js 18+ on your computer
(only to run the build; the website itself needs no server).

## 1. Create the database (Supabase)

1. supabase.com > **New project**. Choose a region close to Algeria (Europe is fine). Save the database password somewhere safe.
2. Left menu **SQL Editor > New query**. Paste the whole of `supabase/schema.sql` > **Run**. It must finish without errors.
3. New query again: paste `supabase/seed.sql` > **Run**. This loads your current 10 products, 4 categories and the box-builder options.
4. **Authentication > Providers > Email**: keep Email enabled and turn **"Allow new users to sign up" OFF**. (Only people you add can ever sign in.)
5. **Authentication > Users > Add user > Create new user**: your e-mail and a strong password, tick *Auto Confirm User*.
6. Make yourself the owner. SQL Editor > new query (use your e-mail):
   ```sql
   insert into public.admins (user_id, email, role)
   select id, email, 'owner' from auth.users where email = 'you@example.com'
   on conflict (user_id) do update set role = 'owner';
   ```
7. **Project Settings > API**: copy the **Project URL** and the **anon public key**. (Both are meant to be public; the database rules protect your data. Never put the `service_role` key anywhere in this project.)

## 2. Configure the site

Open `js/config.js` and fill in:

```js
domain: "https://your-real-domain.dz",      // no trailing slash
supabaseUrl: "https://abcdxyz.supabase.co",
supabaseKey: "eyJ...your anon key...",
```

Everything else (WhatsApp number, phone, delivery fee, payment methods) you will manage in the admin page, **Settings** tab.

## 3. Build and deploy

```bash
npm install        # once: installs the optional bundler (esbuild) for the fast build
npm run build      # fetches your catalogue, regenerates pages/sitemap/headers, writes dist/
```

`dist/` is the website. Deploy **only `dist/`**:

* **Netlify (recommended):** push the project to GitHub and connect it (`netlify.toml` is already set: build command `node scripts/build.mjs --dist`, publish `dist`). Or drag the `dist` folder onto app.netlify.com/drop.
* **Your own domain / shared hosting:** upload the contents of `dist/` to the web root (the site must live at the **root** of the domain, not a sub-folder).
  Add the rewrite so new products work before the next build, or set `cleanUrls: false` in `js/config.js` and rebuild:
  * nginx: `location /product/ { try_files $uri $uri/ /product.html; }`
  * Apache (`.htaccess`): `RewriteEngine On` / `RewriteCond %{REQUEST_FILENAME} !-f` / `RewriteRule ^product/ /product.html [L]`
  * Copy the headers from the generated `dist/_headers` into your server configuration (CSP, caching). They are not optional hardening: they enable the strict security policy.

Local preview: `npm run dev` then open http://localhost:8000 (a plain double-click on `index.html` does not work any more, because browsers block ES modules from `file://`).

## 4. First-run checklist (do not skip: this part could not be tested without your project)

1. Open `https://your-domain/admin/` and sign in. You should see 10 products and four tabs.
2. Edit a price, save, open the shop in another tab: the new price appears (within 5 minutes for visitors who already have the site cached; immediately for you).
3. Add a product with a phone photo. Confirm the photo shows on the shop and the product page.
4. In a private window, open `https://YOUR-PROJECT.supabase.co/rest/v1/products` with the anon key (or just try to sign in with a wrong password): you can read products, you cannot change anything. (The database tests in `qa/rls-test.sql` prove this on a local copy; this step proves it on yours.)
5. Place a test order on your phone; confirm the WhatsApp message and number are right.
6. Add a second person (editor): Authentication > Users > Add user, then
   `insert into public.admins (user_id, email, role) select id, email, 'editor' from auth.users where email = 'editor@example.com';`
   Editors manage products, categories and the box builder. Only owners see **Settings**. To remove someone: `delete from public.admins where email = '...';` and delete their user.
7. Password reset e-mails need Authentication > URL Configuration > Site URL set to your domain.

## 5. Keep the static pages fresh (recommended)

Visitors always see fresh prices. What the build refreshes is the pre-rendered HTML that Google and WhatsApp link previews read. Automate it on Netlify:

1. Netlify > Site settings > Build & deploy > **Build hooks** > create one, copy the URL.
2. Supabase > **Database > Webhooks > Create**: tables `products`, `categories`, `settings`; events Insert/Update/Delete; type HTTP request, method POST, URL = the build hook.
3. Optionally add a debounce by only wiring `products`. Each admin save then triggers a rebuild (~30 s).

Without this, run `npm run build` and redeploy after larger catalogue changes.

## 6. Backups

Supabase free projects have no automatic downloadable backup. Every build also saves `data/catalog.json`; commit it to Git and you have a dated copy of your whole catalogue. Photos live in Supabase Storage (bucket `product-images`).

## Troubleshooting

| Symptom | Cause |
|---|---|
| Admin says "Not connected yet" | `supabaseUrl`/`supabaseKey` empty in `js/config.js` (rebuild after editing) |
| "No access" after signing in | You are not in the `admins` table (step 1.6) |
| Shop shows old demo products | Database unreachable or URL wrong; the site is using `data/catalog.json` |
| Photos upload fails with "not allowed" | The schema's storage section did not run; rerun `supabase/schema.sql` |
| `/product/xyz/` shows 404 on your host | Missing rewrite (see §3) |
