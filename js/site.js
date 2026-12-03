/* ==========================================================
   Behaviour shared by every page: header menu, business details, cart, reveal-on-scroll.
   Header and footer markup is static HTML in each page (so crawlers and no-JS visitors see it);
   this file only wires it up.
========================================================== */
import { html, render } from "./vendor/ui.js";
import { DEFAULT_SETTINGS } from "./config.js";
import { startCatalog, subscribe, liveConfigured } from "./lib/catalog.js";
import * as cart from "./lib/cart.js";
import { waUrl } from "./lib/order.js";
import { CartDrawer } from "./ui/CartDrawer.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

document.documentElement.classList.add("js");

/* ---------- business details (from the database settings, with safe defaults) ---------- */
function bindSettings(s) {
    $$("[data-wa]").forEach(a => { a.href = waUrl(s.whatsapp); a.target = "_blank"; a.rel = "noopener"; });
    $$("[data-ig]").forEach(a => { a.href = s.instagram; });
    $$("[data-phone]").forEach(e => { e.textContent = s.phone; });
    $$("[data-loc]").forEach(e => { e.textContent = s.location; });
    $$("[data-mail]").forEach(e => { e.textContent = s.email; });
    $$("[data-hours]").forEach(e => { e.textContent = s.hours; });
}
bindSettings(DEFAULT_SETTINGS);          // links work even if the catalogue never loads
const yr = $("#yr");
if (yr) yr.textContent = new Date().getFullYear();

/* ---------- cart ---------- */
const root = $("#cart-root");
if (root) render(html`<${CartDrawer} />`, root);

const cartBtn = $("#cartbtn"), cnt = $("#cnt");
if (cartBtn) cartBtn.addEventListener("click", () => document.dispatchEvent(new Event("cart:request")));
const paintCount = () => {
    const n = cart.count();
    if (cnt) cnt.textContent = n;
    if (cartBtn) cartBtn.setAttribute("aria-label", `Open cart, ${n} ${n === 1 ? "item" : "items"}`);
};
cart.subscribe(paintCount);
paintCount();

/* ---------- header: scroll state + mobile menu ---------- */
const hdr = $(".hdr"), burger = $("#burger"), nav = $("#nav");
const narrow = matchMedia("(max-width: 960px)");

const setMenu = open => {
    hdr.classList.toggle("menu", open);
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.documentElement.classList.toggle("scroll-lock", open);
    nav.toggleAttribute("inert", narrow.matches && !open);          // a closed off-screen menu must not be reachable by Tab
    ["main", ".ftr"].forEach(s => { const el = $(s); if (el) el.toggleAttribute("inert", open); });
};
const menuOpen = () => hdr.classList.contains("menu");

burger.addEventListener("click", () => setMenu(!menuOpen()));
nav.addEventListener("click", e => { if (e.target.closest("a")) setMenu(false); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && menuOpen()) { setMenu(false); burger.focus(); } });
narrow.addEventListener("change", () => setMenu(false));
document.addEventListener("cart:open", () => setMenu(false));
setMenu(false);

const onScroll = () => hdr.classList.toggle("solid", scrollY > 40);
onScroll();
addEventListener("scroll", onScroll, { passive: true });

/* ---------- images: a missing file never shows a broken-image icon, the toned panel stays ---------- */
document.addEventListener("error", e => {
    const t = e.target;
    if (t instanceof HTMLImageElement && (t.closest(".pic") || t.closest(".hero"))) t.remove();
}, true);
$$(".pic img, .hero > img").forEach(img => { if (img.complete && !img.naturalWidth) img.remove(); });   // failed before this script ran

/* ---------- reveal on scroll ---------- */
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
if ("IntersectionObserver" in window && !still) {
    const io = new IntersectionObserver(es => es.forEach(x => {
        if (x.isIntersecting) { x.target.classList.add("in"); io.unobserve(x.target); }
    }), { threshold: .15 });
    $$(".rv").forEach(el => io.observe(el));
} else {
    $$(".rv").forEach(el => el.classList.add("in"));
}

/* ---------- catalogue ---------- */
/* A saved copy or the snapshot may be out of date, so only the live answer (or "no database configured")
   is allowed to remove lines from a customer's cart. */
const authoritative = s => s.source === "live" || !liveConfigured();
subscribe(s => { if (s.catalog) { bindSettings(s.catalog.settings); cart.reconcile(s.catalog, authoritative(s)); } });

export const ready = startCatalog();
ready.then(s => { if (!s.catalog) document.dispatchEvent(new Event("catalog:failed")); });

/* shown by a page when no catalogue could be loaded at all (offline, database down AND no snapshot) */
export function catalogError(el) {
    const p = document.createElement("p"), a = document.createElement("a");
    p.className = "dr-msg"; p.setAttribute("role", "alert");
    p.textContent = "We could not load the collection. Please check your connection and reload the page, or order directly on WhatsApp: ";
    a.className = "link"; a.href = waUrl(DEFAULT_SETTINGS.whatsapp); a.target = "_blank"; a.rel = "noopener"; a.textContent = "WhatsApp";
    p.append(a); el.replaceChildren(p);
}
