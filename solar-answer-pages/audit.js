// Audit: no unsourced technical/financial claims, question map, answer-block shape.  (node audit.js)
const fs = require("fs");
const path = require("path");

const DIR = __dirname, DIST = path.join(DIR, "dist");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "solar.json"), "utf8"));
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const mainOf = (h) => (h.match(/<main[\s\S]*<\/main>/) || [h])[0];
const plain = (h) => mainOf(h).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const C = D.claims;
// money-related and absolute wording
const MONEY = /(£|\$|€|₹|\d\s?%|\bpayback\b|pay for itself|\bsav(e|es|ed|ing|ings)\b|\bgrants?\b|\bsubsid\w*|\bincentives?\b|\btax\b|return on|per year|a year|\bprices?\b|\bcosts?\b|\bwarrant\w*|\bfree\b|\bfinance\b)/i;
const ABSOLUTE = /\b(guarantee[ds]?|always|never|best|cheapest|lowest|zero (bills|cost)|no maintenance|will (save|pay)|maximi[sz]e|100%|risk[- ]free)\b/i;
const publishable = (c) => c.status === "verified" && c.source && D.sources[c.source] && c.verifiedOn && days(c.verifiedOn, TODAY) <= D.staleAfterDays[c.type] * 2;

// ---- 1. Source and review checklist (data)
for (const [id, c] of Object.entries(C)) {
  if (!["technical", "process", "financial"].includes(c.type)) log("ERROR", id, `Unknown type "${c.type}"`);
  if (c.status === "verified") {
    if (!c.source || !D.sources[c.source]) log("ERROR", id, "Verified claim has no valid source");
    if (!c.verifiedOn) log("ERROR", id, "Verified claim has no date");
    else {
      if (c.verifiedOn > TODAY) log("ERROR", id, "Verification date in the future");
      const lim = D.staleAfterDays[c.type], age = days(c.verifiedOn, TODAY);
      if (age > lim * 2) log("ERROR", id, `Verified ${age} days ago (limit ${lim}, urgent at ${lim * 2})`);
      else if (age > lim) log("WARN", id, `Stale: verified ${age} days ago (limit ${lim})`);
    }
    if (c.type === "financial" && c.source && /NOT yet approved/i.test(D.sources[c.source])) log("ERROR", id, "Financial claim verified against an unapproved source");
  } else {
    log("WARN", id, `Not published: ${c.status}${c.type === "financial" ? " (financial: needs source and finance manager review)" : ""}`);
    if (!c.heldNote) log("ERROR", id, "Held-back claim has no plain-language note for the page");
  }
  if (c.heldNote && MONEY.test(c.heldNote) && /\d/.test(c.heldNote)) log("ERROR", id, "Held note contains a figure");
  if (c.text && ABSOLUTE.test(c.text)) log("ERROR", id, `Absolute wording "${c.text.match(ABSOLUTE)[0]}"`);
}

// ---- 2. Question-to-page map
const all = D.pages.flatMap((pg) => pg.blocks.map((b) => ({ ...b, page: pg })));
const seenQ = new Set(), seenId = new Set();
for (const b of all) {
  if (seenQ.has(b.question)) log("ERROR", b.id, "Same question on more than one page"); seenQ.add(b.question);
  if (seenId.has(b.id)) log("ERROR", b.id, "Duplicate anchor id"); seenId.add(b.id);
  if (!D.stages.includes(b.stage)) log("ERROR", b.id, `Unknown stage "${b.stage}"`);
  for (const id of b.claims) if (!C[id]) log("ERROR", b.id, `Unknown claim ${id}`);
}
for (const s of D.stages) if (!all.some((b) => b.stage === s)) log("ERROR", `stage ${s}`, "No questions in this stage");
const map = read("/questions/");
if (!map) log("ERROR", "/questions/", "Question map page missing");
else for (const b of all) if (!map.includes(`href="../services/${b.page.slug}/#${b.id}"`)) log("ERROR", "/questions/", `Map lacks link to ${b.page.slug}#${b.id}`);

// ---- 3. Service answer blocks and claim gate
const titles = new Map();
for (const pg of D.pages) {
  const p = `/services/${pg.slug}/`, h = read(p);
  if (!h) { log("ERROR", p, "Page missing"); continue; }
  const t = plain(h);
  // every block: heading with id, answer, consistent shape
  const ids = [...h.matchAll(/<h2 id="([^"]+)">/g)].map((m) => m[1]);
  if (ids.join() !== pg.blocks.map((b) => b.id).join()) log("ERROR", p, "Question headings differ from the data");
  for (const b of pg.blocks) {
    const claims = b.claims.map((id) => C[id]);
    for (const c of claims) {
      if (publishable(c) && !t.includes(c.text)) log("ERROR", p, `Verified claim missing from page: ${c.text.slice(0, 50)}…`);
      if (!publishable(c) && c.text && !c.text.startsWith("(") && t.includes(c.text)) log("ERROR", p, `Unverified claim is published: ${c.text.slice(0, 50)}…`);
      if (!publishable(c) && c.heldNote && !t.includes(c.heldNote)) log("ERROR", p, `Held claim has no note on the page: ${b.id}`);
    }
    if (claims.every((c) => publishable(c)) === false && claims.every((c) => !publishable(c)) && !/ class="held"/.test(h)) log("ERROR", p, `Block ${b.id} has neither an answer nor a note`);
  }
  // text outside the claim system must not make money, technical or absolute statements
  let rest = t;
  for (const b of pg.blocks) { rest = rest.replace(b.question, " "); for (const id of b.claims) { const c = C[id]; rest = rest.replace(c.text, " ").replace(c.heldNote || "∅", " "); } }
  rest = rest.replace(pg.intro, " ").split(pg.title).join(" ");   // the page title names the topic (H1 + breadcrumb)
  // remove the standard footer lines and meta lines
  rest = rest.replace(/Based on:[^·]*· Reviewed by:[^·]*· Checked \d{4}-\d{2}-\d{2}/g, " ").replace(/Page updated \d{4}-\d{2}-\d{2}\. This is general information, not a quote\./, " ").replace(/Next step: a site assessment\.[^.]*\./, " ").replace(/Request a site assessment|See all questions/g, " ");
  const m = rest.match(MONEY); if (m) log("ERROR", p, `Money-related wording "${m[0]}" outside the sourced claims`);
  const a = t.match(ABSOLUTE); if (a) log("ERROR", p, `Absolute wording "${a[0]}"`);
  if (MONEY.test(pg.intro)) log("ERROR", p, `Intro uses money wording "${pg.intro.match(MONEY)[0]}" – put it in a sourced claim`);
  // meta line: reviewer role and source for blocks with published claims
  for (const b of pg.blocks) { const pub = b.claims.map((id) => C[id]).filter(publishable); if (pub.length && !t.includes(`Reviewed by: ${[...new Set(pub.map((c) => D.reviewers[c.type]))].join(", ")}`)) log("ERROR", p, `Block ${b.id}: reviewer line missing or wrong`); }
  if (!/Request a site assessment/.test(h)) log("ERROR", p, "No site assessment call to action");
  if (!/not a quote/.test(t)) log("ERROR", p, "Missing 'not a quote' note");
  // schema = visible
  const ldj = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { log("ERROR", p, "Invalid JSON-LD"); return null; } }).filter(Boolean);
  const faq = ldj.find((x) => x["@type"] === "FAQPage");
  const expected = pg.blocks.filter((b) => b.claims.some((id) => publishable(C[id])));
  if (!expected.length) { if (faq) log("ERROR", p, "FAQ schema on a page with no published answers"); }
  else if (!faq) log("ERROR", p, "No FAQPage schema");
  else {
    if (faq.mainEntity.length !== expected.length) log("ERROR", p, `Schema has ${faq.mainEntity.length} questions, page has ${expected.length} published answers`);
    for (const e of faq.mainEntity) { const b = expected.find((x) => x.question === e.name); if (!b) { log("ERROR", p, `Schema question not published: ${e.name}`); continue; } const txt = b.claims.map((id) => C[id]).filter(publishable).map((c) => c.text).join(" "); if (e.acceptedAnswer.text !== txt) log("ERROR", p, `Schema answer differs from visible answer: ${b.id}`); if (/held/i.test(e.acceptedAnswer.text) || b.claims.some((id) => !publishable(C[id]) && C[id].heldNote && e.acceptedAnswer.text.includes(C[id].heldNote))) log("ERROR", p, "Schema contains a held-back note"); }
  }
  if (!h.includes(`rel="canonical" href="${D.domain}${p}"`)) log("ERROR", p, "Canonical wrong");
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", p, "Needs exactly one H1");
  const tt = (h.match(/<title>([^<]*)/) || [])[1]; if (titles.has(tt)) log("ERROR", p, "Duplicate title"); titles.set(tt, p);
}
// ---- 4. Site-wide
const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
for (const p of ["/", "/questions/", "/contact/", ...D.pages.map((pg) => `/services/${pg.slug}/`)]) if (!sm.includes(`${D.domain}${p}<`)) log("ERROR", "sitemap.xml", `Missing ${p}`);
for (const p of ["/", "/questions/", "/contact/", ...D.pages.map((pg) => `/services/${pg.slug}/`)]) { const h = read(p); if (!h) continue; for (const m of h.matchAll(/<a\b[^>]*href="([^"#]*)/g)) { const href = m[1]; if (!href || /^(https?:|mailto:|tel:)/.test(href)) continue; if (!read(path.posix.normalize(path.posix.join(p, href)))) log("ERROR", p, `Broken link ${href}`); } }

const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\nSolar answer pages audit – ${D.pages.length} pages, ${all.length} questions, ${Object.keys(C).length} claims\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
