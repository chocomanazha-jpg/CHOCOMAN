/* Catalogue store.
   Strategy (fast first paint, always fresh, never blank):
     1. A saved copy from the last visit (localStorage) paints instantly.
     2. Otherwise the static snapshot data/catalog.json (same-origin, CDN-cached) paints.
     3. The live database is asked in the background unless the saved copy is younger than SITE.cacheMinutes;
        when it answers, the page updates in place.
   If the database is down or not configured, steps 1-2 keep the shop working. */
import { SITE } from "../config.js";
import { normalizeCatalog } from "./normalize.js";

export const ROOT = new URL("../../", import.meta.url);          // site root, wherever the page lives
const SNAPSHOT_URL = new URL("data/catalog.json", ROOT).href;
export const CACHE_KEY = "chocoman_catalog_v1";

let state = { catalog: null, source: "none" };
let json = "";
const subs = new Set();

export const getState = () => state;
export const subscribe = fn => { subs.add(fn); return () => subs.delete(fn); };

function publish(catalog, source) {
    const j = JSON.stringify(catalog);
    if (j === json && state.catalog) { state = { ...state, source }; return; }   // identical: no re-render
    json = j;
    state = { catalog, source };
    subs.forEach(fn => fn(state));
}

const readCache = () => {
    try {
        const c = JSON.parse(localStorage.getItem(CACHE_KEY));
        return c && typeof c.t === "number" && c.data ? c : null;
    } catch { return null; }
};
const writeCache = data => { try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), data })); } catch { /* private mode: fine */ } };
export const clearCache = () => { try { localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ } };

async function fetchJson(url, init = {}, timeout = SITE.fetchTimeoutMs) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout);
    try {
        const res = await fetch(url, { ...init, signal: ctl.signal });
        if (!res.ok) throw new Error("HTTP " + res.status);
        return await res.json();
    } finally { clearTimeout(t); }
}

export const liveConfigured = () => !!(SITE.supabaseUrl && SITE.supabaseKey);

/* returns the RAW response: the saved copy stores raw data and is normalised every time it is read */
export async function fetchLive() {
    return fetchJson(`${SITE.supabaseUrl.replace(/\/$/, "")}/rest/v1/rpc/get_catalog`, {
        headers: { apikey: SITE.supabaseKey, Authorization: "Bearer " + SITE.supabaseKey, Accept: "application/json" }
    });
}

let started = null;

/* Resolves as soon as ANY usable catalogue (saved copy, snapshot or live) is available.
   Later updates arrive through subscribe(). */
export function startCatalog() {
    if (started) return started;

    started = new Promise(resolve => {
        let settled = false;
        const first = (c, src) => { publish(c, src); if (!settled) { settled = true; resolve(state); } };

        const cached = readCache();
        const fresh = cached && Date.now() - cached.t < SITE.cacheMinutes * 60000;
        if (cached) first(normalizeCatalog(cached.data), "cache");

        const snapshot = cached ? Promise.resolve() : fetchJson(SNAPSHOT_URL, { cache: "no-cache" })
            .then(raw => { if (state.source !== "live") first(normalizeCatalog(raw), "snapshot"); })
            .catch(() => { /* live may still answer */ });

        const live = (liveConfigured() && !fresh) ? fetchLive().then(raw => {
            writeCache(raw);
            first(normalizeCatalog(raw), "live");
        }).catch(() => { /* keep what we have */ }) : Promise.resolve();

        Promise.allSettled([snapshot, live]).then(() => { if (!settled) { settled = true; resolve(state); } });
    });
    return started;
}
