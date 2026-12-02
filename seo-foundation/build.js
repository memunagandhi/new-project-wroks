// Generates an SEO-ready static site into ./dist from site.config.json
// Usage: node build.js
const fs = require("fs");
const path = require("path");

const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, "site.config.json"), "utf8"));
const OUT = path.join(__dirname, "dist");
const B = cfg.business;
const SN = B.shortName || B.name;
const today = new Date().toISOString().slice(0, 10);

const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = p => cfg.domain + p;
const ld = obj => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

const CSS = `:root{--ink:#17212b;--mute:#5b6773;--line:#dfe5ea;--accent:#0b6e4f;--bg:#f7f9fa}
*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,Segoe UI,Arial,sans-serif;color:var(--ink);background:#fff}
a{color:var(--accent)}header,footer{background:#10241c;color:#fff;padding:14px 20px}header a,footer a{color:#fff}
.wrap{max-width:900px;margin:0 auto;padding:0 20px}nav{display:flex;gap:18px;flex-wrap:wrap;align-items:center;justify-content:space-between}
nav ul{list-style:none;display:flex;gap:16px;margin:0;padding:0;flex-wrap:wrap}main{padding:28px 0 48px}
h1{font-size:2rem;line-height:1.2;margin:.3em 0}h2{margin-top:1.8em}.crumbs{font-size:14px;color:var(--mute)}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;padding:0;list-style:none}
.cards li{border:1px solid var(--line);border-radius:10px;padding:14px;background:var(--bg)}
.btn{display:inline-block;background:var(--accent);color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600}
footer{font-size:14px}details{border-bottom:1px solid var(--line);padding:8px 0}`;

function layout({ path: p, title, description, h1, body, schema = [], crumbs = [], noindex = false }) {
  const url = abs(p);
  const crumbHtml = crumbs.length
    ? `<nav class="crumbs" aria-label="Breadcrumb">${crumbs.map((c, i) => i < crumbs.length - 1 ? `<a href="${c.path}">${esc(c.name)}</a> › ` : esc(c.name)).join("")}</nav>` : "";
  const crumbLd = crumbs.length ? [{
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(c.path) }))
  }] : [];
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : `<link rel="canonical" href="${url}">`}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(B.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="en_GB">
<meta name="twitter:card" content="summary">
<link rel="stylesheet" href="/assets/style.css">
${[...schema, ...crumbLd].map(ld).join("\n")}
</head>
<body>
<header><div class="wrap"><nav aria-label="Main">
<a href="/"><strong>${esc(B.name)}</strong></a>
<ul><li><a href="/services/boiler-repair/">Services</a></li><li><a href="/areas/leeds/">Areas</a></li><li><a href="/contact/">Contact</a></li></ul>
</nav></div></header>
<main class="wrap">
${crumbHtml}
<h1>${esc(h1)}</h1>
${body}
</main>
<footer><div class="wrap">
<p>${esc(B.name)} · ${esc(B.street)}, ${esc(B.city)} ${esc(B.postcode)} · <a href="tel:${B.phone.replace(/\s/g, "")}">${esc(B.phone)}</a></p>
<p>${cfg.services.map(s => `<a href="/services/${s.slug}/">${esc(s.name)}</a>`).join(" · ")}</p>
<p>${cfg.areas.map(a => `<a href="/areas/${a.slug}/">${esc(a.name)}</a>`).join(" · ")}</p>
</div></footer>
</body>
</html>
`;
}

const localBusiness = {
  "@context": "https://schema.org", "@type": ["Plumber", "LocalBusiness"], "@id": abs("/#business"),
  name: B.name, url: abs("/"), telephone: B.phone, email: B.email,
  address: { "@type": "PostalAddress", streetAddress: B.street, addressLocality: B.city, addressRegion: B.region, postalCode: B.postcode, addressCountry: B.country },
  geo: { "@type": "GeoCoordinates", latitude: B.lat, longitude: B.lng },
  openingHoursSpecification: B.hours.map(h => ({ "@type": "OpeningHoursSpecification", dayOfWeek: h.days, opens: h.opens, closes: h.closes })),
  areaServed: cfg.areas.map(a => ({ "@type": "City", name: a.name })),
  ...(B.sameAs.length ? { sameAs: B.sameAs } : {})
};

const pages = []; // {path, html}
const add = (p, opts) => pages.push({ path: p, html: layout({ path: p, ...opts }) });
const cap = (s, n) => s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…";

// Home
add("/", {
  title: `${SN} | Plumbers in ${B.city} & Yorkshire`,
  description: cap(`Gas Safe plumbers and heating engineers covering ${cfg.areas.map(a => a.name).join(", ")}. Same-day boiler repairs, drains and bathrooms. Call ${B.phone}.`, 158),
  h1: `Heating and plumbing engineers in ${B.city} and across Yorkshire`,
  schema: [localBusiness],
  body: `<p>We are a local, family-run team of Gas Safe registered engineers. Tell us what is wrong and we will give you a clear price before any work starts.</p>
<h2>Our services</h2><ul class="cards">${cfg.services.map(s => `<li><a href="/services/${s.slug}/"><strong>${esc(s.name)}</strong></a><br>${esc(s.summary)}</li>`).join("")}</ul>
<h2>Areas we cover</h2><ul class="cards">${cfg.areas.map(a => `<li><a href="/areas/${a.slug}/"><strong>${esc(a.name)}</strong></a><br>${esc(a.county)}</li>`).join("")}</ul>
<p><a class="btn" href="/contact/">Get a quote</a></p>`
});

// Services
cfg.services.forEach(s => {
  const p = `/services/${s.slug}/`;
  add(p, {
    title: `${s.name} in ${B.city} | ${SN}`,
    description: cap(`${s.summary} Local engineers, clear fixed quotes. Call ${B.phone}.`, 158),
    h1: `${s.name} in ${B.city} and surrounding areas`,
    crumbs: [{ name: "Home", path: "/" }, { name: s.name, path: p }],
    schema: [
      { "@context": "https://schema.org", "@type": "Service", name: s.name, description: s.summary, provider: { "@id": abs("/#business") }, areaServed: cfg.areas.map(a => ({ "@type": "City", name: a.name })) },
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: s.faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) }
    ],
    body: `<p>${esc(s.body)}</p>
<h2>Where we offer ${esc(s.name.toLowerCase())}</h2><ul>${cfg.areas.map(a => `<li><a href="/areas/${a.slug}/">${esc(s.name)} in ${esc(a.name)}</a></li>`).join("")}</ul>
<h2>Frequently asked questions</h2>${s.faq.map(f => `<details open><summary><strong>${esc(f.q)}</strong></summary><p>${esc(f.a)}</p></details>`).join("")}
<p><a class="btn" href="/contact/">Request a quote</a></p>`
  });
});

// Areas (each page carries unique local content from config -- avoid thin doorway pages)
cfg.areas.forEach(a => {
  const p = `/areas/${a.slug}/`;
  add(p, {
    title: `Plumber in ${a.name} | ${SN}`,
    description: cap(`Local plumbing and heating engineers serving ${a.name}, ${a.county}. Boiler repair, drains and bathrooms. Call ${B.phone}.`, 158),
    h1: `Plumbers and heating engineers in ${a.name}`,
    crumbs: [{ name: "Home", path: "/" }, { name: a.name, path: p }],
    schema: [{ "@context": "https://schema.org", "@type": "Plumber", name: `${B.name} – ${a.name}`, url: abs(p), parentOrganization: { "@id": abs("/#business") }, areaServed: { "@type": "City", name: a.name }, telephone: B.phone }],
    body: `<p>${esc(a.note)}</p>
<h2>What we do in ${esc(a.name)}</h2><ul>${cfg.services.map(s => `<li><a href="/services/${s.slug}/">${esc(s.name)}</a> – ${esc(s.summary)}</li>`).join("")}</ul>
<p><a class="btn" href="/contact/">Book a visit in ${esc(a.name)}</a></p>`
  });
});

// Contact
add("/contact/", {
  title: `Contact ${SN} | Quotes & Call-outs`,
  description: cap(`Call ${B.phone} or email ${B.email} for a quote. Open Monday to Friday 8am to 6pm and Saturday mornings.`, 158),
  h1: "Contact us",
  crumbs: [{ name: "Home", path: "/" }, { name: "Contact", path: "/contact/" }],
  schema: [{ "@context": "https://schema.org", "@type": "ContactPage", name: "Contact", url: abs("/contact/") }],
  body: `<p>Phone: <a href="tel:${B.phone.replace(/\s/g, "")}">${esc(B.phone)}</a><br>Email: <a href="mailto:${B.email}">${esc(B.email)}</a><br>Address: ${esc(B.street)}, ${esc(B.city)} ${esc(B.postcode)}</p>
<p>Mon–Fri 08:00–18:00, Sat 09:00–13:00.</p>`
});

// 404 (noindex, not in sitemap)
const notFound = layout({ path: "/404.html", title: `Page not found | ${SN}`, description: "Sorry, the page you were looking for could not be found. Try our home page or contact us for help.", h1: "Page not found", noindex: true,
  body: `<p>Sorry, that page does not exist. Try the <a href="/">home page</a> or <a href="/contact/">contact us</a>.</p>` });

// ---- write ----
fs.rmSync(OUT, { recursive: true, force: true });
const write = (rel, data) => { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
pages.forEach(p => write(p.path.endsWith("/") ? p.path.slice(1) + "index.html" : p.path.slice(1), p.html));
write("404.html", notFound);
write("assets/style.css", CSS);
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(p => `  <url><loc>${abs(p.path)}</loc><lastmod>${today}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /404.html\n\nSitemap: ${abs("/sitemap.xml")}\n`);
console.log(`Built ${pages.length} indexable pages + 404, sitemap.xml, robots.txt -> dist/`);
