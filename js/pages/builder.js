import { html, render, useState } from "../vendor/ui.js";
import { fmt } from "../lib/format.js";
import { addCustom, customUnit } from "../lib/cart.js";
import { toast } from "../lib/toast.js";
import { useCatalogState } from "../ui/hooks.js";

function Builder({ b }) {
    const [boxId, setBoxId] = useState((b.boxes[1] || b.boxes[0]).id);
    const [sizeId, setSizeId] = useState((b.sizes[1] || b.sizes[0]).id);
    const [raw, setPicks] = useState({});
    const [msg, setMsg] = useState("");

    /* the catalogue can change under the customer (admin edit): fall back instead of breaking */
    const box = b.boxes.find(x => x.id === boxId) || b.boxes[0];
    const size = b.sizes.find(x => x.id === sizeId) || b.sizes[0];
    const picks = Object.fromEntries(b.bonbons.filter(x => raw[x.id] > 0).map(x => [x.id, raw[x.id]]));
    const filled = Object.values(picks).reduce((a, n) => a + n, 0);
    const left = size.pieces - filled;
    const used = b.bonbons.filter(x => picks[x.id]).map(x => [x, picks[x.id]]);
    const total = customUnit(box, size, used);

    const chooseSize = s => {                      // a smaller box drops the surplus picks
        let over = filled - s.pieces; const next = { ...picks };
        for (const k in next) while (over > 0 && next[k] > 0) { next[k]--; over--; }
        setPicks(next); setSizeId(s.id);
    };
    const step = (id, d) => {
        if (d > 0 && filled >= size.pieces) return;
        setPicks({ ...picks, [id]: Math.max(0, (picks[id] || 0) + d) });
    };
    const add = () => {
        if (left > 0) return;
        addCustom({ box: box.id, size: size.id, picks, msg: msg.trim() }, total);
        toast(`Custom ${box.name} box added to your cart`);
        const c = document.getElementById("cnt");
        if (c) { c.classList.remove("bump"); void c.offsetWidth; c.classList.add("bump"); }
    };

    return html`
        <div class="b-steps">
            <section aria-labelledby="b-h-box">
                <h2 id="b-h-box">Choose your box</h2>
                <div class="opts" id="b-box" role="group" aria-labelledby="b-h-box">
                    ${b.boxes.map(x => html`<button type="button" aria-pressed=${x === box} onClick=${() => setBoxId(x.id)}>
                        <b>${x.name}</b><span>${x.note}</span><em>${fmt(x.price)}</em></button>`)}
                </div>
            </section>

            <section aria-labelledby="b-h-size">
                <h2 id="b-h-size">Choose a size</h2>
                <div class="opts" id="b-size" role="group" aria-labelledby="b-h-size">
                    ${b.sizes.map(x => html`<button type="button" aria-pressed=${x === size} onClick=${() => chooseSize(x)}>
                        <b>${x.pieces} pieces</b><em>${x.price ? "+" + fmt(x.price) : "Included"}</em></button>`)}
                </div>
            </section>

            <section aria-labelledby="b-h-picks">
                <h2 id="b-h-picks">Choose your bonbons <small id="b-left" aria-live="polite">${left ? `${left} left to choose` : "Box is full"}</small></h2>
                <ul class="picks" id="b-picks">
                    ${b.bonbons.map(x => html`<li key=${x.id}>
                        <div><strong>${x.name}</strong><span>${x.note}</span></div>
                        <em>${fmt(x.price)}</em>
                        <div class="qty">
                            <button type="button" aria-label=${"Remove one " + x.name} disabled=${!picks[x.id]} onClick=${() => step(x.id, -1)}>\u2212</button>
                            <span>${picks[x.id] || 0}</span>
                            <button type="button" aria-label=${"Add one " + x.name} disabled=${left <= 0} onClick=${() => step(x.id, 1)}>+</button>
                        </div>
                    </li>`)}
                </ul>
            </section>

            <section aria-labelledby="b-h-msg">
                <h2 id="b-h-msg">Add a message</h2>
                <label class="fld" for="b-msg">
                    Printed on a card inside the box (optional)
                    <textarea id="b-msg" maxlength="120" rows="3" placeholder="For Amine, with love" value=${msg} onInput=${e => setMsg(e.target.value)}></textarea>
                </label>
                <small id="b-cnt">${msg.length} / 120</small>
            </section>
        </div>

        <aside class="b-sum" aria-labelledby="b-h-sum">
            <h2 id="b-h-sum">Your creation</h2>
            <div id="b-prev"><div class="box-prev" aria-hidden="true" style=${`--c:${size.pieces === 6 ? 3 : 6}`}>
                ${Array.from({ length: size.pieces }, (_, i) => html`<i class=${i < filled ? "on" : ""}></i>`)}
            </div></div>
            <dl id="b-lines">
                <div><dt>${box.name} box, ${size.pieces} pieces</dt><dd>${fmt(box.price + size.price)}</dd></div>
                ${used.map(([x, n]) => html`<div><dt>${x.name} x${n}</dt><dd>${fmt(n * x.price)}</dd></div>`)}
            </dl>
            <div class="sum tot"><span>Total</span><strong id="b-tot" aria-live="polite">${fmt(total)}</strong></div>
            <button class="btn" id="b-add" type="button" disabled=${left > 0} onClick=${add}>${left > 0 ? `Choose ${left} more` : "Add to cart"}</button>
        </aside>`;
}

function App() {
    const { catalog } = useCatalogState();
    if (!catalog) return html`<p class="dr-msg">Loading the box builder\u2026</p>`;
    const b = catalog.builder;
    if (!b.boxes.length || !b.sizes.length || !b.bonbons.length)
        return html`<p class="dr-msg">The box builder is not available right now. Message us on WhatsApp and we will make your box by hand.</p>`;
    return html`<${Builder} b=${b} />`;
}

export function mountBuilder(root) { render(html`<${App} />`, root); }
