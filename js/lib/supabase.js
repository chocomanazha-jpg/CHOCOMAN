/* Minimal Supabase client for the ADMIN page only (the public shop needs just one read, see catalog.js).
   Plain fetch against Supabase's documented REST endpoints: GoTrue (auth), PostgREST (tables), Storage.
   Sessions live in localStorage and are refreshed automatically. */
import { SITE } from "../config.js";

const BASE = () => SITE.supabaseUrl.replace(/\/$/, "");
const SESSION_KEY = "chocoman_admin_session";
export const BUCKET = "product-images";

export class ApiError extends Error {
    constructor(message, status, code) { super(message); this.status = status; this.code = code; }
}

let session = null;
try { session = JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { session = null; }
const store = s => { session = s; try { s ? localStorage.setItem(SESSION_KEY, JSON.stringify(s)) : localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } };

const baseHeaders = () => ({ apikey: SITE.supabaseKey });

async function parse(res) {
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    if (!res.ok) {
        const msg = body && (body.message || body.msg || body.error_description || body.error) || res.statusText || "Request failed";
        throw new ApiError(String(msg), res.status, body && (body.code || body.error_code));
    }
    return body;
}

const toSession = t => ({
    access_token: t.access_token, refresh_token: t.refresh_token,
    expires_at: t.expires_at ? t.expires_at * 1000 : Date.now() + (t.expires_in || 3600) * 1000,
    user: { id: t.user.id, email: t.user.email }
});

export const getSession = () => session;

export async function signIn(email, password) {
    const t = await parse(await fetch(`${BASE()}/auth/v1/token?grant_type=password`, {
        method: "POST", headers: { ...baseHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ email, password })
    }));
    store(toSession(t));
    return session;
}

export async function signOut() {
    const s = session;
    store(null);
    if (s) { try { await fetch(`${BASE()}/auth/v1/logout`, { method: "POST", headers: { ...baseHeaders(), Authorization: "Bearer " + s.access_token } }); } catch { /* already signed out locally */ } }
}

export async function resetPassword(email) {
    await parse(await fetch(`${BASE()}/auth/v1/recover`, {
        method: "POST", headers: { ...baseHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ email })
    }));
}

let refreshing = null;
async function token() {
    if (!session) throw new ApiError("Not signed in", 401);
    if (session.expires_at - Date.now() > 60000) return session.access_token;
    refreshing = refreshing || (async () => {
        try {
            const t = await parse(await fetch(`${BASE()}/auth/v1/token?grant_type=refresh_token`, {
                method: "POST", headers: { ...baseHeaders(), "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: session.refresh_token })
            }));
            store(toSession(t));
        } catch (e) { store(null); throw new ApiError("Your session expired. Please sign in again.", 401); }
        finally { refreshing = null; }
    })();
    await refreshing;
    return session.access_token;
}

async function authed(path, init = {}) {
    const res = await fetch(BASE() + path, { ...init, headers: { ...baseHeaders(), Authorization: "Bearer " + await token(), ...(init.headers || {}) } });
    if (res.status === 401) store(null);
    return parse(res);
}

/* rows: await db.select("products", "select=*&order=position") */
export const db = {
    select: (table, query = "select=*") => authed(`/rest/v1/${table}?${query}`),
    insert: (table, row) => authed(`/rest/v1/${table}`, { method: "POST", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(row) }),
    upsert: (table, row) => authed(`/rest/v1/${table}`, { method: "POST", headers: { "Content-Type": "application/json", Prefer: "return=representation,resolution=merge-duplicates" }, body: JSON.stringify(row) }),
    update: (table, match, patch) => authed(`/rest/v1/${table}?${match}`, { method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify(patch) }),
    remove: (table, match) => authed(`/rest/v1/${table}?${match}`, { method: "DELETE", headers: { Prefer: "return=representation" } })
};

export const publicUrl = path => `${BASE()}/storage/v1/object/public/${BUCKET}/${path}`;

export const storage = {
    upload: (path, blob) => authed(`/storage/v1/object/${BUCKET}/${path}`, { method: "POST", headers: { "Content-Type": blob.type, "x-upsert": "false", "cache-control": "max-age=31536000" }, body: blob }),
    remove: paths => paths.length ? authed(`/storage/v1/object/${BUCKET}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: paths }) }) : Promise.resolve()
};

/* friendly text for the database's rejections */
export function explain(e) {
    if (!(e instanceof ApiError)) return "Network problem. Check your connection and try again.";
    const m = e.message || "";
    if (e.status === 401) return "Your session expired. Please sign in again.";
    if (e.status === 403 || e.code === "42501" || /row-level security|permission denied/i.test(m)) return "Your account is not allowed to do that.";
    if (e.code === "23503" || /foreign key|violates foreign/i.test(m)) return "That item is still in use (for example, a category that still has products). Move or delete what uses it first.";
    if (e.code === "23505" || /duplicate key/i.test(m)) return "An item with that web address (ID) already exists. Choose a different name.";
    if (e.code === "23514" || /check constraint/i.test(m)) return "Some values are not allowed (for example a negative price, or text that is too long).";
    return m;
}
