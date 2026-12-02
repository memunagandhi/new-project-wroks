// Builds branch pages from the single source of truth in data/locations.json  (node build.js)
const fs = require("fs");
const path = require("path");

const DIR = __dirname, OUT = path.join(DIR, "dist");
const S = JSON.parse(fs.readFileSync(path.join(DIR, "data", "locations.json"), "utf8"));
const org = S.organisation;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");
const abs = (p) => S.domain + p;
const short = (d) => (d.length === 1 ? d[0].slice(0, 3) : d.length === 7 ? "Daily" : `${d[0].slice(0, 3)}–${d[d.length - 1].slice(0, 3)}`);
const hoursText = (h) => h.map((x) => `${short(x.days)} ${x.opens}–${x.closes}`).join(", ");
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

const CSS = `:root{--ink:#1c2b2d;--mute:#5a6b6e;--line:#d9e3e4;--accent:#0f766e;--bg:#f6faf9}
@media(prefers-color-scheme:dark){:root{--ink:#e6f0f0;--mute:#9db1b3;--line:#27393b;--accent:#5fd1c6;--bg:#0f1819}}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:820px;margin:0 auto;padding:0 20px}header{border-bottom:1px solid var(--line);padding:14px 0;font-weight:700}header a{text-decoration:none;color:var(--ink)}
main{padding:24px 0 56px}h1{font-size:2rem;line-height:1.2;margin:.3em 0}h2{font-size:1.25rem;margin:1.8em 0 .3em}a{color:var(--accent)}
.crumbs,.meta{font-size:14px;color:var(--mute)}.card{border:1px solid var(--line);border-radius:12px;padding:16px;margin:12px 0}
.btn{display:inline-block;background:var(--accent);color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600}
.note{border-left:4px solid var(--accent);padding:8px 14px;background:color-mix(in srgb,var(--bg) 88%,var(--accent) 12%);font-size:15px;margin:24px 0}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid var(--line);padding:6px 4px;text-align:left}`;

const layout = ({ depth, path: p, title, description, body, schema = [], crumbs = "" }) => {
  const up = "../".repeat(depth);
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${abs(p)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${abs(p)}">
<link rel="stylesheet" href="${up}assets/style.css">
${schema.map(ld).join("\n")}
</head>
<body>
<header><div class="wrap"><a href="${up || "./"}">${esc(org.name)}</a></div></header>
<main class="wrap">
${crumbs}
${body}
<p class="note">${esc(S.emergencyNote)} The information on this page is general and is not medical advice.</p>
</main>
</body>
</html>
`;
};

fs.rmSync(OUT, { recursive: true, force: true });
const write = (rel, data) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
write("assets/style.css", CSS);

const pages = ["/"];
// Locations hub
write("index.html", layout({
  depth: 0, path: "/", title: `${org.name} | Our locations in Leeds`,
  description: cut(`Find a ${org.name} branch near you: addresses, opening hours, services and accessibility information.`, 158),
  schema: [{ "@context": "https://schema.org", "@type": "MedicalOrganization", "@id": abs("/#org"), name: org.name, url: abs("/"), telephone: org.phone, email: org.email }],
  body: `<h1>Our locations</h1><p>${esc(org.name)} has ${S.locations.length} branches in Leeds. Choose your nearest branch for opening hours, services and how to get there.</p>
${S.locations.map((l) => `<div class="card"><h2 style="margin-top:0"><a href="./locations/${l.slug}/">${esc(l.name)}</a></h2>
<p>${esc(l.street)}, ${esc(l.city)} ${esc(l.postcode)}<br>${esc(hoursText(l.hours))}<br>Phone: <a href="tel:${l.phone.replace(/\s/g, "")}">${esc(l.phone)}</a></p></div>`).join("")}`,
}));

for (const l of S.locations) {
  const p = `/locations/${l.slug}/`;
  pages.push(p);
  write(`locations/${l.slug}/index.html`, layout({
    depth: 2, path: p,
    title: cut(`${l.name.replace(org.name + " – ", "")} Branch | ${org.name}`, 60),
    description: cut(`${org.name}, ${l.street}, ${l.city} ${l.postcode}. Opening hours, services and access information. Call ${l.phone}.`, 158),
    crumbs: `<nav class="crumbs"><a href="../../">All locations</a> › ${esc(l.name)}</nav>`,
    schema: [
      {
        "@context": "https://schema.org", "@type": "MedicalClinic", "@id": abs(p + "#clinic"), name: l.name, url: abs(p),
        telephone: l.phone, email: l.email, isAcceptingNewPatients: l.acceptingNewPatients,
        address: { "@type": "PostalAddress", streetAddress: l.street, addressLocality: l.city, postalCode: l.postcode, addressCountry: l.country },
        geo: { "@type": "GeoCoordinates", latitude: l.lat, longitude: l.lng },
        openingHoursSpecification: l.hours.map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: h.days, opens: h.opens, closes: h.closes })),
        parentOrganization: { "@id": abs("/#org") },
      },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "Locations", item: abs("/") }, { "@type": "ListItem", position: 2, name: l.name, item: abs(p) }] },
    ],
    body: `<h1>${esc(l.name)}</h1>
<p>${esc(l.about)}</p>
<h2>Address and contact</h2>
<p>${esc(l.street)}<br>${esc(l.city)} ${esc(l.postcode)}<br>Phone: <a href="tel:${l.phone.replace(/\s/g, "")}">${esc(l.phone)}</a><br>Email: <a href="mailto:${l.email}">${esc(l.email)}</a></p>
<h2>Opening hours</h2>
<table>${l.hours.map((h) => `<tr><th>${esc(short(h.days))}</th><td>${h.opens}–${h.closes}</td></tr>`).join("")}</table>
<h2>Services at this branch</h2>
${l.services.map((s) => `<p><b>${esc(s.name)}</b><br>${esc(s.description)}</p>`).join("")}
<h2>Getting here and access</h2><ul>${l.access.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>
<h2 id="book">Book an appointment</h2>
<p>${l.acceptingNewPatients ? "This branch is currently accepting new patients." : "This branch is not currently accepting new patients."} Call <a href="tel:${l.phone.replace(/\s/g, "")}">${esc(l.phone)}</a> to book.</p>
<p><a href="../../">See our other branches</a></p>`,
  }));
}

write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map((p) => `  <url><loc>${abs(p)}</loc></url>`).join("\n")}\n</urlset>\n`);
write("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${abs("/sitemap.xml")}\n`);
console.log(`Built hub + ${S.locations.length} branch pages -> dist/`);
