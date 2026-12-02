// URL mapping + redirect review analysis (used by build.js and audit.js).
// Usage as a module: analyze({ dataDir }) -> { rows, findings, old, map, site }
const fs = require("fs");
const path = require("path");
const { readCsv } = require("./lib/csv");

function analyze({ dataDir = path.join(__dirname, "data") } = {}) {
  const site = JSON.parse(fs.readFileSync(path.join(dataDir, "site.json"), "utf8"));
  const old = readCsv(path.join(dataDir, "old-urls.csv")).map((r) => ({ ...r, clicks: +r.clicks_90d || 0, links: +r.backlinks || 0 }));
  const map = readCsv(path.join(dataDir, "redirect-map.csv")).map((r) => ({ ...r, status: +r.status }));
  const neu = readCsv(path.join(dataDir, "new-site-urls.csv"));
  const newBy = Object.fromEntries(neu.map((n) => [n.url, n]));
  const mapBy = {};
  const findings = [];
  const add = (level, check, where, msg) => findings.push({ level, check, where, msg });

  const isHigh = (o) => o.clicks >= site.highValue.clicks90d || o.links >= site.highValue.backlinks;
  const norm = (u) => u.toLowerCase();   // for the case-variant check

  // map integrity
  for (const r of map) { if (mapBy[r.old_url]) add("ERROR", "duplicate rule", r.old_url, "More than one rule for the same old URL"); mapBy[r.old_url] = r; }
  const oldBy = Object.fromEntries(old.map((o) => [o.url, o]));

  // 1. coverage: every old URL either keeps its address in the new site or has a rule
  for (const o of old) {
    const r = mapBy[o.url];
    if (!r) {
      if (newBy[o.url]) continue;   // address unchanged
      add(isHigh(o) ? "ERROR" : "WARN", "missing mapping", o.url, `No redirect and not in the new site (${o.clicks} clicks, ${o.links} links)${isHigh(o) ? ": high-value page would 404" : ""}`);
    }
  }
  for (const r of map) if (!oldBy[r.old_url]) add("WARN", "unknown old URL", r.old_url, "Rule for a URL that is not in the old URL list");

  for (const r of map) {
    const w = r.old_url;
    // 2. status code
    if (![301, 308, 410].includes(r.status)) add("ERROR", "status", w, `Status ${r.status}: use 301 (or 308) for a permanent move, 410 for intentional removal`);
    if (r.status === 410) { if (!r.note) add("WARN", "status", w, "410 without a reason in the note"); continue; }
    // 3. target exists, is indexable and is canonical
    const t = newBy[r.new_url];
    if (!t) add("ERROR", "target", w, `Target ${r.new_url} is not in the new site URL list`);
    else {
      if (t.indexable !== "yes") add("ERROR", "target", w, `Target ${r.new_url} is not indexable`);
      if (t.canonical !== t.url) add("ERROR", "target", w, `Target ${r.new_url} canonicalises to ${t.canonical}`);
    }
    // 4. chains and loops
    if (r.old_url === r.new_url) add("ERROR", "loop", w, "Redirects to itself");
    if (mapBy[r.new_url]) add("ERROR", "chain", w, `Target ${r.new_url} is itself redirected to ${mapBy[r.new_url].new_url}: point this rule at the final URL`);
    // 5. case variants should still map correctly
    const twin = old.find((o) => o.url !== w && norm(o.url) === norm(w));
    if (twin && mapBy[twin.url] && mapBy[twin.url].new_url !== r.new_url) add("ERROR", "case variant", w, `Differs from ${twin.url}, which maps to ${mapBy[twin.url].new_url}`);
    // 6. relevance (a hint, not a rule): path words in common
    const words = (u) => new Set(u.toLowerCase().replace(/\.(html?|php|pdf)$/, "").split(/[^a-z0-9]+/).filter((x) => x.length > 2 && !/^\d+$/.test(x)));
    const a = words(r.old_url), b = words(r.new_url);
    const shared = [...a].filter((x) => b.has(x)).length;
    if (r.new_url !== "/" && shared === 0 && a.size && b.size) add("WARN", "relevance", w, `Old and new URLs share no words (${r.new_url}). Check the page is the closest match`);
  }
  // 7. homepage dumping and many-to-one
  const toHome = map.filter((r) => r.new_url === "/" && r.old_url !== "/index.php" && r.old_url !== "/");
  if (toHome.length > site.homepageDumpLimit) add("ERROR", "homepage dump", toHome.map((r) => r.old_url).join(", "), `${toHome.length} different old URLs redirect to the homepage (limit ${site.homepageDumpLimit}). Redirect to the closest page, or use 410 if nothing matches`);
  const counts = {}; for (const r of map) if (r.new_url !== "/") counts[r.new_url] = (counts[r.new_url] || 0) + 1;
  for (const [u, n] of Object.entries(counts)) if (n > site.manyToOneLimit) add("WARN", "many-to-one", u, `${n} old URLs redirect here`);
  // 8. new pages with no old equivalent are fine, but flag new indexable URLs that nothing points to
  const targeted = new Set(map.map((r) => r.new_url));
  for (const n of neu) if (n.indexable === "yes" && !targeted.has(n.url) && !oldBy[n.url]) add("WARN", "new page", n.url, "New URL with no old URL pointing to it (fine if it is genuinely new content)");

  // sheet rows
  const rows = old.map((o) => {
    const r = mapBy[o.url]; const bad = findings.filter((f) => f.where === o.url && f.level === "ERROR");
    return { old_url: o.url, type: o.type, clicks_90d: o.clicks, backlinks: o.links, high_value: isHigh(o) ? "yes" : "no", action: r ? (r.status === 410 ? "remove (410)" : "redirect") : newBy[o.url] ? "keep address" : "UNMAPPED", new_url: r ? r.new_url : newBy[o.url] ? o.url : "", status: r ? r.status : newBy[o.url] ? 200 : "", result: bad.length ? "FIX: " + bad.map((b) => b.check).join("; ") : "ok" };
  });
  return { rows, findings, old, map, neu, newBy, mapBy, site, isHigh };
}
module.exports = { analyze };
