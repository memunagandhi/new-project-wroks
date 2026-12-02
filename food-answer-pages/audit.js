// Audit: every published statement must trace to a verified fact; schema must match the page.  (node audit.js)
const fs = require("fs");
const path = require("path");

const DIR = __dirname, DIST = path.join(DIR, "dist");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "products.json"), "utf8"));
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const text = (h) => ((h.match(/<main[\s\S]*<\/main>/) || [h])[0]).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const FACTS = ["ingredients", "allergens", "storage", "serving", "shipping"];

// ---- 1. Source data: verified facts checklist
for (const p of D.products) {
  const blockedBy = [];
  for (const k of FACTS) {
    const f = p.facts[k], req = D.required.includes(k), w = `${p.slug} · ${k}`;
    if (!f) { log("ERROR", w, "Fact missing from data"); continue; }
    if (!D.sources[f.source]) log("ERROR", w, `Unknown source id "${f.source}"`);
    if (f.status === "verified") {
      if (!f.verifiedOn) log("ERROR", w, "Verified fact has no verification date");
      else {
        if (f.verifiedOn > TODAY) log("ERROR", w, "Verification date is in the future");
        if (days(f.verifiedOn, TODAY) > D.staleAfterDays) log("WARN", w, `Verified ${days(f.verifiedOn, TODAY)} days ago (limit ${D.staleAfterDays}) – re-check`);
      }
      if (!f.value) log("ERROR", w, "Verified fact has no value");
    } else if (f.status === "pending") { if (req) blockedBy.push(k); else log("WARN", w, "Optional fact still pending"); }
    else log("ERROR", w, `Unknown status "${f.status}"`);
  }
  const page = read(`/products/${p.slug}/`);
  if (blockedBy.length) {
    log("WARN", p.slug, `Not publishable: required fact(s) unverified: ${blockedBy.join(", ")}`);
    if (page) log("ERROR", p.slug, "A page exists although required facts are unverified");
    continue;
  }
  if (!page) { log("ERROR", p.slug, "Publishable product has no page"); continue; }
  const w = `/products/${p.slug}/`, t = text(page);

  // ---- 2. Page content = verified data
  for (const i of p.facts.ingredients.value) if (!t.includes(i)) log("ERROR", w, `Ingredient "${i}" not on the page`);
  const al = p.facts.allergens.value;
  for (const a of [...al.contains, ...al.mayContain]) if (!t.includes(a)) log("ERROR", w, `Allergen "${a}" not on the page`);
  if (!t.includes(al.note)) log("ERROR", w, "Allergen note missing");
  if (/<div class="allergen">/.test(page) === false) log("ERROR", w, "Allergen block missing");
  // allergens shown must not exceed the data (nothing invented)
  const known = ["wheat", "gluten", "milk", "egg", "peanut", "nut", "sesame", "soy", "fish", "celery", "mustard", "lupin", "mollus", "crustacea", "sulphur"];
  const dataAl = (al.contains.concat(al.mayContain, [al.note])).join(" ").toLowerCase();
  const answer = (page.match(/<h2>What allergens[\s\S]*?<p class="answer">([^<]*)/) || [])[1] || "";
  for (const k of known) if (answer.toLowerCase().includes(k) && !dataAl.includes(k)) log("ERROR", w, `Allergen answer mentions "${k}" which is not in the verified data`);
  if (p.facts.storage.status === "verified") { if (!t.includes(p.facts.storage.value.unopened) || !t.includes(p.facts.storage.value.opened)) log("ERROR", w, "Storage text differs from verified data"); }
  else if (!/confirming this detail/.test(page)) log("ERROR", w, "Pending storage fact is not flagged as being confirmed");
  else log("WARN", w, "Storage is still being confirmed – page shows a notice");
  const sh = p.facts.shipping.value;
  for (const v of [sh.method, sh.dispatch, sh.delivery, sh.regions, sh.cost]) if (!t.includes(v)) log("ERROR", w, `Shipping detail "${v}" differs from data`);
  // price
  if (!t.includes("£" + p.price.toFixed(2))) log("ERROR", w, "Visible price missing or different");

  // ---- 3. Answer template: same questions, same order, direct answer first
  const qs = [...page.matchAll(/<h2>([^<]*\?)<\/h2>(<p class="answer">|<div|<p|<ul)/g)];
  const got = qs.map((m) => m[1]);
  if (got.length < 4) log("ERROR", w, `Only ${got.length} question headings`);
  if (!/ingredients/i.test(got[0] || "")) log("ERROR", w, "First question should be about ingredients");
  if (!/allergen/i.test(got[1] || "")) log("ERROR", w, "Second question should be about allergens");
  for (const m of page.matchAll(/<h2>([^<]*\?)<\/h2>(<p class="answer">)?/g)) if (!m[2] && !/store|serve/i.test(m[1])) log("WARN", w, `"${m[1]}" has no direct answer paragraph`);

  // ---- 4. Claims linter and restricted claims
  const tl = t.toLowerCase().replace(/best before/g, ""); // "best before" is a legal date label, not a claim
  for (const [term, certKey] of Object.entries(D.restrictedClaims)) {
    if (new RegExp(`\\b${term}\\b`, "i").test(tl)) {
      if (!certKey || !(p.certifications || []).includes(certKey)) log("ERROR", w, `Unsupported claim "${term}" (needs ${certKey ? `certification "${certKey}"` : "removal"})`);
    }
  }

  // ---- 5. Product schema review
  const blocks = [...page.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { log("ERROR", w, "Invalid JSON-LD"); return null; } }).filter(Boolean);
  const prod = blocks.find((b) => b["@type"] === "Product"), faq = blocks.find((b) => b["@type"] === "FAQPage");
  if (!prod) log("ERROR", w, "No Product schema");
  else {
    for (const bad of ["aggregateRating", "review", "gtin", "gtin13", "mpn"]) if (bad in prod) log("ERROR", w, `Product schema contains "${bad}" with no verified source`);
    if (prod.name !== p.name || prod.sku !== p.sku) log("ERROR", w, "Schema name/sku differ from data");
    const o = prod.offers || {};
    if (o.price !== p.price.toFixed(2) || o.priceCurrency !== "GBP") log("ERROR", w, "Schema price differs from data");
    if (o.availability !== (p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock")) log("ERROR", w, "Schema availability differs from stock status");
    if (!t.includes(prod.name) || !t.includes(prod.sku === undefined ? "" : "")) log("ERROR", w, "Schema name not visible");
    if (o.url !== D.domain + w) log("ERROR", w, "Offer URL differs from page URL");
  }
  if (!faq) log("ERROR", w, "No FAQ schema");
  else for (const q of faq.mainEntity) { if (!t.includes(q.acceptedAnswer.text)) log("ERROR", w, `FAQ answer for "${q.name}" is not on the page word for word`); }
  if (!page.includes(`rel="canonical" href="${D.domain}${w}"`)) log("ERROR", w, "Canonical missing or wrong");
  if ((page.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", w, "Needs exactly one H1");
  if (!/last checked against supplier information on \d{4}-\d{2}-\d{2}/.test(page)) log("ERROR", w, "Missing 'last checked' date");
}
const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
for (const p of D.products) { const inMap = sm.includes(`/products/${p.slug}/<`); const pub = !!read(`/products/${p.slug}/`); if (inMap !== pub) log("ERROR", "sitemap.xml", `${p.slug}: sitemap and published state disagree`); }

const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\nProduct answer audit – ${D.products.length} products\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
