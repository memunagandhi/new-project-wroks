// Builds the FAQ knowledge hub from reviewed answers only  (node build.js)
// Outputs: dist/ site, output/ownership-notes.md, output/schema-plan.md, output/faq-taxonomy.md
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "faq.json"), "utf8"));
const NAME = D.firm.name;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => D.domain + p;
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// Publishing gate: published status, and for regulatory answers a cited source plus review by the required reviewer.
function gate(a) {
  if (a.status !== "published") return { ok: false, why: "draft" };
  if (!a.reviewedOn) return { ok: false, why: "no review date" };
  if (a.type === "regulatory" && !a.source) return { ok: false, why: "regulatory answer without a cited source" };
  if (a.type === "regulatory" && a.reviewer !== D.regulatoryReviewer) return { ok: false, why: `regulatory answer not reviewed by a ${D.regulatoryReviewer.toLowerCase()}` };
  return { ok: true, why: "" };
}
const live = D.answers.filter((a) => gate(a).ok);
const byTask = (t) => live.filter((a) => a.task === t.id);

const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const A = (p, to, t) => `<a href="${rel(p, to)}">${esc(t)}</a>`;
const CSS = `:root{--bg:#f8f8f5;--ink:#202426;--mute:#5f666b;--line:#e0e1da;--accent:#1d5c63}
@media(prefers-color-scheme:dark){:root{--bg:#121516;--ink:#e9eced;--mute:#9ba3a8;--line:#2a2f31;--accent:#7cc8d0}}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:800px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0;font-weight:700}header a{color:var(--ink);text-decoration:none}
main{padding:16px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.4em 0}h2{font-size:1.2rem;margin:1.6em 0 .3em}a{color:var(--accent)}
.crumbs,.meta{font-size:14px;color:var(--mute)}.answer{margin:.2em 0}.note{border-left:4px solid var(--accent);padding:8px 14px;background:color-mix(in srgb,var(--bg) 88%,var(--accent) 12%);font-size:15px;margin-top:28px}
.tasks{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px;padding:0;list-style:none}.tasks li{border:1px solid var(--line);border-radius:10px;padding:12px}
a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}`;
const DISCLAIMER = `<p class="note">This page gives general information about how ${esc(NAME)} works. It is not tax, legal or financial advice, and it does not cover your individual circumstances. Please contact us for advice on your situation.</p>`;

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
<header><div class="wrap"><a href="${rel(p, "/")}">${esc(NAME)}</a></div></header>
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
const page = (p, o) => { write(OUT, p.replace(/^\//, "") + "index.html", layout({ p, ...o })); sitemap.push(p); };

/* ---- 01 Reviewed FAQ taxonomy: one page per client task ---- */
for (const t of D.tasks) {
  const as = byTask(t); if (!as.length) continue;
  const p = `/faq/${t.id}/`;
  page(p, {
    title: cut(`${t.name}: frequently asked questions | ${NAME}`, 62), description: cut(`${t.intro} ${as.length} answers from ${NAME}, each with its last review date.`, 158),
    crumbs: [["Home", "/"], ["FAQ", "/faq/"], [t.name, p]],
    // Structured data only for answers that are visible on this page, word for word.
    schema: [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: as.map((a) => ({ "@type": "Question", name: a.question, acceptedAnswer: { "@type": "Answer", text: a.answer } })) }],
    body: `<h1>${esc(t.name)}</h1><p>${esc(t.intro)}</p>
${as.map((a) => `<h2 id="${a.id}">${esc(a.question)}</h2><p class="answer">${esc(a.answer)}</p><p class="meta">Last reviewed ${a.reviewedOn}${days(a.reviewedOn, TODAY) > a.reviewEveryDays ? " · due for re-review" : ""}${a.source ? ` · Source: ${esc(a.source)}` : ""}</p>`).join("\n")}
<p>${A(p, "/faq/", "← All topics")} · ${A(p, "/contact/", "Ask us something else")}</p>`,
  });
}
page("/faq/", {
  title: `FAQ: working with ${NAME}`, description: cut(`Answers to common questions about becoming a client, documents, timelines, fees and ongoing support at ${NAME}, grouped by task.`, 158),
  crumbs: [["Home", "/"], ["FAQ", "/faq/"]],
  body: `<h1>Frequently asked questions</h1><p>Answers are grouped by what you are trying to do. Each answer shows when it was last reviewed.</p>
<ul class="tasks">${D.tasks.filter((t) => byTask(t).length).map((t) => `<li>${A("/faq/", `/faq/${t.id}/`, t.name)}<br><small>${esc(t.intro)} (${byTask(t).length} answers)</small></li>`).join("")}</ul>
<h2>Popular questions</h2><ul>${live.slice(0, 5).map((a) => `<li><a href="${rel("/faq/", `/faq/${a.task}/`)}#${a.id}">${esc(a.question)}</a></li>`).join("")}</ul>`,
});
page("/contact/", {
  title: `Contact ${NAME}`, description: cut(`Contact ${NAME} by email or phone. We aim to reply within 2 working days.`, 158),
  crumbs: [["Home", "/"], ["Contact", "/contact/"]],
  body: `<h1>Contact us</h1><p>Email <a href="mailto:${D.firm.email}">${esc(D.firm.email)}</a> or call ${esc(D.firm.phone)}. We aim to reply within 2 working days.</p><p>${A("/contact/", "/faq/", "Read the FAQ first")}</p>`,
});
page("/", {
  title: `${NAME} | Accountants, with answers up front`, description: cut(`${NAME} is a small accountancy practice. Read how we work: becoming a client, documents, timelines and fees.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "AccountingService", name: NAME, url: abs("/"), email: D.firm.email, telephone: D.firm.phone }],
  body: `<h1>Accountants, with answers up front</h1><p>Before you get in touch, read how we work. Our ${A("/", "/faq/", "FAQ")} is reviewed on a schedule, and each answer shows its last review date.</p>`,
});
write(OUT, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((p) => `  <url><loc>${abs(p)}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write(OUT, "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);

/* ---- reports ---- */
write(REP, "faq-taxonomy.md", `# Reviewed FAQ taxonomy (grouped by client task)

${D.tasks.map((t) => `## ${t.name}\n${t.intro}\n${D.answers.filter((a) => a.task === t.id).map((a) => `- ${a.question} – ${gate(a).ok ? "published" : "HELD BACK (" + gate(a).why + ")"}`).join("\n")}`).join("\n\n")}
`);
write(REP, "ownership-notes.md", `# Answer ownership notes (today: ${TODAY})

Every answer has an **owner** (keeps it accurate), a **reviewer** (signs it off) and a review interval. Regulatory answers need a cited source and a ${D.regulatoryReviewer.toLowerCase()}.

| Answer | Type | Owner | Reviewer | Last reviewed | Next review due | Status |
|---|---|---|---|---|---|---|
${D.answers.map((a) => { const g = gate(a); const next = a.reviewedOn ? addDays(a.reviewedOn, a.reviewEveryDays) : "—"; const st = !g.ok ? `held back: ${g.why}` : next < TODAY ? "**due for review**" : "OK"; return `| ${a.question} | ${a.type} | ${a.owner} | ${a.reviewer} | ${a.reviewedOn || "—"} | ${next} | ${st} |`; }).join("\n")}

## When you review an answer
- [ ] Owner confirms it still matches how the firm works today.
- [ ] Reviewer signs off (a qualified accountant for anything about tax or legal rules).
- [ ] Regulatory answers: add the official source and check the wording against it.
- [ ] Update \`reviewedOn\`, rebuild. The page, its schema and the review date change together.
`);
write(REP, "schema-plan.md", `# Visible-content schema plan

Rule: structured data describes only what a visitor can see on that page.

| Page | Schema | Source of truth |
|---|---|---|
| Home | AccountingService (name, url, email, telephone) | data/faq.json firm |
| Each /faq/<task>/ page | FAQPage with every visible question and answer, word for word | published answers for that task |
| Hub, contact | BreadcrumbList only | – |

Not used: FAQ schema for draft or held-back answers, review/rating markup, any claim about fees, savings or outcomes. Published schema is generated from the same answer objects as the page text, and \`audit.js\` compares them.

Held back right now: ${D.answers.filter((a) => !gate(a).ok).map((a) => `"${a.question}" (${gate(a).why})`).join("; ") || "none"}.
`);
console.log(`Published ${live.length} of ${D.answers.length} answers on ${sitemap.length} pages; ${D.answers.length - live.length} held back.`);
