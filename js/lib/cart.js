/* Shopping cart: a tiny observable store.
   Only IDs and quantities are saved; names and prices are ALWAYS recomputed from the current catalogue,
   so a stale or tampered browser copy can never change what is charged, and a price edited in the admin
   is picked up by carts that are already open. Lines whose product or option was deleted are removed
   with a notice instead of silently vanishing. */
import { uid } from "./format.js";

const KEY = "chocoman_cart_v2", OLD_KEY = "chocoman_cart", MAX = 99;

let items = [];          // [{k:"p", id, opt, qty, u} | {k:"c", id, box, size, picks:{}, msg, qty, u}]   u = unit price last shown
let notice = "";
const subs = new Set();
const emit = () => subs.forEach(f => f());

export const subscribe = f => { subs.add(f); return () => subs.delete(f); };
export const getItems = () => items;
export const getNotice = () => notice;
export const clearNotice = () => { notice = ""; emit(); };
export const count = () => items.reduce((a, i) => a + i.qty, 0);

const clamp = q => Math.min(MAX, Math.max(0, Math.round(Number(q)) || 0));
const keyOf = i => i.k === "p" ? `p:${i.id}:${i.opt}` : `c:${i.id}`;

function save() {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* private mode / storage full: cart still works for this visit */ }
    emit();
}

/* structure check only; meaning (does the product exist, what does it cost) is decided by reconcile() */
function parse(list) {
    if (!Array.isArray(list)) return [];
    return list.flatMap(r => {
        if (!r || typeof r !== "object") return [];
        const qty = clamp(r.qty) || 1, u = Number(r.u) > 0 ? Number(r.u) : 0;
        if (r.k === "p" && typeof r.id === "string" && typeof r.opt === "string") return [{ k: "p", id: r.id, opt: r.opt, qty, u }];
        if (r.k === "c" && typeof r.id === "string" && r.picks && typeof r.picks === "object") {
            const picks = {};
            for (const [b, n] of Object.entries(r.picks)) { const v = clamp(n); if (v > 0) picks[String(b).slice(0, 40)] = v; }
            return [{ k: "c", id: r.id.slice(0, 60), box: String(r.box).slice(0, 40), size: String(r.size).slice(0, 40), picks, msg: String(r.msg || "").slice(0, 120), qty, u }];
        }
        return [];
    });
}

export function load() {
    try {
        items = parse(JSON.parse(localStorage.getItem(KEY)));
        if (!items.length && localStorage.getItem(OLD_KEY)) legacy = JSON.parse(localStorage.getItem(OLD_KEY));   // pre-database cart format
    } catch { items = []; }
}
let legacy = null;

/* `unit` is the price the customer saw when adding; it lets a later price change be reported */
export function addProduct(id, opt, qty = 1, unit = 0) {
    const f = items.find(i => i.k === "p" && i.id === id && i.opt === opt);
    if (f) f.qty = Math.min(MAX, f.qty + qty);
    else items.push({ k: "p", id, opt, qty: Math.min(MAX, qty), u: unit });
    save();
}

export function addCustom({ box, size, picks, msg }, unit = 0) {
    items.push({ k: "c", id: uid(), box, size, picks: { ...picks }, msg: String(msg || "").slice(0, 120), qty: 1, u: unit });
    save();
}

export function setQty(key, q) {
    const i = items.find(x => keyOf(x) === key);
    if (!i) return;
    i.qty = clamp(q);
    if (!i.qty) items = items.filter(x => x !== i);
    save();
}

export const remove = key => setQty(key, 0);
export function clear() { items = []; save(); }

/* ---- pricing: pure function of (items, catalogue) ---- */
/* single formula for a custom box, used by the builder preview AND the cart, so they can never disagree */
export const customUnit = (box, size, used) => box.price + size.price + used.reduce((a, [bonbon, n]) => a + bonbon.price * n, 0);

export function price(list, catalog) {
    const lines = [];
    let removed = 0;

    for (const i of list) {
        if (i.k === "p") {
            const p = catalog.products.find(x => x.id === i.id);
            const o = p && p.options.find(x => x.id === i.opt);
            if (!o) { removed++; continue; }
            lines.push({ key: keyOf(i), item: i, name: p.name, variant: o.label, unit: o.price, qty: i.qty, total: o.price * i.qty });
        } else {
            const b = catalog.builder;
            const box = b.boxes.find(x => x.id === i.box), size = b.sizes.find(x => x.id === i.size);
            const used = Object.entries(i.picks).map(([id, n]) => [b.bonbons.find(x => x.id === id), n]);
            const pieces = used.reduce((a, [, n]) => a + n, 0);
            if (!box || !size || used.some(([x]) => !x) || pieces !== size.pieces) { removed++; continue; }
            const unit = customUnit(box, size, used);
            lines.push({
                key: keyOf(i), item: i, name: `Custom ${box.name} box`, variant: `${size.pieces} pieces`, unit, qty: i.qty, total: unit * i.qty,
                custom: { pieces: used.map(([x, n]) => `${x.name} x${n}`).join(", "), msg: i.msg }
            });
        }
    }
    return { lines, removed, subtotal: lines.reduce((a, l) => a + l.total, 0) };
}

/* Called whenever a (new) catalogue arrives: drop lines that no longer exist, note price changes.
   `authoritative` is false for a saved copy or the static snapshot while the live database has not answered:
   those may be out of date, so they must never be used to delete anything from a customer's cart. */
export function reconcile(catalog, authoritative = true) {
    if (!authoritative) { emit(); return; }
    if (legacy) {                                   // one-time migration of carts saved by the pre-database version
        const old = Array.isArray(legacy) ? legacy : []; legacy = null;
        for (const r of old) {
            const p = r && catalog.products.find(x => x.id === r.id);
            const o = p && p.options.find(x => x.label === r.variant);
            if (o) addProductQuiet(p.id, o.id, clamp(r.qty) || 1);
        }
        try { localStorage.removeItem(OLD_KEY); } catch { /* ignore */ }
    }
    const { lines, removed } = price(items, catalog);
    const alive = new Set(lines.map(l => l.item));
    let changed = removed > 0, repriced = false;

    for (const l of lines) {
        if (l.item.u && l.item.u !== l.unit) repriced = true;
        if (l.item.u !== l.unit) { l.item.u = l.unit; changed = true; }
    }
    items = items.filter(i => alive.has(i));

    const msgs = [];
    if (removed) msgs.push(`${removed === 1 ? "An item is" : removed + " items are"} no longer available and ${removed === 1 ? "was" : "were"} removed from your cart.`);
    if (repriced) msgs.push("Prices were updated since you added your items.");
    if (msgs.length) notice = msgs.join(" ");
    if (changed) save(); else emit();
}
function addProductQuiet(id, opt, qty) {
    const f = items.find(i => i.k === "p" && i.id === id && i.opt === opt);
    if (f) f.qty = Math.min(MAX, f.qty + qty); else items.push({ k: "p", id, opt, qty, u: 0 });
}

/* keep several open tabs in step */
addEventListener("storage", e => {
    if (e.key !== KEY) return;
    try { items = parse(JSON.parse(e.newValue)); } catch { items = []; }
    emit();
});

/* ---- last order (so a customer whose WhatsApp did not open can still send it) ---- */
const LAST = "chocoman_last_order";
export const saveLastOrder = o => { try { localStorage.setItem(LAST, JSON.stringify(o)); } catch { /* ignore */ } };
export const getLastOrder = () => {
    try {
        const o = JSON.parse(localStorage.getItem(LAST));
        return o && typeof o.url === "string" && o.url.startsWith("https://wa.me/") && Date.now() - o.t < 864e5 ? o : null;
    } catch { return null; }
};

load();
