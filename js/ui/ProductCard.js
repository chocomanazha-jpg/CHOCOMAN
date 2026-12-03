import { html } from "../vendor/ui.js";
import { SITE } from "../config.js";
import { ROOT } from "../lib/catalog.js";
import { fmt } from "../lib/format.js";
import { minPrice, cheapest } from "../lib/normalize.js";
import * as cart from "../lib/cart.js";
import { toast } from "../lib/toast.js";
import { Pic } from "./Pic.js";

export const productHref = id => SITE.cleanUrls
    ? new URL(`product/${encodeURIComponent(id)}/`, ROOT).pathname
    : `${new URL("product.html", ROOT).pathname}?id=${encodeURIComponent(id)}`;

/* quick add from a card: the cheapest option (the one the card shows as "From ...") */
export function quickAdd(p) {
    const o = cheapest(p);
    cart.addProduct(p.id, o.id, 1, o.price);
    toast(`${p.name} (${o.label}) added to your cart`);
    const c = document.getElementById("cnt");
    if (c) { c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump"); }
}

export function ProductCard({ p, h = 3 }) {
    const href = productHref(p.id), H = "h" + h;
    return html`<article class="card">
        <a href=${href} tabindex="-1" aria-hidden="true">
            <${Pic} image=${p.images[0]} tone=${p.tone} sizes="(max-width: 560px) 100vw, (max-width: 960px) 50vw, 26vw" />
        </a>
        <${H}><a href=${href}>${p.name}</a></${H}>
        <p>${p.description}</p>
        <div class="card-foot">
            <span class="price">${p.options.length > 1 ? "From " : ""}${fmt(minPrice(p))}</span>
            <a class="link" href=${href}>View details<span class="vh"> of ${p.name}</span></a>
            <button class="btn sm" type="button" onClick=${() => quickAdd(p)}>Add to cart<span class="vh">: ${p.name}</span></button>
        </div>
    </article>`;
}
