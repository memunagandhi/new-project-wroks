// Builds the materials + care hub  (node build.js)
// Outputs: dist/ site, output/crosslink-plan.md (category cross-link plan), output/outstanding-claims.md
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
const H = JSON.parse(fs.readFileSync(path.join(DIR, "data", "hub.json"), "utf8"));
const NAME = H.shop.name;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => H.domain + p;
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const mat = Object.fromEntries(H.materials.map((m) => [m.slug, m]));
const guide = Object.fromEntries(H.guides.map((g) => [g.slug, g]));
const cat = Object.fromEntries(H.categories.map((c) => [c.slug, c]));
const TODAY = new Date().toISOString().slice(0, 10);

const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const A = (p, to, t) => `<a href="${rel(p, to)}">${esc(t)}</a>`;
// Category links go to the shop (external to the hub). Anchor text is descriptive, never "click here".
const shopUrl = (slug) => `${H.shop.shopBase}/${slug}/`;
const shopLink = (slug, text) => `<a class="shop" href="${shopUrl(slug)}">${esc(text)}</a>`;

const CSS = `:root{--bg:#f6f8f5;--ink:#1f2a24;--mute:#5d6b62;--line:#dbe3dc;--accent:#2f6f4f}
@media(prefers-color-scheme:dark){:root{--bg:#121714;--ink:#e8efe9;--mute:#9cae9f;--line:#27322b;--accent:#7fd0a1}}
*{box-sizing:border-box}body{margin:0;font:17px/1.7 Georgia,'Times New Roman',serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:780px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0;font:700 16px system-ui,sans-serif}header a{color:var(--ink);text-decoration:none}
main{padding:20px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.4em 0}h2{font-size:1.3rem;margin:1.8em 0 .3em}a{color:var(--accent)}
.crumbs,.meta{font:14px system-ui,sans-serif;color:var(--mute)}.note{border-left:4px solid var(--accent);padding:8px 14px;background:color-mix(in srgb,var(--bg) 88%,var(--accent) 12%);font:15px system-ui,sans-serif}
table{border-collapse:collapse;width:100%;font:15px system-ui,sans-serif}th,td{border-bottom:1px solid var(--line);padding:8px 6px;text-align:left;vertical-align:top}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;padding:0;list-style:none}.cards li{border:1px solid var(--line);border-radius:10px;padding:12px}
.shopbox{border:1px solid var(--line);border-radius:10px;padding:10px 14px;font:15px system-ui,sans-serif}a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}`;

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
<header><div class="wrap"><a href="${rel(p, "/")}">${esc(NAME)} · Materials and care</a></div></header>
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
const page = (p, o) => { write(OUT, p.replace(/^\//, "") + "index.html", layout({ p, ...o })); sitemap.push(p); };
const LABEL = `<p class="note">General care guidance. Please follow the care label on your garment, which takes priority over this page. ${esc(H.reviewer)}.</p>`;
// Only claims that carry a source are published.
const publishable = (m) => m.environmental.filter((c) => c.status === "sourced" && c.source);

/* ---- 01 Materials pillar ---- */
page("/materials/", {
  title: `Materials guide: cotton, linen, wool and lyocell | ${NAME}`,
  description: cut(`What cotton, linen, wool and lyocell are like to wear, and how to care for each. Links to detailed care guides and the matching shop categories.`, 158),
  crumbs: [["Home", "/"], ["Materials guide", "/materials/"]],
  schema: [{ "@context": "https://schema.org", "@type": "CollectionPage", name: `${NAME} materials guide`, url: abs("/materials/"), hasPart: H.materials.map((m) => ({ "@type": "WebPageElement", name: m.name, url: abs(`/materials/#${m.slug}`) })) }],
  body: `<h1>Materials guide</h1>
<p>The fibre a garment is made from affects how it feels, how long it lasts and how it should be washed. This guide covers four common materials and links each one to a care guide and to matching ${esc(NAME)} categories.</p>
${LABEL}
${H.materials.map((m) => `<h2 id="${m.slug}">${esc(m.name)}</h2>
<p>${esc(m.summary)}</p>
<ul>${m.properties.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<table><tbody><tr><th scope="row">Washing</th><td>${esc(m.care.wash)}</td></tr><tr><th scope="row">Drying</th><td>${esc(m.care.dry)}</td></tr><tr><th scope="row">Ironing</th><td>${esc(m.care.iron)}</td></tr></tbody></table>
${publishable(m).length ? `<ul>${publishable(m).map((c) => `<li>${esc(c.claim)} (source: ${esc(c.source)})</li>`).join("")}</ul>` : ""}
<p>Care guides: ${H.guides.filter((g) => g.materials.includes(m.slug)).map((g) => A("/materials/", `/care/${g.slug}/`, g.title)).join(" · ")}</p>
<p class="shopbox">Shop ${esc(m.name.toLowerCase())}: ${m.categories.map((c) => shopLink(c, `${cat[c].name} in ${m.name.toLowerCase()}`)).join(" · ")}</p>`).join("\n")}`,
});

/* ---- 02 Care guides ---- */
for (const g of H.guides) {
  const p = `/care/${g.slug}/`;
  page(p, {
    title: cut(`${g.title} | ${NAME}`, 60), description: cut(`${g.summary} Step-by-step, with common mistakes to avoid.`, 158),
    crumbs: [["Home", "/"], ["Materials guide", "/materials/"], [g.title, p]],
    schema: [{ "@context": "https://schema.org", "@type": "HowTo", name: g.title, description: g.summary, step: g.steps.map((s, i) => ({ "@type": "HowToStep", position: i + 1, text: s })) }],
    body: `<h1>${esc(g.title)}</h1>
<p>${esc(g.summary)}</p>
${LABEL}
<h2>Steps</h2><ol>${g.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>
<h2>Common mistakes</h2><ul>${g.mistakes.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
<h2>About the material${g.materials.length > 1 ? "s" : ""}</h2><p>${g.materials.map((m) => A(p, `/materials/#${m}`, `${mat[m].name}: properties and care`)).join(" · ")}</p>
<h2>Related care guides</h2><ul>${g.related.map((r) => `<li>${A(p, `/care/${r}/`, guide[r].title)}</li>`).join("")}</ul>
<p class="shopbox">Browse the range: ${g.categories.map((c) => shopLink(c, `${cat[c].name} at ${NAME}`)).join(" · ")}</p>`,
  });
}

page("/", {
  title: `${NAME} | Materials and garment care guides`, description: cut(`Understand what your clothes are made of and how to look after them: materials guide and ${H.guides.length} step-by-step care guides.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "Organization", name: NAME, url: H.shop.shopBase }],
  body: `<h1>Materials and garment care</h1>
<p>Plain-English guidance on what your clothes are made of and how to look after them, so they last longer.</p>
<p>${A("/", "/materials/", "Start with the materials guide")}</p>
<h2>Care guides</h2><ul class="cards">${H.guides.map((g) => `<li>${A("/", `/care/${g.slug}/`, g.title)}<br><small>${esc(g.summary)}</small></li>`).join("")}</ul>`,
});
write(OUT, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((p) => `  <url><loc>${abs(p)}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write(OUT, "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);

/* ---- 03 Category cross-link plan (generated from the data that drives the links) ---- */
const inbound = Object.fromEntries(H.categories.map((c) => [c.slug, []]));
for (const m of H.materials) m.categories.forEach((c) => inbound[c].push(`materials guide (${m.name})`));
for (const g of H.guides) g.categories.forEach((c) => inbound[c].push(`guide: ${g.title}`));
write(REP, "crosslink-plan.md", `# Category cross-link plan

Rules: each guide links to 1–2 shop categories where the content genuinely applies; anchor text names the category (never "click here"); links sit at the end of the page in a "Browse the range" box, not inside the steps; every category is linked from at least 2 hub pages.

## Guide → category
| Guide | Categories linked | Placement |
|---|---|---|
${H.guides.map((g) => `| ${g.title} | ${g.categories.map((c) => cat[c].name).join(", ")} | End box |`).join("\n")}

## Material → category
| Material | Categories linked |
|---|---|
${H.materials.map((m) => `| ${m.name} | ${m.categories.map((c) => cat[c].name).join(", ")} |`).join("\n")}

## Inbound links per category
| Category | Links from hub | Count |
|---|---|---|
${H.categories.map((c) => `| ${c.name} | ${inbound[c.slug].join("; ")} | ${inbound[c.slug].length} |`).join("\n")}
`);
const out = H.materials.flatMap((m) => m.environmental.filter((c) => !(c.status === "sourced" && c.source)).map((c) => ({ m: m.name, ...c })));
write(REP, "outstanding-claims.md", `# Outstanding claims (NOT published)

These statements have no cited source, so they are held back. Publish one only after you add a real source and change its status to "sourced".

${out.length ? out.map((c) => `- **${c.m}:** "${c.claim}" – ${c.status}`).join("\n") : "None."}
`);
console.log(`Built ${sitemap.length} pages (${H.guides.length} guides, ${H.materials.length} materials); ${out.length} environmental claims held back for missing sources.`);
