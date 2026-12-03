import { ready, catalogError } from "../site.js";
import { mountBuilder } from "./builder.js";

ready.then(s => { const root = document.getElementById("builder"); if (s.catalog) mountBuilder(root); else catalogError(root); });
