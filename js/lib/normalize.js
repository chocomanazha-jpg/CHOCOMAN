/* Turns whatever the database (or the static snapshot) returns into a clean, safe catalogue.
   Pure functions only (no DOM, no network) so the browser, the admin page and the Node build script share them.
   Anything malformed is dropped rather than trusted. */
import { DEFAULT_SETTINGS } from "../config.js";
import { isSlug } from "./format.js";

const str = (v, max) => String(v ?? "").slice(0, max);
const int = (v, min, max, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : d; };

/* only site-relative paths or https URLs: never javascript:, data: or protocol-relative URLs */
export const safeUrl = u => {
    const s = String(u ?? "").trim();
    if (!s || s.length > 500 || /^\/\//.test(s)) return "";
    if (/^https:\/\//i.test(s) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//i.test(s)) return s;   // plain http only for a local dev database
    return /^[a-z][a-z0-9+.-]*:/i.test(s) ? "" : s;
};

export const normImages = list => (Array.isArray(list) ? list : []).slice(0, 10).flatMap(i => {
    if (!i || typeof i !== "object") return [];
    const base = safeUrl(i.base), src = safeUrl(i.src);
    if (!base && !src) return [];
    const w = (Array.isArray(i.w) ? i.w : []).map(Number).filter(n => Number.isInteger(n) && n >= 200 && n <= 4000).sort((a, b) => a - b).slice(0, 4);
    return [{ ...(base ? { base, w: w.length ? w : [480, 960, 1600], ext: i.ext === "jpg" ? "jpg" : "webp" } : { src }), alt: str(i.alt, 200) }];
});

export const normOptions = list => {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).slice(0, 12).flatMap(o => {
        if (!o || typeof o !== "object") return [];
        const id = str(o.id, 40), label = str(o.label, 60).trim(), price = Number(o.price);
        if (!id || !label || !Number.isInteger(price) || price < 0 || price > 9999999 || seen.has(id)) return [];
        seen.add(id);
        return [{ id, label, price }];
    });
};

export function normalizeCatalog(raw) {
    const r = raw && typeof raw === "object" ? raw : {};

    const categories = (Array.isArray(r.categories) ? r.categories : [])
        .filter(c => c && isSlug(String(c.id)) && c.name)
        .map(c => ({ id: String(c.id), name: str(c.name, 60) }));

    const products = (Array.isArray(r.products) ? r.products : []).flatMap(p => {
        if (!p || typeof p !== "object" || !isSlug(String(p.id)) || !p.name) return [];
        const options = normOptions(p.options);
        if (!options.length) return [];
        return [{
            id: String(p.id), category: str(p.category, 40), name: str(p.name, 100),
            description: str(p.description, 400), ingredients: str(p.ingredients, 1000),
            images: normImages(p.images), options, featured: p.featured === true,
            tone: int(p.tone, 1, 5, 1)
        }];
    });

    const bo = (Array.isArray(r.builder) ? r.builder : []).filter(b => b && isSlug(String(b.id)) && b.name).map(b => ({
        id: String(b.id), kind: b.kind, name: str(b.name, 80), note: str(b.note, 160),
        price: int(b.price, 0, 9999999, 0), pieces: int(b.pieces, 1, 100, 0), tone: int(b.tone, 1, 5, 1)
    }));
    const builder = {
        boxes: bo.filter(b => b.kind === "box"),
        sizes: bo.filter(b => b.kind === "size" && b.pieces > 0).sort((a, b) => a.pieces - b.pieces),
        bonbons: bo.filter(b => b.kind === "bonbon")
    };

    const s = r.settings && typeof r.settings === "object" ? r.settings : {};
    const d = DEFAULT_SETTINGS;
    const wa = String(s.whatsapp ?? "").replace(/[\s+()-]/g, "");
    const ig = safeUrl(s.instagram);
    const pay = (Array.isArray(s.payments) ? s.payments : []).map(x => str(x, 60).trim()).filter(Boolean).slice(0, 8);
    const settings = {
        whatsapp: /^\d{8,15}$/.test(wa) ? wa : d.whatsapp,
        phone: str(s.phone || d.phone, 40), email: str(s.email || d.email, 120),
        location: str(s.location || d.location, 160), hours: str(s.hours || d.hours, 200),
        instagram: /^https:\/\//i.test(ig) ? ig : d.instagram,
        homeFee: int(s.homeFee, 0, 100000, d.homeFee),
        payments: pay.length ? pay : d.payments
    };

    return { categories, products, builder, settings };
}

/* ---- price helpers ---- */
export const minPrice = p => Math.min(...p.options.map(o => o.price));
export const cheapest = p => p.options.reduce((a, b) => (b.price < a.price ? b : a));
