/* Browser-side image pipeline for the admin page: phone photos (often 4-8 MB) become small responsive WebP files
   before upload, so customers on mobile data never download the original. */
import { storage, publicUrl } from "../js/lib/supabase.js";

const TARGETS = [480, 960, 1600];
const rand = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");

const toBlob = (canvas, type, q) => new Promise(res => canvas.toBlob(res, type, q));

export async function processImage(file) {
    if (!file.type.startsWith("image/")) throw new Error("That file is not an image.");
    if (file.size > 25 * 1024 * 1024) throw new Error("That photo is larger than 25 MB.");
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch { throw new Error("This image format is not supported by your browser. Use a JPG, PNG or WebP photo."); }
    if (bmp.width < 200) throw new Error("That photo is too small (under 200 pixels wide).");

    /* sizes smaller than the original, plus the original width capped at 1600: never upscale */
    const widths = [...new Set([...TARGETS.filter(w => w < bmp.width), Math.min(bmp.width, 1600)])];
    const out = [];
    let ext = "webp";

    for (const w of widths) {
        const h = Math.round(bmp.height * w / bmp.width);
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(bmp, 0, 0, w, h);
        let blob = await toBlob(c, "image/webp", 0.82);
        if (!blob || blob.type !== "image/webp") { ext = "jpg"; blob = await toBlob(c, "image/jpeg", 0.8); }   // very old Safari cannot encode WebP
        out.push({ w, blob });
    }
    bmp.close && bmp.close();
    return { widths, ext, variants: out };
}

/* uploads every size; returns the image record stored in products.images */
export async function uploadImage(file, alt = "") {
    const { widths, ext, variants } = await processImage(file);
    const id = rand(), done = [];
    try {
        for (const v of variants) { const p = `u/${id}-${v.w}.${ext}`; await storage.upload(p, v.blob); done.push(p); }
    } catch (e) { await storage.remove(done).catch(() => {}); throw e; }
    return { base: publicUrl(`u/${id}`), w: widths, ext, alt, bytes: variants.reduce((a, v) => a + v.blob.size, 0) };
}

/* storage paths belonging to an image record (only files THIS system uploaded; never hand-placed assets) */
export function filesOf(img) {
    const prefix = publicUrl("");
    if (!img || !img.base || !img.base.startsWith(prefix)) return [];
    const p = img.base.slice(prefix.length);
    return (img.w || []).map(w => `${p}-${w}.${img.ext || "webp"}`);
}

export const thumbOf = img => img.base ? `${img.base}-${img.w[0]}.${img.ext || "webp"}` : img.src;
