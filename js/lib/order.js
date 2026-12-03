/* Builds the WhatsApp order message. Pure functions: easy to test, no DOM. */
import { fmt } from "./format.js";

/* e.g. CM-1129-7KQ3: short enough to read over the phone, no look-alike characters */
export function orderRef(now = new Date()) {
    const A = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const r = Array.from(crypto.getRandomValues(new Uint8Array(4)), b => A[b % A.length]).join("");
    return `CM-${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${r}`;
}

export function buildOrder({ brand, lines, subtotal, delivery, payment, form, ref }) {
    const home = delivery.id === "home";
    const total = subtotal + delivery.fee;

    const body = lines.flatMap((l, n) => [
        `${n + 1}. ${l.name}${l.variant ? " (" + l.variant + ")" : ""} x${l.qty} = ${fmt(l.total)}`,
        ...(l.custom ? [`   ${l.custom.pieces}`, ...(l.custom.msg ? [`   Card message: "${l.custom.msg}"`] : [])] : [])
    ]);

    const msg = [
        `New order for ${brand}`, `Order ref: ${ref}`, "",
        ...body, "",
        `Subtotal: ${fmt(subtotal)}`,
        `Delivery (${delivery.label}): ${delivery.fee ? fmt(delivery.fee) : "Free"}`,
        `Total: ${fmt(total)}`,
        `Payment: ${payment}`, "",
        `Name: ${form.name}`, `Phone: ${form.phone}`, `City: ${form.city}`,
        home ? `Address: ${form.address}` : "Pick up at the atelier"
    ];
    if (form.note) msg.push(`Note: ${form.note}`);
    return { text: msg.join("\n"), total };
}

export const waUrl = (number, text) => `https://wa.me/${number}${text ? "?text=" + encodeURIComponent(text) : ""}`;
