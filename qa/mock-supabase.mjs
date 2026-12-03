/* A small stand-in for Supabase used only by the QA tests (no internet needed).
   It mimics the documented endpoints: /auth/v1, /rest/v1 (PostgREST filters eq./order), /storage/v1, rpc/get_catalog,
   including the permission behaviour (admins write, owners change settings). The REAL rules are tested in rls-test.sql. */
import http from "node:http"; import fs from "node:fs";

export function createMock(seedPath) {
    const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
    const T = {
        categories: seed.categories.map(c => ({ ...c })),
        products: seed.products.map(p => ({ ...p })),
        builder_options: seed.builder.map(b => ({ ...b, active: true })),
        settings: [{ key: "site", value: { ...seed.settings } }],
        admins: [{ user_id: "u-owner", email: "owner@x.dz", role: "owner" }, { user_id: "u-editor", email: "editor@x.dz", role: "editor" }]
    };
    const USERS = { "owner@x.dz": "u-owner", "editor@x.dz": "u-editor", "stranger@x.dz": "u-stranger" };
    const tokens = new Map(), files = new Map(), log = [];
    const PK = { categories: "id", products: "id", builder_options: "id", settings: "key", admins: "user_id" };
    let tokenN = 0, delay = 0, failCatalog = false, catalogHits = 0;

    const mint = email => {
        const uid = USERS[email], at = `at-${++tokenN}-${uid}`, rt = `rt-${tokenN}-${uid}`;
        tokens.set(at, uid); tokens.set(rt, uid);
        return { access_token: at, refresh_token: rt, expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: uid, email } };
    };
    const role = uid => (T.admins.find(a => a.user_id === uid) || {}).role || null;

    const send = (res, status, body, extra = {}) => { res.writeHead(status, { "content-type": "application/json", ...extra }); res.end(body === undefined ? "" : typeof body === "string" ? body : JSON.stringify(body)); };
    const readBody = req => new Promise(r => { const c = []; req.on("data", d => c.push(d)); req.on("end", () => r(Buffer.concat(c))); });

    const matches = (row, params) => [...params].every(([k, v]) => {
        if (["select", "order", "limit"].includes(k)) return true;
        const m = /^eq\.(.*)$/.exec(v); return m ? String(row[k]) === m[1] : true;
    });
    const sortRows = (rows, order) => { if (!order) return rows; const keys = order.split(",").map(s => s.split(".")); return [...rows].sort((a, b) => { for (const [k, d] of keys) { if (a[k] < b[k]) return d === "desc" ? 1 : -1; if (a[k] > b[k]) return d === "desc" ? -1 : 1; } return 0; }); };

    const catalog = () => ({
        categories: sortRows(T.categories, "position.asc"),
        products: sortRows(T.products.filter(p => p.visible), "position.asc").map(({ created_at, updated_at, ...p }) => p),
        builder: sortRows(T.builder_options.filter(b => b.active), "position.asc"),
        settings: T.settings[0].value, updated_at: new Date().toISOString()
    });

    const server = http.createServer(async (req, res) => {
        const url = new URL(req.url, "http://x"), p = url.pathname;
        const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS", "access-control-max-age": "600" };
        const out = (s, b, e = {}) => send(res, s, b, { ...cors, ...e });
        if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
        if (delay) await new Promise(r => setTimeout(r, delay));
        if (p.startsWith("/__")) {                       // test control surface
            if (p === "/__state") return out(200, { T, files: [...files.keys()], fileInfo: Object.fromEntries([...files].map(([k, v]) => [k, { type: v.type, size: v.body.length, head: v.body.subarray(0, 12).toString("latin1") }])), hits: catalogHits });
            if (p === "/__ctl") { for (const [k, v] of url.searchParams) { if (k === "fail") failCatalog = v === "1"; if (k === "delay") delay = +v; if (k === "reset") catalogHits = 0; } return out(200, {}); }
        }
        const body = await readBody(req);
        const json = () => { try { return JSON.parse(body.toString() || "null"); } catch { return null; } };
        const bearer = (req.headers.authorization || "").replace(/^Bearer /, "");
        const uid = tokens.get(bearer) || null;           // anon key is not in the map => null
        log.push(`${req.method} ${p}${url.search}`);

        /* auth */
        if (p === "/auth/v1/token") {
            const g = url.searchParams.get("grant_type"), b = json();
            if (g === "password") { if (USERS[b.email] && b.password === "pw") return out(200, mint(b.email)); return out(400, { error: "invalid_grant", error_description: "Invalid login credentials" }); }
            if (g === "refresh_token") { const u = tokens.get(b.refresh_token); if (!u) return out(400, { error_description: "Invalid Refresh Token" }); return out(200, mint(Object.keys(USERS).find(k => USERS[k] === u))); }
        }
        if (p === "/auth/v1/logout") return out(204);
        if (p === "/auth/v1/recover") return out(200, {});

        /* the public catalogue */
        if (p === "/rest/v1/rpc/get_catalog") { catalogHits++; if (failCatalog) return out(503, { message: "down" }); return out(200, catalog()); }

        /* tables */
        const m = /^\/rest\/v1\/(\w+)$/.exec(p);
        if (m && T[m[1]]) {
            const t = m[1], isAdmin = !!role(uid), isOwner = role(uid) === "owner";
            if (!req.headers.apikey) return out(401, { message: "No API key found" });
            if (req.method === "GET") {
                let rows = T[t].filter(r => matches(r, url.searchParams));
                if (t === "admins") rows = rows.filter(r => r.user_id === uid);
                if (!isAdmin && t === "products") rows = rows.filter(r => r.visible);
                if (!isAdmin && t === "builder_options") rows = rows.filter(r => r.active);
                return out(200, sortRows(rows, url.searchParams.get("order")));
            }
            if (!uid) return out(401, { message: "JWT expired", code: "PGRST301" });
            const allowed = t === "settings" ? isOwner : t === "admins" ? false : isAdmin;
            if (!allowed) return req.method === "POST" ? out(403, { code: "42501", message: `new row violates row-level security policy for table "${t}"` }) : out(200, []);
            const bad = rowErr(t, json(), req.method);
            if (bad) return out(400, bad);
            if (req.method === "POST") {
                const row = json(); const pk = PK[t];
                const i = T[t].findIndex(r => r[pk] === row[pk]);
                if (i >= 0 && !/merge-duplicates/.test(req.headers.prefer || "")) return out(409, { code: "23505", message: `duplicate key value violates unique constraint "${t}_pkey"` });
                if (i >= 0) T[t][i] = { ...T[t][i], ...row }; else T[t].push({ visible: true, active: true, featured: false, ...row });
                return out(201, [row]);
            }
            if (req.method === "PATCH") { const hit = T[t].filter(r => matches(r, url.searchParams)); hit.forEach(r => Object.assign(r, json())); return out(200, hit); }
            if (req.method === "DELETE") {
                const hit = T[t].filter(r => matches(r, url.searchParams));
                if (t === "categories" && hit.some(c => T.products.some(pr => pr.category === c.id))) return out(409, { code: "23503", message: "update or delete on table violates foreign key constraint" });
                T[t] = T[t].filter(r => !hit.includes(r)); return out(200, hit);
            }
        }

        /* storage */
        const so = /^\/storage\/v1\/object\/(?:public\/)?product-images\/(.+)$/.exec(p);
        if (so && req.method === "POST") { if (!role(uid)) return out(403, { message: "new row violates row-level security policy" }); files.set(so[1], { type: req.headers["content-type"], body }); return out(200, { Key: "product-images/" + so[1] }); }
        if (so && req.method === "GET") { const f = files.get(so[1]); if (!f) return out(404, { message: "not found" }); res.writeHead(200, { ...cors, "content-type": f.type, "content-length": f.body.length, "cache-control": "public, max-age=3600" }); return res.end(f.body); }
        if (p === "/storage/v1/object/product-images" && req.method === "DELETE") { if (!role(uid)) return out(403, {}); for (const x of json().prefixes) files.delete(x); return out(200, []); }

        out(404, { message: "mock: no route " + p });
    });

    function rowErr(t, row, method) {
        if (!row || method === "DELETE") return null;
        if (t === "products" && row.options) {
            const ok = Array.isArray(row.options) && row.options.length && row.options.every(o => Number.isInteger(o.price) && o.price >= 0 && o.id && o.label);
            if (!ok) return { code: "23514", message: 'new row violates check constraint "products_options_check"' };
        }
        return null;
    }

    return {
        T, files, log, server,
        listen: port => new Promise(r => server.listen(port, () => r(server.address().port))),
        close: () => new Promise(r => server.close(r)),
        set delay(v) { delay = v; }, set failCatalog(v) { failCatalog = v; }, get catalogHits() { return catalogHits; }, resetHits() { catalogHits = 0; }
    };
}
