import { html, render, useState, useEffect } from "../vendor/ui.js";
import { SITE } from "../config.js";
import { ROOT } from "../lib/catalog.js";
import { fmt } from "../lib/format.js";
import { addProduct } from "../lib/cart.js";
import { toast } from "../lib/toast.js";
import { Pic, imageAttrs } from "../ui/Pic.js";
import { ProductCard, productHref } from "../ui/ProductCard.js";
import { useCatalogState } from "../ui/hooks.js";

/* /product/<id>/  (clean URL)   or   product.html?id=<id> */
export const currentProductId = () => {
    const m = location.pathname.match(/\/product\/([^/]+)\/?$/);
    return m ? decodeURIComponent(m[1]) : new URLSearchParams(location.search).get("id");
};

const setMeta = (attr, key, val) => {
    let m = document.head.querySelector(`meta[${attr}="${key}"]`);
    if (!m) { m = document.createElement("meta"); m.setAttribute(attr, key); document.head.append(m); }
    m.content = val;
};
const setCanonical = href => {
    let l = document.head.querySelector('link[rel="canonical"]');
    if (!l) { l = document.createElement("link"); l.rel = "canonical"; document.head.append(l); }
    l.href = href;
};
const absUrl = u => new URL(u, SITE.domain + "/").href;

/* title, description, social tags and structured data: only facts that exist in the catalogue
   (no ratings, reviews or stock claims). The build script writes the same tags into the static page for crawlers. */
export function writeHead(p, catName, pageUrl, imageUrl) {
    const title = `${p.name} | ${SITE.brand}`;
    document.title = title;
    setMeta("name", "description", p.description || `${p.name} by ${SITE.brand}.`);
    setCanonical(pageUrl);
    setMeta("property", "og:title", title); setMeta("property", "og:description", p.description);
    setMeta("property", "og:url", pageUrl);
    setMeta("name", "twitter:title", title); setMeta("name", "twitter:description", p.description);
    if (imageUrl) {
        setMeta("property", "og:image", imageUrl); setMeta("property", "og:image:alt", p.name); setMeta("name", "twitter:image", imageUrl);
    }
    let ld = document.getElementById("ld-product");
    if (!ld) { ld = document.createElement("script"); ld.type = "application/ld+json"; ld.id = "ld-product"; document.head.append(ld); }
    const prices = p.options.map(o => o.price);
    const home = SITE.domain + "/";
    ld.textContent = JSON.stringify([
        {
            "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description, sku: p.id,
            ...(catName ? { category: catName } : {}), url: pageUrl, brand: { "@type": "Brand", name: SITE.brand },
            ...(imageUrl ? { image: [imageUrl] } : {}),
            offers: {
                "@type": p.options.length > 1 ? "AggregateOffer" : "Offer", priceCurrency: "DZD", url: pageUrl,
                ...(p.options.length > 1 ? { lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length } : { price: prices[0] })
            }
        },
        {
            "@context": "https://schema.org", "@type": "BreadcrumbList",
            itemListElement: [["Home", home], ["Shop", home + "shop.html"], ...(catName ? [[catName, home + "shop.html?cat=" + p.category]] : []), [p.name, pageUrl]]
                .map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item }))
        }
    ]);
}

function Detail({ p, catName }) {
    const [oi, setOi] = useState(0), [q, setQ] = useState(1), [gi, setGi] = useState(0);

    useEffect(() => { setOi(0); setQ(1); setGi(0); }, [p.id]);

    const o = p.options[Math.min(oi, p.options.length - 1)];
    const imgs = p.images;
    const tone = i => ((p.tone + i - 1) % 5) + 1;
    const pageUrl = SITE.domain + productHref(p.id);

    useEffect(() => {
        const img = imgs[0];
        if (!img) { writeHead(p, catName, pageUrl, ""); return; }
        const local = imageAttrs(img).src;                       // where the browser can load it from
        const url = /^https:\/\//i.test(local) ? local : absUrl(new URL(local).pathname);   // what crawlers should be told
        writeHead(p, catName, pageUrl, img.base ? url : "");
        if (!img.base) {                      // hand-placed file: advertise it only once it is known to exist
            const probe = new Image();
            probe.onload = () => writeHead(p, catName, pageUrl, url);
            probe.src = local;
        }
    }, [p]);

    const add = () => {
        addProduct(p.id, o.id, q, o.price);
        toast(`${p.name} (${o.label}) added to your cart`);
        const c = document.getElementById("cnt");
        if (c) { c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump"); }
    };

    return html`
        <div class="d-media">
            <div id="d-main"><${Pic} key=${gi} image=${imgs[gi]} alt=${p.name} tone=${tone(gi)} eager=${true} sizes="(max-width: 960px) 100vw, 55vw" /></div>
            <div id="d-thumbs">
                ${imgs.length > 1 && imgs.map((im, i) => html`<button type="button" key=${i} aria-label=${`Show image ${i + 1} of ${imgs.length}`} aria-pressed=${i === gi} onClick=${() => setGi(i)}>
                    <${Pic} image=${im} tone=${tone(i)} sizes="88px" /></button>`)}
            </div>
        </div>
        <div class="d-info">
            <nav class="crumbs" aria-label="Breadcrumb">
                <ol>
                    <li><a href=${new URL("shop.html", ROOT).pathname}>Shop</a></li>
                    ${catName && html`<li><a href=${new URL("shop.html", ROOT).pathname + "?cat=" + encodeURIComponent(p.category)}>${catName}</a></li>`}
                    <li aria-current="page">${p.name}</li>
                </ol>
            </nav>
            <h1>${p.name}</h1>
            <p class="lead">${p.description}</p>
            <h2 id="d-opt-h">${p.options.length > 1 ? "Size" : "Format"}</h2>
            <div class="opts" id="d-opts" role="group" aria-labelledby="d-opt-h">
                ${p.options.map((x, i) => html`<button type="button" key=${x.id} aria-pressed=${x === o} onClick=${() => setOi(i)}>${x.label}<em>${fmt(x.price)}</em></button>`)}
            </div>
            <div class="buy" aria-live="polite">
                <div class="qty">
                    <button type="button" id="q-" aria-label="Decrease quantity" onClick=${() => setQ(Math.max(1, q - 1))}>\u2212</button>
                    <span id="d-q">${q}</span>
                    <button type="button" id="q+" aria-label="Increase quantity" onClick=${() => setQ(Math.min(20, q + 1))}>+</button>
                </div>
                <strong id="d-price">${fmt(o.price * q)}</strong>
            </div>
            <button class="btn" id="d-add" type="button" onClick=${add}>Add to cart</button>
            <details open>
                <summary>Ingredients and information</summary>
                ${p.ingredients && html`<p>${p.ingredients}</p>`}
                <p>Handmade in small batches. Keep between 15 and 18 \u00b0C, away from sunlight.</p>
            </details>
        </div>`;
}

function NotFound() {
    useEffect(() => { document.title = `Product not found | ${SITE.brand}`; setMeta("name", "robots", "noindex"); }, []);
    return html`<div class="nf"><h1>Product not found</h1><p>This product is not available.</p><a class="btn" href=${new URL("shop.html", ROOT).pathname}>Back to the shop</a></div>`;
}

function App() {
    const { catalog } = useCatalogState();
    if (!catalog) return null;
    const p = catalog.products.find(x => x.id === currentProductId());
    const catName = p && (catalog.categories.find(c => c.id === p.category) || {}).name;
    return p ? html`<${Detail} p=${p} catName=${catName} />` : html`<${NotFound} />`;
}

export function mountProduct(detailEl, relatedEl) {
    render(html`<${App} />`, detailEl);
    render(html`<${Related} sectionEl=${relatedEl.closest("section")} />`, relatedEl);
}

function Related({ sectionEl }) {
    const { catalog } = useCatalogState();
    const p = catalog && catalog.products.find(x => x.id === currentProductId());
    useEffect(() => { sectionEl.hidden = !p; }, [p]);      // no heading without products under it
    if (!p) return null;
    return catalog.products.filter(x => x.id !== p.id).sort((a, b) => (b.category === p.category) - (a.category === p.category)).slice(0, 3)
        .map(x => html`<${ProductCard} key=${x.id} p=${x} />`);
}
