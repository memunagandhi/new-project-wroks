// Audit: dates, jurisdiction, review gate, archive behaviour.  (node audit.js)
const fs = require("fs");
const path = require("path");

const DIR = __dirname, DIST = path.join(DIR, "dist");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "blog.json"), "utf8"));
if (!fs.existsSync(DIST)) { console.error("Run node build.js first"); process.exit(2); }
const issues = [], log = (l, w, m) => issues.push([l, w, m]);
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const read = (p) => { const f = path.join(DIST, p.replace(/^\//, ""), "index.html"); return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null; };
const text = (h) => ((h.match(/<main[\s\S]*<\/main>/) || [h])[0]).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const CLAIMS = /\b(guarantee[ds]?|save you (tax|money)|maximi[sz]e|lowest|cheapest|best|#1|100%|avoid (tax|paying)|refund)\b/i;
const RULEWORDS = /\b(deadline|due date|must file|penalt(y|ies)|file by|submit by)\b/i;   // belongs only in sourced regulatory guides
const dateRe = /^\d{4}-\d{2}-\d{2}$/;
const nice = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

function evaluate(p) {
  const rule = p.regulatory ? D.rules.regulatory : D.rules.evergreen;
  if (p.status !== "published") return "held";
  if (p.regulatory && (!p.source || p.reviewer !== D.regulatoryReviewer)) return "held";
  if (!p.reviewedOn) return "held";
  if (p.kind === "time-sensitive") { if (!p.expiresOn) return "held"; if (p.expiresOn < TODAY) return "archived"; }
  const age = days(p.reviewedOn, TODAY);
  return age > rule.archiveAfterDays ? "archived" : age > rule.reviewEveryDays ? "due" : "live";
}
const taskIds = new Set(D.tasks.map((t) => t.id)), seasonIds = new Set(D.seasons.map((s) => s.id));
const sm = fs.existsSync(path.join(DIST, "sitemap.xml")) ? fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf8") : "";
const slugs = new Set(), titles = new Map();

for (const p of D.posts) {
  const w = p.slug, st = evaluate(p), pth = `/blog/${p.slug}/`, h = read(pth);
  if (slugs.has(p.slug)) log("ERROR", w, "Duplicate slug"); slugs.add(p.slug);
  if (!taskIds.has(p.task)) log("ERROR", w, `Unknown task "${p.task}"`);
  if (!seasonIds.has(p.season)) log("ERROR", w, `Unknown season "${p.season}"`);
  for (const k of ["jurisdiction", "author", "reviewer"]) if (!p[k]) log("ERROR", w, `Missing "${k}"`);
  if (!["evergreen", "time-sensitive"].includes(p.kind)) log("ERROR", w, `Unknown kind "${p.kind}"`);
  if (p.status === "published") for (const k of ["publishOn", "reviewedOn"]) if (!p[k] || !dateRe.test(p[k])) log("ERROR", w, `Published guide without a valid ${k}`);
  if (p.kind === "time-sensitive" && p.status === "published" && !p.expiresOn) log("ERROR", w, "Time-sensitive guide has no expiry date");
  if (p.regulatory && p.status === "published" && !p.source) log("ERROR", w, "Regulatory guide published without a source");
  if (p.regulatory && p.status === "published" && p.reviewer !== D.regulatoryReviewer) log("ERROR", w, `Regulatory guide must be reviewed by a ${D.regulatoryReviewer.toLowerCase()}`);
  if (p.publishOn && p.reviewedOn && p.reviewedOn < p.publishOn) log("ERROR", w, "Reviewed before it was published");
  if (p.reviewedOn && p.reviewedOn > TODAY) log("ERROR", w, "Review date is in the future");
  const bodyText = [p.summary, ...p.body.map((b) => b.h + " " + b.p)].join(" ");
  if (CLAIMS.test(bodyText)) log("ERROR", w, `Claim wording "${bodyText.match(CLAIMS)[0]}"`);
  if (!p.regulatory && RULEWORDS.test(bodyText)) log("ERROR", w, `"${bodyText.match(RULEWORDS)[0]}" appears in a non-regulatory guide: rules and deadlines need a sourced regulatory guide`);
  if (p.replacement && !D.posts.find((x) => x.slug === p.replacement)) log("ERROR", w, `Unknown replacement ${p.replacement}`);

  if (st === "held") {
    if (h) log("ERROR", w, "Held-back guide has a page");
    if (sm.includes(pth)) log("ERROR", w, "Held-back guide is in the sitemap");
    log("WARN", w, `Held back (${p.status})`); continue;
  }
  if (!h) { log("ERROR", w, "Guide page missing"); continue; }
  const t = text(h);
  // every guide: jurisdiction, dates, reviewer visible
  if (!t.includes(`Jurisdiction ${p.jurisdiction}`)) log("ERROR", w, "Jurisdiction not shown");
  if (!t.includes(`Published ${nice(p.publishOn)}`)) log("ERROR", w, "Publish date not shown");
  if (!t.includes(`Last reviewed ${nice(p.reviewedOn)}`)) log("ERROR", w, "Review date not shown");
  if (!t.includes(`Reviewed by ${p.reviewer}`)) log("ERROR", w, "Reviewer not shown");
  if (!/not tax, legal or financial advice/.test(t)) log("ERROR", w, "Missing disclaimer");
  if (p.kind === "time-sensitive" && !t.includes(`Valid until ${nice(p.expiresOn)}`)) log("ERROR", w, "Valid-until date not shown");
  const tt = (h.match(/<title>([^<]*)/) || [])[1]; if (titles.has(tt)) log("ERROR", w, "Duplicate title"); titles.set(tt, w);
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) log("ERROR", w, "Needs exactly one H1");
  const noindex = /name="robots" content="noindex/.test(h);

  if (st === "archived") {
    if (!/Archived guide/.test(h)) log("ERROR", w, "Archived guide has no archive notice");
    if (!noindex) log("ERROR", w, "Archived guide is not noindex");
    if (sm.includes(pth)) log("ERROR", w, "Archived guide is in the sitemap");
    if (/application\/ld\+json/.test(h.replace(/BreadcrumbList[\s\S]*?<\/script>/, "")) && /BlogPosting/.test(h)) log("ERROR", w, "Archived guide still carries BlogPosting schema");
    const repl = p.replacement && D.posts.find((x) => x.slug === p.replacement);
    if (repl && evaluate(repl) !== "held" && evaluate(repl) !== "archived" && !h.includes(`${p.replacement}/`)) log("ERROR", w, "Archived guide does not link to its replacement");
    const arch = read("/blog/archive/"); if (!arch || !arch.includes(`${p.slug}/`)) log("ERROR", w, "Not listed on the archive page");
    const idx = read("/blog/"); if (idx && idx.replace(/<section class="archive-link">[\s\S]*/, "").includes(`href="${p.slug}/"`)) log("ERROR", w, "Archived guide is still listed on the blog index");
    log("WARN", w, "Archived by the rules");
  } else {
    if (noindex) log("ERROR", w, "Live guide is noindex");
    if (!sm.includes(`${D.domain}${pth}<`)) log("ERROR", w, "Live guide missing from the sitemap");
    if (/Archived guide/.test(h)) log("ERROR", w, "Live guide shows an archive notice");
    if (!h.includes(`rel="canonical" href="${D.domain}${pth}"`)) log("ERROR", w, "Canonical wrong");
    if (!/\"@type\":\"BlogPosting\"/.test(h)) log("ERROR", w, "No BlogPosting schema");
    else { const j = JSON.parse(h.match(/<script type="application\/ld\+json">(\{[^]*?\})<\/script>/)[1]); if (j.datePublished !== p.publishOn || j.dateModified !== p.reviewedOn) log("ERROR", w, "Schema dates differ from the visible dates"); }
    if (st === "due") { if (!/Due for review/.test(h)) log("ERROR", w, "Overdue guide has no 'due for review' notice"); log("WARN", w, "Due for review"); }
    else if (/Due for review/.test(h)) log("ERROR", w, "Guide shows a 'due for review' notice but is not overdue");
  }
}
// calendar: every season has a theme and at least one current guide
const idx = read("/blog/");
for (const s of D.seasons) {
  if (!s.theme) log("ERROR", s.id, "Season has no theme");
  if (!D.posts.some((p) => p.season === s.id && ["live", "due"].includes(evaluate(p)))) log("WARN", s.id, "No current guide planned or published for this season");
  if (idx && !idx.includes(s.name)) log("ERROR", "/blog/", `Index missing ${s.name}`);
}
for (const f of ["editorial-calendar.md", "review-workflow.md", "archive-rules.md"]) if (!fs.existsSync(path.join(DIR, "output", f))) log("ERROR", f, "Report missing");
const e = issues.filter((i) => i[0] === "ERROR").length;
console.log(`\nSeasonal blog audit – ${D.posts.length} guides\n`);
for (const [l, w, m] of issues.sort((a, b) => (a[0] < b[0] ? -1 : 1))) console.log(`${l.padEnd(5)} ${w}\n      ${m}`);
console.log(`\n${e} errors, ${issues.length - e} warnings${issues.length ? "" : " – all checks passed"}`);
process.exit(e ? 1 : 0);
