// Builds the learner question map + answer pages from data/learning.json  (node build.js)
// Outputs: dist/ site, output/question-map.md, output/freshness-checklist.md
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "learning.json"), "utf8"));
const NAME = D.platform.name;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => D.domain + p;
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const COURSE_REVIEW_DAYS = D.courseFactReviewDays || 180;
const stageBy = Object.fromEntries(D.stages.map((s) => [s.id, s]));
const courseBy = Object.fromEntries(D.courses.map((c) => [c.slug, c]));
const q = (tpl, c) => tpl.replace("{course}", c.title);

const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const A = (p, to, t) => `<a href="${rel(p, to)}">${esc(t)}</a>`;
const CSS = `:root{--bg:#f7f8fc;--ink:#1b2133;--mute:#5d6680;--line:#dde1ee;--accent:#3b4fd8}
@media(prefers-color-scheme:dark){:root{--bg:#10131d;--ink:#e9ecf6;--mute:#9aa3bd;--line:#272d42;--accent:#8fa0ff}}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:820px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0;font-weight:700}header a{color:var(--ink);text-decoration:none}
main{padding:16px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.4em 0}h2{font-size:1.2rem;margin:1.6em 0 .3em}a{color:var(--accent)}
.crumbs,.meta{font-size:14px;color:var(--mute)}.answer{font-size:1.05rem;margin:.2em 0}.due{background:color-mix(in srgb,var(--bg) 85%,#e0a000 15%);border-radius:8px;padding:6px 10px;font-size:14px}
.stage{border:1px solid var(--line);border-radius:12px;padding:6px 16px 12px;margin:14px 0;background:color-mix(in srgb,var(--bg) 96%,var(--ink) 4%)}.stage h2{margin-top:.8em}
table{border-collapse:collapse;width:100%;font-size:15px}th,td{border-bottom:1px solid var(--line);padding:8px 6px;text-align:left;vertical-align:top}th{width:30%;color:var(--mute)}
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
<header><div class="wrap"><a href="${rel(p, "/")}">${esc(NAME)}</a></div></header>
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
const page = (p, o) => { write(OUT, p.replace(/^\//, "") + "index.html", layout({ p, ...o })); sitemap.push(p); };

// one shared answer block: direct answer first, then who owns it and when it was last reviewed
function answerBlock(id, question, answer, owner, reviewedOn, every) {
  const age = days(reviewedOn, TODAY), due = age > every;
  return `<h2 id="${id}">${esc(question)}</h2>
<p class="answer">${esc(answer)}</p>
<p class="meta">Last reviewed ${reviewedOn} · Answer owner: ${esc(owner)}</p>${due ? `\n<p class="due">This answer is due for review. If anything here seems out of date, please <a href="mailto:${D.platform.supportEmail}">contact us</a>.</p>` : ""}`;
}

/* ---- 02 Course answer templates: same questions, same order, on every course ---- */
for (const c of D.courses) {
  const p = `/courses/${c.slug}/`;
  const items = D.courseQuestions.map((cq) => ({ cq, f: c.facts[cq.field], question: q(cq.template, c) }));
  page(p, {
    title: cut(`${c.title}: format, prerequisites and support | ${NAME}`, 62),
    description: cut(`${c.title} (${c.level}): is it live or self-paced, what you need first, what support you get, weekly time and start dates.`, 158),
    crumbs: [["Home", "/"], ["Question map", "/questions/"], [c.title, p]],
    schema: [{ "@context": "https://schema.org", "@type": "Course", name: c.title, educationalLevel: c.level, provider: { "@type": "Organization", name: NAME, url: abs("/") } },
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: items.map((i) => ({ "@type": "Question", name: i.question, acceptedAnswer: { "@type": "Answer", text: i.f.value } })) }],
    body: `<h1>${esc(c.title)}</h1>
<p class="answer">${esc(c.level)} course. The answers below come from the course owner's current information.</p>
<table><tbody>${items.map((i) => `<tr><th scope="row">${esc(i.cq.field === "start" ? "Start" : i.cq.field === "time" ? "Weekly time" : i.cq.field[0].toUpperCase() + i.cq.field.slice(1))}</th><td>${esc(i.f.value)}</td></tr>`).join("")}</tbody></table>
${items.map((i) => answerBlock(i.cq.id, i.question, i.f.value, i.cq.owner, i.f.reviewedOn, COURSE_REVIEW_DAYS)).join("\n")}
<p>${A(p, "/questions/", "← See all learner questions")}</p>`,
  });
}

/* ---- general answers ---- */
for (const g of D.general) {
  const p = `/answers/${g.id}/`;
  const beg = D.courses.filter((c) => c.level === "Beginner");
  page(p, {
    title: cut(`${g.question} | ${NAME}`, 62), description: cut(g.answer, 158),
    crumbs: [["Home", "/"], ["Question map", "/questions/"], [g.question, p]],
    schema: [{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: g.question, acceptedAnswer: { "@type": "Answer", text: g.answer } }] }],
    body: `<h1>${esc(g.question)}</h1>
${answerBlock(g.id, g.question, g.answer, g.owner, g.reviewedOn, g.reviewEveryDays).replace(/<h2[^>]*>[^<]*<\/h2>\n/, "")}
${g.dynamic === "beginnerCourses" ? `<h2>Beginner courses</h2><ul>${beg.map((c) => `<li>${A(p, `/courses/${c.slug}/`, c.title)}</li>`).join("")}</ul>` : `<h2>Related courses</h2><ul>${D.courses.slice(0, 3).map((c) => `<li>${A(p, `/courses/${c.slug}/`, c.title)}</li>`).join("")}</ul>`}
<p>${A(p, "/questions/", "← See all learner questions")}</p>`,
  });
}

/* ---- 01 Learner question map ---- */
page("/questions/", {
  title: `Learner questions by stage | ${NAME}`, description: cut(`Questions learners ask before, during and after choosing a course at ${NAME}, grouped by learning stage, with answers on format, prerequisites and support.`, 158),
  crumbs: [["Home", "/"], ["Question map", "/questions/"]],
  body: `<h1>Learner questions, by stage</h1><p class="answer">Find the answer to your question, grouped by where you are in choosing and taking a course.</p>
${D.stages.map((s) => {
    const gen = D.general.filter((g) => g.stage === s.id), cqs = D.courseQuestions.filter((x) => x.stage === s.id);
    return `<section class="stage"><h2>${esc(s.name)}</h2><p class="meta">${esc(s.intro)}</p>
${gen.length ? `<ul>${gen.map((g) => `<li>${A("/questions/", `/answers/${g.id}/`, g.question)}</li>`).join("")}</ul>` : ""}
${cqs.map((cq) => `<h3 style="font-size:1rem;margin:.8em 0 .2em">${esc(cq.template.replace("{course}", "a course"))}</h3><ul>${D.courses.map((c) => `<li><a href="${rel("/questions/", `/courses/${c.slug}/`)}#${cq.id}">${esc(q(cq.template, c))}</a></li>`).join("")}</ul>`).join("")}</section>`;
  }).join("\n")}`,
});
page("/", {
  title: `${NAME} | Clear answers about our courses`, description: cut(`Answers to the questions learners ask about format, prerequisites, support and start dates for ${D.courses.length} online courses.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "EducationalOrganization", name: NAME, url: abs("/") }],
  body: `<h1>Clear answers about our online courses</h1><p class="answer">Check the format, what you need first, what support you get and when you can start, before you enrol.</p>
<p>${A("/", "/questions/", "Browse learner questions by stage")}</p>
<h2>Courses</h2><ul>${D.courses.map((c) => `<li>${A("/", `/courses/${c.slug}/`, c.title)} <span class="meta">(${esc(c.level)})</span></li>`).join("")}</ul>`,
});
write(OUT, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((p) => `  <url><loc>${abs(p)}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write(OUT, "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);

/* ---- reports ---- */
const rows = [];
for (const c of D.courses) for (const cq of D.courseQuestions) { const f = c.facts[cq.field]; rows.push({ id: `${c.slug}#${cq.id}`, question: q(cq.template, c), owner: cq.owner, reviewedOn: f.reviewedOn, every: COURSE_REVIEW_DAYS, stage: cq.stage }); }
for (const g of D.general) rows.push({ id: g.id, question: g.question, owner: g.owner, reviewedOn: g.reviewedOn, every: g.reviewEveryDays, stage: g.stage });
write(REP, "question-map.md", `# Learner question map

${D.stages.map((s) => `## ${s.name} – ${s.intro}\n${rows.filter((r) => r.stage === s.id).map((r) => `- ${r.question}  \`${r.id}\``).join("\n")}`).join("\n\n")}

Total: ${rows.length} questions (${D.general.length} general, ${rows.length - D.general.length} course-specific from ${D.courseQuestions.length} templates × ${D.courses.length} courses).
`);
write(REP, "freshness-checklist.md", `# Content freshness checklist (today: ${TODAY})

| Answer | Owner | Last reviewed | Review every | Age | Status |
|---|---|---|---|---|---|
${rows.sort((a, b) => days(b.reviewedOn, TODAY) - days(a.reviewedOn, TODAY)).map((r) => { const age = days(r.reviewedOn, TODAY); return `| ${r.question} | ${r.owner} | ${r.reviewedOn} | ${r.every} d | ${age} d | ${age > r.every * 2 ? "**OVERDUE (urgent)**" : age > r.every ? "**Due for review**" : "OK"} |`; }).join("\n")}

## Each review
- [ ] Ask the owner to confirm the answer against the current course information.
- [ ] Update the value in \`data/learning.json\` and set \`reviewedOn\` to today.
- [ ] Rebuild: pages, schema and the question map update together.
`);
console.log(`Built ${sitemap.length} pages, ${rows.length} questions; ${rows.filter((r) => days(r.reviewedOn, TODAY) > r.every).length} answers due for review.`);
