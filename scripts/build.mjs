#!/usr/bin/env node
/* CHOCOMAN build: no dependencies, Node 18+.  Usage:  node scripts/build.mjs [--offline]

   What it does (all idempotent, safe to run as often as you like):
   1. Reads the catalogue from Supabase (or data/catalog.json with --offline / when Supabase is not configured)
      and saves it as data/catalog.json, the fallback snapshot the shop uses if the database is unreachable.
   2. Rewrites the generated blocks (<!-- @name:start --> ... <!-- @name:end -->) in every page:
      <head> (SEO tags, social tags, CSP, preloads), header, footer, product cards for crawlers.
   3. Generates one static page per product: product/<id>/index.html, with title, description, social image,
      structured data and readable content, so Google and WhatsApp/Facebook link previews work without JavaScript.
   4. Writes sitemap.xml, robots.txt, _headers (security + caching) and _redirects (clean product URLs). */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { SITE, DEFAULT_SETTINGS } from "../js/config.js";
import { normalizeCatalog, minPrice } from "../js/lib/normalize.js";
import { fmt } from "../js/lib/format.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8");
const wr = (f, s) => { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), s); };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const domain = SITE.domain.replace(/\/$/, "");
const offline = process.argv.includes("--offline");

/* ---------- 1. catalogue ---------- */
let raw;
if (!offline && SITE.supabaseUrl && SITE.supabaseKey) {
    const res = await fetch(`${SITE.supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/get_catalog`, {
        headers: { apikey: SITE.supabaseKey, Authorization: "Bearer " + SITE.supabaseKey }
    });
    if (!res.ok) { console.error(`Could not read the catalogue from Supabase (HTTP ${res.status}). Fix the problem or run with --offline.`); process.exit(1); }
    raw = await res.json();
    wr("data/catalog.json", JSON.stringify(raw, null, 1) + "\n");
    console.log("catalogue: fetched from Supabase");
} else {
    raw = JSON.parse(rd("data/catalog.json"));
    console.log("catalogue: using data/catalog.json" + (offline ? " (--offline)" : " (Supabase not configured)"));
}
const cat = normalizeCatalog(raw);
const S = cat.settings;
const catName = id => (cat.categories.find(c => c.id === id) || {}).name || "";
const productPath = id => SITE.cleanUrls ? `/product/${encodeURIComponent(id)}/` : `/product.html?id=${encodeURIComponent(id)}`;
const imgSrc = i => !i ? "" : i.base ? `${i.base}-${i.w.filter(w => w <= 960).pop() || i.w[0]}.${i.ext}` : i.src;
const localImg = i => { const s = imgSrc(i); return !s ? "" : /^https:/.test(s) ? s : "/" + s.replace(/^\//, ""); };   // what the page itself loads
const absImg = i => { const s = imgSrc(i); return !s ? "" : /^https:/.test(s) ? s : domain + "/" + s.replace(/^\//, ""); };

/* ---------- Content-Security-Policy (one definition, written to <meta> and to _headers) ---------- */
const sb = SITE.supabaseUrl ? new URL(SITE.supabaseUrl).origin : "";
const jsClass = 'document.documentElement.classList.add("js")';
const jsHash = "sha256-" + crypto.createHash("sha256").update(jsClass).digest("base64");
const csp = [
    "default-src 'self'", `script-src 'self' '${jsHash}'`, "style-src 'self'", `img-src 'self' data: blob:${sb ? " " + sb : ""}`,
    "font-src 'self'", `connect-src 'self'${sb ? " " + sb : ""}`, "object-src 'none'", "base-uri 'self'", "form-action 'self'"
].join("; ");

/* ---------- module preloads: follow the import graph so the browser fetches all modules in parallel ---------- */
function graph(entry, seen = new Set()) {
    if (seen.has(entry)) return seen;
    seen.add(entry);
    const src = rd(entry.replace(/^\//, ""));
    for (const m of src.matchAll(/(?:import|export)\s[^"']*?from\s*["'](\.[^"']+)["']|import\s*["'](\.[^"']+)["']/g)) {
        graph("/" + path.posix.normalize(path.posix.join(path.posix.dirname(entry.replace(/^\//, "")), m[1] || m[2])), seen);
    }
    return seen;
}

/* ---------- 2. pages ---------- */
const PAGES = {
    "index.html": { js: "home", path: "/", title: "CHOCOMAN | Handmade Artisan Chocolate, Algeria", desc: "Handmade chocolate bonbons, bars and gift boxes from Algeria. Build your own box and order by WhatsApp.", ld: "home" },
    "shop.html": { js: "shopPage", path: "/shop.html", title: "Shop | CHOCOMAN", desc: "Shop handmade bonbons, chocolate bars, boxes and gifts. Prices in Algerian dinars." },
    "builder.html": { js: "builderPage", path: "/builder.html", title: "Create Your Box | CHOCOMAN", desc: "Design your own box of handmade chocolates: choose the box, size, bonbons and a personal message." },
    "story.html": { js: "home", path: "/story.html", title: "Our Story | CHOCOMAN", desc: "Meet the chocolatier behind CHOCOMAN and the way every piece is made by hand." },
    "contact.html": { js: "contactPage", path: "/contact.html", title: "Contact | CHOCOMAN", desc: "Contact CHOCOMAN by WhatsApp, Instagram or message for orders and custom gifts." },
    "product.html": { js: "productPage", path: "/product.html", title: "Product | CHOCOMAN", desc: "Handmade chocolate by CHOCOMAN.", product: true }
};

function head(page, o = {}) {
    const url = domain + (o.path ?? page.path), title = o.title ?? page.title, desc = o.desc ?? page.desc;
    const image = o.image || domain + "/assets/images/hero.jpg", alt = o.imageAlt || "Handmade chocolates by CHOCOMAN";
    const pre = [...graph(`/js/pages/${page.js}.js`)].map(m => `<link rel="modulepreload" href="${m}">`).join("\n");
    const noindex = o.noindex ? "noindex, nofollow" : "index, follow, max-image-preview:large";
    return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${esc(csp)}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${page.product && !o.path ? "" : `<link rel="canonical" href="${esc(url)}">`}
<meta name="robots" content="${noindex}">
<meta name="theme-color" content="#120b08">
<meta name="color-scheme" content="dark">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<meta property="og:type" content="${o.ogType || "website"}">
<meta property="og:site_name" content="${SITE.brand}">
<meta property="og:locale" content="en">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="${esc(image)}">
<meta property="og:image:alt" content="${esc(alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">
<link rel="stylesheet" href="/css/style.css">
<link rel="stylesheet" href="/css/responsive.css">
${pre}
<script>${jsClass}</script>${o.ld ? `\n<script type="application/ld+json" id="ld-product">${o.ld}</script>` : ""}${page.ld === "home" ? `
<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": [
    { "@type": "Organization", "@id": domain + "/#org", name: SITE.brand, url: domain + "/", description: "Handmade artisan chocolate from Algeria." },
    { "@type": "WebSite", "@id": domain + "/#site", url: domain + "/", name: SITE.brand, publisher: { "@id": domain + "/#org" } }] })}</script>` : ""}`;
}

const fill = (tpl, cur) => tpl
    .replace(/\{\{cur:([^}]+)\}\}/g, (_, f) => f === cur ? ' aria-current="page"' : "")
    .replace(/\{\{whatsapp\}\}/g, S.whatsapp).replace(/\{\{instagram\}\}/g, esc(S.instagram)).replace(/\{\{phone\}\}/g, esc(S.phone))
    .replace(/\{\{location\}\}/g, esc(S.location)).replace(/\{\{year\}\}/g, String(new Date().getFullYear()));

const block = (html, name, body) => {
    const re = new RegExp(`(<!-- @${name}:start -->)[\\s\\S]*?(<!-- @${name}:end -->)`, "g");
    if (!re.test(html)) return html;
    return html.replace(re, (_, a, b) => `${a}\n${body}\n${b}`);
};

/* static markup that mirrors the Preact components, so crawlers and no-JS visitors see real products */
const cardHTML = (p, h = 3) => {
    const href = esc(productPath(p.id)), img = p.images[0];
    return `<article class="card"><a href="${href}" tabindex="-1" aria-hidden="true"><div class="pic" data-t="${p.tone}" aria-hidden="true">${img ? `<img src="${esc(localImg(img))}" alt="" loading="lazy" decoding="async">` : ""}</div></a>` +
        `<h${h}><a href="${href}">${esc(p.name)}</a></h${h}><p>${esc(p.description)}</p><div class="card-foot"><span class="price">${p.options.length > 1 ? "From " : ""}${fmt(minPrice(p))}</span>` +
        `<a class="link" href="${href}">View details<span class="vh"> of ${esc(p.name)}</span></a></div></article>`;
};
const shopHTML = () => {
    const cats = cat.categories.filter(c => cat.products.some(p => p.category === c.id));
    return `<div class="bar"><div id="filters" role="group" aria-label="Filter by category"><button type="button" aria-pressed="true">All</button>${cats.map(c => `<button type="button" aria-pressed="false">${esc(c.name)}</button>`).join("")}</div>` +
        `<div><span id="shop-n" aria-live="polite">${cat.products.length} ${cat.products.length === 1 ? "product" : "products"}</span></div></div>` +
        `<section class="sec tight"><div class="grid" id="shop-grid">${cat.products.map(p => cardHTML(p, 2)).join("")}</div></section>`;
};
const detailHTML = p => `<div class="d-media"><div id="d-main"><div class="pic" data-t="${p.tone}">${p.images[0] ? `<img src="${esc(localImg(p.images[0]))}" alt="${esc(p.name)}" fetchpriority="high" decoding="async">` : ""}</div></div></div>` +
    `<div class="d-info"><nav class="crumbs" aria-label="Breadcrumb"><ol><li><a href="/shop.html">Shop</a></li><li><a href="/shop.html?cat=${esc(p.category)}">${esc(catName(p.category))}</a></li><li aria-current="page">${esc(p.name)}</li></ol></nav>` +
    `<h1>${esc(p.name)}</h1><p class="lead">${esc(p.description)}</p><h2>${p.options.length > 1 ? "Sizes and prices" : "Price"}</h2><ul>${p.options.map(o => `<li>${esc(o.label)}: ${fmt(o.price)}</li>`).join("")}</ul>` +
    `<details open><summary>Ingredients and information</summary>${p.ingredients ? `<p>${esc(p.ingredients)}</p>` : ""}<p>Handmade in small batches. Keep between 15 and 18 \u00b0C, away from sunlight.</p></details></div>`;

const productLd = p => {
    const prices = p.options.map(o => o.price), url = domain + productPath(p.id), img = absImg(p.images[0]), home = domain + "/", c = catName(p.category);
    return JSON.stringify([
        { "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, sku: p.id, ...(c ? { category: c } : {}), url,
          brand: { "@type": "Brand", name: SITE.brand }, ...(img ? { image: [img] } : {}),
          offers: { "@type": p.options.length > 1 ? "AggregateOffer" : "Offer", priceCurrency: "DZD", url,
              ...(p.options.length > 1 ? { lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length } : { price: prices[0] }) } },
        { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [["Home", home], ["Shop", home + "shop.html"], ...(c ? [[c, home + "shop.html?cat=" + p.category]] : []), [p.name, url]]
            .map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) }
    ]).replace(/</g, "\\u003c");
};

function render(file, page, o = {}) {
    let html = rd(file);
    html = block(html, "head", head(page, o));
    html = block(html, "header", fill(rd("partials/header.html"), page.path.replace(/^\//, "")));
    html = block(html, "footer", fill(rd("partials/footer.html")));
    html = block(html, "tail", `<div id="cart-root"></div>\n<div class="toast" id="toast" role="status"></div>\n<script type="module" src="/js/pages/${page.js}.js"></script>`);
    html = block(html, "shop", shopHTML());
    html = block(html, "featured", cat.products.filter(p => p.featured).map(p => cardHTML(p)).join(""));
    return html;
}

for (const [file, page] of Object.entries(PAGES)) {
    if (page.product) continue;
    wr(file, render(file, page));
}

/* ---------- admin page: same CSP, never indexed ---------- */
{
    const pre = [...graph("/admin/admin.js")].map(m => `<link rel="modulepreload" href="${m}">`).join("\n");
    const a = rd("admin/index.html");
    wr("admin/index.html", block(a, "adminhead", `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${esc(csp)}">
<title>Admin | ${SITE.brand}</title>
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="dark">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/css/style.css">
<link rel="stylesheet" href="/css/admin.css">
${pre}`));
}

/* ---------- 3. one static page per product ---------- */
fs.rmSync(path.join(ROOT, "product"), { recursive: true, force: true });
const tpl = rd("product.html");
for (const p of cat.products) {
    const o = { path: productPath(p.id), title: `${p.name} | ${SITE.brand}`, desc: p.description || `${p.name} by ${SITE.brand}.`, image: absImg(p.images[0]), imageAlt: p.name, ogType: "product", ld: productLd(p) };
    let html = render("product.html", PAGES["product.html"], o);
    html = block(html, "detail", detailHTML(p));
    html = block(html, "related", cat.products.filter(x => x.id !== p.id).sort((a, b) => (b.category === p.category) - (a.category === p.category)).slice(0, 3).map(x => cardHTML(x)).join(""));
    if (SITE.cleanUrls) wr(`product/${p.id}/index.html`, html);
}
/* the generic product.html (used for products added after the last build, and when cleanUrls is false) */
wr("product.html", render("product.html", PAGES["product.html"]));

/* ---------- 4. sitemap, robots, headers, redirects ---------- */
const urls = ["/", "/shop.html", "/builder.html", "/story.html", "/contact.html", ...cat.products.map(p => productPath(p.id))];
wr("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${esc(domain + u)}</loc></url>`).join("\n")}\n</urlset>\n`);
wr("robots.txt", `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${domain}/sitemap.xml\n`);
wr("_redirects", `# Product pages added after the last build are rendered by product.html in the browser.\n/product/*  /product.html  200\n`);
wr("_headers", `/*
  Content-Security-Policy: ${csp}; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Cache-Control: public, max-age=0, must-revalidate
/assets/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/assets/images/*
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/css/*
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400
/js/*
  Cache-Control: public, max-age=3600, stale-while-revalidate=86400
/data/catalog.json
  Cache-Control: public, max-age=0, must-revalidate
/admin/*
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
`);

/* ---------- 5. dist/: ONLY the public files (never supabase/, qa/, scripts/, docs/, partials/) ---------- */
if (process.argv.includes("--dist")) {
    const out = path.join(ROOT, "dist");
    fs.rmSync(out, { recursive: true, force: true });
    for (const f of [...Object.keys(PAGES), "favicon.svg", "robots.txt", "sitemap.xml", "_headers", "_redirects", "product", "admin", "css", "js", "assets", "data"]) {
        if (fs.existsSync(path.join(ROOT, f))) fs.cpSync(path.join(ROOT, f), path.join(out, f), { recursive: true });
    }

    /* Bundle + minify the JavaScript: ~22 small requests become ~3, which matters most on slow mobile networks.
       Optional: without esbuild installed (npm install) the site simply ships the readable modules. */
    let esbuild = null;
    try { esbuild = await import("esbuild"); } catch { console.warn("esbuild not installed: shipping unbundled modules (run `npm install` for the faster bundled build)"); }
    if (esbuild) {
        const entries = { home: "js/pages/home.js", shopPage: "js/pages/shopPage.js", productPage: "js/pages/productPage.js", builderPage: "js/pages/builderPage.js", contactPage: "js/pages/contactPage.js", admin: "admin/admin.js" };
        fs.rmSync(path.join(out, "js"), { recursive: true, force: true });
        const r = await esbuild.build({
            absWorkingDir: ROOT, entryPoints: entries, bundle: true, splitting: true, format: "esm", minify: true, target: "es2020", legalComments: "none",
            outdir: path.join(out, "js/b"), entryNames: "[name]", chunkNames: "c-[hash]", metafile: true,
            logLevel: "warning"
        });
        /* bundles must live exactly two folders below the site root: lib/catalog.js locates the site root from its own URL */
        const imports = {};
        for (const [file, meta] of Object.entries(r.metafile.outputs)) {
            const name = path.basename(file, ".js");
            if (entries[name]) imports[name] = meta.imports.filter(i => i.kind === "import-statement").map(i => "/" + i.path.replace(/^.*?js\/b\//, "js/b/"));
        }
        const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith(".html") ? [path.join(d, e.name)] : []);
        for (const f of walk(out)) {
            let h = fs.readFileSync(f, "utf8");
            const m = h.match(/<script type="module" src="\/(?:js\/pages|admin)\/(\w+)\.js"><\/script>/);
            if (!m) continue;
            const name = m[1], pre = [`/js/b/${name}.js`, ...(imports[name] || [])].map(u => `<link rel="modulepreload" href="${u}">`).join("\n");
            h = h.replace(/<link rel="modulepreload"[^>]*>\n?/g, "").replace(/(<script>document\.documentElement|<!-- @head:end -->|<!-- @adminhead:end -->)/, pre + "\n$1");
            h = h.replace(m[0], `<script type="module" src="/js/b/${name}.js"></script>`);
            fs.writeFileSync(f, h);
        }
        const kb = fs.readdirSync(path.join(out, "js/b")).reduce((a, f) => a + fs.statSync(path.join(out, "js/b", f)).size, 0) / 1024;
        console.log(`bundled JavaScript: ${Object.keys(entries).length} entries, ${kb.toFixed(0)} KB total (minified)`);
    }
    console.log("dist/ written: upload this folder to your host");
}

console.log(`built: ${Object.keys(PAGES).length} pages, ${SITE.cleanUrls ? cat.products.length : 0} product pages, ${urls.length} sitemap URLs`);
if (domain.includes("YOUR-DOMAIN")) console.warn("warning: SITE.domain in js/config.js is still the placeholder.");
