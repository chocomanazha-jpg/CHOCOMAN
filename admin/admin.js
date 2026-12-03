/* CHOCOMAN admin: manage products, categories, the box builder and business settings.
   Everything here is only a convenience: the DATABASE decides who may write (supabase/schema.sql). */
import { html, render, useState, useEffect, useRef } from "../js/vendor/ui.js";
import { SITE, DEFAULT_SETTINGS } from "../js/config.js";
import { fmt, slugify, isSlug } from "../js/lib/format.js";
import { normImages, safeUrl } from "../js/lib/normalize.js";
import { clearCache } from "../js/lib/catalog.js";
import * as sb from "../js/lib/supabase.js";
import { uploadImage, filesOf, thumbOf } from "./images.js";

const { db, explain } = sb;
const productUrl = id => SITE.cleanUrls ? `/product/${id}/` : `/product.html?id=${id}`;
const thumbSrc = img => { const t = thumbOf(img); return /^https:|^\//.test(t) ? t : "/" + t; };
const prettyBytes = n => n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.round(n / 1024) + " KB";

/* ---------- small building blocks ---------- */

function Field({ label, hint, children, id }) {
    return html`<div class="ad-f"><label for=${id}>${label}</label>${children}${hint && html`<small class="ad-hint">${hint}</small>`}</div>`;
}

function Flash({ flash }) {
    return html`<div class="ad-flash" role="status" aria-live="polite">${flash && html`<p class=${"ad-" + flash.kind}>${flash.text}</p>`}</div>`;
}

function Toggle({ on, label, onChange, disabled }) {
    return html`<button type="button" class=${"ad-switch" + (on ? " on" : "")} role="switch" aria-checked=${on} aria-label=${label} disabled=${disabled} onClick=${() => onChange(!on)}><i></i></button>`;
}

/* ---------- sign in ---------- */

function Login({ onIn }) {
    const [email, setEmail] = useState(""), [pw, setPw] = useState(""), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
    const go = async e => {
        e.preventDefault(); setBusy(true); setMsg("");
        try { onIn(await sb.signIn(email.trim(), pw)); }
        catch (err) { setMsg(err.status === 400 ? "E-mail or password is not correct." : explain(err)); }
        setBusy(false);
    };
    const reset = async () => {
        if (!/^\S+@\S+\.\S+$/.test(email)) { setMsg("Type your e-mail address first, then press this again."); return; }
        try { await sb.resetPassword(email.trim()); setMsg("If that address has an account, a reset link is on its way."); } catch (err) { setMsg(explain(err)); }
    };
    return html`<main class="ad-login" id="main">
        <h1>CHOCOMAN</h1><p class="ad-sub">Shop administration</p>
        <form onSubmit=${go} novalidate>
            <${Field} label="E-mail" id="lg-email"><input id="lg-email" type="email" autocomplete="username" value=${email} onInput=${e => setEmail(e.target.value)} required /><//>
            <${Field} label="Password" id="lg-pw"><input id="lg-pw" type="password" autocomplete="current-password" value=${pw} onInput=${e => setPw(e.target.value)} required /><//>
            <p class="ad-err" role="alert">${msg}</p>
            <button class="btn" type="submit" disabled=${busy}>${busy ? "Signing in\u2026" : "Sign in"}</button>
            <button class="link" type="button" onClick=${reset}>Forgot your password?</button>
        </form>
    </main>`;
}

/* ---------- products ---------- */

const blankProduct = cats => ({
    isNew: true, id: "", idTouched: false, name: "", category: cats[0] ? cats[0].id : "", description: "", ingredients: "",
    tone: 1, featured: false, visible: true, options: [{ id: "", label: "", price: "", isNew: true }], images: []
});

const fromRow = p => ({
    isNew: false, id: p.id, name: p.name, category: p.category, description: p.description || "", ingredients: p.ingredients || "",
    tone: p.tone || 1, featured: !!p.featured, visible: p.visible !== false,
    options: (p.options || []).map(o => ({ id: o.id, label: o.label, price: String(o.price) })), images: normImages(p.images)
});

function ImageManager({ images, setImages, pending, say }) {
    const [busy, setBusy] = useState(0);
    const input = useRef(null);
    const move = (i, d) => { const a = [...images], j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setImages(a); };
    const add = async files => {
        const list = [...files].slice(0, 10 - images.length);
        let next = [...images];
        for (const f of list) {
            setBusy(b => b + 1);
            try { const img = await uploadImage(f); pending.current.push(img); next = [...next, img]; setImages(next); }
            catch (e) { say("error", `${f.name}: ${e.message || explain(e)}`); }
            setBusy(b => b - 1);
        }
        if (input.current) input.current.value = "";
    };
    return html`<fieldset class="ad-images">
        <legend>Photos <small>(the first photo is the main one)</small></legend>
        <ul>
            ${images.map((im, i) => html`<li key=${im.base || im.src}>
                <img src=${thumbSrc(im)} alt="" width="72" height="72" />
                <div class="ad-imgmeta">
                    <label class="vh" for=${"alt-" + i}>Description of photo ${i + 1} for screen readers</label>
                    <input id=${"alt-" + i} type="text" placeholder="Describe the photo (optional)" maxlength="200" value=${im.alt} onInput=${e => setImages(images.map((x, k) => k === i ? { ...x, alt: e.target.value } : x))} />
                    <small>${im.bytes ? prettyBytes(im.bytes) + " after optimisation" : im.base ? "Optimised photo" : "File from assets/images"}</small>
                </div>
                <div class="ad-imgbtns">
                    <button type="button" class="link" onClick=${() => move(i, -1)} disabled=${i === 0} aria-label=${`Move photo ${i + 1} earlier`}>\u2191</button>
                    <button type="button" class="link" onClick=${() => move(i, 1)} disabled=${i === images.length - 1} aria-label=${`Move photo ${i + 1} later`}>\u2193</button>
                    <button type="button" class="link" onClick=${() => setImages(images.filter((_, k) => k !== i))}>Remove<span class="vh"> photo ${i + 1}</span></button>
                </div>
            </li>`)}
        </ul>
        ${images.length < 10 && html`<label class="btn ghost sm ad-upload">${busy ? "Uploading\u2026" : "Add photos"}
            <input ref=${input} type="file" accept="image/*" multiple disabled=${busy > 0} onChange=${e => add(e.target.files)} /></label>`}
        <small class="ad-hint">Any phone photo works. It is resized and converted automatically.</small>
    </fieldset>`;
}

function ProductForm({ initial, cats, existingIds, onSaved, onCancel, say, nextPosition }) {
    const [f, setF] = useState(initial), [busy, setBusy] = useState(false), [errs, setErrs] = useState([]);
    const pending = useRef([]);                                   // files uploaded in this session (removed again if cancelled)
    const savedImages = useRef(initial.images);
    const set = (k, v) => setF(x => ({ ...x, [k]: v }));
    const setOpt = (i, k, v) => set("options", f.options.map((o, n) => n === i ? { ...o, [k]: v } : o));
    const dirty = JSON.stringify(f) !== JSON.stringify(initial);

    /* announce and focus the error box whenever a new list of problems appears */
    useEffect(() => { if (errs.length) document.getElementById("pf-errors")?.focus(); }, [errs]);

    useEffect(() => {
        const warn = e => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
        addEventListener("beforeunload", warn); return () => removeEventListener("beforeunload", warn);
    }, [dirty]);

    const onName = v => setF(x => ({ ...x, name: v, ...(x.isNew && !x.idTouched ? { id: slugify(v) } : {}) }));

    const validate = () => {
        const e = [];
        if (!f.name.trim()) e.push("Enter a name.");
        if (f.isNew) {
            if (!isSlug(f.id)) e.push("The web address (ID) may only contain lowercase letters, numbers and dashes.");
            else if (existingIds.includes(f.id)) e.push("A product with this web address already exists. Change the ID.");
        }
        if (!f.category) e.push("Choose a category.");
        const labels = f.options.map(o => o.label.trim().toLowerCase());
        if (!f.options.length) e.push("Add at least one size or option.");
        f.options.forEach((o, i) => {
            if (!o.label.trim()) e.push(`Option ${i + 1}: enter a name (for example "Box of 12").`);
            if (!/^\d{1,7}$/.test(String(o.price).trim())) e.push(`Option ${i + 1}: the price must be a whole number of dinars, for example 3400.`);
        });
        if (new Set(labels).size !== labels.length) e.push("Two options have the same name.");
        return e;
    };

    const save = async ev => {
        ev.preventDefault();
        const e = validate(); setErrs(e);
        if (e.length) return;
        setBusy(true);
        const used = new Set(f.options.filter(o => o.id).map(o => o.id));
        const options = f.options.map(o => {
            let id = o.id;
            if (!id) { const base = slugify(o.label) || "option"; id = base; let n = 2; while (used.has(id)) id = `${base}-${n++}`; used.add(id); }   // ids of existing options never change: carts refer to them
            return { id, label: o.label.trim(), price: Number(o.price) };
        });
        const row = { name: f.name.trim(), category: f.category, description: f.description.trim(), ingredients: f.ingredients.trim(),
            images: f.images.map(({ bytes, ...rest }) => rest), options, featured: f.featured, visible: f.visible, tone: Number(f.tone) };
        try {
            if (f.isNew) await db.insert("products", { id: f.id, position: nextPosition, ...row });
            else await db.update("products", `id=eq.${encodeURIComponent(f.id)}`, row);
            /* now that the product points at the new photos, delete the ones it no longer uses */
            /* compare by storage path, never by object identity: editing a photo's description makes a copy of it */
            const keep = new Set(f.images.flatMap(filesOf));
            const gone = [...savedImages.current, ...pending.current].flatMap(filesOf).filter(p => !keep.has(p));
            await sb.storage.remove([...new Set(gone)]).catch(() => {});
            clearCache();
            onSaved(f.isNew ? "Product added." : "Changes saved.");
        } catch (err) { setErrs([explain(err)]); setBusy(false); }
    };

    const cancel = async () => {
        if (dirty && !confirm("Discard your changes?")) return;
        await sb.storage.remove(pending.current.flatMap(filesOf)).catch(() => {});
        onCancel();
    };

    return html`<form class="ad-panel" onSubmit=${save} novalidate aria-labelledby="pf-title">
        <h2 id="pf-title">${f.isNew ? "New product" : "Edit: " + initial.name}</h2>
        ${errs.length > 0 && html`<div id="pf-errors" class="ad-errbox" role="alert" tabindex="-1"><strong>Please fix:</strong><ul>${errs.map(m => html`<li>${m}</li>`)}</ul></div>`}

        <div class="ad-grid">
            <${Field} label="Name" id="pf-name"><input id="pf-name" type="text" maxlength="100" value=${f.name} onInput=${e => onName(e.target.value)} required /><//>
            <${Field} label="Category" id="pf-cat">
                <select id="pf-cat" value=${f.category} onChange=${e => set("category", e.target.value)}>${cats.map(c => html`<option value=${c.id}>${c.name}</option>`)}</select><//>
        </div>
        <${Field} label="Web address (ID)" id="pf-id" hint=${f.isNew ? `This product will be at ${productUrl(f.id || "...")}. It cannot be changed later.` : `Fixed: ${productUrl(f.id)}`}>
            <input id="pf-id" type="text" maxlength="80" value=${f.id} disabled=${!f.isNew} onInput=${e => setF(x => ({ ...x, id: slugify(e.target.value), idTouched: true }))} /><//>
        <${Field} label="Short description" id="pf-desc" hint=${`${f.description.length} / 400. Shown on the product card and in Google results.`}>
            <textarea id="pf-desc" rows="2" maxlength="400" value=${f.description} onInput=${e => set("description", e.target.value)}></textarea><//>
        <${Field} label="Ingredients and allergens" id="pf-ing" hint="Always list allergens (milk, nuts...).">
            <textarea id="pf-ing" rows="3" maxlength="1000" value=${f.ingredients} onInput=${e => set("ingredients", e.target.value)}></textarea><//>

        <fieldset class="ad-options">
            <legend>Sizes and prices (DZD)</legend>
            ${f.options.map((o, i) => html`<div class="ad-optrow" key=${o.id || "n" + i}>
                <div><label class="vh" for=${"op-l" + i}>Option ${i + 1} name</label><input id=${"op-l" + i} type="text" placeholder="e.g. Box of 12" maxlength="60" value=${o.label} onInput=${e => setOpt(i, "label", e.target.value)} /></div>
                <div><label class="vh" for=${"op-p" + i}>Option ${i + 1} price in dinars</label><input id=${"op-p" + i} type="text" inputmode="numeric" placeholder="3400" value=${o.price} onInput=${e => setOpt(i, "price", e.target.value.replace(/[^\d]/g, ""))} /></div>
                <button type="button" class="link" disabled=${f.options.length === 1} onClick=${() => set("options", f.options.filter((_, n) => n !== i))}>Remove<span class="vh"> option ${i + 1}</span></button>
            </div>`)}
            ${f.options.length < 12 && html`<button type="button" class="btn ghost sm" onClick=${() => set("options", [...f.options, { id: "", label: "", price: "", isNew: true }])}>Add another size</button>`}
            <small class="ad-hint">Customers see the lowest price as "From ...". Existing options keep their identity even if you rename them, so open carts are not broken.</small>
        </fieldset>

        <${ImageManager} images=${f.images} setImages=${v => set("images", v)} pending=${pending} say=${say} />

        <div class="ad-row">
            <label class="ad-check"><${Toggle} on=${f.visible} label="Visible in the shop" onChange=${v => set("visible", v)} /> Visible in the shop <small>(off = hidden draft)</small></label>
            <label class="ad-check"><${Toggle} on=${f.featured} label="Featured on the home page" onChange=${v => set("featured", v)} /> Featured on the home page</label>
            <${Field} label="Placeholder colour (when there is no photo)" id="pf-tone"><select id="pf-tone" value=${String(f.tone)} onChange=${e => set("tone", Number(e.target.value))}>${[1, 2, 3, 4, 5].map(n => html`<option value=${String(n)}>Tone ${n}</option>`)}</select><//>
        </div>

        <div class="ad-actions">
            <button class="btn" type="submit" disabled=${busy}>${busy ? "Saving\u2026" : "Save product"}</button>
            <button class="link" type="button" onClick=${cancel}>Cancel</button>
        </div>
    </form>`;
}

function ProductsTab({ cats, say, role }) {
    const [rows, setRows] = useState(null), [edit, setEdit] = useState(null), [q, setQ] = useState(""), [busyId, setBusyId] = useState("");
    const load = async () => { try { setRows(await db.select("products", "select=*&order=position.asc,name.asc")); } catch (e) { say("error", explain(e)); setRows([]); } };
    useEffect(() => { load(); }, []);
    const catName = id => (cats.find(c => c.id === id) || {}).name || id;

    const patch = async (p, change, ok) => {
        setBusyId(p.id);
        try { await db.update("products", `id=eq.${encodeURIComponent(p.id)}`, change); clearCache(); say("ok", ok); await load(); }
        catch (e) { say("error", explain(e)); }
        setBusyId("");
    };
    const move = async (i, d) => {
        const list = filtered(), a = list[i], b = list[i + d];
        if (!a || !b) return;
        const order = rows.map(r => r.id), ia = order.indexOf(a.id), ib = order.indexOf(b.id);
        [order[ia], order[ib]] = [order[ib], order[ia]];
        setBusyId(a.id);
        try {
            await Promise.all(order.map((id, n) => { const r = rows.find(x => x.id === id); return r.position === n + 1 ? null : db.update("products", `id=eq.${encodeURIComponent(id)}`, { position: n + 1 }); }).filter(Boolean));
            clearCache(); await load();
        } catch (e) { say("error", explain(e)); }
        setBusyId("");
    };
    const del = async p => {
        if (!confirm(`Delete "${p.name}" permanently?\n\nTip: switch "Visible" off instead if you may want it back.`)) return;
        try { await db.remove("products", `id=eq.${encodeURIComponent(p.id)}`); await sb.storage.remove(normImages(p.images).flatMap(filesOf)).catch(() => {}); clearCache(); say("ok", "Product deleted."); await load(); }
        catch (e) { say("error", explain(e)); }
    };
    const dup = p => setEdit({ ...fromRow(p), isNew: true, idTouched: false, id: slugify(p.name + " copy"), name: p.name + " (copy)", visible: false, images: [], options: p.options.map(o => ({ id: "", label: o.label, price: String(o.price), isNew: true })) });

    const filtered = () => (rows || []).filter(r => !q || (r.name + " " + r.id).toLowerCase().includes(q.toLowerCase()));

    if (edit) return html`<${ProductForm} initial=${edit} cats=${cats} existingIds=${rows.map(r => r.id)} say=${say} nextPosition=${Math.max(0, ...rows.map(r => r.position)) + 1}
        onSaved=${m => { say("ok", m); setEdit(null); load(); }} onCancel=${() => setEdit(null)} />`;
    if (!rows) return html`<p>Loading products\u2026</p>`;
    const list = filtered();

    return html`<section aria-labelledby="t-products">
        <div class="ad-bar">
            <h2 id="t-products">Products <small>(${rows.length})</small></h2>
            <div class="ad-barr">
                <label class="vh" for="pq">Search products</label><input id="pq" type="search" placeholder="Search\u2026" value=${q} onInput=${e => setQ(e.target.value)} />
                <button class="btn sm" type="button" disabled=${!cats.length} onClick=${() => setEdit(blankProduct(cats))}>Add product</button>
            </div>
        </div>
        ${!cats.length && html`<p class="ad-hint">Create a category first (Categories tab).</p>`}
        <div class="ad-tablewrap"><table class="ad-table">
            <caption class="vh">Products, in the order shown in the shop</caption>
            <thead><tr><th scope="col">Photo</th><th scope="col">Name</th><th scope="col">Category</th><th scope="col">Price</th><th scope="col">Visible</th><th scope="col">Featured</th><th scope="col">Order</th><th scope="col">Actions</th></tr></thead>
            <tbody>${list.map((p, i) => {
                const prices = (p.options || []).map(o => o.price), im = normImages(p.images)[0];
                return html`<tr key=${p.id} class=${p.visible ? "" : "ad-dim"}>
                    <td>${im ? html`<img src=${thumbSrc(im)} alt="" width="44" height="44" />` : html`<span class="ad-noimg" data-t=${p.tone}></span>`}</td>
                    <th scope="row"><strong>${p.name}</strong><small>${p.id}</small></th>
                    <td>${catName(p.category)}</td>
                    <td>${prices.length ? (prices.length > 1 ? "From " : "") + fmt(Math.min(...prices)) : "-"}</td>
                    <td><${Toggle} on=${p.visible} label=${`${p.name}: visible in the shop`} disabled=${busyId === p.id} onChange=${v => patch(p, { visible: v }, v ? "Product is now visible." : "Product hidden from the shop.")} /></td>
                    <td><${Toggle} on=${p.featured} label=${`${p.name}: featured on home page`} disabled=${busyId === p.id} onChange=${v => patch(p, { featured: v }, v ? "Product featured." : "Product no longer featured.")} /></td>
                    <td class="ad-order"><button class="link" type="button" disabled=${i === 0 || !!q} onClick=${() => move(i, -1)} aria-label=${`Move ${p.name} up`}>\u2191</button><button class="link" type="button" disabled=${i === list.length - 1 || !!q} onClick=${() => move(i, 1)} aria-label=${`Move ${p.name} down`}>\u2193</button></td>
                    <td class="ad-act"><button class="link" type="button" onClick=${() => setEdit(fromRow(p))}>Edit<span class="vh"> ${p.name}</span></button>
                        <button class="link" type="button" onClick=${() => dup(p)}>Duplicate<span class="vh"> ${p.name}</span></button>
                        <a class="link" href=${productUrl(p.id)} target="_blank" rel="noopener">View<span class="vh"> ${p.name} on the site (opens in a new tab)</span></a>
                        <button class="link ad-danger" type="button" onClick=${() => del(p)}>Delete<span class="vh"> ${p.name}</span></button></td>
                </tr>`;
            })}</tbody>
        </table></div>
        ${!list.length && html`<p class="ad-hint">${rows.length ? "No product matches your search." : "No products yet. Press Add product."}</p>`}
    </section>`;
}

/* ---------- categories and box builder: simple inline-edit lists ---------- */

function Categories({ cats, reload, say }) {
    const [name, setName] = useState("");
    const add = async e => {
        e.preventDefault();
        const id = slugify(name);
        if (!id) return say("error", "Enter a category name.");
        try { await db.insert("categories", { id, name: name.trim(), position: Math.max(0, ...cats.map(c => c.position || 0)) + 1 }); setName(""); clearCache(); say("ok", "Category added."); reload(); }
        catch (err) { say("error", explain(err)); }
    };
    const rename = async (c, v) => { if (!v.trim() || v === c.name) return; try { await db.update("categories", `id=eq.${c.id}`, { name: v.trim() }); clearCache(); say("ok", "Category renamed."); reload(); } catch (e) { say("error", explain(e)); } };
    const del = async c => { if (!confirm(`Delete the category "${c.name}"?`)) return; try { await db.remove("categories", `id=eq.${c.id}`); clearCache(); say("ok", "Category deleted."); reload(); } catch (e) { say("error", explain(e)); } };
    const move = async (i, d) => {
        const a = cats[i], b = cats[i + d]; if (!a || !b) return;
        try { await Promise.all([db.update("categories", `id=eq.${a.id}`, { position: i + d + 1 }), db.update("categories", `id=eq.${b.id}`, { position: i + 1 })]); clearCache(); reload(); } catch (e) { say("error", explain(e)); }
    };
    return html`<section aria-labelledby="t-cats"><h2 id="t-cats">Categories</h2>
        <ul class="ad-list">${cats.map((c, i) => html`<li key=${c.id}>
            <label class="vh" for=${"cat-" + c.id}>Name of category ${c.id}</label>
            <input id=${"cat-" + c.id} type="text" maxlength="60" defaultValue=${c.name} onBlur=${e => rename(c, e.target.value)} />
            <small>${c.id}</small>
            <button class="link" type="button" disabled=${i === 0} onClick=${() => move(i, -1)} aria-label=${`Move ${c.name} up`}>\u2191</button>
            <button class="link" type="button" disabled=${i === cats.length - 1} onClick=${() => move(i, 1)} aria-label=${`Move ${c.name} down`}>\u2193</button>
            <button class="link ad-danger" type="button" onClick=${() => del(c)}>Delete<span class="vh"> ${c.name}</span></button></li>`)}</ul>
        <form class="ad-inline" onSubmit=${add}><label class="vh" for="newcat">New category name</label><input id="newcat" type="text" placeholder="New category, e.g. Seasonal" maxlength="60" value=${name} onInput=${e => setName(e.target.value)} /><button class="btn sm" type="submit">Add category</button></form>
    </section>`;
}

const KINDS = [
    ["box", "Boxes", "Box style and its base price", "Base price (DZD)"],
    ["size", "Sizes", "Number of pieces; the price is the extra cost over the base price", "Extra price (DZD)"],
    ["bonbon", "Bonbons", "Pieces customers can choose, with the price of each piece", "Price each (DZD)"]
];

function BuilderTab({ say }) {
    const [rows, setRows] = useState(null), [draft, setDraft] = useState({ box: {}, size: {}, bonbon: {} });
    const load = async () => { try { setRows(await db.select("builder_options", "select=*&order=position.asc,name.asc")); } catch (e) { say("error", explain(e)); setRows([]); } };
    useEffect(() => { load(); }, []);
    const upd = async (r, change) => { try { await db.update("builder_options", `id=eq.${r.id}`, change); clearCache(); say("ok", "Saved."); await load(); } catch (e) { say("error", explain(e)); await load(); } };
    const del = async r => { if (!confirm(`Delete "${r.name}"? Customers' carts that contain it will be cleaned automatically.`)) return; try { await db.remove("builder_options", `id=eq.${r.id}`); clearCache(); say("ok", "Deleted."); load(); } catch (e) { say("error", explain(e)); } };
    const add = async (kind, e) => {
        e.preventDefault();
        const d = draft[kind], name = (d.name || "").trim(), price = String(d.price ?? "0"), pieces = String(d.pieces || "");
        if (!name) return say("error", "Enter a name.");
        if (!/^\d{1,7}$/.test(price)) return say("error", "The price must be a whole number of dinars.");
        if (kind === "size" && !/^\d{1,3}$/.test(pieces)) return say("error", "Enter the number of pieces.");
        let id = slugify(kind === "size" ? "size-" + pieces : name) || kind, n = 2; const base = id;
        while (rows.some(r => r.id === id)) id = `${base}-${n++}`;
        try {
            await db.insert("builder_options", { id, kind, name: kind === "size" ? `${pieces} pieces` : name, note: (d.note || "").trim(), price: Number(price), pieces: kind === "size" ? Number(pieces) : null, tone: 1, position: Math.max(0, ...rows.map(r => r.position)) + 1, active: true });
            setDraft({ ...draft, [kind]: {} }); clearCache(); say("ok", "Added."); load();
        } catch (err) { say("error", explain(err)); }
    };
    const setD = (k, f, v) => setDraft(d => ({ ...d, [k]: { ...d[k], [f]: v } }));
    if (!rows) return html`<p>Loading\u2026</p>`;

    return html`<section aria-labelledby="t-builder"><h2 id="t-builder">Box builder</h2>
        <p class="ad-hint">Everything customers can choose on the "Create a box" page. Changes are saved when you leave a field.</p>
        ${KINDS.map(([kind, title, help, priceLabel]) => html`<div class="ad-block" key=${kind}>
            <h3>${title}</h3><p class="ad-hint">${help}</p>
            <ul class="ad-list">${rows.filter(r => r.kind === kind).map(r => html`<li key=${r.id} class=${r.active ? "" : "ad-dim"}>
                ${kind === "size"
                    ? html`<span class="ad-fixed">${r.pieces} pieces</span>`
                    : html`<span><label class="vh" for=${"bn-" + r.id}>Name</label><input id=${"bn-" + r.id} type="text" maxlength="80" defaultValue=${r.name} onBlur=${e => e.target.value.trim() && e.target.value !== r.name && upd(r, { name: e.target.value.trim() })} /></span>`}
                ${kind !== "size" && html`<span><label class="vh" for=${"bt-" + r.id}>Description</label><input id=${"bt-" + r.id} type="text" maxlength="160" placeholder="Short description" defaultValue=${r.note} onBlur=${e => e.target.value !== r.note && upd(r, { note: e.target.value.trim() })} /></span>`}
                <span><label class="vh" for=${"bp-" + r.id}>${priceLabel}</label><input id=${"bp-" + r.id} class="ad-num" type="text" inputmode="numeric" defaultValue=${String(r.price)} onBlur=${e => { const v = e.target.value.replace(/[^\d]/g, ""); if (v !== String(r.price) && /^\d{1,7}$/.test(v)) upd(r, { price: Number(v) }); else e.target.value = String(r.price); }} /> <small>DZD</small></span>
                <label class="ad-check"><${Toggle} on=${r.active} label=${`${r.name}: available`} onChange=${v => upd(r, { active: v })} /> Available</label>
                <button class="link ad-danger" type="button" onClick=${() => del(r)}>Delete<span class="vh"> ${r.name}</span></button></li>`)}</ul>
            <form class="ad-inline" onSubmit=${e => add(kind, e)}>
                ${kind === "size"
                    ? html`<label class="vh" for=${"new-p-" + kind}>Pieces</label><input id=${"new-p-" + kind} type="text" inputmode="numeric" placeholder="Pieces, e.g. 18" value=${draft[kind].pieces || ""} onInput=${e => setD(kind, "pieces", e.target.value.replace(/[^\d]/g, ""))} />`
                    : html`<label class="vh" for=${"new-n-" + kind}>Name</label><input id=${"new-n-" + kind} type="text" placeholder="Name" maxlength="80" value=${draft[kind].name || ""} onInput=${e => setD(kind, "name", e.target.value)} />
                           <label class="vh" for=${"new-d-" + kind}>Description</label><input id=${"new-d-" + kind} type="text" placeholder="Short description" maxlength="160" value=${draft[kind].note || ""} onInput=${e => setD(kind, "note", e.target.value)} />`}
                <label class="vh" for=${"new-pr-" + kind}>${priceLabel}</label><input id=${"new-pr-" + kind} class="ad-num" type="text" inputmode="numeric" placeholder="Price" value=${draft[kind].price ?? ""} onInput=${e => setD(kind, "price", e.target.value.replace(/[^\d]/g, ""))} />
                <button class="btn ghost sm" type="submit">Add</button></form>
        </div>`)}
    </section>`;
}

/* ---------- settings (owner only) ---------- */

function SettingsTab({ say }) {
    const [s, setS] = useState(null), [busy, setBusy] = useState(false);
    useEffect(() => { (async () => { try { const r = await db.select("settings", "select=value&key=eq.site"); setS({ ...DEFAULT_SETTINGS, ...(r[0] ? r[0].value : {}) }); } catch (e) { say("error", explain(e)); } })(); }, []);
    if (!s) return html`<p>Loading\u2026</p>`;
    const set = (k, v) => setS(x => ({ ...x, [k]: v }));
    const save = async e => {
        e.preventDefault();
        const wa = String(s.whatsapp).replace(/[\s+()-]/g, "");
        if (!/^\d{8,15}$/.test(wa)) return say("error", "WhatsApp number: digits only, with the country code (for example 213550123456).");
        if (!/^https:\/\//.test(safeUrl(s.instagram))) return say("error", "Instagram address must start with https://");
        if (!/^\d{1,6}$/.test(String(s.homeFee))) return say("error", "Home delivery fee must be a whole number of dinars (0 for free).");
        const payments = (Array.isArray(s.payments) ? s.payments : String(s.payments).split("\n")).map(x => x.trim()).filter(Boolean);
        if (!payments.length) return say("error", "Add at least one payment method.");
        setBusy(true);
        try { await db.upsert("settings", { key: "site", value: { ...s, whatsapp: wa, homeFee: Number(s.homeFee), payments } }); clearCache(); say("ok", "Settings saved."); }
        catch (err) { say("error", explain(err)); }
        setBusy(false);
    };
    const pay = Array.isArray(s.payments) ? s.payments.join("\n") : s.payments;
    return html`<form class="ad-panel" onSubmit=${save} novalidate aria-labelledby="t-set"><h2 id="t-set">Business settings</h2>
        <div class="ad-grid">
            <${Field} label="WhatsApp number" id="st-wa" hint="Orders arrive here. Digits only, with the country code: 213550123456."><input id="st-wa" type="text" inputmode="numeric" value=${s.whatsapp} onInput=${e => set("whatsapp", e.target.value)} /><//>
            <${Field} label="Phone (shown on the site)" id="st-ph"><input id="st-ph" type="text" maxlength="40" value=${s.phone} onInput=${e => set("phone", e.target.value)} /><//>
            <${Field} label="E-mail" id="st-em"><input id="st-em" type="text" maxlength="120" value=${s.email} onInput=${e => set("email", e.target.value)} /><//>
            <${Field} label="Instagram address" id="st-ig"><input id="st-ig" type="text" maxlength="200" value=${s.instagram} onInput=${e => set("instagram", e.target.value)} /><//>
            <${Field} label="Location" id="st-lo"><input id="st-lo" type="text" maxlength="160" value=${s.location} onInput=${e => set("location", e.target.value)} /><//>
            <${Field} label="Home delivery fee (DZD)" id="st-fee" hint="0 = free delivery."><input id="st-fee" type="text" inputmode="numeric" value=${String(s.homeFee)} onInput=${e => set("homeFee", e.target.value.replace(/[^\d]/g, ""))} /><//>
        </div>
        <${Field} label="Opening hours text" id="st-hr"><input id="st-hr" type="text" maxlength="200" value=${s.hours} onInput=${e => set("hours", e.target.value)} /><//>
        <${Field} label="Payment methods (one per line)" id="st-pay"><textarea id="st-pay" rows="3" value=${pay} onInput=${e => set("payments", e.target.value)}></textarea><//>
        <div class="ad-actions"><button class="btn" type="submit" disabled=${busy}>${busy ? "Saving\u2026" : "Save settings"}</button></div>
    </form>`;
}

/* ---------- shell ---------- */

function Panel({ session, role, onOut }) {
    const [tab, setTab] = useState("products"), [cats, setCats] = useState([]), [flash, setFlash] = useState(null);
    const timer = useRef();
    const say = (kind, text) => { setFlash({ kind, text }); clearTimeout(timer.current); timer.current = setTimeout(() => setFlash(null), kind === "error" ? 9000 : 3500); };
    const loadCats = async () => { try { setCats(await db.select("categories", "select=*&order=position.asc,name.asc")); } catch (e) { say("error", explain(e)); } };
    useEffect(() => { loadCats(); }, []);
    const tabs = [["products", "Products"], ["categories", "Categories"], ["builder", "Box builder"], ...(role === "owner" ? [["settings", "Settings"]] : [])];

    return html`<div class="ad-shell">
        <header class="ad-top">
            <a class="logo" href="/admin/">CHOCOMAN <small>admin</small></a>
            <nav aria-label="Admin sections" class="ad-tabs">
                ${tabs.map(([k, t]) => html`<button type="button" key=${k} aria-current=${tab === k ? "page" : undefined} onClick=${() => setTab(k)}>${t}</button>`)}
            </nav>
            <div class="ad-who"><a class="link" href="/" target="_blank" rel="noopener">View shop<span class="vh"> (opens in a new tab)</span></a><span>${session.user.email} (${role})</span><button class="link" type="button" onClick=${onOut}>Sign out</button></div>
        </header>
        <${Flash} flash=${flash} />
        <main id="main" tabindex="-1">
            <h1 class="vh">Shop administration</h1>
            ${tab === "products" && html`<${ProductsTab} cats=${cats} say=${say} role=${role} />`}
            ${tab === "categories" && html`<${Categories} cats=${cats} reload=${loadCats} say=${say} />`}
            ${tab === "builder" && html`<${BuilderTab} say=${say} />`}
            ${tab === "settings" && role === "owner" && html`<${SettingsTab} say=${say} />`}
        </main>
    </div>`;
}

function App() {
    const [session, setSession] = useState(sb.getSession()), [role, setRole] = useState(null), [state, setState] = useState(session ? "checking" : "out");

    useEffect(() => {
        if (!session) { setState("out"); return; }
        (async () => {
            try {
                const r = await db.select("admins", `select=role&user_id=eq.${session.user.id}`);
                if (r[0]) { setRole(r[0].role); setState("in"); } else setState("denied");
            } catch (e) { if (e.status === 401) { setSession(null); setState("out"); } else setState("error"); }
        })();
    }, [session]);

    const out = async () => { await sb.signOut(); setSession(null); setRole(null); setState("out"); };

    if (!SITE.supabaseUrl || !SITE.supabaseKey) return html`<main class="ad-login" id="main"><h1>Not connected yet</h1><p>Open <code>js/config.js</code> and fill in <code>supabaseUrl</code> and <code>supabaseKey</code> (see docs/SETUP.md).</p></main>`;
    if (state === "out") return html`<${Login} onIn=${s => setSession(s)} />`;
    if (state === "checking") return html`<main class="ad-login" id="main"><p>Checking your account\u2026</p></main>`;
    if (state === "denied") return html`<main class="ad-login" id="main"><h1>No access</h1><p>You are signed in as ${session.user.email}, but this account has not been authorised to manage the shop. Ask the owner to add you.</p><button class="btn" type="button" onClick=${out}>Sign out</button></main>`;
    if (state === "error") return html`<main class="ad-login" id="main"><h1>Cannot reach the database</h1><p>Check your connection and reload the page.</p><button class="btn" type="button" onClick=${out}>Sign out</button></main>`;
    return html`<${Panel} session=${session} role=${role} onOut=${out} />`;
}

render(html`<${App} />`, document.getElementById("app"));
