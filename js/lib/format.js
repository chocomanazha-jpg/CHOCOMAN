/* Small pure helpers shared by the shop, the admin page and the build script. */

/* non-breaking spaces keep "1 800 DZD" on one line */
export const fmt = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0") + "\u00a0DZD";

export const slugify = s => String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);

/* Algerian mobile (05/06/07 + 8 digits, optional +213), or any international number written with a leading "+"
   (customers abroad often order gifts for family in Algeria). */
export const isPhone = s => {
    const t = String(s).replace(/[\s.()-]/g, "");
    return /^(\+?213|0)[567]\d{8}$/.test(t) || /^\+(?!213)[1-9]\d{7,14}$/.test(t);
};

export const isSlug = s => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length <= 80;

export const uid = () => (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
