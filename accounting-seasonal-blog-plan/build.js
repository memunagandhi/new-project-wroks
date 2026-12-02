// Builds the seasonal blog from data/blog.json with automatic review and archive rules  (node build.js)
// Outputs: dist/ site, output/editorial-calendar.md, output/review-workflow.md, output/archive-rules.md, output/post-status.md
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "blog.json"), "utf8"));
const FIRM = D.firm.name;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => D.domain + p;
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const nice = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const seasonBy = Object.fromEntries(D.seasons.map((s) => [s.id, s]));
const taskBy = Object.fromEntries(D.tasks.map((t) => [t.id, t]));

/* ---- effective status, from the archive rules ---- */
function evaluate(p) {
  const rule = p.regulatory ? D.rules.regulatory : D.rules.evergreen;
  if (p.status !== "published") return { state: "held", why: p.status };
  if (p.regulatory && (!p.source || p.reviewer !== D.regulatoryReviewer)) return { state: "held", why: "regulatory guide without a source and a qualified accountant" };
  if (!p.reviewedOn) return { state: "held", why: "no review date" };
  const age = days(p.reviewedOn, TODAY);
  const nextReview = addDays(p.reviewedOn, rule.reviewEveryDays);
  if (p.kind === "time-sensitive") {
    if (!p.expiresOn) return { state: "held", why: "time-sensitive guide without an expiry date" };
    if (p.expiresOn < TODAY) return { state: "archived", why: `expired on ${p.expiresOn}`, nextReview };
  }
  if (age > rule.archiveAfterDays) return { state: "archived", why: `not reviewed for ${age} days (limit ${rule.archiveAfterDays})`, nextReview };
  if (age > rule.reviewEveryDays) return { state: "due", why: `review overdue by ${age - rule.reviewEveryDays} days`, nextReview };
  return { state: "live", why: "", nextReview };
}
const posts = D.posts.map((p) => ({ ...p, ev: evaluate(p) }));
const by = Object.fromEntries(posts.map((p) => [p.slug, p]));
const liveOrDue = posts.filter((p) => ["live", "due"].includes(p.ev.state));
const archived = posts.filter((p) => p.ev.state === "archived");

const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const A = (p, to, t) => `<a href="${rel(p, to)}">${esc(t)}</a>`;
const CSS = `:root{--bg:#f8f8f5;--ink:#202426;--mute:#5f666b;--line:#e0e1da;--accent:#1d5c63;--warn:#9a5b00}
@media(prefers-color-scheme:dark){:root{--bg:#121516;--ink:#e9eced;--mute:#9ba3a8;--line:#2a2f31;--accent:#7cc8d0;--warn:#f0b35f}}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:800px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0;font-weight:700}header a{color:var(--ink);text-decoration:none}
main{padding:16px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.4em 0}h2{font-size:1.2rem;margin:1.6em 0 .3em}a{color:var(--accent)}
.crumbs,.meta{font-size:14px;color:var(--mute)}.facts{display:grid;grid-template-columns:auto 1fr;gap:2px 14px;font-size:14px;border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:8px 0;margin:10px 0}.facts dt{color:var(--mute)}.facts dd{margin:0}
.banner{border-left:4px solid var(--warn);background:color-mix(in srgb,var(--bg) 85%,var(--warn) 15%);padding:10px 14px;margin:12px 0}.note{border-left:4px solid var(--accent);padding:8px 14px;background:color-mix(in srgb,var(--bg) 88%,var(--accent) 12%);font-size:15px;margin-top:28px}
.season{border:1px solid var(--line);border-radius:12px;padding:4px 16px 12px;margin:14px 0}a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}`;
const DISCLAIMER = `<p class="note">General information only. It is not tax, legal or financial advice and does not cover your circumstances. Rules differ by country, so each guide states the jurisdiction it was written for.</p>`;

function layout({ p, title, description, body, schema = [], crumbs = [], noindex = false }) {
  const bc = crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, to], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: abs(to) })) }] : [];
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : ""}<link rel="canonical" href="${abs(p)}">
<link rel="stylesheet" href="${rel(p, "/assets/style.css")}">
${[...schema, ...bc].map(ld).join("\n")}
</head>
<body>
<header><div class="wrap"><a href="${rel(p, "/")}">${esc(FIRM)}</a></div></header>
<main class="wrap">
${crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([n, to], i) => (i < crumbs.length - 1 ? `<a href="${rel(p, to)}">${esc(n)}</a> › ` : esc(n))).join("")}</nav>` : ""}
${body}
${DISCLAIMER}
</main>
</body>
</html>
`;
}
fs.rmSync(OUT, { recursive: true, force: true }); fs.rmSync(REP, { recursive: true, force: true });
const write = (root, r, d) => { const f = path.join(root, r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
write(OUT, "assets/style.css", CSS);
const sitemap = [];
const page = (p, lastmod, o) => { write(OUT, p.replace(/^\//, "") + "index.html", layout({ p, ...o })); if (!o.noindex) sitemap.push([p, lastmod]); };

/* ---- guide pages (live, due and archived all keep their URL) ---- */
for (const p of posts.filter((x) => x.ev.state !== "held")) {
  const path_ = `/blog/${p.slug}/`, rule = p.regulatory ? D.rules.regulatory : D.rules.evergreen, arch = p.ev.state === "archived";
  const repl = p.replacement && by[p.replacement] && ["live", "due"].includes(by[p.replacement].ev.state) ? by[p.replacement] : null;
  const banner = arch
    ? `<div class="banner" role="note"><b>Archived guide.</b> This guide is no longer maintained (${esc(p.ev.why)}), so it may be out of date. ${repl ? `Please read ${A(path_, `/blog/${repl.slug}/`, repl.title)} instead.` : `See the ${A(path_, "/blog/", "current guides")}.`}</div>`
    : p.ev.state === "due" ? `<div class="banner" role="note"><b>Due for review.</b> This guide was last reviewed on ${nice(p.reviewedOn)} and is waiting for its next review. Please check anything important with us.</div>` : "";
  page(path_, p.reviewedOn, {
    title: cut(`${arch ? "[Archived] " : ""}${p.title} | ${FIRM}`, 62), description: cut(p.summary, 158), noindex: arch,
    crumbs: [["Home", "/"], ["Blog", "/blog/"], [p.title, path_]],
    schema: arch ? [] : [{ "@context": "https://schema.org", "@type": "BlogPosting", headline: p.title, description: p.summary, datePublished: p.publishOn, dateModified: p.reviewedOn, author: { "@type": "Organization", name: FIRM }, inLanguage: "en-GB", mainEntityOfPage: abs(path_) }],
    body: `<h1>${esc(p.title)}</h1>
${banner}
<dl class="facts"><dt>Jurisdiction</dt><dd>${esc(p.jurisdiction)}</dd><dt>Published</dt><dd>${nice(p.publishOn)}</dd><dt>Last reviewed</dt><dd>${nice(p.reviewedOn)}</dd><dt>Reviewed by</dt><dd>${esc(p.reviewer)}</dd>
${arch ? "" : `<dt>Next review due</dt><dd>${nice(p.ev.nextReview)}</dd>`}${p.kind === "time-sensitive" ? `<dt>Valid until</dt><dd>${nice(p.expiresOn)}</dd>` : ""}<dt>Topic</dt><dd>${esc(taskBy[p.task].name)} · ${esc(seasonBy[p.season].name)}</dd></dl>
<p>${esc(p.summary)}</p>
${p.body.map((b) => `<h2>${esc(b.h)}</h2><p>${esc(b.p)}</p>`).join("\n")}
<p>${A(path_, "/blog/", "← All guides")}</p>`,
  });
}

/* ---- calendar / blog index ---- */
page("/blog/", TODAY, {
  title: `Guides for clients: seasonal blog | ${FIRM}`, description: cut(`Practical guides from ${FIRM} grouped by season and client task. Each guide shows its jurisdiction, review date and next review.`, 158),
  crumbs: [["Home", "/"], ["Blog", "/blog/"]],
  body: `<h1>Guides, by season</h1>
<p>Every guide shows the jurisdiction it was written for and when it was last reviewed. Guides that are not reviewed on time are marked, and then archived.</p>
${D.seasons.map((s) => `<section class="season"><h2>${esc(s.name)}</h2><p class="meta">${esc(s.theme)}</p><ul>${liveOrDue.filter((p) => p.season === s.id).map((p) => `<li>${A("/blog/", `/blog/${p.slug}/`, p.title)} <span class="meta">· reviewed ${nice(p.reviewedOn)}${p.ev.state === "due" ? " · due for review" : ""}</span></li>`).join("") || "<li class=\"meta\">No current guides this season.</li>"}</ul></section>`).join("\n")}
<h2>How we review and archive</h2>
<ul><li>General guides are reviewed every ${D.rules.evergreen.reviewEveryDays} days and archived if they are not reviewed within ${D.rules.evergreen.archiveAfterDays} days.</li>
<li>Guides about tax or legal rules need an official source and review by a qualified accountant, and are reviewed every ${D.rules.regulatory.reviewEveryDays} days.</li>
<li>Time-sensitive guides carry a "valid until" date and are archived on that date.</li></ul>
${archived.length ? `<p>${A("/blog/", "/blog/archive/", `Archived guides (${archived.length})`)}</p>` : ""}`,
});
page("/blog/archive/", TODAY, {
  title: `Archived guides | ${FIRM}`, description: `Guides that are no longer maintained by ${FIRM}, kept for reference with a notice.`, noindex: true,
  crumbs: [["Home", "/"], ["Blog", "/blog/"], ["Archive", "/blog/archive/"]],
  body: `<h1>Archived guides</h1><p>These guides are no longer maintained and may be out of date.</p><ul>${archived.map((p) => `<li>${A("/blog/archive/", `/blog/${p.slug}/`, p.title)} <span class="meta">· ${esc(p.ev.why)}</span></li>`).join("") || "<li>None.</li>"}</ul>`,
});
page("/", TODAY, {
  title: `${FIRM} | Practical guides for clients`, description: cut(`Seasonal guides from ${FIRM}, each with a jurisdiction, review date and next review.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "AccountingService", name: FIRM, url: abs("/"), email: D.firm.email }],
  body: `<h1>Practical guides for clients</h1><p>Read our ${A("/", "/blog/", "seasonal guides")}. Each one shows when it was last reviewed and what jurisdiction it covers.</p>`,
});
write(OUT, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map(([p, m]) => `  <url><loc>${abs(p)}</loc><lastmod>${m}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write(OUT, "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);

/* ---- 01 editorial calendar, 02 review workflow, 03 archive rules ---- */
write(REP, "editorial-calendar.md", `# Seasonal editorial calendar (today: ${TODAY})

Seasons are tied to client tasks, not to statutory dates. Anything that states a rule or deadline is regulatory and needs a source and a qualified reviewer.

${D.seasons.map((s) => `## ${s.name}: ${s.theme}\n| Guide | Task | Kind | Author | Reviewer | Publish | Next review | Status |\n|---|---|---|---|---|---|---|---|\n${posts.filter((p) => p.season === s.id).map((p) => `| ${p.title} | ${taskBy[p.task].name} | ${p.kind}${p.regulatory ? " (regulatory)" : ""} | ${p.author} | ${p.reviewer} | ${p.publishOn || "—"} | ${p.reviewedOn ? p.ev.nextReview || "—" : "—"} | ${p.ev.state}${p.ev.why ? ": " + p.ev.why : ""} |`).join("\n")}`).join("\n\n")}
`);
write(REP, "review-workflow.md", `# Expert review workflow

| Stage | Owner | Exit criterion |
|---|---|---|
${D.workflow.map((w) => `| ${w.stage} | ${w.owner} | ${w.exit} |`).join("\n")}

Regulatory content skips no stage: a ${D.regulatoryReviewer.toLowerCase()} must sign off and an official source must be recorded before it can be published.
`);
write(REP, "archive-rules.md", `# Update and archive rules

| Guide type | Review every | Notice shown when overdue | Archived when |
|---|---|---|---|
| General (evergreen) | ${D.rules.evergreen.reviewEveryDays} days | "Due for review" banner | not reviewed within ${D.rules.evergreen.archiveAfterDays} days |
| Regulatory | ${D.rules.regulatory.reviewEveryDays} days | "Due for review" banner | not reviewed within ${D.rules.regulatory.archiveAfterDays} days |
| Time-sensitive | by its expiry date | "Valid until" date shown | on the expiry date |

## What archiving does
- The URL stays live (no 404) so old links do not break.
- A notice explains why the guide is archived and links to the current guide.
- The page is set to \`noindex\` and removed from the sitemap and the blog index.
- It is listed on the archive page.

## Today
${posts.map((p) => `- **${p.title}:** ${p.ev.state}${p.ev.why ? " (" + p.ev.why + ")" : ""}`).join("\n")}
`);
write(REP, "post-status.md", `# Guide status\n\n${["live", "due", "archived", "held"].map((s) => `- ${s}: ${posts.filter((p) => p.ev.state === s).length}`).join("\n")}\n`);
console.log(`Guides: ${posts.filter((p) => p.ev.state === "live").length} live, ${posts.filter((p) => p.ev.state === "due").length} due for review, ${archived.length} archived, ${posts.filter((p) => p.ev.state === "held").length} held back.`);
