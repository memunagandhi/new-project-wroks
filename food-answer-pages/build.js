// Builds product answer pages from verified facts only  (node build.js)
// Outputs: dist/ site, output/verification-checklist.md, output/schema-review.md
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "products.json"), "utf8"));
const SHOP = D.shop.name;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => D.domain + p;
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const list = (a) => (a.length === 1 ? a[0] : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);

// A product is publishable only if every required fact is verified.
const ok = (f) => f && f.status === "verified" && f.value;
const blocked = (p) => D.required.filter((k) => !ok(p.facts[k]));
const live = D.products.filter((p) => !blocked(p).length);

const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const CSS = `:root{--bg:#fbf8f3;--ink:#2a2520;--mute:#6d655b;--line:#e6ddcf;--accent:#8a4b12}
@media(prefers-color-scheme:dark){:root{--bg:#171410;--ink:#f1ebe1;--mute:#a79d8f;--line:#2e2820;--accent:#e4a566}}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 Georgia,'Times New Roman',serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:820px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0}header a{color:var(--ink);text-decoration:none;font-weight:700;letter-spacing:.04em}
main{padding:20px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.4em 0}h2{font-size:1.25rem;margin:1.8em 0 .3em}a{color:var(--accent)}
.answer{font-size:1.05rem;margin:.2em 0 .6em}.meta,.crumbs{font:14px system-ui,sans-serif;color:var(--mute)}
table{border-collapse:collapse;width:100%;font:15px system-ui,sans-serif}th,td{border-bottom:1px solid var(--line);padding:8px 6px;text-align:left;vertical-align:top}th{width:34%;color:var(--mute);font-weight:600}
.pending{font:15px system-ui,sans-serif;background:color-mix(in srgb,var(--bg) 85%,var(--accent) 15%);padding:8px 12px;border-radius:8px}
.allergen{border:2px solid var(--accent);border-radius:10px;padding:10px 14px}.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px;padding:0;list-style:none}
.cards li{border:1px solid var(--line);border-radius:12px;padding:14px}.price{font:600 18px system-ui,sans-serif}
a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}`;

function layout({ p, title, description, body, schema = [], crumbs = [] }) {
  const bc = crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, to], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: abs(to) })) }] : [];
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${abs(p)}">
<link rel="stylesheet" href="${rel(p, "/assets/style.css")}">
${[...schema, ...bc].map(ld).join("\n")}
</head>
<body>
<header><div class="wrap"><a href="${rel(p, "/")}">${esc(SHOP)}</a></div></header>
<main class="wrap">
${crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([n, to], i) => (i < crumbs.length - 1 ? `<a href="${rel(p, to)}">${esc(n)}</a> › ` : esc(n))).join("")}</nav>` : ""}
${body}
</main>
</body>
</html>
`;
}

fs.rmSync(OUT, { recursive: true, force: true }); fs.rmSync(REP, { recursive: true, force: true });
const write = (root, r, d) => { const f = path.join(root, r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
write(OUT, "assets/style.css", CSS);
const sitemap = [];
const gbp = (n) => "£" + n.toFixed(2);

/* ---- product answer template: same questions, same order, direct answer first ---- */
function answerPage(p) {
  const f = p.facts, path_ = `/products/${p.slug}/`;
  const ing = f.ingredients.value, al = f.allergens.value, st = f.storage, sv = f.serving, sh = f.shipping.value;
  const pending = (label) => `<p class="pending">We are confirming this detail with the supplier. Please <a href="mailto:${D.shop.email}">email us</a> for ${label} before you order.</p>`;

  const allergenAnswer = al.contains.length
    ? `Contains ${list(al.contains)}.${al.mayContain.length ? ` May contain ${list(al.mayContain)}.` : ""}`
    : `No major allergen is an ingredient.${al.mayContain.length ? ` May contain ${list(al.mayContain)}.` : ""}`;
  const stAnswer = ok(st) ? st.value.unopened : null;
  const shAnswer = `${sh.method}, dispatched ${sh.dispatch} and delivered ${sh.delivery} (${sh.regions}).`;

  const qa = [
    ["What are the ingredients in " + p.name + "?", `${list(ing)}.`, ""],
    ["What allergens does " + p.name + " contain?", allergenAnswer, `<div class="allergen">${esc(al.note)}</div>`],
    ["How should I store " + p.name + "?", ok(st) ? stAnswer : "", ok(st) ? `<p><b>Once opened:</b> ${esc(st.value.opened)}</p>` : pending("storage advice")],
    ["How can I serve " + p.name + "?", ok(sv) ? `${sv.value[0]}.` : "", ok(sv) ? `<ul>${sv.value.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""],
    ["How is " + p.name + " shipped?", shAnswer, `<p>Delivery cost: ${esc(sh.cost)}.</p>`],
  ].filter((r) => r[1] || r[2]);

  const schema = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, sku: p.sku, description: p.summary, brand: { "@type": "Brand", name: p.brand },
    offers: { "@type": "Offer", url: abs(path_), price: p.price.toFixed(2), priceCurrency: "GBP", availability: p.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", seller: { "@type": "Organization", name: SHOP } },
  };
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: qa.filter((r) => r[1]).map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  const ver = Object.values(f).filter((x) => x.verifiedOn).map((x) => x.verifiedOn).sort().pop();

  write(OUT, path_.slice(1) + "index.html", layout({
    p: path_, title: cut(`${p.name} ${p.size} | Ingredients, storage, shipping | ${SHOP}`, 62),
    description: cut(`${p.name} (${p.size}): ingredients, allergens, storage, serving ideas and shipping details, checked against the supplier's specification. ${gbp(p.price)}.`, 158),
    crumbs: [["Home", "/"], [p.name, path_]], schema: [schema, faq],
    body: `<h1>${esc(p.name)}</h1>
<p class="answer">${esc(p.summary)} ${esc(p.size)} by ${esc(p.brand)}. <b>${gbp(p.price)}</b>${p.inStock ? ", in stock" : ", currently out of stock"}.</p>
<h2>Product fact sheet</h2>
<table><tbody>
<tr><th scope="row">Size</th><td>${esc(p.size)}</td></tr>
<tr><th scope="row">Brand</th><td>${esc(p.brand)}</td></tr>
<tr><th scope="row">Ingredients</th><td>${esc(list(ing))}</td></tr>
<tr><th scope="row">Allergens</th><td>${esc(allergenAnswer)}</td></tr>
<tr><th scope="row">Storage</th><td>${ok(st) ? esc(st.value.unopened) : "Being confirmed"}</td></tr>
<tr><th scope="row">Shipping</th><td>${esc(sh.method)}, ${esc(sh.regions)}</td></tr>
</tbody></table>
${qa.map(([q, a, extra]) => `<h2>${esc(q)}</h2>${a ? `<p class="answer">${esc(a)}</p>` : ""}${extra}`).join("\n")}
<p class="meta">Product details last checked against supplier information on ${ver}. If a label on the product differs from this page, follow the label and tell us.</p>
<p><a href="${rel(path_, "/")}">← All products</a></p>`,
  }));
  sitemap.push(path_);
  return { schema, qa };
}

for (const p of live) answerPage(p);

write(OUT, "index.html", layout({
  p: "/", title: `${SHOP} | Specialty food, with the facts up front`, description: cut(`Specialty food with ingredients, allergens, storage and shipping details checked against supplier information. ${live.length} products.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "Organization", name: SHOP, url: abs("/"), email: D.shop.email }],
  body: `<h1>Specialty food, with the facts up front</h1><p class="answer">Every product page shows ingredients, allergens, storage and shipping, checked against the supplier's own information.</p>
<ul class="cards">${live.map((p) => `<li><a href="${rel("/", `/products/${p.slug}/`)}"><b>${esc(p.name)}</b></a><br>${esc(p.size)}<br><span class="price">${gbp(p.price)}</span></li>`).join("")}</ul>`,
}));
sitemap.unshift("/");
write(OUT, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((p) => `  <url><loc>${abs(p)}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write(OUT, "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);

/* ---- 02 Verified facts checklist ---- */
const FIELDS = ["ingredients", "allergens", "storage", "serving", "shipping"];
write(REP, "verification-checklist.md", `# Verified facts checklist

A product page is published only when every **required** fact (${D.required.join(", ")}) is \`verified\` against an approved source. Facts older than ${D.staleAfterDays} days need re-checking. Today: ${TODAY}.

${D.products.map((p) => `## ${p.name} (${p.sku}) – ${blocked(p).length ? "NOT PUBLISHED" : "published"}
${blocked(p).length ? `Blocked by unverified required fact(s): **${blocked(p).join(", ")}**\n` : ""}
| Fact | Required | Status | Source | Verified on | Age (days) |
|---|---|---|---|---|---|
${FIELDS.map((k) => { const x = p.facts[k]; return `| ${k} | ${D.required.includes(k) ? "yes" : "no"} | ${x.status} | ${x.source} – ${D.sources[x.source] || "UNKNOWN SOURCE"} | ${x.verifiedOn || "—"} | ${x.verifiedOn ? days(x.verifiedOn, TODAY) : "—"} |`; }).join("\n")}
`).join("\n")}
## Before you mark a fact "verified"
- [ ] Compare the wording to the supplier specification or approved label proof, not to memory or an old listing.
- [ ] Allergens: check "contains" and "may contain" separately; copy the supplier's wording.
- [ ] Record the source id and the date you checked it.
- [ ] Never claim organic, gluten-free, vegan or similar unless the product has the matching certification recorded.
`);

/* ---- 03 Product schema review plan ---- */
write(REP, "schema-review.md", `# Product schema review plan

Schema must describe only what is visible on the page and what the approved data supports.

| Check | Rule |
|---|---|
| Fields used | name, sku, description, brand, offers (price, priceCurrency, availability, url, seller) |
| Not used | aggregateRating, review, gtin/mpn (no verified source yet), nutrition, "organic"/"vegan" properties |
| Price and availability | Must equal the visible price and stock status |
| FAQ | Each FAQ answer must appear on the page word for word |
| Blocked products | No page and no schema until required facts are verified |

## Current schema (generated)
${live.map((p) => `### ${p.name}\n\`\`\`json\n${JSON.stringify({ "@type": "Product", name: p.name, sku: p.sku, brand: p.brand, offers: { price: p.price.toFixed(2), priceCurrency: "GBP", availability: p.inStock ? "InStock" : "OutOfStock" } }, null, 2)}\n\`\`\``).join("\n\n")}

Review after every price or stock change, and test a sample page in Google's Rich Results Test.
`);
console.log(`Published ${live.length} of ${D.products.length} products (${D.products.filter((p) => blocked(p).length).map((p) => p.slug + " blocked by " + blocked(p).join("+")).join("; ") || "none blocked"}).`);
