import { ready, catalogError } from "../site.js";
import { mountShop } from "./shop.js";

ready.then(s => { const root = document.getElementById("shop-root"); if (s.catalog) mountShop(root); else catalogError(root); });
