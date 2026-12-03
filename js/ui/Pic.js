import { html, useState, useEffect } from "../vendor/ui.js";
import { ROOT } from "../lib/catalog.js";

const abs = u => /^https?:\/\//i.test(u) ? u : new URL(u, ROOT).href;     // site-relative paths work from any page depth

/* uploaded photos are stored as three WebP sizes; hand-placed files in assets/images are a single file */
export const imageAttrs = img => {
    if (!img.base) return { src: abs(img.src) };
    const file = w => `${abs(img.base)}-${w}.${img.ext || "webp"}`;
    const mid = img.w.filter(w => w <= 960).pop() || img.w[0];          // default file: the largest size up to 960 px
    return { src: file(mid), srcset: img.w.map(w => `${file(w)} ${w}w`).join(", ") };
};

/* An image box with a toned placeholder panel behind it. If the file is missing the panel simply stays. */
export function Pic({ image, alt = "", tone = 1, class: cls = "", eager = false, sizes }) {
    const [bad, setBad] = useState(false);
    const key = image ? (image.base || image.src) : "";
    useEffect(() => setBad(false), [key]);

    const a = image && !bad ? imageAttrs(image) : null;
    return html`<div class=${("pic " + cls).trim()} data-t=${tone} aria-hidden=${alt ? undefined : "true"}>
        ${a && html`<img ...${a} sizes=${a.srcset ? sizes : undefined} alt=${alt} decoding="async"
            loading=${eager ? undefined : "lazy"} fetchpriority=${eager ? "high" : undefined} onError=${() => setBad(true)} />`}
    </div>`;
}
