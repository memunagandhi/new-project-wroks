// Builds solar answer pages from atomic, sourced claims  (node build.js)
// Outputs: dist/ site, output/question-page-map.md, output/source-review-checklist.md
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "solar.json"), "utf8"));
const CO = D.company.name;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => D.domain + p;
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const C = D.claims;
const reviewer = (c) => D.reviewers[c.type];

// Publishing gate for a claim: verified + sourced + dated + fresh enough for its type.
const publishable = (c) => c.status === "verified" && c.source && D.sources[c.source] && c.verifiedOn && days(c.verifiedOn, TODAY) <= D.staleAfterDays[c.type] * 2;

const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const A = (p, to, t) => `<a href="${rel(p, to)}">${esc(t)}</a>`;
const CSS = `:root{--bg:#fffdf6;--ink:#232018;--mute:#6a6454;--line:#e8e1c9;--accent:#b45309}
@media(prefers-color-scheme:dark){:root{--bg:#161410;--ink:#f1ecde;--mute:#a79f8a;--line:#2d281d;--accent:#f0b35f}}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:800px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0;font-weight:700}header a{color:var(--ink);text-decoration:none}
main{padding:16px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.4em 0}h2{font-size:1.2rem;margin:1.7em 0 .3em}a{color:var(--accent)}
.crumbs,.meta{font-size:14px;color:var(--mute)}.answer p{margin:.3em 0}.held{background:color-mix(in srgb,var(--bg) 86%,var(--accent) 14%);border-radius:8px;padding:8px 12px;font-size:15px}
.cta{border:2px solid var(--accent);border-radius:12px;padding:12px 16px;margin:28px 0}.btn{display:inline-block;background:var(--accent);color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600}
.stage{border:1px solid var(--line);border-radius:12px;padding:6px 16px 12px;margin:14px 0}table{border-collapse:collapse;width:100%;font-size:15px}th,td{border-bottom:1px solid var(--line);padding:7px 6px;text-align:left}
a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}`;

function layout({ p, title, description, body, schema = [], crumbs = [] }) {
  const bc = crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, to], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: abs(to) })) }] : [];
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${abs(p)}">
<link rel="stylesheet" href="${rel(p, "/assets/style.css")}">
${[...schema, ...bc].map(ld).join("\n")}
</head>
<body>
<header><div class="wrap"><a href="${rel(p, "/")}">${esc(CO)}</a></div></header>
<main class="wrap">
${crumbs.length ? `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map(([n, to], i) => (i < crumbs.length - 1 ? `<a href="${rel(p, to)}">${esc(n)}</a> › ` : esc(n))).join("")}</nav>` : ""}
${body}
</main>
</body>
</html>
`;
}
fs.rmSync(OUT, { recursive: true, force: true }); fs.rmSync(REP, { recursive: true, force: true });
const write = (root, r, d) => { const f = path.join(root, r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
write(OUT, "assets/style.css", CSS);
const sitemap = [];
const page = (p, lastmod, o) => { write(OUT, p.replace(/^\//, "") + "index.html", layout({ p, ...o })); sitemap.push([p, lastmod]); };
const CTA = (p) => `<div class="cta"><b>Next step: a site assessment.</b> A surveyor looks at your roof and electrics and then sends a written proposal. <p><a class="btn" href="${rel(p, "/contact/")}">Request a site assessment</a></p></div>`;

/* ---- 02 Service answer blocks: same shape everywhere ---- */
function block(b) {
  const pub = b.claims.map((id) => C[id]).filter(publishable);
  const held = b.claims.map((id) => C[id]).filter((c) => !publishable(c));
  // "Based on" line lists only the sources/reviewers that actually back the published text
  const srcs = [...new Set(pub.map((c) => D.sources[c.source]))];
  const revs = [...new Set(pub.map((c) => reviewer(c)))];
  const oldest = pub.length ? pub.map((c) => c.verifiedOn).sort()[0] : null;
  return `<h2 id="${b.id}">${esc(b.question)}</h2>
<div class="answer">${pub.map((c) => `<p>${esc(c.text)}</p>`).join("")}${held.map((c) => `<p class="held">${esc(c.heldNote)}</p>`).join("")}</div>
${pub.length ? `<p class="meta">Based on: ${esc(srcs.join("; "))} · Reviewed by: ${esc(revs.join(", "))} · Checked ${oldest}</p>` : ""}`;
}
for (const pg of D.pages) {
  const p = `/services/${pg.slug}/`;
  const faq = pg.blocks.map((b) => ({ b, pub: b.claims.map((id) => C[id]).filter(publishable) })).filter((x) => x.pub.length);
  page(p, pg.updatedOn, {
    title: cut(`${pg.title} | ${CO}`, 62), description: cut(`${pg.intro} Answers are checked against our technical and process sources.`, 158),
    crumbs: [["Home", "/"], ["Questions", "/questions/"], [pg.title, p]],
    schema: [{ "@context": "https://schema.org", "@type": "Service", name: `Solar ${pg.topic}`, provider: { "@type": "Organization", name: CO, url: abs("/") }, url: abs(p) },
      ...(faq.length ? [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq.map(({ b, pub }) => ({ "@type": "Question", name: b.question, acceptedAnswer: { "@type": "Answer", text: pub.map((c) => c.text).join(" ") } })) }] : [])],
    body: `<h1>${esc(pg.title)}</h1><p>${esc(pg.intro)}</p>
${pg.blocks.map(block).join("\n")}
${CTA(p)}
<p class="meta">Page updated ${pg.updatedOn}. This is general information, not a quote. ${A(p, "/questions/", "See all questions")}</p>`,
  });
}

/* ---- 01 Question-to-page map ---- */
const all = D.pages.flatMap((pg) => pg.blocks.map((b) => ({ ...b, page: pg })));
page("/questions/", TODAY, {
  title: `Solar questions answered, by stage | ${CO}`, description: cut(`${all.length} questions homeowners ask before requesting a solar site assessment, grouped by stage with a link to the answer.`, 158),
  crumbs: [["Home", "/"], ["Questions", "/questions/"]],
  body: `<h1>Solar questions, by stage</h1><p>Find the answer to your question. Each question has one page that answers it.</p>
${D.stages.map((s) => `<section class="stage"><h2>${esc(s)}</h2><ul>${all.filter((x) => x.stage === s).map((x) => `<li><a href="${rel("/questions/", `/services/${x.page.slug}/`)}#${x.id}">${esc(x.question)}</a></li>`).join("")}</ul></section>`).join("\n")}`,
});
page("/contact/", TODAY, {
  title: `Request a site assessment | ${CO}`, description: cut(`Request a solar site assessment from ${CO}. A surveyor visits, then you receive a written proposal.`, 158),
  crumbs: [["Home", "/"], ["Contact", "/contact/"]],
  body: `<h1>Request a site assessment</h1><p>Email <a href="mailto:${D.company.email}">${esc(D.company.email)}</a> or call ${esc(D.company.phone)}. Read ${A("/contact/", "/services/site-assessment/", "what to expect from an assessment")} first.</p>`,
});
page("/", TODAY, {
  title: `${CO} | Clear answers before a solar site assessment`, description: cut(`Answers to the questions homeowners ask about roofs, installation steps, costs and maintenance, checked against our own sources.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "Organization", name: CO, url: abs("/"), email: D.company.email, telephone: D.company.phone }],
  body: `<h1>Clear answers before you request a site assessment</h1><p>We publish answers about roofs, installation and what affects cost, and we say plainly when something depends on your home.</p>
<ul>${D.pages.map((pg) => `<li>${A("/", `/services/${pg.slug}/`, pg.title)}</li>`).join("")}</ul><p>${A("/", "/questions/", "Browse all questions by stage")}</p>`,
});
write(OUT, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map(([p, m]) => `  <url><loc>${abs(p)}</loc><lastmod>${m}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write(OUT, "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);

/* ---- reports ---- */
write(REP, "question-page-map.md", `# Question-to-page map

Rule: each question has exactly one primary page and anchor.

| Stage | Question | Page | Anchor |
|---|---|---|---|
${D.stages.flatMap((s) => all.filter((x) => x.stage === s).map((x) => `| ${s} | ${x.question} | /services/${x.page.slug}/ | #${x.id} |`)).join("\n")}

${all.length} questions on ${D.pages.length} pages.
`);
const rows = Object.entries(C);
write(REP, "source-review-checklist.md", `# Source and review checklist (today: ${TODAY})

Technical and process claims: re-check every ${D.staleAfterDays.technical} days. **Financial claims (prices, savings, payback, incentives, warranties): every ${D.staleAfterDays.financial} days, approved by the ${D.reviewers.financial.toLowerCase()}, with a cited source.** Anything not verified is replaced on the page by a note, never by a guess.

| Claim | Type | Reviewer | Status | Source | Verified on | Age | Published |
|---|---|---|---|---|---|---|---|
${rows.map(([id, c]) => { const age = c.verifiedOn ? days(c.verifiedOn, TODAY) : null; return `| ${id}: ${c.text.length > 60 ? c.text.slice(0, 57) + "…" : c.text} | ${c.type} | ${reviewer(c)} | ${c.status} | ${c.source ? D.sources[c.source] : "—"} | ${c.verifiedOn || "—"} | ${age === null ? "—" : age + " d"} | ${publishable(c) ? "yes" : "**NO – replaced by a note**"} |`; }).join("\n")}

## Before marking a claim verified
- [ ] Technical: the lead installer checks it against the current technical guide.
- [ ] Financial: the finance manager checks every figure against the approved pricing sheet, and the sheet is dated.
- [ ] Record the source and today's date.
- [ ] Never state savings, payback or incentives without an approved source.
`);
const heldN = rows.filter(([, c]) => !publishable(c)).length;
console.log(`Built ${sitemap.length} pages, ${all.length} questions; ${heldN} of ${rows.length} claims held back (${rows.filter(([, c]) => !publishable(c) && c.type === "financial").length} financial).`);
