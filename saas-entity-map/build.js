// Builds the entity map deliverables  (node build.js)
// output/entity-map.md, source-inventory.md, consistency-report.md, priority-page-briefs/*.md ; dist/index.html + dist/schema/software-application.jsonld
const fs = require("fs");
const path = require("path");
const { D, TODAY, days, claimState, findings, questions, briefs, prod, srcBy, surfBy } = require("./analyze");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
fs.rmSync(OUT, { recursive: true, force: true }); fs.rmSync(REP, { recursive: true, force: true });
const write = (root, r, d) => { const f = path.join(root, r); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const B = D.brand;
const okClaims = (ids) => ids.filter((id) => claimState[id].ok).map((id) => D.claims[id]);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50);

/* ---- 01 Brand and product entity map ---- */
const entityMd = `# Brand and product entity map

## Brand (canonical)
| Field | Value |
|---|---|
| Name | ${B.name} |
| Legal name | ${B.legalName} |
| URL | ${B.url} |
| HQ | ${B.hq} |
| Category | ${B.category} |
| One-line description | ${B.oneLiner} |
| Audiences | ${B.audiences.join(", ")} |

## Product (canonical)
| Field | Value |
|---|---|
| Name | **${prod.name}** (use exactly this everywhere) |
| Category | ${prod.category} |
| Description | ${prod.oneLiner} |
| Approved short variants | ${(prod.approvedShortVariants || []).join(" / ")} |
| Audiences | ${prod.audiences.join(", ")} |
| Use cases | ${prod.useCases.join("; ")} |

## Relationships
- ${B.name} **makes** ${prod.name}
- ${prod.name} **serves** ${prod.audiences.join(" and ")}
- ${prod.name} **is used for** ${prod.useCases.join("; ")}
${prod.integrations.map((i) => `- ${prod.name} **integrates with** ${i.name} – ${claimState[i.claim].ok ? "verified, may be published" : "**NOT verified, do not publish** (" + claimState[i.claim].why + ")"}`).join("\n")}

## Claims that may be used today
${okClaims(Object.keys(D.claims)).map((c) => `- ${c.text} _(source: ${srcBy[c.source].title})_`).join("\n")}

## Claims held back
${Object.entries(D.claims).filter(([id]) => !claimState[id].ok).map(([id, c]) => `- ${c.text} _(${c.type}; ${claimState[id].why})_`).join("\n")}
`;
write(REP, "entity-map.md", entityMd);

/* ---- 02 Source inventory ---- */
write(REP, "source-inventory.md", `# Source inventory (today: ${TODAY})

Claims may only be made from these sources, and a claim's source must be the right type (security claims need a certificate or audit report, customer claims need an approved reference).

| Source | Type | Owner | Last reviewed | Age | Claims it supports |
|---|---|---|---|---|---|
${D.sources.map((s) => `| ${s.title} (${s.id}) | ${s.type} | ${s.owner} | ${s.reviewedOn} | ${days(s.reviewedOn, TODAY)} d | ${Object.entries(D.claims).filter(([, c]) => c.source === s.id).map(([id]) => id).join(", ") || "none"} |`).join("\n")}

## Rules for claim sources
${Object.entries(D.claimSourceRules).map(([t, n]) => `- **${t}** claims need: ${n.join(" or ")}${D.sources.some((s) => n.includes(s.type)) ? "" : " – **no such source in the inventory yet**"}`).join("\n")}

## Claim register
| Claim | Type | Status | Source | Verified on | Usable |
|---|---|---|---|---|---|
${Object.entries(D.claims).map(([id, c]) => `| ${id}: ${c.text} | ${c.type} | ${c.status} | ${c.source || "—"} | ${c.verifiedOn || "—"} | ${claimState[id].ok ? "yes" : "no – " + claimState[id].why} |`).join("\n")}
`);

/* ---- consistency report ---- */
const cons = findings.filter((f) => f.area === "consistency");
write(REP, "consistency-report.md", `# Consistency report: where the brand and product are described

Each surface is compared with the canonical entity map. (The sample surfaces contain deliberate inconsistencies.)

| Surface | Kind | Brand | Product | Category | Description | Audience | Claims |
|---|---|---|---|---|---|---|---|
${D.surfaces.map((s) => { const f = cons.filter((x) => x.where.startsWith(s.name)); const flag = (k) => (f.some((x) => x.msg.startsWith(k)) ? "✗" : "✓"); return `| ${s.name} | ${s.kind} | ${flag("Brand")} | ${flag("Product")} | ${flag("Category")} | ${f.some((x) => x.msg.startsWith("Description")) ? "~" : "✓"} | ${flag("Audience")} | ${f.some((x) => x.msg.startsWith("Uses")) ? "✗" : "✓"} |`; }).join("\n")}

✓ matches · ✗ must be fixed · ~ not an approved line

## Fix list
${cons.map((f) => `- **${f.where}:** ${f.msg}`).join("\n") || "None."}
`);

/* ---- 03 Priority page briefs ---- */
write(REP, "priority-queue.md", `# Buyer question priority (score = importance × coverage gap; gap 3 = no page, 1 = one page, 0 = two or more)

| Rank | Question | Stage | Importance | Own pages answering it | Score |
|---|---|---|---|---|---|
${questions.map((q, i) => `| ${i + 1} | ${q.question} | ${q.stage} | ${q.importance} | ${q.coverage} | ${q.score} |`).join("\n")}
`);
briefs.forEach((q, i) => {
  const rel = Object.values(D.claims).map((c, k) => [Object.keys(D.claims)[k], c]);
  const okForBrief = rel.filter(([id]) => claimState[id].ok);
  const held = rel.filter(([id]) => !claimState[id].ok);
  write(REP, `priority-page-briefs/${String(i + 1).padStart(2, "0")}-${slug(q.question)}.md`, `# Brief ${i + 1}: ${q.question}

- **Stage:** ${q.stage} · **Importance:** ${q.importance}/5 · **Score:** ${q.score} · **Current coverage:** ${q.coverage} page(s)
- **Product name to use:** ${prod.name} · **Category wording:** ${prod.category}
- **Opening answer (use approved wording):** ${prod.oneLiner}
- **Audience:** ${prod.audiences.join(", ")}

## Facts you may state (verified)
${okForBrief.map(([id, c]) => `- ${c.text} _(${id}, source: ${srcBy[c.source].title})_`).join("\n")}

## Do NOT state (not verified yet)
${held.map(([id, c]) => `- ${c.text} _(${id}: ${claimState[id].why})_`).join("\n")}

## Page requirements
- One H1 that repeats the buyer's question in plain words; direct answer in the first paragraph.
- Cite the source behind each factual statement on the page or link to it.
- Link to: ${D.surfaces.filter((s) => s.kind === "own").map((s) => s.name.toLowerCase()).join(", ")}.
- Schema: SoftwareApplication (name, category, description, feature list) using only verified facts. No ratings or reviews unless collected on the page.
- If the answer needs a fact that is not verified, say what you do know and where to ask, instead of guessing.
`);
});

/* ---- generated schema (verified facts only) ---- */
write(OUT, "schema/software-application.jsonld", JSON.stringify([
  { "@context": "https://schema.org", "@type": "Organization", "@id": D.domain + "/#org", name: B.name, legalName: B.legalName, url: B.url, description: B.oneLiner },
  { "@context": "https://schema.org", "@type": "SoftwareApplication", name: prod.name, applicationCategory: "BusinessApplication", description: prod.oneLiner, publisher: { "@id": D.domain + "/#org" },
    featureList: okClaims(prod.claims.filter((id) => D.claims[id].type === "product")).map((c) => c.text) },
], null, 2) + "\n");

/* ---- one HTML view of everything ---- */
const md2rows = (arr) => arr.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("");
write(OUT, "index.html", `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Entity and source map: ${esc(B.name)}</title>
<style>:root{--bg:#f7f8fb;--ink:#1b2030;--mute:#5d6680;--line:#dde1ee;--bad:#b42318;--ok:#157f3b;--warn:#a15c00}@media(prefers-color-scheme:dark){:root{--bg:#10131c;--ink:#e9ecf6;--mute:#9aa3bd;--line:#272d42;--bad:#ff8a80;--ok:#6fd08c;--warn:#f0b35f}}
body{margin:0;font:16px/1.6 system-ui,Segoe UI,Arial,sans-serif;background:var(--bg);color:var(--ink)}main{max-width:1000px;margin:0 auto;padding:20px}h1{font-size:1.8rem}h2{margin-top:2em}
table{border-collapse:collapse;width:100%;font-size:14px;display:block;overflow-x:auto}th,td{border:1px solid var(--line);padding:6px 8px;text-align:left;vertical-align:top}th{background:color-mix(in srgb,var(--bg) 85%,var(--ink) 15%)}
.err{color:var(--bad);font-weight:600}.warn{color:var(--warn)}.ok{color:var(--ok)}.note{color:var(--mute)}</style></head><body><main>
<h1>Entity and source map: ${esc(B.name)}</h1><p class="note">Sample concept with fictional data. Today: ${TODAY}.</p>
<h2>1 · Brand and product entity map</h2>
<table><tr><th>Field</th><th>Canonical value</th></tr>${md2rows([["Brand", B.name], ["Product", prod.name], ["Category", prod.category], ["Description", prod.oneLiner], ["Audiences", prod.audiences.join(", ")], ["Use cases", prod.useCases.join("; ")], ["Integrations", prod.integrations.map((i) => `${i.name} (${claimState[i.claim].ok ? "verified" : "not verified"})`).join(", ")]])}</table>
<h2>Where it is described, versus the map</h2>
<table><tr><th>Surface</th><th>Problems</th></tr>${D.surfaces.map((s) => { const f = findings.filter((x) => x.area === "consistency" && x.where.startsWith(s.name)); return `<tr><td>${esc(s.name)} (${s.kind})</td><td>${f.length ? f.map((x) => `<span class="${x.level === "ERROR" ? "err" : "warn"}">${esc(x.msg)}</span>`).join("<br>") : '<span class="ok">Consistent</span>'}</td></tr>`; }).join("")}</table>
<h2>2 · Source inventory</h2>
<table><tr><th>Source</th><th>Type</th><th>Owner</th><th>Reviewed</th></tr>${md2rows(D.sources.map((s) => [s.title, s.type, s.owner, s.reviewedOn]))}</table>
<table><tr><th>Claim</th><th>Type</th><th>Usable</th></tr>${Object.entries(D.claims).map(([id, c]) => `<tr><td>${esc(c.text)}</td><td>${c.type}</td><td class="${claimState[id].ok ? "ok" : "err"}">${claimState[id].ok ? "Yes" : "No: " + esc(claimState[id].why)}</td></tr>`).join("")}</table>
<h2>3 · Priority page briefs</h2>
<table><tr><th>#</th><th>Buyer question</th><th>Stage</th><th>Importance</th><th>Pages today</th><th>Score</th></tr>${md2rows(questions.map((q, i) => [i + 1, q.question, q.stage, q.importance, q.coverage, q.score]))}</table>
<p class="note">Briefs for the top ${briefs.length} are in <code>output/priority-page-briefs/</code>.</p>
</main></body></html>`);
console.log(`Entity map built: ${D.surfaces.length} surfaces checked, ${findings.filter((f) => f.area === "consistency" && f.level === "ERROR").length} consistency errors, ${briefs.length} priority briefs.`);
