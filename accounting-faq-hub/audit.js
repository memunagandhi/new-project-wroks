// Audit: review gate, ownership, visible-content schema.  (node audit.js)
const fs = require("fs");
const path = require("path");

const DIR = __dirname, DIST = path.join(DIR, "dist");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "faq.json"), "utf8"));
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const text = (h) => ((h.match(/<main[\s\S]*<\/main>/) || [h])[0]).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const CLAIMS = /\b(guarantee[ds]?|maximi[sz]e|save you (tax|money)|lowest|cheapest|best|#1|100%|no risk|avoid (tax|paying)|refund)\b/i;
const taskIds = new Set(D.tasks.map((t) => t.id));
const ids = new Set();

// ---- 1. Answer data: ownership and the publishing gate
let published = 0;
for (const a of D.answers) {
  const w = a.id;
  if (ids.has(a.id)) log("ERROR", w, "Duplicate id"); ids.add(a.id);
  if (!taskIds.has(a.task)) log("ERROR", w, `Unknown task "${a.task}"`);
  if (!a.owner) log("ERROR", w, "No answer owner");
  if (!a.reviewer) log("ERROR", w, "No reviewer");
  if (!["firm-process", "regulatory"].includes(a.type)) log("ERROR", w, `Unknown type "${a.type}"`);
  if (a.status === "published") {
    published++;
    if (!a.reviewedOn) log("ERROR", w, "Published without a review date");
    else if (a.reviewedOn > TODAY) log("ERROR", w, "Review date is in the future");
    if (a.type === "regulatory" && !a.source) log("ERROR", w, "Regulatory answer published without a cited source");
    if (a.type === "regulatory" && a.reviewer !== D.regulatoryReviewer) log("ERROR", w, `Regulatory answer must be reviewed by a ${D.regulatoryReviewer.toLowerCase()}`);
    if (CLAIMS.test(a.answer)) log("ERROR", w, `Claim wording "${a.answer.match(CLAIMS)[0]}" is not allowed in answers`);
    if (a.reviewedOn) { const age = days(a.reviewedOn, TODAY); if (age > a.reviewEveryDays * 2) log("ERROR", w, `Reviewed ${age} days ago (limit ${a.reviewEveryDays}, urgent at ${a.reviewEveryDays * 2})`); else if (age > a.reviewEveryDays) log("WARN", w, `Due for re-review (${age} days, limit ${a.reviewEveryDays})`); }
  } else log("WARN", w, `Held back (${a.status}${a.type === "regulatory" && !a.source ? ", no source" : ""})`);
}
// no regulatory content may be published without the full gate (double-check the pages, not just the data)
const html = {};
for (const t of D.tasks) html[t.id] = read(`/faq/${t.id}/`);
for (const a of D.answers) {
  const gateOk = a.status === "published" && a.reviewedOn && (a.type !== "regulatory" || (a.source && a.reviewer === D.regulatoryReviewer));
  const h = html[a.task]; const onPage = !!h && h.includes(`id="${a.id}"`);
  const inSchema = !!h && h.includes(JSON.stringify(a.question).slice(1, -1)) && /application\/ld\+json/.test(h) && new RegExp(`"name":"${a.question.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`).test(h);
  if (!gateOk && (onPage || inSchema)) log("ERROR", a.id, "Held-back answer appears on a page or in schema");
  if (gateOk && !onPage) log("ERROR", a.id, "Published answer is missing from its page");
}

// ---- 2. Pages: taxonomy, visible-content schema, disclaimer
const hub = read("/faq/");
if (!hub) log("ERROR", "/faq/", "FAQ hub missing");
const titles = new Map();
for (const t of D.tasks) {
  const as = D.answers.filter((a) => a.task === t.id && a.status === "published");
  const p = `/faq/${t.id}/`, h = html[t.id];
  if (!as.length) { if (h) log("ERROR", p, "Page exists for a task with no published answers"); continue; }
  if (!h) { log("ERROR", p, "Task page missing"); continue; }
  if (hub && !hub.includes(`href="${t.id}/"`)) log("ERROR", "/faq/", `Hub does not link to ${p}`);
  const tx = text(h);
  if (!/not tax, legal or financial advice/.test(tx)) log("ERROR", p, "Missing general-information disclaimer");
  if (!h.includes(`rel="canonical" href="${D.domain}${p}"`)) log("ERROR", p, "Canonical wrong");
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", p, "Needs exactly one H1");
  const tt = (h.match(/<title>([^<]*)/) || [])[1]; if (titles.has(tt)) log("ERROR", p, "Duplicate title"); titles.set(tt, p);
  for (const a of as) {
    if (!tx.includes(a.answer)) log("ERROR", p, `Answer text differs from data: ${a.id}`);
    if (!tx.includes(`Last reviewed ${a.reviewedOn}`)) log("ERROR", p, `Review date not shown: ${a.id}`);
    if (days(a.reviewedOn, TODAY) > a.reviewEveryDays && !/due for re-review/.test(h)) log("ERROR", p, `Overdue answer not flagged: ${a.id}`);
  }
  // order on page = order in data (stable taxonomy)
  const onPageIds = [...h.matchAll(/<h2 id="([^"]+)">/g)].map((m) => m[1]);
  if (onPageIds.join() !== as.map((a) => a.id).join()) log("ERROR", p, "Answer order differs from data");
  // schema must equal the visible Q&A exactly
  const faq = [...h.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch { log("ERROR", p, "Invalid JSON-LD"); return null; } }).filter(Boolean).find((x) => x["@type"] === "FAQPage");
  if (!faq) log("ERROR", p, "No FAQPage schema");
  else {
    if (faq.mainEntity.length !== as.length) log("ERROR", p, `Schema has ${faq.mainEntity.length} questions, page shows ${as.length}`);
    for (const e of faq.mainEntity) {
      const a = as.find((x) => x.question === e.name);
      if (!a) log("ERROR", p, `Schema question not in published data: ${e.name}`);
      else { if (e.acceptedAnswer.text !== a.answer) log("ERROR", p, `Schema answer differs from data: ${a.id}`); if (!tx.includes(e.name) || !tx.includes(e.acceptedAnswer.text)) log("ERROR", p, `Schema Q&A not visible: ${a.id}`); }
    }
  }
}
// no other page may carry FAQ schema
for (const p of ["/", "/faq/", "/contact/"]) { const h = read(p); if (h && /"@type":"FAQPage"/.test(h)) log("ERROR", p, "FAQ schema on a page with no visible Q&A"); if (h && !/not tax, legal or financial advice/.test(text(h))) log("ERROR", p, "Missing disclaimer"); }
const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
for (const p of ["/", "/faq/", "/contact/", ...D.tasks.filter((t) => D.answers.some((a) => a.task === t.id && a.status === "published")).map((t) => `/faq/${t.id}/`)]) if (!sm.includes(`${D.domain}${p}<`)) log("ERROR", "sitemap.xml", `Missing ${p}`);

const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\nFAQ hub audit – ${D.answers.length} answers (${published} published)\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
