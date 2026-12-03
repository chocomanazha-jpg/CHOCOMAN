/* One-off: converts the original hard-coded js/products.js into data/catalog.json and supabase/seed.sql.
   Kept in the repo for reference; you do not need to run it again after the first seed.
   Usage: node scripts/convert-legacy.mjs path/to/old/products.js */
import fs from "node:fs"; import vm from "node:vm";
const src = fs.readFileSync(process.argv[2], "utf8");
const ctx = {}; vm.createContext(ctx);
vm.runInContext(src + ";this.R={CONFIG,CATS,PRODUCTS,BOXES,BOX_SIZES,BONBONS};", ctx);
const { CONFIG, CATS, PRODUCTS, BOXES, BOX_SIZES, BONBONS } = ctx.R;
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const categories = Object.entries(CATS).map(([id, name], i) => ({ id, name, position: i + 1 }));
const products = PRODUCTS.map((p, i) => ({
  id: p.id, category: p.cat, name: p.name, description: p.desc, ingredients: p.ingredients,
  images: p.images.map(src => ({ src, alt: "" })),
  options: p.options.map(o => ({ id: slug(o.label), label: o.label, price: o.price })),
  featured: !!p.featured, visible: true, tone: p.tone, position: i + 1
}));
let pos = 0;
const builder = [
  ...BOXES.map(b => ({ id: b.id, kind: "box", name: b.name, note: b.desc, price: b.base, pieces: null, tone: b.tone, position: ++pos, active: true })),
  ...BOX_SIZES.map(s => ({ id: "size-" + s.n, kind: "size", name: s.n + " pieces", note: "", price: s.extra, pieces: s.n, tone: 1, position: ++pos, active: true })),
  ...BONBONS.map(b => ({ id: b.id, kind: "bonbon", name: b.name, note: b.note, price: b.price, pieces: null, tone: 1, position: ++pos, active: true }))
];
const settings = {
  whatsapp: CONFIG.whatsapp, phone: CONFIG.phone, email: CONFIG.email, location: CONFIG.location,
  hours: CONFIG.hours, instagram: CONFIG.instagram, homeFee: CONFIG.delivery.find(d => d.id === "home").fee,
  payments: CONFIG.payment.map(p => p.label)
};
const catalog = { categories, products, builder, settings, updated_at: "seed" };
fs.writeFileSync("data/catalog.json", JSON.stringify(catalog, null, 1) + "\n");
const q = v => v === null || v === undefined ? "null" : typeof v === "number" || typeof v === "boolean" ? String(v) : "'" + String(v).replace(/'/g, "''") + "'";
const j = v => q(JSON.stringify(v)) + "::jsonb";
let sql = "-- Seed data generated from the original products.js. Safe to re-run (never overwrites rows you have edited).\n\n";
sql += categories.map(c => `insert into public.categories (id,name,position) values (${q(c.id)},${q(c.name)},${c.position}) on conflict (id) do nothing;`).join("\n") + "\n\n";
sql += products.map(p => `insert into public.products (id,category,name,description,ingredients,images,options,featured,visible,tone,position) values (${q(p.id)},${q(p.category)},${q(p.name)},${q(p.description)},${q(p.ingredients)},${j(p.images)},${j(p.options)},${p.featured},${p.visible},${p.tone},${p.position}) on conflict (id) do nothing;`).join("\n") + "\n\n";
sql += builder.map(b => `insert into public.builder_options (id,kind,name,note,price,pieces,tone,position,active) values (${q(b.id)},${q(b.kind)},${q(b.name)},${q(b.note)},${b.price},${q(b.pieces)},${b.tone},${b.position},${b.active}) on conflict (id) do nothing;`).join("\n") + "\n\n";
sql += `insert into public.settings (key,value) values ('site',${j(settings)}) on conflict (key) do nothing;\n`;
fs.writeFileSync("supabase/seed.sql", sql);
console.log(`${categories.length} categories, ${products.length} products, ${builder.length} builder options`);
