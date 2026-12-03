/* ==========================================================
   CHOCOMAN: the only file you normally need to edit.
   Business details (WhatsApp number, phone, delivery fee ...) are managed in the
   admin page (Settings tab). The values below are only the fallback used when the
   database cannot be reached, and the connection details for the database itself.
========================================================== */

export const SITE = {
    brand: "CHOCOMAN",

    /* Your public address, no trailing slash. Used for canonical links, sitemap and social previews. */
    domain: "https://YOUR-DOMAIN.dz",

    /* Supabase project (Settings > API). Both values are PUBLIC by design: the database rules
       (supabase/schema.sql) decide what they may do. Leave empty to run from data/catalog.json only. */
    supabaseUrl: "https://rxmvszoaeeykpbcsyvoq.supabase.co",
    supabaseKey: "sb_publishable_bN1OKyFn4-K0ipKplAS-Cw_CdHiAGF5",

    /* true  : product links look like /product/pistachio-praline/ (needs the rewrite in _redirects / nginx)
       false : product links look like /product.html?id=pistachio-praline (works on any static host) */
    cleanUrls: true,

    /* returning visitors reuse their saved copy of the catalogue for this long before asking the database again */
    cacheMinutes: 5,
    fetchTimeoutMs: 6000
};

export const DEFAULT_SETTINGS = {
    whatsapp: "213555914737", // international format, digits only
    phone: "+213 555 91 47 37",
    email: "chocoman.azha@gmail.com",
    location: "Setif, Algeria",
    hours: "Orders taken daily. Made to order in small batches.",
    instagram: "https://www.instagram.com/",
    homeFee: 600,
    payments: ["Cash on delivery", "CCP / bank transfer"]
};
