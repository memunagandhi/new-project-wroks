// Technical SEO + GEO + performance/accessibility-basics audit of ./dist  (node audit.js)
// Prints MEASURED numbers (page weight etc.) and checks; speed targets are NOT measured here.
const fs = require("fs");
const path = require("path");

const DIST = path.join(__dirname, "dist");
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const DOMAIN = "https://www.example-atelier.com";
const CORE = ["/", "/lookbook/", "/atelier/", "/inquiries/"];
const NOINDEX = ["/thank-you/", "/404.html"];

const fileOf = (p) => path.join(DIST, p.endsWith("/") ? p + "index.html" : p);
const norm = (p) => (p === "/" ? "/" : p.replace(/\/+$/, "") + "/");
const hrefsOf = (h, from) => [...h.matchAll(/<a\b[^>]*href="([^"#]+)[^"]*"/g)].map((m) => m[1]).filter((x) => !/^(https?:|mailto:|tel:)/.test(x))
  .map((x) => (x.startsWith("/") ? x : path.posix.normalize(path.posix.join(from.endsWith("/") ? from : path.posix.dirname(from) + "/", x))))
  .map(norm);

const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
const smUrls = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(DOMAIN, ""));
const robots = fs.existsSync(path.join(DIST, "robots.txt")) ? fs.readFileSync(path.join(DIST, "robots.txt"), "utf8") : "";
if (!sm) log("ERROR", "sitemap.xml", "Missing");
if (!robots) log("ERROR", "robots.txt", "Missing");
else { if (!/^Sitemap:/mi.test(robots)) log("ERROR", "robots.txt", "No Sitemap line"); if (/^Disallow:\s*\/\s*$/mi.test(robots)) log("ERROR", "robots.txt", "Blocks the whole site"); }
if (smUrls.length !== CORE.length) log("ERROR", "sitemap.xml", `Expected ${CORE.length} URLs, found ${smUrls.length}`);
for (const m of sm.matchAll(/<lastmod>([^<]+)</g)) if (!/^\d{4}-\d{2}-\d{2}$/.test(m[1])) log("ERROR", "sitemap.xml", `Bad lastmod "${m[1]}"`);
if ((sm.match(/<lastmod>/g) || []).length !== smUrls.length) log("ERROR", "sitemap.xml", "Every URL needs a lastmod");

const titles = new Map(), descs = new Map(), graph = {}, weights = [];
for (const p of [...CORE, ...NOINDEX]) {
  const f = fileOf(p);
  if (!fs.existsSync(f)) { log("ERROR", p, "Page file missing"); continue; }
  const h = fs.readFileSync(f, "utf8"), core = CORE.includes(p);
  weights.push([p, Buffer.byteLength(h)]);

  // --- SEO basics
  const title = (h.match(/<title>([^<]*)/) || [])[1], desc = (h.match(/name="description" content="([^"]*)"/) || [])[1];
  if (!title) log("ERROR", p, "Missing title"); else { if (titles.has(title)) log("ERROR", p, "Duplicate title"); titles.set(title, p); if (title.length > 65) log("WARN", p, `Long title (${title.length})`); }
  if (!desc) log("ERROR", p, "Missing description"); else { if (descs.has(desc)) log("ERROR", p, "Duplicate description"); descs.set(desc, p); if (desc.length < 70 || desc.length > 165) log("WARN", p, `Description length ${desc.length}`); }
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", p, "Needs exactly one H1");
  const canon = (h.match(/rel="canonical" href="([^"]+)"/) || [])[1];
  if (core) { if (canon !== DOMAIN + p) log("ERROR", p, `Canonical "${canon}" should be ${DOMAIN + p}`); if (!smUrls.includes(p)) log("ERROR", p, "Not in sitemap"); }
  else { if (!/name="robots" content="noindex/.test(h)) log("ERROR", p, "Should be noindex"); if (canon) log("WARN", p, "noindex page has a canonical"); if (smUrls.includes(p)) log("ERROR", p, "noindex page is in the sitemap"); }

  // --- Accessibility basics
  if (!/<html lang="/.test(h)) log("ERROR", p, "Missing html lang");
  if (!/class="skip"/.test(h)) log("ERROR", p, "Missing skip link");
  if (!/<main id="main"/.test(h)) log("ERROR", p, "Missing main landmark");
  if (!/id="menuBtn"[^>]*aria-expanded/.test(h) || !/aria-controls="nav"/.test(h)) log("ERROR", p, "Menu button lacks aria-expanded / aria-controls");
  const labels = [...h.matchAll(/<(input|select|textarea)\b[^>]*id="([^"]+)"/g)].map((m) => m[2]);
  for (const id of labels) if (!h.includes(`for="${id}"`)) log("ERROR", p, `Form field #${id} has no <label>`);

  // --- Performance basics (structural, not measured speed)
  const imgs = [...h.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  imgs.forEach((t, i) => {
    if (!/\balt="[^"]+"/.test(t)) log("ERROR", p, "Image without alt text");
    if (!/\bwidth="\d+"/.test(t) || !/\bheight="\d+"/.test(t)) log("ERROR", p, "Image without width/height (layout shift)");
    const eager = /fetchpriority="high"/.test(t), lazy = /loading="lazy"/.test(t);
    if (eager && lazy) log("ERROR", p, "Image is both high priority and lazy");
    if (i === 0 && !eager && p === "/") log("ERROR", p, "Hero image is not marked fetchpriority=high");
    if (i > 0 && !lazy) log("ERROR", p, "Below-the-fold image is not lazy-loaded");
  });
  for (const m of h.matchAll(/<script\b([^>]*)>/g)) if (!/application\/ld\+json/.test(m[1]) && !/\bdefer\b/.test(m[1])) log("ERROR", p, "Blocking script (needs defer)");
  if (/<script[^>]+src="https?:/.test(h) || /<link[^>]+href="https?:\/\/(?!www\.example)/.test(h)) log("ERROR", p, "External script or stylesheet (third-party request)");
  if (/\b(react|vue|angular|jquery)\b/i.test(h)) log("WARN", p, "Framework reference found");

  // --- Structured data
  for (const m of h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
    try {
      const j = JSON.parse(m[1]);
      if (j["@type"] === "FAQPage") for (const q of j.mainEntity) if (!h.includes(q.acceptedAnswer.text.slice(0, 40).replace(/&/g, "&amp;"))) log("ERROR", p, "FAQ schema answer not visible on the page");
    } catch (e) { log("ERROR", p, "Invalid JSON-LD: " + e.message); }
  }
  if (core && !/application\/ld\+json/.test(h)) log("ERROR", p, "No structured data");

  // --- GEO: plain statement of who/where/what, quotable headings
  const text = h.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]+>/g, " ");
  if (p === "/" || p === "/atelier/") {
    if (!/is a small fashion atelier in Mumbai, India/.test(text)) log("ERROR", p, "Missing plain statement of who and where");
    if (!/made-to-measure/.test(text)) log("ERROR", p, "Missing statement of what the atelier offers");
  }
  const h2s = [...h.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  if (core && p !== "/lookbook/" && h2s.length < 2) log("WARN", p, "Fewer than 2 descriptive section headings");

  // --- Internal links
  graph[p] = hrefsOf(h, p);
  for (const l of graph[p]) if (!fs.existsSync(fileOf(l))) log("ERROR", p, `Broken internal link ${l}`);
}
// every core page links to every other core page (as the page plan promises) and is reachable from Home
for (const a of CORE) for (const b of CORE) if (a !== b && !(graph[a] || []).includes(b)) log(a === "/" || b === "/" ? "ERROR" : "WARN", a, `No link to ${b}`);
if (!(graph["/404.html"] || []).includes("/")) log("ERROR", "/404.html", "No link home");

// --- measured numbers
const kb = (n) => (n / 1024).toFixed(1) + " KB";
console.log("\nMeasured (not targets):");
for (const [p, n] of weights) console.log(`  HTML ${p.padEnd(14)} ${kb(n)}`);
const assets = fs.readdirSync(path.join(DIST, "assets"), { recursive: true }).filter((f) => fs.statSync(path.join(DIST, "assets", f)).isFile());
console.log(`  CSS ${kb(fs.statSync(path.join(DIST, "assets/style.css")).size)} · JS ${kb(fs.statSync(path.join(DIST, "assets/site.js")).size)} · ${assets.length} asset files, ${kb(assets.reduce((s, f) => s + fs.statSync(path.join(DIST, "assets", f)).size, 0))} total`);
console.log("  Core Web Vitals (LCP/CLS/INP) are NOT measured here: run Lighthouse or PageSpeed Insights on the deployed site.");

const e = issues.filter((i) => i[0] === "ERROR").length;
console.log("");
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
