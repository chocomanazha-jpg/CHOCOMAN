import { ready } from "../site.js";
import { mountFeatured } from "./shop.js";

ready.then(s => { if (s.catalog) document.querySelectorAll("[data-featured]").forEach(mountFeatured); });
