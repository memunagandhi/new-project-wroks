// Builds the Surat weekend guide cluster  (node build.js)
// Outputs: dist/ site, output/pillar-outline.md, output/itinerary-briefs/<slug>.md, output/fact-check-checklist.md
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
const D = JSON.parse(fs.readFileSync(path.join(DIR, "data", "guide.json"), "utf8"));
const OP = D.operator.name, REV = D.reviewer;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => D.domain + p;
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const TODAY = new Date().toISOString().slice(0, 10);
const days = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);
const addDays = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const P = D.pillar, PP = `/${P.slug}/`;
const guideBy = Object.fromEntries(D.guides.map((g) => [g.slug, g]));

// A fact may be published only when verified, sourced and dated; time-sensitive facts also must be recent.
const publishable = (f) => f.status === "verified" && f.source && f.verifiedOn && (f.kind === "stable" || days(f.verifiedOn, TODAY) <= D.staleAfterDays["time-sensitive"]);

const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const A = (p, to, t) => `<a href="${rel(p, to)}">${esc(t)}</a>`;
const CSS = `:root{--bg:#fbf9f4;--ink:#25221d;--mute:#6a655b;--line:#e6dfd0;--accent:#a4471b}
@media(prefers-color-scheme:dark){:root{--bg:#161411;--ink:#efeae0;--mute:#a69e90;--line:#2d2822;--accent:#e9a073}}
*{box-sizing:border-box}body{margin:0;font:17px/1.7 Georgia,'Times New Roman',serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:780px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0;font:700 16px system-ui,sans-serif}header a{color:var(--ink);text-decoration:none}
main{padding:16px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.4em 0}h2{font-size:1.3rem;margin:1.7em 0 .3em}h3{font-size:1.05rem;margin:1.2em 0 .1em}a{color:var(--accent)}
.crumbs,.meta{font:14px system-ui,sans-serif;color:var(--mute)}.byline{font:14px system-ui,sans-serif;color:var(--mute);border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:6px 0;margin:10px 0}
.check{border-left:4px solid var(--accent);padding:8px 14px;background:color-mix(in srgb,var(--bg) 88%,var(--accent) 12%);font:15px system-ui,sans-serif;margin:10px 0}
.block{border:1px solid var(--line);border-radius:12px;padding:6px 16px 10px;margin:12px 0}.when{font:700 12px system-ui,sans-serif;text-transform:uppercase;letter-spacing:.08em;color:var(--accent)}
.next{border:1px solid var(--line);border-radius:12px;padding:12px 16px;margin:24px 0;font-family:system-ui,sans-serif}a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}`;

function layout({ p, title, description, body, schema = [], crumbs = [] }) {
  const bc = crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, to], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: abs(to) })) }] : [];
  return `<!doctype html>
<html lang="en-IN">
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
<header><div class="wrap"><a href="${rel(p, "/")}">${esc(OP)} · Surat guides</a></div></header>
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
const byline = (u) => `<p class="byline">Reviewed by ${esc(REV.name)} · Last updated ${u}</p>`;
const CHECK_NOTE = `<p class="check"><b>Check before you go.</b> Opening days, hours, entry fees, transport and local conditions change. Confirm them with the venue or local authority before you travel.</p>`;

/* ---- 02 Itinerary articles ---- */
for (const g of D.guides) {
  const p = `/${P.slug}/${g.slug}/`;
  const held = [];   // time-sensitive facts that are not published
  const blocks = g.blocks.map((b) => {
    const facts = b.facts.map((id) => ({ id, ...D.facts[id] }));
    const pub = facts.filter(publishable), hold = facts.filter((f) => !publishable(f));
    hold.forEach((f) => held.push(f.text.toLowerCase()));
    return `<div class="block"><div class="when">${esc(b.when)}</div><h3>${esc(b.stop)}</h3>
<p>${esc(b.why)}</p>${pub.map((f) => `<p>${esc(f.text)}</p>`).join("")}
<p class="meta">Suggested time: ${esc(b.suggestedTime)}${hold.length ? ` · To confirm before you go: ${esc(hold.map((f) => f.text.toLowerCase()).join("; "))}` : ""}</p></div>`;
  }).join("\n");
  const nxt = guideBy[g.next];
  page(p, g.updatedOn, {
    title: cut(`${g.title} | ${OP}`, 62), description: cut(`${g.summary} ${g.duration}. Reviewed by our local guide editor, updated ${g.updatedOn}.`, 158),
    crumbs: [["Home", "/"], ["Weekend guide", PP], [g.title, p]],
    schema: [{ "@context": "https://schema.org", "@type": "Article", headline: g.title, description: g.summary, dateModified: g.updatedOn, author: { "@type": "Organization", name: OP },
      reviewedBy: { "@type": "Person", name: REV.name }, mainEntityOfPage: abs(p), isPartOf: { "@id": abs(PP) } }],
    body: `<h1>${esc(g.title)}</h1>
${byline(g.updatedOn)}
<p>${esc(g.summary)} <b>For:</b> ${esc(g.audience)} <b>Length:</b> ${esc(g.duration)}.</p>
${CHECK_NOTE}
<h2>The plan</h2>
${blocks}
<div class="next"><b>Next:</b> ${A(p, `/${P.slug}/${nxt.slug}/`, nxt.title)}</div>
<h2>More Surat guides</h2><ul>${g.related.map((r) => `<li>${A(p, `/${P.slug}/${r}/`, guideBy[r].title)}</li>`).join("")}</ul>
<p>${A(p, PP, "← Back to the weekend in Surat planning guide")}</p>`,
  });
}

/* ---- 01 Local guide pillar ---- */
page(PP, P.updatedOn, {
  title: cut(`${P.title} | ${OP}`, 62), description: cut(`Plan a weekend in Surat: how to order your stops, ${D.guides.length} itinerary guides and what to check before you travel. Reviewed and dated.`, 158),
  crumbs: [["Home", "/"], ["Weekend guide", PP]],
  schema: [{ "@context": "https://schema.org", "@type": "WebPage", "@id": abs(PP), name: P.title, url: abs(PP), lastReviewed: P.updatedOn, reviewedBy: { "@type": "Person", name: REV.name }, about: { "@type": "City", name: "Surat" } }],
  body: `<h1>${esc(P.title)}</h1>
${byline(P.updatedOn)}
<p>${esc(P.intro)}</p>
${CHECK_NOTE}
<h2>How to plan your weekend</h2><ul>${P.planning.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
<h2>Itinerary guides</h2>
${D.guides.map((g) => `<h3>${A(PP, `/${P.slug}/${g.slug}/`, g.title)}</h3><p>${esc(g.summary)} <span class="meta">${esc(g.theme)} · ${esc(g.duration)}</span></p>`).join("\n")}
<h2>How we keep these guides accurate</h2>
<p>Each guide names its reviewer and shows when it was last updated. We only state what we have checked. Anything that changes often, such as hours, fees and transport, is left for you to confirm with the venue.</p>`,
});
page("/", P.updatedOn, {
  title: `${OP} | Local guides for visiting Surat`, description: cut(`Practical Surat guides from ${OP}: a weekend planning guide and itineraries for the old city, the coast, families and food.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "TravelAgency", name: OP, url: abs("/"), email: D.operator.email, areaServed: { "@type": "City", name: "Surat" } }],
  body: `<h1>Local guides for visiting Surat</h1><p>Practical, reviewed guides for short stays. Start with the ${A("/", PP, "weekend planning guide")}.</p>`,
});
write(OUT, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map(([p, m]) => `  <url><loc>${abs(p)}</loc><lastmod>${m}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write(OUT, "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);

/* ---- reports: pillar outline, itinerary briefs, fact-check checklist ---- */
write(REP, "pillar-outline.md", `# Local guide pillar outline

**${P.title}** (${PP}) – reviewer: ${REV.name}; updated ${P.updatedOn}

1. Intro: what Surat is, who the guide is for
2. How to plan your weekend (order stops by area, max 3 main stops a day, confirm time-sensitive details)
3. Itinerary guides (each links back to this page)
${D.guides.map((g) => `   - ${g.title} – ${g.theme}, ${g.duration}`).join("\n")}
4. How we keep guides accurate (named reviewer, update date, nothing unverified stated)

Cluster rules: pillar links to every itinerary; every itinerary links back to the pillar, to a "next" guide and to two related guides.
`);
for (const g of D.guides) {
  const ids = [...new Set(g.blocks.flatMap((b) => b.facts))];
  write(REP, `itinerary-briefs/${g.slug}.md`, `# Brief: ${g.title}

- **Audience:** ${g.audience}
- **Theme / length:** ${g.theme}, ${g.duration}
- **Reviewer:** ${REV.name} · **Last updated:** ${g.updatedOn}
- **Links:** pillar (${PP}); next: ${g.next}; related: ${g.related.join(", ")}

## Stops
${g.blocks.map((b) => `- **${b.when} – ${b.stop}:** ${b.why} (${b.suggestedTime})`).join("\n")}

## Facts this article depends on
${ids.map((id) => { const f = D.facts[id]; return `- [${publishable(f) ? "x" : " "}] \`${id}\` (${f.kind}) ${f.text}${publishable(f) ? "" : " – **needs verification before it can be published**"}`; }).join("\n")}

## Writing rules
- State only verified facts. Estimates are labelled "our estimate".
- Do not write "best", "must-see", "hidden gem", "safe" or "guaranteed".
- Safety and conditions: point to local signage and authorities, do not make promises.
`);
}
const fr = Object.entries(D.facts);
write(REP, "fact-check-checklist.md", `# Fact-check and update checklist (today: ${TODAY})

Stable facts are re-checked every ${D.staleAfterDays.stable} days; time-sensitive facts every ${D.staleAfterDays["time-sensitive"]} days and may be published only while fresh.

| Fact id | Kind | Status | Source | Verified on | Age | Action |
|---|---|---|---|---|---|---|
${fr.map(([id, f]) => { const age = f.verifiedOn ? days(f.verifiedOn, TODAY) : null; const lim = D.staleAfterDays[f.kind]; const act = !f.verifiedOn ? "**Verify with the venue and add a source**" : age > lim ? "**Re-check (stale)**" : `Re-check by ${addDays(f.verifiedOn, lim)}`; return `| ${id} | ${f.kind} | ${f.status} | ${f.source || "—"} | ${f.verifiedOn || "—"} | ${age === null ? "—" : age + " d"} | ${act} |`; }).join("\n")}

## Before marking a fact verified
- [ ] Check it with the venue or an official source, not a blog or an older listing.
- [ ] Record the source and today's date.
- [ ] Update the guide's "last updated" date and reviewer.
- [ ] Rebuild so pages, dates and sitemap stay in step.
`);
const heldN = fr.filter(([, f]) => !publishable(f)).length;
console.log(`Built ${sitemap.length} pages (1 pillar + ${D.guides.length} itineraries); ${heldN} of ${fr.length} facts held back as unverified.`);
