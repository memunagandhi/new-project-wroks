// Launch-day validator: checks a LIVE (or staging) site against the redirect map.
// CLI:  node validate-live.js https://staging.example.com [--data data] [--limit 200]
// API:  const { validate } = require("./validate-live"); await validate({ base, rows, newUrls })
const path = require("path");
const { analyze } = require("./analyze");

const resolve = (base, loc) => new URL(loc, base).toString();
const head = async (url) => fetch(url, { redirect: "manual", headers: { "user-agent": "migration-validator" } });

async function validate({ base, rows, newUrls }) {
  base = base.replace(/\/$/, "");
  const results = [];
  const rec = (level, where, check, msg) => results.push({ level, where, check, msg });

  // robots.txt must not block the new site; sitemap should list the indexable new URLs
  let robots = "", sitemap = "";
  try { const r = await fetch(base + "/robots.txt"); robots = r.ok ? await r.text() : ""; } catch { /* ignore */ }
  try { const r = await fetch(base + "/sitemap.xml"); sitemap = r.ok ? await r.text() : ""; } catch { /* ignore */ }
  if (/^\s*Disallow:\s*\/\s*$/mi.test(robots)) rec("ERROR", "/robots.txt", "robots", "Disallow: / blocks the whole site");
  if (!sitemap) rec("WARN", "/sitemap.xml", "sitemap", "No sitemap.xml found");

  const checkedTargets = new Map();
  async function checkTarget(t) {
    if (checkedTargets.has(t)) return checkedTargets.get(t);
    const out = { ok: true };
    const res = await head(base + t);
    if (res.status !== 200) { out.ok = false; rec("ERROR", t, "target status", `Target returns ${res.status}, expected 200`); }
    else {
      const html = await res.text();
      const canon = (html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i) || [])[1];
      if (!canon) rec("WARN", t, "canonical", "No canonical tag");
      else if (resolve(base, canon).replace(/\/$/, "") !== resolve(base, t).replace(/\/$/, "")) rec("ERROR", t, "canonical", `Canonical points to ${canon}`);
      if (/<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html) || /noindex/i.test(res.headers.get("x-robots-tag") || "")) { out.ok = false; rec("ERROR", t, "noindex", "Target page is noindex"); }
      if (sitemap && !sitemap.includes(resolve(base, t)) && newUrls && newUrls[t] && newUrls[t].indexable === "yes") rec("WARN", t, "sitemap", "Target is not in sitemap.xml");
    }
    checkedTargets.set(t, out); return out;
  }
  for (const r of rows) {
    const w = r.old_url;
    let res;
    try { res = await head(base + w); } catch (e) { rec("ERROR", w, "request", `Request failed: ${e.message}`); continue; }
    if (r.status === 410) { if (res.status !== 410) rec("ERROR", w, "status", `Expected 410, got ${res.status}`); continue; }
    if (![301, 308].includes(res.status)) { rec("ERROR", w, "status", `Expected ${r.status}, got ${res.status}`); continue; }
    const loc = res.headers.get("location");
    if (!loc) { rec("ERROR", w, "location", "Redirect has no Location header"); continue; }
    const got = new URL(resolve(base, loc)); const want = new URL(resolve(base, r.new_url));
    if (got.pathname + got.search !== want.pathname + want.search) { rec("ERROR", w, "location", `Redirects to ${loc}, expected ${r.new_url}`); continue; }
    // no chain: the target itself must answer 200 (not another redirect)
    const tgt = await head(base + r.new_url);
    if (tgt.status >= 300 && tgt.status < 400) { rec("ERROR", w, "chain", `Target ${r.new_url} redirects again (${tgt.status} to ${tgt.headers.get("location")})`); continue; }
    await checkTarget(r.new_url);
  }
  return results;
}

module.exports = { validate };

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2);
    const base = args.find((a) => /^https?:/.test(a));
    if (!base) { console.error("Usage: node validate-live.js <base-url> [--data data]"); process.exit(2); }
    const dIdx = args.indexOf("--data"); const dataDir = dIdx > -1 ? path.resolve(args[dIdx + 1]) : undefined;
    const a = analyze({ dataDir });
    const rows = a.map.filter((r) => !a.findings.some((f) => f.where === r.old_url && f.level === "ERROR" && ["target", "chain", "loop", "status"].includes(f.check)));
    console.log(`Validating ${rows.length} redirect rules against ${base} …`);
    const res = await validate({ base, rows, newUrls: a.newBy });
    for (const r of res) console.log(`${r.level.padEnd(5)} ${r.where}\n      [${r.check}] ${r.msg}`);
    const errors = res.filter((r) => r.level === "ERROR").length;
    console.log(`\n${errors} errors, ${res.length - errors} warnings`);
    process.exit(errors ? 1 : 0);
  })();
}
