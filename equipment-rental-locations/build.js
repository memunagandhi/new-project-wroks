// Builds the location architecture: dist/ site + output/page-map.md + output/briefs/<city>.md   (node build.js)
const fs = require("fs");
const path = require("path");
const { data, facts, decide } = require("./rules");

const DIR = __dirname, OUT = path.join(DIR, "dist"), REP = path.join(DIR, "output");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const abs = (p) => data.domain + p;
const C = data.company;
const catBy = Object.fromEntries(data.categories.map((c) => [c.slug, c]));
const regBy = Object.fromEntries(data.regions.map((r) => [r.slug, r]));
const cityBy = Object.fromEntries(data.cities.map((c) => [c.slug, c]));
data.cities.forEach((c) => { c.decision = decide(c); });
const hasPage = (c) => c.decision.type !== "none";

// URL helpers (relative links so the site works on any host or sub-path)
const cityPath = (c) => `/locations/${c.region}/${c.slug}/`;
const rel = (from, to) => { const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };
const relFile = (from, to) => path.posix.relative(from.replace(/\/$/, "") || "/", to);
const A = (from, to, text) => `<a href="${rel(from, to)}">${esc(text)}</a>`;
const tel = (p) => `tel:${p.replace(/\s/g, "")}`;
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

const CSS = `:root{--ink:#1d2327;--mute:#5d6870;--line:#dde3e7;--accent:#c2410c;--bg:#fafaf8}
@media(prefers-color-scheme:dark){:root{--ink:#eceff1;--mute:#9ba7b0;--line:#2b3338;--accent:#fb923c;--bg:#14181b}}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:860px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0}header .wrap{display:flex;gap:18px;flex-wrap:wrap;justify-content:space-between}
header a{text-decoration:none;color:var(--ink);font-weight:700}header nav a{font-weight:500;margin-left:14px}
main{padding:24px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.3em 0}h2{font-size:1.2rem;margin:1.8em 0 .3em}a{color:var(--accent)}
.crumbs,.meta{font-size:14px;color:var(--mute)}table{border-collapse:collapse;width:100%;font-size:15px}th,td{border-bottom:1px solid var(--line);padding:7px 6px;text-align:left}
.btn{display:inline-block;background:var(--accent);color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;padding:0;list-style:none}.cols li{border:1px solid var(--line);border-radius:10px;padding:12px}`;

function layout({ path: p, title, description, body, crumbs = [], schema = [] }) {
  const crumbHtml = crumbs.length ? `<nav class="crumbs">${crumbs.map(([t, to], i) => (to && i < crumbs.length - 1 ? A(p, to, t) : esc(t))).join(" › ")}</nav>` : "";
  const bc = crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([t, to], i) => ({ "@type": "ListItem", position: i + 1, name: t, item: abs(to || p) })) }] : [];
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${abs(p)}">
<link rel="stylesheet" href="${relFile(p, "/assets/style.css")}">
${[...schema, ...bc].map(ld).join("\n")}
</head>
<body>
<header><div class="wrap"><a href="${rel(p, "/")}">${esc(C.name)}</a><nav>${A(p, "/locations/", "Locations")}${A(p, "/equipment/", "Equipment")}</nav></div></header>
<main class="wrap">
${crumbHtml}
${body}
</main>
</body>
</html>
`;
}

fs.rmSync(OUT, { recursive: true, force: true }); fs.rmSync(REP, { recursive: true, force: true });
const write = (root, rel_, d) => { const f = path.join(root, rel_); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
const page = (p, opts) => { write(OUT, p.replace(/^\//, "") + "index.html", layout({ path: p, ...opts })); sitemap.push(p); };
const sitemap = [];
write(OUT, "assets/style.css", CSS);

// Home
page("/", {
  title: `${C.name} | Equipment hire across Yorkshire`,
  description: cut(`Hire excavators, scaffolding, generators and access platforms across Yorkshire. Depots in Leeds, Bradford and Sheffield. Call ${C.phone}.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "LocalBusiness", "@id": abs("/#business"), name: C.name, url: abs("/"), telephone: C.phone }],
  body: `<h1>Equipment hire across Yorkshire</h1><p>Hire from depots in ${data.cities.filter((c) => c.depot).map((c) => esc(c.name)).join(", ")} with delivery across the region.</p>
<h2>Where we hire</h2><ul class="cols">${data.regions.map((r) => `<li>${A("/", `/locations/${r.slug}/`, r.name)}</li>`).join("")}</ul>
<h2>What we hire</h2><ul class="cols">${data.categories.map((c) => `<li>${A("/", `/equipment/${c.slug}/`, c.name)}<br><small>${esc(c.blurb)}</small></li>`).join("")}</ul>`,
});

// Locations index
page("/locations/", {
  title: `Equipment hire locations | ${C.name}`, description: cut(`Depots and delivery areas for ${C.name} across ${data.regions.map((r) => r.name).join(", ")}.`, 158),
  crumbs: [["Home", "/"], ["Locations", "/locations/"]],
  body: `<h1>Our locations</h1><p>Choose a region to see depots, delivery areas and what is available near you.</p>
<ul class="cols">${data.regions.map((r) => `<li>${A("/locations/", `/locations/${r.slug}/`, r.name)}<br><small>${data.cities.filter((c) => c.region === r.slug).map((c) => esc(c.name)).join(", ")}</small></li>`).join("")}</ul>`,
});

// Region hubs
for (const r of data.regions) {
  const p = `/locations/${r.slug}/`, cities = data.cities.filter((c) => c.region === r.slug);
  page(p, {
    title: `Equipment hire in ${r.name} | ${C.name}`, description: cut(`${r.intro} Depots, delivery areas and availability in ${cities.map((c) => c.name).join(", ")}.`, 158),
    crumbs: [["Home", "/"], ["Locations", "/locations/"], [r.name, p]],
    body: `<h1>Equipment hire in ${esc(r.name)}</h1><p>${esc(r.intro)}</p>
<h2>Towns and cities</h2><ul class="cols">${cities.map((c) => hasPage(c)
      ? `<li>${A(p, cityPath(c), c.name)}<br><small>${c.depot ? "Depot" : `Delivered from ${esc(c.deliveryFrom)}`}</small></li>`
      : `<li>${esc(c.name)}<br><small>Delivered from ${esc(c.deliveryFrom)} depot · call ${esc(C.phone)} to book</small></li>`).join("")}</ul>`,
  });
}

// City pages (only where the rules say so)
for (const c of data.cities.filter(hasPage)) {
  const p = cityPath(c), region = regBy[c.region], depot = c.depot;
  const nb = c.neighbours.map((s) => cityBy[s]).filter(Boolean);
  const intro = depot
    ? `Collect from our ${esc(c.name)} depot at ${esc(depot.address)}, or have equipment delivered to site. ${esc(c.localNote)}`
    : `We hire to ${esc(c.name)} customers by delivery from our ${esc(c.deliveryFrom)} depot. ${esc(c.localNote)}`;
  page(p, {
    title: cut(`Equipment hire in ${c.name} | ${C.name}`, 60),
    description: cut(depot ? `Hire equipment in ${c.name}: collect from our depot at ${depot.address.split(",")[0]} or get delivery. Lead times and availability.` : `Equipment hire delivered to ${c.name} from our ${c.deliveryFrom} depot. Lead times, local access notes and availability.`, 158),
    crumbs: [["Home", "/"], ["Locations", "/locations/"], [region.name, `/locations/${region.slug}/`], [c.name, p]],
    schema: [depot
      ? { "@context": "https://schema.org", "@type": "LocalBusiness", name: `${C.name} – ${c.name}`, url: abs(p), telephone: depot.phone, address: { "@type": "PostalAddress", streetAddress: depot.address.split(",")[0], addressLocality: c.name, addressCountry: "GB" }, parentOrganization: { "@id": abs("/#business") } }
      : { "@context": "https://schema.org", "@type": "Service", name: `Equipment hire in ${c.name}`, areaServed: { "@type": "City", name: c.name }, provider: { "@id": abs("/#business") } }],
    body: `<h1>Equipment hire in ${esc(c.name)}</h1>
<p>${intro}</p>
<h2>Availability and lead times in ${esc(c.name)}</h2>
<table><tr><th>Equipment</th><th>Supply</th><th>Lead time</th></tr>${data.categories.map((cat) => { const a = c.availability[cat.slug]; return `<tr><td>${A(p, `/equipment/${cat.slug}/`, cat.name)}</td><td>${esc(a[0])}</td><td>${esc(a[1])}</td></tr>`; }).join("")}</table>
${depot ? `<h2>Depot details</h2><p>${esc(depot.address)}<br>Opening hours: ${esc(depot.hours)}<br>Phone: <a href="${tel(depot.phone)}">${esc(depot.phone)}</a></p>` : ""}
<h2>Typical jobs in ${esc(c.name)}</h2><ul>${c.localJobs.map((j) => `<li>${esc(j)}</li>`).join("")}</ul>
<h2>Access and delivery</h2><p>${esc(c.accessNote)}</p>
<h2>Nearby locations</h2><ul>${nb.map((n) => `<li>${hasPage(n) ? A(p, cityPath(n), `Equipment hire in ${n.name}`) : `${esc(n.name)} (see ${A(p, `/locations/${n.region}/`, regBy[n.region].name)})`}</li>`).join("")}</ul>
<p><a class="btn" href="${tel(depot ? depot.phone : C.phone)}">Call to book: ${esc(depot ? depot.phone : C.phone)}</a></p>
<p class="meta">Back to ${A(p, `/locations/${region.slug}/`, region.name)}</p>`,
  });
}

// Equipment pages: which locations supply each category, linking to city pages
for (const cat of data.categories) {
  const p = `/equipment/${cat.slug}/`;
  page(p, {
    title: `${cat.name} hire in Yorkshire | ${C.name}`, description: cut(`${cat.blurb} Available from depots in ${data.cities.filter((c) => c.depot).map((c) => c.name).join(", ")} with delivery across Yorkshire.`, 158),
    crumbs: [["Home", "/"], ["Equipment", "/equipment/"], [cat.name, p]],
    body: `<h1>${esc(cat.name)} hire</h1><p>${esc(cat.blurb)}</p>
<h2>Availability by location</h2><table><tr><th>Location</th><th>Supply</th><th>Lead time</th></tr>${data.cities.map((c) => { const a = c.availability[cat.slug]; return `<tr><td>${hasPage(c) ? A(p, cityPath(c), c.name) : esc(c.name)}</td><td>${esc(a[0])}</td><td>${esc(a[1])}</td></tr>`; }).join("")}</table>`,
  });
}
page("/equipment/", {
  title: `Equipment we hire | ${C.name}`, description: cut(`Excavators, scaffolding, generators, access platforms and compaction equipment from ${C.name}.`, 158),
  crumbs: [["Home", "/"], ["Equipment", "/equipment/"]],
  body: `<h1>Equipment we hire</h1><ul class="cols">${data.categories.map((c) => `<li>${A("/equipment/", `/equipment/${c.slug}/`, c.name)}<br><small>${esc(c.blurb)}</small></li>`).join("")}</ul>`,
});

write(OUT, "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((p) => `  <url><loc>${abs(p)}</loc></url>`).join("\n")}\n</urlset>\n`);
write(OUT, "robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);

// ---- 01 Coverage and page map ----
const R = data.rules;
write(REP, "page-map.md", `# Coverage and page map

Rule: a city gets its own page if it has a depot, **or** it has at least ${R.minMonthlyEnquiries} enquiries a month **and** at least ${R.minUniqueFacts} unique local facts. Otherwise it is listed on its region page only.

| City | Region | Enquiries/mo | Unique facts | Page | Why |
|---|---|---|---|---|---|
${data.cities.map((c) => `| ${c.name} | ${regBy[c.region].name} | ${c.enquiries} | ${facts(c)} | ${c.decision.type === "none" ? "—" : c.decision.type} | ${c.decision.why} |`).join("\n")}

**Pages built:** ${sitemap.length} (${data.cities.filter(hasPage).length} city pages from ${data.cities.length} cities).
`);

// ---- 02 Reusable location brief (one per city, shows what is filled and what is missing) ----
const ck = (ok, label, hint) => `- [${ok ? "x" : " "}] ${label}${ok ? "" : ` – ${hint}`}`;
for (const c of data.cities) {
  write(REP, `briefs/${c.slug}.md`, `# Location brief: ${c.name}

**Page decision:** ${c.decision.type === "none" ? "No own page" : c.decision.type} – ${c.decision.why}

## Must have (unique to this location)
${ck(c.depot || c.deliveryFrom, "Supply point (depot, or the depot it is delivered from)", "add depot or deliveryFrom")}
${ck(c.depot, "Depot address, hours and phone", "n/a unless a depot opens here")}
${ck(Object.keys(c.availability).length === data.categories.length, "Availability and lead time for every equipment category", "fill all categories")}
${ck(c.localNote, "Local note: what jobs and property types drive demand here", "write 1–2 sentences from real enquiries")}
${ck(c.localJobs.length, "Typical local jobs (2–4 bullets)", "list real recent job types")}
${ck(c.accessNote, "Access and delivery constraints (parking, weight limits, restricted hours)", "ask the delivery drivers")}
${ck(c.neighbours.length >= R.minNeighbourLinks || c.neighbours.length >= 1, "Nearby locations for internal links", "add neighbours")}

## Do not
- Copy another city's text and swap the name.
- Claim stock you do not hold at that supply point.
- Publish the page if fewer than ${R.minUniqueFacts} unique facts can be filled with real information.
`);
}
console.log(`Built ${sitemap.length} pages (${data.cities.filter(hasPage).length} city pages / ${data.cities.length} cities); output/page-map.md + ${data.cities.length} briefs.`);
