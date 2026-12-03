import { useState, useEffect } from "../vendor/ui.js";
import * as catalogStore from "../lib/catalog.js";
import * as cartStore from "../lib/cart.js";

/* Re-render when a store changes. The store may have changed between the first render and the moment
   the effect subscribes (effects run after paint), so state is re-read right after subscribing. */
export function useCatalogState() {
    const [s, set] = useState(catalogStore.getState());
    useEffect(() => {
        const off = catalogStore.subscribe(next => set(next));
        set(catalogStore.getState());
        return off;
    }, []);
    return s;
}

export function useCart() {
    const [, bump] = useState(0);
    useEffect(() => {
        const off = cartStore.subscribe(() => bump(n => n + 1));
        bump(n => n + 1);
        return off;
    }, []);
    return cartStore;
}
