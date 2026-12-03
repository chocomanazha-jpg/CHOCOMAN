import "../site.js";
import { DEFAULT_SETTINGS } from "../config.js";
import { getState } from "../lib/catalog.js";
import { isPhone } from "../lib/format.js";
import { waUrl } from "../lib/order.js";
import { validate } from "../lib/validate.js";

const cf = document.getElementById("contact-form");

cf.addEventListener("submit", e => {
    e.preventDefault();
    const v = n => cf.elements.namedItem(n).value.trim();

    const ok = validate(cf, {
        name: [v("name").length >= 2, "Enter your name."],
        phone: [isPhone(v("phone")), "Enter a valid phone number, e.g. 0550 00 00 00 or +33 6 12 34 56 78."],
        message: [v("message").length >= 10, "Write at least 10 characters."]
    });
    if (!ok) return;

    const number = (getState().catalog?.settings || DEFAULT_SETTINGS).whatsapp;
    window.open(waUrl(number, `Message from ${v("name")} (${v("phone")}):\n${v("message")}`), "_blank", "noopener");
    document.getElementById("cf-ok").textContent = "WhatsApp has opened with your message. Press send there to deliver it.";
    cf.reset();
});
