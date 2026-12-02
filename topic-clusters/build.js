// Builds every cluster in ./clusters into ./dist  (usage: node build.js)
// Each cluster = pillar (hub) page + supporting articles + a topic map / internal link map page.
// All links are relative, so the output works on any host or sub-path.
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clusters = fs.readdirSync(path.join(DIR, "clusters")).filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(fs.readFileSync(path.join(DIR, "clusters", f), "utf8")));

const CSS = `:root{--ink:#1d2430;--mute:#5f6b7a;--line:#e0e4ea;--accent:#2f5fd0;--bg:#f7f8fa}
@media(prefers-color-scheme:dark){:root{--ink:#e8edf3;--mute:#9aa7b6;--line:#2a3340;--accent:#8fa8ff;--bg:#10151c}}
*{box-sizing:border-box}body{margin:0;font:17px/1.7 Georgia,'Times New Roman',serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:760px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0;font:600 15px system-ui,sans-serif}
header a{text-decoration:none;color:var(--ink)}main{padding:24px 0 56px}h1{font:700 2rem/1.2 system-ui,sans-serif;margin:.3em 0}
h2{font:600 1.25rem system-ui,sans-serif;margin:1.8em 0 .3em}a{color:var(--accent)}
.crumbs,.meta{font:14px system-ui,sans-serif;color:var(--mute)}.stage{font:600 12px system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:var(--accent)}
.next,.product{border:1px solid var(--line);border-radius:12px;padding:14px 16px;margin:28px 0;background:color-mix(in srgb,var(--bg) 90%,var(--accent) 10%);font-family:system-ui,sans-serif}
.related{font-family:system-ui,sans-serif}ol.path{padding-left:0;list-style:none;counter-reset:n}
ol.path li{counter-increment:n;border-bottom:1px solid var(--line);padding:12px 0 12px 38px;position:relative}
ol.path li::before{content:counter(n);position:absolute;left:0;top:12px;width:26px;height:26px;border-radius:50%;background:var(--accent);color:#fff;font:600 13px/26px system-ui;text-align:center}
ol.path a{font:600 1.05rem system-ui,sans-serif;text-decoration:none}table{border-collapse:collapse;width:100%;font:14px system-ui,sans-serif}
th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}th{background:color-mix(in srgb,var(--bg) 85%,var(--ink) 15%)}`;

function page({ depth, title, description, site, body, crumbs = "" }) {
  const up = "../".repeat(depth);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="stylesheet" href="${up}assets/style.css">
</head>
<body>
<header><div class="wrap"><a href="${depth ? "../".repeat(Math.max(depth - 1, 0)) || "./" : "./"}">${esc(site)}</a></div></header>
<main class="wrap">
${crumbs}
${body}
</main>
</body>
</html>
`;
}
const blocks = (arr) => arr.map((b) => `<h2>${esc(b.h)}</h2>${b.p ? `<p>${esc(b.p)}</p>` : ""}${b.bullets ? `<ul>${b.bullets.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}`).join("\n");
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");

fs.rmSync(OUT, { recursive: true, force: true });
const write = (rel, data) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
write("assets/style.css", CSS);

for (const c of clusters) {
  const bySlug = Object.fromEntries(c.articles.map((a) => [a.slug, a]));

  // Hub (pillar) page: depth 1 -> dist/<id>/index.html
  write(`${c.id}/index.html`, page({
    depth: 1, site: c.site, title: cut(c.title, 60), description: cut(c.description, 158),
    body: `<h1>${esc(c.title)}</h1>
<p class="meta">For: ${esc(c.audience)}<br>${esc(c.reviewer)}</p>
<p>${esc(c.pillar.intro)}</p>
${blocks(c.pillar.sections)}
<h2>The guide, step by step</h2>
<ol class="path">${c.articles.map((a) => `<li><span class="stage">${esc(a.stage)}</span><br><a href="./${a.slug}/">${esc(a.title)}</a><br>${esc(a.summary)}</li>`).join("")}</ol>
<p class="meta"><a href="./map/">View the topic map and internal link map</a></p>`,
  }));

  // Supporting articles: depth 2 -> dist/<id>/<slug>/index.html
  for (const a of c.articles) {
    const pl = c.productLink && c.productLink.allowedTypes.includes(a.type)
      ? `<div class="product"><b>Evaluating ${esc(c.productLink.name)}?</b> <a class="product-link" href="${esc(c.productLink.url)}" rel="noopener">${esc(c.productLink.text)}</a></div>` : "";
    write(`${c.id}/${a.slug}/index.html`, page({
      depth: 2, site: c.site, title: cut(`${a.title} | ${c.site}`, 62), description: cut(a.summary, 158),
      crumbs: `<nav class="crumbs"><a href="../../">Home</a> › <a href="../">${esc(c.title)}</a> › ${esc(a.stage)}</nav>`,
      body: `<div class="stage">${esc(a.stage)}</div><h1>${esc(a.title)}</h1>
<p class="meta">${esc(c.reviewer)}</p>
<p>${esc(a.summary)}</p>
${blocks(a.body)}
${pl}
<div class="next"><b>Next step:</b> <a href="../${a.next.to}/">${esc(a.next.text)} →</a></div>
<div class="related"><h2>Related reading</h2><ul>${a.related.map((s) => `<li><a href="../${s}/">${esc(bySlug[s].title)}</a></li>`).join("")}</ul>
<p><a href="../">← Back to the full guide</a></p></div>`,
    }));
  }

  // Topic map + internal link map: depth 2 -> dist/<id>/map/index.html
  const inbound = Object.fromEntries(c.articles.map((a) => [a.slug, new Set(["(hub)"])]));
  for (const a of c.articles) { inbound[a.next.to]?.add(a.slug); a.related.forEach((s) => inbound[s]?.add(a.slug)); }
  write(`${c.id}/map/index.html`, page({
    depth: 2, site: c.site, title: cut(`Topic map | ${c.site}`, 60), description: `Topic map and internal link map for ${c.title}.`,
    crumbs: `<nav class="crumbs"><a href="../../">Home</a> › <a href="../">${esc(c.title)}</a> › Map</nav>`,
    body: `<h1>Topic map and link map</h1>
<h2>Topic map</h2>
<p>Hub: <a href="../">${esc(c.title)}</a></p>
<table><tr><th>Stage</th><th>Article</th><th>Type</th></tr>${c.articles.map((a) => `<tr><td>${esc(a.stage)}</td><td><a href="../${a.slug}/">${esc(a.title)}</a></td><td>${esc(a.type)}</td></tr>`).join("")}</table>
<h2>Internal link map</h2>
<table><tr><th>Page</th><th>Links out to</th><th>Linked from</th></tr>
<tr><td>Hub</td><td>${c.articles.map((a) => esc(a.stage)).join(", ")}</td><td>all articles</td></tr>
${c.articles.map((a) => `<tr><td>${esc(a.stage)}</td><td>Hub, ${esc(bySlug[a.next.to].stage)} (next step)${a.related.map((s) => ", " + esc(bySlug[s].stage)).join("")}</td><td>Hub${[...inbound[a.slug]].filter((x) => x !== "(hub)").map((s) => ", " + esc(bySlug[s].stage)).join("")}</td></tr>`).join("")}</table>`,
  }));
}

write("index.html", page({
  depth: 0, site: "Topic clusters", title: "Topic clusters", description: "Two sample topic clusters: inventory software buying and home renovation planning.",
  body: `<h1>Topic clusters</h1><ul>${clusters.map((c) => `<li><a href="./${c.id}/">${esc(c.title)}</a><br><small>${esc(c.description)}</small></li>`).join("")}</ul>`,
}));
console.log(`Built ${clusters.length} clusters: ${clusters.map((c) => `${c.id} (${c.articles.length + 2} pages)`).join(", ")} -> dist/`);
