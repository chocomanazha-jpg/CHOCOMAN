import { html, useState, useEffect, useRef } from "../vendor/ui.js";
import { SITE } from "../config.js";
import { fmt, isPhone } from "../lib/format.js";
import { price, getItems, setQty, remove, clear, getNotice, clearNotice, saveLastOrder, getLastOrder } from "../lib/cart.js";
import { buildOrder, orderRef, waUrl } from "../lib/order.js";
import { ROOT } from "../lib/catalog.js";
import { useCart, useCatalogState } from "./hooks.js";

const TITLES = { cart: "Your cart", checkout: "Delivery details", done: "Order prepared" };

function Field({ name, label, value, set, err, type = "text", ...rest }) {
    return html`<div class="f">
        <label for=${"co-" + name}>${label}</label>
        <input id=${"co-" + name} name=${name} type=${type} value=${value} onInput=${e => set(name, e.target.value)}
            aria-describedby=${`co-${name}-err`} aria-invalid=${err ? "true" : undefined} ...${rest} />
        <small class="err" id=${`co-${name}-err`}>${err || ""}</small>
    </div>`;
}

function CartLines({ priced, unresolved, onCheckout }) {
    const notice = getNotice();
    return html`
        ${notice && html`<p class="dr-msg" role="status">${notice} <button class="link" type="button" onClick=${clearNotice}>Dismiss</button></p>`}
        <ul class="lines">
            ${priced.lines.map(l => html`<li key=${l.key}>
                <div>
                    <strong>${l.name}</strong>
                    <span>${l.variant}</span>
                    ${l.custom && html`<small>${l.custom.pieces}${l.custom.msg && html`<br />Message: "${l.custom.msg}"`}</small>`}
                </div>
                <div class="qty">
                    <button type="button" onClick=${() => setQty(l.key, l.qty - 1)} aria-label=${"Decrease quantity of " + l.name}>\u2212</button>
                    <span aria-live="polite">${l.qty}</span>
                    <button type="button" onClick=${() => setQty(l.key, l.qty + 1)} aria-label=${"Increase quantity of " + l.name}>+</button>
                </div>
                <div class="lt">
                    ${fmt(l.total)}
                    <button class="link" type="button" onClick=${() => remove(l.key)}>Remove<span class="vh"> ${l.name}</span></button>
                </div>
            </li>`)}
        </ul>
        <div class="sum"><span>Subtotal</span><strong>${fmt(priced.subtotal)}</strong></div>
        ${unresolved
            ? html`<p class="dr-msg" role="alert">We could not check the latest prices for some items. Check your connection and reload the page, or message us on WhatsApp.</p>`
            : html`<p class="fine">Delivery is added at the next step.</p>
                   <button class="btn" type="button" onClick=${onCheckout}>Continue to delivery details</button>`}
    `;
}

function Checkout({ priced, settings, form, setForm, onBack, onSent }) {
    const [err, setErr] = useState({});
    const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
    const delivery = [{ id: "home", label: "Home delivery", fee: settings.homeFee }, { id: "pickup", label: "Pick up at the atelier", fee: 0 }];
    const d = delivery.find(x => x.id === form.delivery) || delivery[0];
    const home = d.id === "home";
    const total = priced.subtotal + d.fee;

    const submit = e => {
        e.preventDefault();
        const v = k => String(form[k] || "").trim();
        const checks = {
            name: [v("name").length >= 2, "Enter your full name."],
            phone: [isPhone(v("phone")), "Enter a valid phone number, e.g. 0550 00 00 00 or +33 6 12 34 56 78."],
            city: [v("city").length >= 2, "Enter your wilaya and city."],
            address: [!home || v("address").length >= 6, "Enter your delivery address."]
        };
        const next = {};
        let first = null;
        for (const k in checks) if (!checks[k][0]) { next[k] = checks[k][1]; first = first || k; }
        setErr(next);
        if (first) { document.getElementById("co-" + first)?.focus(); return; }

        const ref = orderRef();
        const payment = settings.payments[Number(form.payment)] || settings.payments[0];
        const { text } = buildOrder({
            brand: SITE.brand, lines: priced.lines, subtotal: priced.subtotal, delivery: d, payment, ref,
            form: { name: v("name"), phone: v("phone"), city: v("city"), address: v("address"), note: v("note") }
        });
        const url = waUrl(settings.whatsapp, text);

        /* with "noopener" window.open() always returns null, so a blocked popup cannot be detected:
           the confirmation view therefore always offers a link to reopen the same message */
        window.open(url, "_blank", "noopener");
        saveLastOrder({ ref, url, t: Date.now() });
        clear();
        onSent({ ref, url });
    };

    return html`<form id="co" novalidate onSubmit=${submit}>
        <${Field} name="name" label="Full name" value=${form.name} set=${set} err=${err.name} autocomplete="name" aria-required="true" maxlength="80" />
        <${Field} name="phone" label="Phone" value=${form.phone} set=${set} err=${err.phone} type="tel" inputmode="tel" autocomplete="tel" placeholder="0550 00 00 00" aria-required="true" maxlength="25" />
        <${Field} name="city" label="Wilaya and city" value=${form.city} set=${set} err=${err.city} autocomplete="address-level2" aria-required="true" maxlength="80" />

        <div class="f">
            <label for="co-delivery">Delivery</label>
            <select id="co-delivery" name="delivery" value=${form.delivery} onChange=${e => set("delivery", e.target.value)}>
                ${delivery.map(x => html`<option value=${x.id}>${x.label}${x.fee ? ` (+${fmt(x.fee)})` : ""}</option>`)}
            </select>
        </div>

        ${home && html`<div id="adr"><${Field} name="address" label="Address" value=${form.address} set=${set} err=${err.address} autocomplete="street-address" aria-required="true" maxlength="200" /></div>`}

        <div class="f">
            <label for="co-payment">Payment</label>
            <select id="co-payment" name="payment" value=${form.payment} onChange=${e => set("payment", e.target.value)}>
                ${settings.payments.map((p, i) => html`<option value=${String(i)}>${p}</option>`)}
            </select>
        </div>

        <div class="f">
            <label for="co-note">Note (optional)</label>
            <textarea id="co-note" name="note" rows="2" maxlength="300" value=${form.note} onInput=${e => set("note", e.target.value)}></textarea>
        </div>

        <div class="sum"><span>Subtotal</span><span>${fmt(priced.subtotal)}</span></div>
        <div class="sum"><span>Delivery</span><span id="fee">${d.fee ? fmt(d.fee) : "Free"}</span></div>
        <div class="sum tot"><span>Total</span><strong id="tot">${fmt(total)}</strong></div>

        <p class="fine">Orders are sent through WhatsApp. No online payment is taken here.</p>
        <button class="btn" type="submit">Send order on WhatsApp</button>
        <button class="link" type="button" onClick=${onBack}>Back to cart</button>
    </form>`;
}

export function CartDrawer() {
    const cart = useCart();
    const { catalog } = useCatalogState();
    const [open, setOpen] = useState(false);
    const [view, setView] = useState("cart");
    const [sent, setSent] = useState(null);
    const [form, setForm] = useState({ name: "", phone: "", city: "", delivery: "home", address: "", payment: "0", note: "" });
    const opener = useRef(null), mounted = useRef(false);

    /* open on request from the header button */
    useEffect(() => {
        const req = () => { opener.current = document.activeElement; setView("cart"); setOpen(true); document.dispatchEvent(new Event("cart:open")); };
        document.addEventListener("cart:request", req);
        return () => document.removeEventListener("cart:request", req);
    }, []);

    /* modal behaviour: everything outside the dialog is inert, the page cannot scroll, Escape closes */
    useEffect(() => {
        const outside = document.querySelectorAll("body > :not(script):not(noscript):not(#cart-root):not(#toast)");
        outside.forEach(el => el.toggleAttribute("inert", open));
        document.documentElement.classList.toggle("scroll-lock", open);

        if (open) {
            document.getElementById("dr-x")?.focus();
            const esc = e => { if (e.key === "Escape") setOpen(false); };
            document.addEventListener("keydown", esc);
            return () => document.removeEventListener("keydown", esc);
        }
        if (mounted.current) {
            const back = opener.current && opener.current.isConnected ? opener.current : document.getElementById("cartbtn");
            back?.focus();
        }
        mounted.current = true;
    }, [open]);

    /* a button that disappears (step change, removed line) must not strand keyboard focus on <body> */
    const titleRef = useRef(null);
    useEffect(() => { if (open && mounted.current) titleRef.current?.focus(); }, [view]);
    useEffect(() => {
        if (open && !document.getElementById("drawer").contains(document.activeElement)) titleRef.current?.focus();
    });

    const items = getItems();
    const priced = catalog ? price(items, catalog) : { lines: [], removed: 0, subtotal: 0 };
    const unresolved = !!catalog && priced.removed > 0;     // only possible while the live database has not confirmed the catalogue
    const settings = catalog ? catalog.settings : null;
    const last = getLastOrder();

    let body;
    if (view === "done" && sent) {
        body = html`<p class="dr-msg">WhatsApp should have opened with your order summary (reference <strong>${sent.ref}</strong>). Send the message to confirm. Your order is not final until we reply.</p>
            <a class="btn" href=${sent.url} target="_blank" rel="noopener">Open WhatsApp again</a>
            <button class="link" type="button" onClick=${() => setOpen(false)}>Close</button>`;
    } else if (!catalog) {
        body = html`<p class="dr-msg">Loading your cart\u2026</p>`;
    } else if (!items.length) {
        body = html`<p class="dr-msg">Your cart is empty.</p>
            <a class="btn" href=${new URL("shop.html", ROOT).pathname}>Browse the collection</a>
            ${last && html`<p class="fine">Your last order (${last.ref}) was prepared recently. <a class="link" href=${last.url} target="_blank" rel="noopener">Open its WhatsApp message again</a></p>`}`;
    } else if (view === "checkout" && !unresolved) {
        body = html`<${Checkout} priced=${priced} settings=${settings} form=${form} setForm=${setForm}
            onBack=${() => setView("cart")} onSent=${o => { setSent(o); setView("done"); }} />`;
    } else {
        body = html`<${CartLines} priced=${priced} unresolved=${unresolved} onCheckout=${() => { clearNotice(); setView("checkout"); }} />`;
    }

    return html`
        <div class=${"scrim" + (open ? " on" : "")} id="scrim" onClick=${() => setOpen(false)}></div>
        <div class=${"drawer" + (open ? " open" : "")} id="drawer" role="dialog" aria-modal="true" aria-labelledby="dr-t" aria-hidden=${open ? undefined : "true"}>
            <div class="dr-h">
                <h2 id="dr-t" tabindex="-1" ref=${titleRef}>${TITLES[view]}</h2>
                <button id="dr-x" class="link" type="button" onClick=${() => setOpen(false)}>Close</button>
            </div>
            <div id="dr-b">${body}</div>
        </div>`;
}
