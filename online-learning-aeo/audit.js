// Audit: question map coverage, answer templates, freshness, schema = visible content.  (node audit.js)
const fs = require("fs");
const path = require("path");

const DIR = __dirname, DIST = path.join(DIR, "dist");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "learning.json"), "utf8"));
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const text = (h) => ((h.match(/<main[\s\S]*<\/main>/) || [h])[0]).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const REVIEW = D.courseFactReviewDays || 180;
const CLAIM = /\b(guaranteed?|best|#1|100%|accredited|job[- ]ready|certified)\b/i;
const FIELDS = ["format", "prerequisites", "support", "time", "start"];

// ---- 1. Learner question map
const stageIds = new Set(D.stages.map((s) => s.id));
for (const s of D.stages) { const n = D.general.filter((g) => g.stage === s.id).length + D.courseQuestions.filter((x) => x.stage === s.id).length; if (!n) log("ERROR", `stage ${s.id}`, "No questions in this stage"); }
for (const cq of D.courseQuestions) { if (!stageIds.has(cq.stage)) log("ERROR", cq.id, "Unknown stage"); if (!cq.owner) log("ERROR", cq.id, "No answer owner"); if (!FIELDS.includes(cq.field)) log("ERROR", cq.id, "Unknown field"); }
for (const g of D.general) { if (!stageIds.has(g.stage)) log("ERROR", g.id, "Unknown stage"); if (!g.owner) log("ERROR", g.id, "No answer owner"); }
const map = read("/questions/");
if (!map) log("ERROR", "/questions/", "Question map page missing");
else {
  const links = [...map.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)].map((m) => [m[1], m[2].replace(/&#39;/g, "'").replace(/&amp;/g, "&")]);
  for (const g of D.general) if (!links.some(([h, t]) => h.includes(`answers/${g.id}/`) && t === g.question)) log("ERROR", "/questions/", `Map lacks general question "${g.question}"`);
  for (const c of D.courses) for (const cq of D.courseQuestions) if (!links.some(([h]) => h.includes(`courses/${c.slug}/#${cq.id}`))) log("ERROR", "/questions/", `Map lacks ${c.slug}#${cq.id}`);
  for (const [h] of links) {   // every map link must resolve, including anchors
    if (/^https?:/.test(h) || h.startsWith("mailto:")) continue;
    const [pth, hash] = h.split("#"); const target = path.posix.normalize(path.posix.join("/questions/", pth)).replace(/\/?$/, "/");
    const html = read(target);
    if (!html) log("ERROR", "/questions/", `Broken link ${h}`); else if (hash && !html.includes(`id="${hash}"`)) log("ERROR", "/questions/", `Anchor #${hash} missing on ${target}`);
  }
}

// ---- 2. Course answer templates
const titles = new Map();
for (const c of D.courses) {
  const p = `/courses/${c.slug}/`, h = read(p);
  if (!h) { log("ERROR", p, "Course page missing"); continue; }
  const t = text(h);
  const ids = [...h.matchAll(/<h2 id="([^"]+)">/g)].map((m) => m[1]);
  if (ids.join() !== D.courseQuestions.map((x) => x.id).join()) log("ERROR", p, `Question order/set differs from the template (${ids.join(",")})`);
  for (const cq of D.courseQuestions) {
    const f = c.facts[cq.field];
    if (!f || !f.value) { log("ERROR", p, `Missing fact "${cq.field}"`); continue; }
    if (!t.includes(f.value)) log("ERROR", p, `Answer for "${cq.field}" differs from data`);
    if (!f.reviewedOn || f.reviewedOn > TODAY) log("ERROR", p, `Bad review date for "${cq.field}"`);
    const age = days(f.reviewedOn, TODAY);
    if (age > REVIEW * 2) log("ERROR", p, `"${cq.field}" last reviewed ${age} days ago (limit ${REVIEW}, urgent at ${REVIEW * 2})`);
    else if (age > REVIEW) { log("WARN", p, `"${cq.field}" due for review (${age} days, limit ${REVIEW})`); if (!/due for review/.test(h)) log("ERROR", p, "Overdue answer is not flagged on the page"); }
    if (!t.includes(`Last reviewed ${f.reviewedOn}`)) log("ERROR", p, `Review date for "${cq.field}" not shown`);
  }
  if (CLAIM.test(t)) log("ERROR", p, `Unverified claim wording "${t.match(CLAIM)[0]}"`);
  // schema must match visible content exactly
  const ldj = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { log("ERROR", p, "Invalid JSON-LD"); return null; } }).filter(Boolean);
  const faq = ldj.find((x) => x["@type"] === "FAQPage");
  if (!faq) log("ERROR", p, "No FAQPage schema");
  else {
    if (faq.mainEntity.length !== D.courseQuestions.length) log("ERROR", p, "FAQ schema question count differs from the page");
    for (const e of faq.mainEntity) { if (!h.includes(`>${e.name.replace(/'/g, "&#39;")}<`)) log("ERROR", p, `Schema question not visible: ${e.name}`); if (!t.includes(e.acceptedAnswer.text)) log("ERROR", p, `Schema answer not visible: ${e.name}`); }
  }
  if (!h.includes(`rel="canonical" href="${D.domain}${p}"`)) log("ERROR", p, "Canonical wrong");
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", p, "Needs exactly one H1");
  const tt = (h.match(/<title>([^<]*)/) || [])[1]; if (titles.has(tt)) log("ERROR", p, "Duplicate title"); titles.set(tt, p);
}
for (const g of D.general) {
  const p = `/answers/${g.id}/`, h = read(p);
  if (!h) { log("ERROR", p, "Answer page missing"); continue; }
  const t = text(h);
  if (!t.includes(g.answer)) log("ERROR", p, "Answer text differs from data");
  const age = days(g.reviewedOn, TODAY);
  if (g.reviewedOn > TODAY) log("ERROR", p, "Review date in the future");
  if (age > g.reviewEveryDays * 2) log("ERROR", p, `Reviewed ${age} days ago (limit ${g.reviewEveryDays}, urgent at ${g.reviewEveryDays * 2})`);
  else if (age > g.reviewEveryDays) { log("WARN", p, `Due for review (${age} days, limit ${g.reviewEveryDays})`); if (!/due for review/.test(h)) log("ERROR", p, "Overdue answer is not flagged on the page"); }
  if (CLAIM.test(t)) log("ERROR", p, `Unverified claim wording "${t.match(CLAIM)[0]}"`);
  if (g.dynamic === "beginnerCourses") for (const c of D.courses.filter((x) => x.level === "Beginner")) if (!h.includes(`courses/${c.slug}/`)) log("ERROR", p, `Missing beginner course link ${c.slug}`);
  const faq = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((x) => x["@type"] === "FAQPage");
  if (!faq || faq.mainEntity[0].acceptedAnswer.text !== g.answer) log("ERROR", p, "FAQ schema does not match the visible answer");
}
// ---- 3. Site-wide
const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
for (const p of ["/", "/questions/", ...D.courses.map((c) => `/courses/${c.slug}/`), ...D.general.map((g) => `/answers/${g.id}/`)]) if (!sm.includes(`${D.domain}${p}<`)) log("ERROR", "sitemap.xml", `Missing ${p}`);

const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\nQuestion map audit – ${D.courses.length} courses, ${D.general.length} general answers\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
