// Audit: cluster links, reviewer/date, fact gate, wording.  (node audit.js)  exit 1 on errors
const fs = require("fs");
const path = require("path");

const DIR = __dirname, DIST = path.join(DIR, "dist");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "guide.json"), "utf8"));
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const text = (h) => ((h.match(/<main[\s\S]*<\/main>/) || [h])[0]).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const P = D.pillar, PP = `/${P.slug}/`, REV = D.reviewer;
const BAD = /\b(best|must[- ]see|must[- ]visit|hidden gem|safe|safest|guaranteed?|perfect|unmissable|world[- ]class|#1|cheap(est)?|free entry|open (daily|24)|opens at|closes at|entry fee of|₹\s?\d)/i;
// Concrete time-sensitive details must never be stated unless a verified fact supports them.
const NUMERIC_TIME = /\b\d{1,2}(:\d{2})?\s?(am|pm)\b|\brs\.?\s?\d|\binr\s?\d|\b\d+\s?(km|kilometres?)\b/i;
const publishable = (f) => f.status === "verified" && f.source && f.verifiedOn && (f.kind === "stable" || days(f.verifiedOn, TODAY) <= D.staleAfterDays["time-sensitive"]);

// ---- 1. Fact-check checklist (data)
for (const [id, f] of Object.entries(D.facts)) {
  if (!["stable", "time-sensitive"].includes(f.kind)) log("ERROR", id, `Unknown kind "${f.kind}"`);
  if (f.status === "verified") {
    if (!f.source) log("ERROR", id, "Verified fact has no source");
    if (!f.verifiedOn) log("ERROR", id, "Verified fact has no date");
    else {
      if (f.verifiedOn > TODAY) log("ERROR", id, "Verification date in the future");
      const age = days(f.verifiedOn, TODAY), lim = D.staleAfterDays[f.kind];
      if (age > lim * 2) log("ERROR", id, `Verified ${age} days ago (limit ${lim}, urgent at ${lim * 2})`);
      else if (age > lim) log("WARN", id, `Stale: verified ${age} days ago (limit ${lim})`);
    }
  } else log("WARN", id, `Not published: ${f.status}${f.kind === "time-sensitive" ? " (time-sensitive, verify with the venue)" : ""}`);
}
for (const g of D.guides) for (const b of g.blocks) for (const id of b.facts) if (!D.facts[id]) log("ERROR", g.slug, `Block "${b.stop}" references unknown fact ${id}`);

// ---- 2. Pillar + cluster links
const pillar = read(PP);
if (!pillar) log("ERROR", PP, "Pillar page missing");
const slugs = new Set(D.guides.map((g) => g.slug));
const titles = new Map();
const pages = [[PP, pillar, P.updatedOn], ...D.guides.map((g) => [`${PP}${g.slug}/`, read(`${PP}${g.slug}/`), g.updatedOn])];
for (const [p, h, upd] of pages) {
  if (!h) { log("ERROR", p, "Page missing"); continue; }
  const t = text(h);
  // reviewer and update date, visible and in schema
  if (!t.includes(`Reviewed by ${REV.name}`)) log("ERROR", p, "Reviewer not shown");
  if (!t.includes(`Last updated ${upd}`)) log("ERROR", p, "Update date not shown");
  if (!upd || upd > TODAY) log("ERROR", p, "Invalid update date");
  else if (days(upd, TODAY) > 180) log("WARN", p, `Guide not updated for ${days(upd, TODAY)} days`);
  const ldj = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { log("ERROR", p, "Invalid JSON-LD"); return null; } }).filter(Boolean);
  const main = ldj.find((x) => x["@type"] === "Article" || x["@type"] === "WebPage");
  if (!main) log("ERROR", p, "No Article/WebPage schema");
  else {
    if ((main.dateModified || main.lastReviewed) !== upd) log("ERROR", p, "Schema date differs from the visible update date");
    if (!main.reviewedBy || main.reviewedBy.name !== REV.name) log("ERROR", p, "Schema reviewedBy missing or differs");
  }
  if (!/Check before you go/.test(t)) log("ERROR", p, "Missing the 'check before you go' notice");
  // wording
  const m = t.match(BAD); if (m) log("ERROR", p, `Disallowed wording "${m[0]}"`);
  const n = t.match(NUMERIC_TIME); if (n) log("ERROR", p, `Concrete time/price/distance "${n[0]}" – only allowed from a verified fact`);
  if (!h.includes(`rel="canonical" href="${D.domain}${p}"`)) log("ERROR", p, "Canonical wrong");
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", p, "Needs exactly one H1");
  const tt = (h.match(/<title>([^<]*)/) || [])[1]; if (titles.has(tt)) log("ERROR", p, "Duplicate title"); titles.set(tt, p);
  // links resolve
  for (const mm of h.matchAll(/<a\b[^>]*href="([^"#]*)"/g)) { const href = mm[1]; if (!href || /^(https?:|mailto:)/.test(href)) continue; const tgt = path.posix.normalize(path.posix.join(p, href)); if (!read(tgt)) log("ERROR", p, `Broken link ${href}`); }
}
if (pillar) for (const g of D.guides) if (!pillar.includes(`href="${g.slug}/"`)) log("ERROR", PP, `Pillar does not link to ${g.slug}`);
for (const g of D.guides) {
  const p = `${PP}${g.slug}/`, h = read(p); if (!h) continue;
  if (!h.includes('href="../"')) log("ERROR", p, "No link back to the pillar");
  if (!slugs.has(g.next)) log("ERROR", p, `Unknown next guide ${g.next}`); else if (!h.includes(`href="../${g.next}/"`)) log("ERROR", p, "Next-guide link missing");
  const sib = g.related.filter((r) => h.includes(`href="../${r}/"`)).length;
  if (sib < 2) log("ERROR", p, `Only ${sib} related guide link(s) (need 2)`);
  if (g.next === g.slug || g.related.includes(g.slug)) log("ERROR", p, "Guide links to itself");

  // ---- 3. Fact gate: every published statement traces to a publishable fact; held facts never appear as statements
  const t = text(h);
  for (const b of g.blocks) for (const id of b.facts) {
    const f = D.facts[id]; if (!f) continue;
    if (publishable(f) && !t.includes(f.text)) log("ERROR", p, `Verified fact ${id} is missing from the page`);
    if (!publishable(f) && f.kind === "stable" && t.includes(f.text)) log("ERROR", p, `Unverified fact ${id} is published`);
    if (!publishable(f) && f.kind === "time-sensitive" && !t.includes(f.text.toLowerCase())) log("ERROR", p, `Held-back fact ${id} is not flagged for confirmation`);
  }
  if (!g.blocks.every((b) => b.suggestedTime)) log("ERROR", p, "A stop has no suggested time");
  if (g.blocks.some((b) => /our estimate|check locally/i.test(b.suggestedTime) === false)) log("ERROR", p, "Suggested times must be labelled as estimates");
}
const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
for (const [p, , upd] of pages) if (!sm.includes(`<loc>${D.domain}${p}</loc><lastmod>${upd}</lastmod>`)) log("ERROR", "sitemap.xml", `Missing or wrong lastmod for ${p}`);

const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\nSurat guide audit – 1 pillar, ${D.guides.length} itineraries, ${Object.keys(D.facts).length} facts\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
