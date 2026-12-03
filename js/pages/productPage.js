import { ready, catalogError } from "../site.js";
import { mountProduct } from "./product.js";

ready.then(s => {
    const detail = document.getElementById("detail");
    if (s.catalog) mountProduct(detail, document.getElementById("related")); else catalogError(detail);
});
