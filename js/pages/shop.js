import { html, render, useState, useMemo } from "../vendor/ui.js";
import { minPrice } from "../lib/normalize.js";
import { ProductCard } from "../ui/ProductCard.js";
import { useCatalogState } from "../ui/hooks.js";

function Shop() {
    const { catalog } = useCatalogState();
    const [cat, setCat] = useState(() => new URLSearchParams(location.search).get("cat") || "all");
    const [sort, setSort] = useState("default");

    const products = catalog ? catalog.products : [];
    const cats = useMemo(() => (catalog ? catalog.categories : []).filter(c => products.some(p => p.category === c.id)), [catalog]);
    const active = cat === "all" || cats.some(c => c.id === cat) ? cat : "all";      // unknown ?cat= falls back to all

    let list = products.filter(p => active === "all" || p.category === active);
    if (sort !== "default") list = [...list].sort((a, b) => (minPrice(a) - minPrice(b)) * (sort === "asc" ? 1 : -1));

    const choose = id => {
        setCat(id);
        history.replaceState(null, "", id === "all" ? location.pathname : location.pathname + "?cat=" + encodeURIComponent(id));
    };

    if (!catalog) return html`<p class="dr-msg">Loading the collection\u2026</p>`;

    return html`
        <div class="bar">
            <div id="filters" role="group" aria-label="Filter by category">
                ${[{ id: "all", name: "All" }, ...cats].map(c => html`<button type="button" aria-pressed=${c.id === active} onClick=${() => choose(c.id)}>${c.name}</button>`)}
            </div>
            <div>
                <span id="shop-n" aria-live="polite">${list.length} ${list.length === 1 ? "product" : "products"}</span>
                <label class="vh" for="sort">Sort products</label>
                <select id="sort" value=${sort} onChange=${e => setSort(e.target.value)}>
                    <option value="default">Featured</option>
                    <option value="asc">Price, low to high</option>
                    <option value="desc">Price, high to low</option>
                </select>
            </div>
        </div>
        <section class="sec tight">
            <div class="grid" id="shop-grid">
                ${list.length ? list.map(p => html`<${ProductCard} key=${p.id} p=${p} h=${2} />`) : html`<p>No products in this category yet.</p>`}
            </div>
        </section>`;
}

export function mountShop(root) { render(html`<${Shop} />`, root); }

/* featured products on the home and story pages */
function Featured() {
    const { catalog } = useCatalogState();
    if (!catalog) return null;
    return catalog.products.filter(p => p.featured).map(p => html`<${ProductCard} key=${p.id} p=${p} />`);
}
export function mountFeatured(el) { render(html`<${Featured} />`, el); }
