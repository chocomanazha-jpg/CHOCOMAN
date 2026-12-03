/* Shared form validation: writes messages into the element named by aria-describedby, sets aria-invalid,
   focuses the first problem. rules = { fieldName: [isValid, message] } */
export function validate(form, rules) {
    let first = null;
    for (const name in rules) {
        const [ok, msg] = rules[name];
        const el = form.elements.namedItem(name);
        const er = document.getElementById(el.getAttribute("aria-describedby"));
        if (er) er.textContent = ok ? "" : msg;
        el.setAttribute("aria-invalid", String(!ok));
        if (!ok && !first) first = el;
    }
    if (first) first.focus();
    return !first;
}
