// Content-cluster audit for ./dist   (usage: node audit.js)  exit 1 on any ERROR
const fs = require("fs");
const path = require("path");

const DIR = __dirname, DIST = path.join(DIR, "dist");
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const clusters = fs.readdirSync(path.join(DIR, "clusters")).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(fs.readFileSync(path.join(DIR, "clusters", f), "utf8")));
const issues = [];
const err = (where, msg) => issues.push(["ERROR", where, msg]);
const warn = (where, msg) => issues.push(["WARN", where, msg]);

const read = (rel) => { const f = path.join(DIST, rel, "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
// resolve relative hrefs against a page dir; return the target dir (relative to dist) or null for external
const links = (html, fromRel) => [...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => m[1])
  .filter((h) => !/^(https?:|mailto:|tel:|#)/.test(h))
  .map((h) => path.posix.normalize(path.posix.join(fromRel || ".", h)).replace(/\/$/, "").replace(/^\.$/, ""));

for (const c of clusters) {
  const hubRel = c.id, hub = read(hubRel);
  if (!hub) { err(hubRel, "Hub page missing"); continue; }
  const hubLinks = links(hub, hubRel);
  const titles = new Set();

  for (const a of c.articles) {
    const rel = `${c.id}/${a.slug}`, html = read(rel);
    if (!html) { err(rel, "Article page missing"); continue; }
    const out = links(html, rel);
    const where = "/" + rel + "/";

    // hub <-> spoke
    if (!hubLinks.includes(rel)) err(where, "Hub does not link to this article");
    if (!out.includes(hubRel)) err(where, "Article does not link back to the hub");
    // path continuity
    if (!out.includes(`${c.id}/${a.next.to}`)) err(where, "Missing next-step link");
    if (!/class="next"/.test(html)) err(where, "No next-step block");
    // sideways links
    const sibs = out.filter((l) => l !== hubRel && l !== rel && l.startsWith(c.id + "/") && !l.endsWith("/map"));
    if (new Set(sibs).size < 2) warn(where, "Fewer than 2 links to sibling articles");
    // reviewer line
    if (c.reviewer && !html.includes(c.reviewer)) err(where, "Missing reviewer line");
    // length / duplicates
    const words = html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
    if (words < 150) warn(where, `Thin content (${words} words)`);
    const t = (html.match(/<title>([^<]*)/) || [])[1];
    if (titles.has(t)) err(where, "Duplicate title"); titles.add(t);
    if ((html.match(/<h1[\s>]/g) || []).length !== 1) err(where, "Needs exactly one H1");

    // product link rules
    const pl = (html.match(/class="product-link"/g) || []).length;
    if (c.productLink) {
      const allowed = c.productLink.allowedTypes.includes(a.type);
      if (pl > 1) err(where, `${pl} product links (max 1)`);
      if (!allowed && pl) err(where, `Product link in a "${a.type}" article (allowed only in: ${c.productLink.allowedTypes.join(", ")})`);
      const mainHtml = (html.match(/<main[\s\S]*<\/main>/) || [html])[0]; // site header branding is not a product pitch
      if (!allowed && mainHtml.includes(c.productLink.name)) err(where, `Product name "${c.productLink.name}" mentioned in an educational article`);
    } else if (pl) err(where, "Product link in a cluster with no product link rules");
  }
  // orphans & broken next/related slugs
  const slugs = new Set(c.articles.map((a) => a.slug));
  for (const a of c.articles) for (const s of [a.next.to, ...a.related]) if (!slugs.has(s)) err(`${c.id}/${a.slug}`, `References unknown article "${s}"`);
  const linked = new Set(c.articles.flatMap((a) => [a.next.to, ...a.related]));
  for (const a of c.articles) if (!linked.has(a.slug)) warn(`${c.id}/${a.slug}`, "No sibling article links to this one (only the hub does)");
  if (!read(`${c.id}/map`)) err(c.id, "Map page missing");
}

console.log(`\nCluster audit – ${clusters.length} clusters\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
