// Audit of the location architecture in ./dist  (node audit.js)  exit 1 on ERROR
const fs = require("fs");
const path = require("path");
const { data, facts, decide } = require("./rules");

const DIST = path.join(__dirname, "dist");
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [];
const log = (l, w, m) => issues.push([l, w, m]);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const mainText = (h) => ((h.match(/<main[\s\S]*<\/main>/) || [h])[0]).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const hrefs = (h, from) => [...h.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => m[1]).filter((x) => !/^(https?:|tel:|mailto:|#)/.test(x))
  .map((x) => path.posix.normalize(path.posix.join(from, x)).replace(/\/+$/, "") || "/");

const cityPath = (c) => `/locations/${c.region}/${c.slug}/`;
const norm = (p) => p.replace(/\/+$/, "") || "/";
const withPage = data.cities.filter((c) => decide(c).type !== "none");
const without = data.cities.filter((c) => decide(c).type === "none");

// 1. Coverage: pages exist exactly where the rules say
for (const c of withPage) if (!read(cityPath(c))) log("ERROR", cityPath(c), "Rules say this city needs a page, but it is missing");
for (const c of without) if (read(cityPath(c))) log("ERROR", cityPath(c), "Page exists but the rules say this city should not have one");

// 2. Per-page checks + collect link graph
const inbound = new Map(), texts = {};
const titles = new Map(), descs = new Map();
const allPages = [];
(function walk(d, rel = "") { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.isDirectory()) walk(path.join(d, e.name), rel + "/" + e.name); else if (e.name === "index.html") allPages.push(rel || "/"); } })(DIST);

for (const p of allPages) {
  const h = read(p), w = p === "/" ? "/" : p + "/";
  const title = (h.match(/<title>([^<]*)/) || [])[1], desc = (h.match(/name="description" content="([^"]*)"/) || [])[1];
  if (!title) log("ERROR", w, "Missing title"); else { if (titles.has(title)) log("ERROR", w, `Duplicate title (also ${titles.get(title)})`); titles.set(title, w); if (title.length > 65) log("WARN", w, `Title length ${title.length}`); }
  if (!desc) log("ERROR", w, "Missing meta description"); else { if (descs.has(desc)) log("ERROR", w, `Duplicate description (also ${descs.get(desc)})`); descs.set(desc, w); }
  if (!h.includes(`rel="canonical" href="${data.domain}${w}"`)) log("ERROR", w, "Canonical missing or wrong");
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", w, "Needs exactly one H1");
  for (const t of hrefs(h, p)) {
    if (!fs.existsSync(path.join(DIST, t.replace(/^\//, ""), "index.html"))) log("ERROR", w, `Broken internal link: ${t}`);
    else inbound.set(t, (inbound.get(t) || new Set()).add(norm(p)));
  }
  texts[p] = mainText(h);
}

// 3. City pages: unique content, internal linking, availability honesty
const shingles = (t) => { const w = t.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(Boolean), s = new Set(); for (let i = 0; i < w.length - 2; i++) s.add(w.slice(i, i + 3).join(" ")); return s; };
const jac = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i || 1); };
const cityPages = withPage.filter((c) => read(cityPath(c)));
for (const c of cityPages) {
  const p = cityPath(c), h = read(p), w = p;
  if (facts(c) < data.rules.minUniqueFacts && !c.depot) log("ERROR", w, "Fewer unique facts than the rules require");
  const out = hrefs(h, norm(p));
  const hub = `/locations/${c.region}`;
  if (!out.includes(hub)) log("ERROR", w, "No link back to its region hub");
  const nbLinks = out.filter((l) => data.cities.some((x) => x.slug !== c.slug && norm(cityPath(x)) === l));
  const nbWithPage = c.neighbours.map((s) => data.cities.find((x) => x.slug === s)).filter((x) => x && decide(x).type !== "none").length;
  const wanted = Math.min(data.rules.minNeighbourLinks, nbWithPage);
  if (nbLinks.length < wanted) log("WARN", w, `Only ${nbLinks.length} link(s) to neighbouring city pages`);
  if (!(inbound.get(norm(p)) || new Set()).has(hub)) log("ERROR", w, "Region hub does not link to this page");
  const cats = out.filter((l) => l.startsWith("/equipment/") && l !== "/equipment");
  if (cats.length < data.categories.length) log("WARN", w, "Does not link to every equipment category");
  // honesty: non-depot pages must not claim "in stock at depot"
  if (!c.depot && /In stock at depot/.test(h)) log("ERROR", w, "Claims stock at a depot that does not exist here");
  if (!c.depot && !h.includes(c.deliveryFrom)) log("ERROR", w, "Does not say which depot supplies it");
}
// near-duplicate check between city pages
for (let i = 0; i < cityPages.length; i++) for (let k = i + 1; k < cityPages.length; k++) {
  const a = cityPages[i], b = cityPages[k];
  const sim = jac(shingles(texts[norm(cityPath(a))]), shingles(texts[norm(cityPath(b))]));
  if (sim >= data.rules.nearDuplicateThreshold) log("ERROR", `${a.slug} / ${b.slug}`, `Pages are ${(sim * 100).toFixed(0)}% similar (limit ${(data.rules.nearDuplicateThreshold * 100).toFixed(0)}%)`);
  else if (sim >= data.rules.nearDuplicateThreshold - 0.15) log("WARN", `${a.slug} / ${b.slug}`, `Pages are ${(sim * 100).toFixed(0)}% similar – getting close to the limit`);
}
// 4. Orphans (every page except home must be linked from somewhere)
for (const p of allPages) if (p !== "/" && !(inbound.get(norm(p)) || new Set()).size) log("ERROR", p + "/", "Orphan page: nothing links to it");
// 5. Cities without pages must still be reachable on their region hub
for (const c of without) { const h = read(`/locations/${c.region}/`); if (h && !h.includes(c.name)) log("ERROR", c.name, "City has no page and is not listed on its region hub"); }
if (!fs.existsSync(path.join(DIST, "sitemap.xml"))) log("ERROR", "sitemap.xml", "Missing");
else { const sm = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8"); for (const p of allPages) if (!sm.includes(`${data.domain}${p === "/" ? "/" : p + "/"}</loc>`)) log("ERROR", p + "/", "Not in sitemap.xml"); }

console.log(`\nLocation architecture audit – ${allPages.length} pages, ${cityPages.length} city pages, ${without.length} cities without a page\n`);
const e = issues.filter((i) => i[0] === "ERROR").length;
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
