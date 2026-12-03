#!/usr/bin/env node
/* Local preview with the same rewrite Netlify uses (/product/<id>/ falls back to product.html).
   Usage: node scripts/dev-server.mjs [port]   then open http://localhost:8000 */
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".xml": "text/xml", ".txt": "text/plain" };
export function serve(port = 8000, root = ROOT) {
    return new Promise(res => {
        const srv = http.createServer((req, rsp) => {
            let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
            let f = path.join(root, p);
            if (!f.startsWith(root)) { rsp.writeHead(403); return rsp.end(); }
            if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
            if (!fs.existsSync(f) && p.startsWith("/product/")) f = path.join(root, "product.html");
            if (!fs.existsSync(f)) { rsp.writeHead(404, { "content-type": "text/plain" }); return rsp.end("Not found"); }
            rsp.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "cache-control": "no-cache" });
            fs.createReadStream(f).pipe(rsp);
        }).listen(port, () => res(srv));
    });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const s = await serve(Number(process.argv[2]) || 8000, process.argv[3] ? path.resolve(process.argv[3]) : ROOT); console.log("http://localhost:" + s.address().port); }
