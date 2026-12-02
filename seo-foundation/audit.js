// Technical SEO audit for the built site in ./dist (or a folder passed as argument)
// Usage: node audit.js [folder]   -> exit code 1 if any ERROR is found
const fs = require("fs");
const path = require("path");

const root = path.resolve(process.argv[2] || path.join(__dirname, "dist"));
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "site.config.json"), "utf8"));
if (!fs.existsSync(root)) { console.error("Folder not found: " + root + " (run node build.js first)"); process.exit(2); }

const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(root);
const htmlFiles = files.filter(f => f.endsWith(".html"));
const urlOf = f => { let r = "/" + path.relative(root, f).split(path.sep).join("/"); return r.endsWith("/index.html") ? r.slice(0, -10) : r; };
const exists = u => { const p = u.split("#")[0].split("?")[0]; const rel = p.replace(/^\//, "");
  return fs.existsSync(path.join(root, rel)) && fs.statSync(path.join(root, rel)).isFile() || fs.existsSync(path.join(root, rel, "index.html")); };

const issues = []; // {level, url, msg}
const log = (level, url, msg) => issues.push({ level, url, msg });
const titles = new Map(), descs = new Map(), inbound = new Map();

const sitemap = fs.existsSync(path.join(root, "sitemap.xml")) ? fs.readFileSync(path.join(root, "sitemap.xml"), "utf8") : "";
const sitemapUrls = new Set([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]));
if (!sitemap) log("ERROR", "/sitemap.xml", "Missing sitemap.xml");
const robots = fs.existsSync(path.join(root, "robots.txt")) ? fs.readFileSync(path.join(root, "robots.txt"), "utf8") : "";
if (!robots) log("ERROR", "/robots.txt", "Missing robots.txt");
else if (!/^Sitemap:\s*\S+/mi.test(robots)) log("WARN", "/robots.txt", "No Sitemap: line");
if (/^Disallow:\s*\/\s*$/mi.test(robots)) log("ERROR", "/robots.txt", "Disallow: / blocks the whole site");

for (const f of htmlFiles) {
  const url = urlOf(f), html = fs.readFileSync(f, "utf8");
  const noindex = /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html);
  const get = re => (html.match(re) || [])[1];

  if (!/<html[^>]+lang=/i.test(html)) log("ERROR", url, "Missing lang attribute on <html>");
  if (!/<meta[^>]+name=["']viewport["']/i.test(html)) log("ERROR", url, "Missing viewport meta");

  const title = get(/<title>([\s\S]*?)<\/title>/i);
  if (!title) log("ERROR", url, "Missing <title>");
  else {
    if (title.length < 30 || title.length > 65) log("WARN", url, `Title length ${title.length} (aim for 30–65)`);
    if (!noindex) titles.set(title, [...(titles.get(title) || []), url]);
  }
  const desc = get(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i);
  if (!desc) log("ERROR", url, "Missing meta description");
  else {
    if (desc.length < 70 || desc.length > 165) log("WARN", url, `Meta description length ${desc.length} (aim for 70–160)`);
    if (!noindex) descs.set(desc, [...(descs.get(desc) || []), url]);
  }

  const h1s = (html.match(/<h1[\s>]/gi) || []).length;
  if (h1s !== 1) log("ERROR", url, `Expected exactly 1 <h1>, found ${h1s}`);

  if (!noindex) {
    const canon = get(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
    if (!canon) log("ERROR", url, "Missing canonical link");
    else if (canon !== cfg.domain + url) log("ERROR", url, `Canonical ${canon} does not match page URL ${cfg.domain + url}`);
    if (!sitemapUrls.has(cfg.domain + url)) log("ERROR", url, "Indexable page missing from sitemap.xml");
  } else if (sitemapUrls.has(cfg.domain + url)) log("ERROR", url, "noindex page is listed in sitemap.xml");

  for (const m of html.matchAll(/<img\b[^>]*>/gi)) if (!/\balt=/i.test(m[0])) log("ERROR", url, "Image without alt attribute: " + m[0].slice(0, 60));

  // structured data must parse
  for (const m of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
    try { const j = JSON.parse(m[1]); if (!j["@type"]) log("WARN", url, "JSON-LD block without @type"); }
    catch (e) { log("ERROR", url, "Invalid JSON-LD: " + e.message); }
  }
  if (!noindex && !/application\/ld\+json/.test(html)) log("WARN", url, "No structured data");

  // internal links
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["']/gi)) {
    const href = m[1];
    if (/^(mailto:|tel:|#|https?:\/\/(?!www\.example))/i.test(href)) continue;
    const target = href.replace(cfg.domain, "");
    if (!target.startsWith("/")) { log("WARN", url, "Relative link (prefer root-relative): " + href); continue; }
    if (!exists(target)) log("ERROR", url, "Broken internal link: " + href);
    else { const k = target.split("#")[0]; if (k !== url) inbound.set(k, (inbound.get(k) || 0) + 1); }
    if (!/\/$|\.\w+$/.test(target.split("#")[0]) && target !== "/") log("WARN", url, "Link without trailing slash: " + href);
  }
}

for (const [t, urls] of titles) if (urls.length > 1) log("ERROR", urls.join(", "), `Duplicate title: "${t}"`);
for (const [d, urls] of descs) if (urls.length > 1) log("ERROR", urls.join(", "), "Duplicate meta description");
for (const f of htmlFiles) { const u = urlOf(f); if (u !== "/" && u !== "/404.html" && !inbound.get(u)) log("WARN", u, "Orphan page: no internal links point to it"); }
for (const u of sitemapUrls) if (!exists(u.replace(cfg.domain, ""))) log("ERROR", "/sitemap.xml", "Sitemap lists a URL with no page: " + u);
if (!files.some(f => path.basename(f) === "404.html")) log("WARN", "/", "No 404.html");

const errors = issues.filter(i => i.level === "ERROR"), warns = issues.filter(i => i.level === "WARN");
console.log(`\nTechnical SEO audit – ${htmlFiles.length} HTML files in ${root}\n`);
for (const i of [...errors, ...warns]) console.log(`${i.level.padEnd(5)} ${i.url}\n      ${i.msg}`);
console.log(`\n${errors.length} errors, ${warns.length} warnings` + (issues.length ? "" : " – all checks passed"));
process.exit(errors.length ? 1 : 0);
