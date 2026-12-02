// Audit: source-checked claims, care guide briefs, category cross-links, structure.  (node audit.js)
const fs = require("fs");
const path = require("path");

const DIR = __dirname, DIST = path.join(DIR, "dist");
const H = JSON.parse(fs.readFileSync(path.join(DIR, "data", "hub.json"), "utf8"));
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const main = (h) => (h.match(/<main[\s\S]*<\/main>/) || [h])[0];
const text = (h) => main(h).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");

// words that make an environmental/sustainability claim
const ENV = /\b(sustainab\w*|eco[- ]?friendly|biodegradab\w*|compostable|low[- ]impact|carbon[- ](neutral|negative)|closed[- ]loop|uses less water|ethical(ly)?|planet[- ]friendly|green)\b/i;
const ABS = /\b(always|never|guaranteed?|100%|will not shrink|won't shrink|indestructible|forever)\b/i;
const slugs = new Set();

// ---- 1. Materials pillar
const pillar = read("/materials/");
if (!pillar) log("ERROR", "/materials/", "Pillar page missing");
for (const m of H.materials) {
  const w = `material ${m.slug}`;
  if (!m.care.wash || !m.care.dry || !m.care.iron) log("ERROR", w, "Care details incomplete (wash, dry, iron)");
  if (!m.properties.length) log("ERROR", w, "No properties listed");
  if (pillar && !pillar.includes(`id="${m.slug}"`)) log("ERROR", w, "Not on the pillar page");
  if (!m.categories.length) log("ERROR", w, "No category cross-link");
  for (const c of m.environmental) {
    if (c.status === "sourced" && !c.source) log("ERROR", w, `Claim marked sourced but has no source: "${c.claim}"`);
    const shown = pillar && text(pillar).includes(c.claim);
    if (shown && !(c.status === "sourced" && c.source)) log("ERROR", w, `Unsourced environmental claim is published: "${c.claim}"`);
    if (!shown && c.status !== "sourced") log("WARN", w, `Claim held back (no source): "${c.claim}"`);
  }
}
// ANY environmental wording anywhere on the site must be backed by a sourced claim in the data
const sourced = H.materials.flatMap((m) => m.environmental.filter((c) => c.status === "sourced" && c.source).map((c) => c.claim));
const allPages = ["/", "/materials/", ...H.guides.map((g) => `/care/${g.slug}/`)];
for (const p of allPages) {
  const h = read(p); if (!h) continue;
  // strip the shop name and the label note before scanning
  let t = text(h).replace(/Thread & Tide/g, "");
  const m = t.match(ENV);
  if (m && !sourced.some((s) => t.includes(s))) log("ERROR", p, `Environmental wording "${m[0]}" with no sourced claim behind it`);
  const a = t.match(ABS);
  if (a) log("ERROR", p, `Absolute wording "${a[0]}" – care advice should be hedged and defer to the label`);
}

// ---- 2. Care guides
for (const g of H.guides) {
  const p = `/care/${g.slug}/`, h = read(p), w = p;
  if (slugs.has(g.slug)) log("ERROR", w, "Duplicate slug"); slugs.add(g.slug);
  if (!h) { log("ERROR", w, "Guide page missing"); continue; }
  if (g.steps.length < 3) log("ERROR", w, "Fewer than 3 steps");
  if (!g.mistakes.length) log("ERROR", w, "No common mistakes section");
  if (!/care label/i.test(g.steps.join(" ") + text(h))) log("ERROR", w, "Does not defer to the care label");
  if (!/follow the care label/i.test(h)) log("ERROR", w, "Missing the care label notice");
  if (!text(h).includes(H.reviewer)) log("ERROR", w, "Missing reviewer line");
  // HowTo schema steps must equal the visible steps
  const ldj = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { log("ERROR", w, "Invalid JSON-LD"); return null; } }).filter(Boolean);
  const how = ldj.find((x) => x["@type"] === "HowTo");
  if (!how) log("ERROR", w, "No HowTo schema");
  else { if (how.step.length !== g.steps.length) log("ERROR", w, "HowTo step count differs from page"); for (const s of how.step) if (!text(h).includes(s.text)) log("ERROR", w, "HowTo step text not on the page"); }
  // material links resolve and the pillar links back to this guide
  for (const mname of g.materials) { if (!H.materials.find((m) => m.slug === mname)) log("ERROR", w, `Unknown material ${mname}`); if (!h.includes(`/#${mname}"`) && !h.includes(`materials/#${mname}`)) log("ERROR", w, `No link to the ${mname} section of the pillar`); }
  if (pillar && !pillar.includes(`care/${g.slug}/`)) log("ERROR", w, "Pillar does not link to this guide");
  for (const r of g.related) if (!h.includes(`${r}/`)) log("ERROR", w, `Missing related link to ${r}`);
  if (!ldj.length || (h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", w, "Needs one H1 and structured data");
  if (!h.includes(`rel="canonical" href="${H.domain}${p}"`)) log("ERROR", w, "Canonical wrong or missing");
}

// ---- 3. Category cross-link plan
const catLinkCount = Object.fromEntries(H.categories.map((c) => [c.slug, 0]));
const pages = [["/materials/", pillar], ...H.guides.map((g) => [`/care/${g.slug}/`, read(`/care/${g.slug}/`)])];
for (const [p, h] of pages) {
  if (!h) continue;
  const links = [...h.matchAll(/<a class="shop" href="([^"]+)">([^<]*)<\/a>/g)];
  const perCat = new Set();
  for (const [, href, anchor] of links) {
    const c = H.categories.find((x) => href === `${H.shop.shopBase}/${x.slug}/`);
    if (!c) { log("ERROR", p, `Shop link to an unknown category: ${href}`); continue; }
    perCat.add(c.slug);
    if (/^(click here|here|read more|shop now|link)$/i.test(anchor.trim())) log("ERROR", p, `Non-descriptive anchor "${anchor}"`);
    if (!anchor.toLowerCase().includes(c.name.toLowerCase().split(" ")[0])) log("WARN", p, `Anchor "${anchor}" does not name the category ${c.name}`);
  }
  perCat.forEach((s) => catLinkCount[s]++);
  if (p.startsWith("/care/") && (perCat.size < 1 || perCat.size > 2)) log("ERROR", p, `Guide links to ${perCat.size} categories (allowed 1–2)`);
  if (p.startsWith("/care/") && (h.match(/class="shop"/g) || []).length > 2 && perCat.size <= 2) log("WARN", p, "Many shop links on one page");
  // shop links must sit in the closing box, not inside the steps
  const steps = (h.match(/<ol>[\s\S]*?<\/ol>/) || [""])[0];
  if (/class="shop"/.test(steps)) log("ERROR", p, "Shop link placed inside the steps");
}
for (const c of H.categories) if (catLinkCount[c.slug] < 2) log("ERROR", `category ${c.slug}`, `Linked from only ${catLinkCount[c.slug]} hub page(s); need at least 2`);
// each guide's category must be consistent with its materials
for (const g of H.guides) for (const cs of g.categories) if (!H.categories.find((x) => x.slug === cs)) log("ERROR", g.slug, `Unknown category ${cs}`);

// ---- 4. Site-wide
const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
for (const p of allPages) if (!sm.includes(`${H.domain}${p}<`)) log("ERROR", "sitemap.xml", `Missing ${p}`);
const titles = new Map();
for (const p of allPages) {
  const h = read(p); if (!h) continue;
  const t = (h.match(/<title>([^<]*)/) || [])[1]; if (titles.has(t)) log("ERROR", p, "Duplicate title"); titles.set(t, p);
  for (const m of h.matchAll(/<a\b[^>]*href="([^"#]*)(?:#[^"]*)?"/g)) {
    const href = m[1]; if (!href || /^https?:/.test(href)) continue;
    const target = path.posix.normalize(path.posix.join(p, href)).replace(/\/+$/, "") || "/";
    if (!fs.existsSync(path.join(DIST, target, "index.html"))) log("ERROR", p, `Broken link ${href}`);
  }
}
const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\nCare hub audit – ${H.materials.length} materials, ${H.guides.length} guides\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
