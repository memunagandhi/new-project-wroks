// Builds the atelier site into ./dist  (node build.js)
// 4 core pages + thank-you + 404, sitemap.xml, robots.txt, JSON-LD, one plain deferred JS file, no frameworks.
const fs = require("fs");
const path = require("path");

const DOMAIN = "https://www.example-atelier.com";           // replace with the real domain
const NAME = "Atelier Noor";
const OUT = path.join(__dirname, "dist");
const TODAY = new Date().toISOString().slice(0, 10);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const abs = (p) => DOMAIN + p;
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;

/* ---------- content (single source) ---------- */
const WHO = `${NAME} is a small fashion atelier in Mumbai, India. We design and make made-to-measure occasionwear: wedding guest outfits, evening dresses and tailored jackets, cut and finished by hand in our own studio.`;

const looks = [
  { id: "l1", name: "Indigo wrap dress", season: "Monsoon 2026", alt: "Indigo silk wrap dress on a dress form, studio photograph", c: ["#1e2a5a", "#5b6fb8"], note: "Hand-dyed silk crepe with a bias-cut skirt, made to measure in 3 to 5 weeks." },
  { id: "l2", name: "Ivory structured jacket", season: "Monsoon 2026", alt: "Ivory tailored jacket with covered buttons, studio photograph", c: ["#d9cfbd", "#f3ede0"], note: "Wool-linen blend, fully canvassed front, finished with hand-sewn buttonholes." },
  { id: "l3", name: "Saffron evening gown", season: "Monsoon 2026", alt: "Saffron evening gown with a draped back, studio photograph", c: ["#b9650b", "#f1b24a"], note: "Draped satin with a boned bodice, fitted over two appointments." },
  { id: "l4", name: "Forest column dress", season: "Winter 2025", alt: "Forest green column dress, three-quarter length sleeves", c: ["#16382b", "#4c7a63"], note: "Matte crepe with concealed zip and a hand-rolled hem." },
  { id: "l5", name: "Blush occasion set", season: "Winter 2025", alt: "Blush two-piece set with a cropped top and long skirt", c: ["#c78f95", "#f0cdd0"], note: "Two-piece set in lightweight organza over a silk lining." },
  { id: "l6", name: "Charcoal tailored coat", season: "Winter 2025", alt: "Charcoal tailored coat with a single-breasted front", c: ["#2b2d33", "#6c717d"], note: "Wool coating with a silk lining, tailored for layering." },
];
const steps = [
  ["Consultation", "We discuss the occasion, silhouette and fabric, and take your measurements."],
  ["Design and toile", "We sketch the design and make a test version in plain cotton to check the fit."],
  ["Fittings", "Most pieces need two fittings, so the final garment follows your body and posture."],
  ["Finishing and delivery", "Hand finishing, pressing and delivery, usually 3 to 5 weeks from the first consultation."],
];
const faqs = [
  ["How long does a made-to-measure piece take?", "Most pieces take 3 to 5 weeks from the first consultation. Wedding outfits can need longer, so contact us early."],
  ["Do you work with clients outside Mumbai?", "Yes, for simpler pieces. Fittings happen over video with measurements taken locally, but in-person fittings give the best fit."],
  ["What does an enquiry need to include?", "The occasion and date, the type of piece, your city, and any inspiration images you want to share."],
  ["Do you offer ready-to-wear?", "No. Every piece is made to measure in our studio."],
];

/* ---------- artwork (SVG placeholders; swap for real photography) ---------- */
const art = (w, h, [a, b], label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<rect width="${w}" height="${h}" fill="url(#g)"/>
<path d="M${w * 0.5} ${h * 0.14}c${w * 0.07} 0 ${w * 0.1} ${h * 0.05} ${w * 0.08} ${h * 0.1}l${w * 0.16} ${h * 0.62}h-${w * 0.48}l${w * 0.16}-${h * 0.62}c-${w * 0.02}-${h * 0.05} ${w * 0.01}-${h * 0.1} ${w * 0.08}-${h * 0.1}z" fill="#ffffff" fill-opacity=".16"/>
<title>${esc(label)}</title></svg>`;

/* ---------- shared layout ---------- */
const NAV = [["Home", "/"], ["Lookbook Archive", "/lookbook/"], ["Atelier", "/atelier/"], ["Inquiries", "/inquiries/"]];
const rel = (from, to) => { if (to.includes(".")) return path.posix.relative(from.replace(/\/$/, "") || "/", to); const r = path.posix.relative(from.replace(/\/$/, "") || "/", to.replace(/\/$/, "") || "/"); return r ? r + "/" : "./"; };

function layout({ p, title, description, body, schema = [], noindex = false, rootRelative = false, crumbs = [] }) {
  const L = (to) => (rootRelative ? to : rel(p, to));
  const bc = crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, to], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: abs(to) })) }] : [];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex, follow">' : `<link rel="canonical" href="${abs(p)}">`}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${NAME}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${noindex ? "" : `<meta property="og:url" content="${abs(p)}">`}
<link rel="stylesheet" href="${L("/assets/style.css")}">
${[...schema, ...bc].map(ld).join("\n")}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site">
  <a class="brand" href="${L("/")}">${NAME}</a>
  <button class="menu-btn" id="menuBtn" aria-expanded="false" aria-controls="nav">Menu</button>
  <nav id="nav" aria-label="Main">
    ${NAV.map(([n, to]) => `<a href="${L(to)}"${to === p ? ' aria-current="page"' : ""}>${n}</a>`).join("\n    ")}
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="site"><p>${NAME} · Made-to-measure occasionwear · Mumbai, India</p>
<p>${NAV.map(([n, to]) => `<a href="${L(to)}">${n}</a>`).join(" · ")}</p></footer>
<script src="${L("/assets/site.js")}" defer></script>
</body>
</html>
`;
}

const CSS = `:root{--bg:#faf7f2;--ink:#1d1b19;--mute:#6a645c;--line:#e3dcd0;--accent:#7a2e3a}
@media(prefers-color-scheme:dark){:root{--bg:#161412;--ink:#f0ebe2;--mute:#a79f93;--line:#2c2824;--accent:#e0a3ac}}
*{box-sizing:border-box}html{scroll-behavior:smooth}@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
body{margin:0;font:17px/1.7 Georgia,'Times New Roman',serif;color:var(--ink);background:var(--bg)}
a{color:var(--accent)}a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
.skip{position:absolute;left:-999px;top:8px;background:var(--ink);color:var(--bg);padding:8px 12px;z-index:10}.skip:focus{left:8px}
header.site{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:16px 24px;border-bottom:1px solid var(--line)}
.brand{font-size:1.4rem;letter-spacing:.08em;text-transform:uppercase;text-decoration:none;color:var(--ink)}
nav{display:flex;gap:22px;flex-wrap:wrap}nav a{text-decoration:none;color:var(--ink);font:15px system-ui,sans-serif}nav a[aria-current=page]{border-bottom:2px solid var(--accent)}
.menu-btn{display:none;font:15px system-ui,sans-serif;background:none;border:1px solid var(--ink);color:var(--ink);padding:8px 14px;border-radius:6px}
@media(max-width:640px){.menu-btn{display:block}nav{display:none;width:100%;flex-direction:column;gap:10px}nav.open{display:flex}}
main{max-width:1000px;margin:0 auto;padding:0 24px 64px}h1{font-size:clamp(2rem,5vw,3.2rem);line-height:1.15;font-weight:400;margin:.6em 0 .3em}
h2{font-size:1.5rem;font-weight:400;margin:2em 0 .4em}h3{font-size:1.1rem;margin:.6em 0 .1em}
.lead{font-size:1.2rem;color:var(--mute)}.ph{display:block;width:100%;height:auto;background:var(--line)}
.hero{aspect-ratio:3/2;margin:16px 0}.look{aspect-ratio:4/5}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:20px;padding:0;list-style:none}
figure{margin:0}figcaption{font:14px system-ui,sans-serif;color:var(--mute);margin-top:6px}
.btn{display:inline-block;background:var(--accent);color:#fff;padding:12px 22px;text-decoration:none;font:600 15px system-ui,sans-serif;border-radius:4px}
form{display:grid;gap:12px;max-width:520px}label{font:14px system-ui,sans-serif}input,select,textarea{width:100%;padding:10px;font:16px system-ui,sans-serif;background:var(--bg);color:var(--ink);border:1px solid var(--ink);border-radius:4px}
details{border-bottom:1px solid var(--line);padding:10px 0}summary{cursor:pointer;font-weight:700}
footer.site{border-top:1px solid var(--line);padding:24px;text-align:center;font:14px system-ui,sans-serif;color:var(--mute)}`;

// Plain JS, deferred: mobile menu with Esc support and screen-reader state.
const JS = `(function(){
  var btn=document.getElementById('menuBtn'),nav=document.getElementById('nav');
  if(!btn||!nav)return;
  function set(open){nav.classList.toggle('open',open);btn.setAttribute('aria-expanded',open?'true':'false');}
  btn.addEventListener('click',function(){set(btn.getAttribute('aria-expanded')!=='true');});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&btn.getAttribute('aria-expanded')==='true'){set(false);btn.focus();}});
})();`;

/* ---------- build ---------- */
fs.rmSync(OUT, { recursive: true, force: true });
const write = (rel_, d) => { const f = path.join(OUT, rel_); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, d); };
write("assets/style.css", CSS); write("assets/site.js", JS);
write("assets/img/hero.svg", art(1500, 1000, ["#3a1f2b", "#c98a94"], "Atelier Noor studio hero artwork"));
looks.forEach((l) => write(`assets/img/${l.id}.svg`, art(800, 1000, l.c, l.alt)));
const sitemap = [];
const page = (p, o) => { write(p.replace(/^\//, "") + "index.html", layout({ p, ...o })); if (!o.noindex) sitemap.push(p); };
const img = (p, src, alt, cls, w, h, eager) => `<img class="ph ${cls}" src="${rel(p, src)}" alt="${esc(alt)}" width="${w}" height="${h}"${eager ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'}>`;
const A = (p, to, t) => `<a href="${rel(p, to)}">${esc(t)}</a>`;

// Home
page("/", {
  title: `${NAME} | Made-to-measure occasionwear, Mumbai`,
  description: `${NAME} is a Mumbai fashion atelier making made-to-measure wedding guest outfits, evening dresses and tailored jackets by hand.`,
  schema: [{ "@context": "https://schema.org", "@type": "Organization", "@id": abs("/#org"), name: NAME, url: abs("/"), logo: abs("/assets/img/hero.svg"), description: WHO,
    address: { "@type": "PostalAddress", addressLocality: "Mumbai", addressCountry: "IN" }, areaServed: "IN", knowsAbout: ["made-to-measure clothing", "occasionwear", "tailoring"] }],
  body: `<h1>Made-to-measure occasionwear, designed in Mumbai</h1>
<p class="lead">${esc(WHO)}</p>
${img("/", "/assets/img/hero.svg", "Atelier Noor studio hero artwork with a dress silhouette", "hero", 1500, 1000, true)}
<h2>We make each piece to your measurements</h2>
<p>Every ${NAME} garment starts with a consultation and a fitted test version, then is cut and finished by hand in our Mumbai studio. We do not sell ready-to-wear.</p>
<h2>Recent work from the lookbook</h2>
<ul class="grid">${looks.slice(0, 3).map((l) => `<li><figure>${img("/", `/assets/img/${l.id}.svg`, l.alt, "look", 800, 1000)}<figcaption>${esc(l.name)}, ${esc(l.season)}</figcaption></figure></li>`).join("")}</ul>
<p>${A("/", "/lookbook/", "View Lookbook Archive")} · ${A("/", "/atelier/", "Atelier Philosophy")}</p>
<p><a class="btn" href="${rel("/", "/inquiries/")}">Start an inquiry</a></p>`,
});

// Lookbook Archive
const seasons = [...new Set(looks.map((l) => l.season))];
page("/lookbook/", {
  title: `Lookbook Archive | ${NAME}`, description: `Browse ${looks.length} made-to-measure looks from ${NAME}, grouped by season, with fabric and finishing notes.`,
  crumbs: [["Home", "/"], ["Lookbook Archive", "/lookbook/"]],
  schema: [{ "@context": "https://schema.org", "@type": "CollectionPage", name: `${NAME} Lookbook Archive`, url: abs("/lookbook/"), isPartOf: { "@id": abs("/#org") },
    mainEntity: { "@type": "ItemList", itemListElement: looks.map((l, i) => ({ "@type": "ListItem", position: i + 1, item: { "@type": "ImageObject", name: l.name, description: l.alt, contentUrl: abs(`/assets/img/${l.id}.svg`) } })) } }],
  body: `<h1>Lookbook Archive</h1>
<p class="lead">Every look here was made to measure for a client. Seasons are listed newest first.</p>
${seasons.map((s) => `<h2>${esc(s)} collection</h2><ul class="grid">${looks.filter((l) => l.season === s).map((l) => `<li><figure>${img("/lookbook/", `/assets/img/${l.id}.svg`, l.alt, "look", 800, 1000)}<figcaption><b>${esc(l.name)}</b><br>${esc(l.note)}</figcaption></figure></li>`).join("")}</ul>`).join("")}
<p>Want something similar? ${A("/lookbook/", "/inquiries/", "Send an inquiry")} or read about the ${A("/lookbook/", "/atelier/", "atelier and its process")}. Back to ${A("/lookbook/", "/", "home")}.</p>`,
});

// Atelier
page("/atelier/", {
  title: `The Atelier and Our Process | ${NAME}`, description: `How ${NAME} designs and makes made-to-measure clothing in Mumbai: consultation, test fitting, hand finishing and delivery.`,
  crumbs: [["Home", "/"], ["Atelier", "/atelier/"]],
  schema: [{ "@context": "https://schema.org", "@type": "AboutPage", name: `About ${NAME}`, url: abs("/atelier/"), about: { "@id": abs("/#org") } }],
  body: `<h1>The Atelier</h1>
<p class="lead">${esc(WHO)}</p>
<h2>Where we work</h2><p>Our studio is in Mumbai, India. Fittings take place in the studio by appointment, and we can work with clients in other cities for simpler pieces.</p>
<h2>What we make</h2><p>Wedding guest outfits, evening dresses, tailored jackets and coats. All pieces are made to measure and none are mass produced.</p>
<h2>How a piece is made</h2><ol>${steps.map(([t, d]) => `<li><b>${esc(t)}.</b> ${esc(d)}</li>`).join("")}</ol>
<h2>Our approach to materials</h2><p>We prefer natural and blended fabrics such as silk, wool and linen, chosen with you for the occasion and the climate.</p>
<p>See the work in the ${A("/atelier/", "/lookbook/", "Lookbook Archive")}, or ${A("/atelier/", "/inquiries/", "ask a question")}. Back to ${A("/atelier/", "/", "home")}.</p>`,
});

// Inquiries (+ FAQ)
page("/inquiries/", {
  title: `Inquiries and FAQ | ${NAME}`, description: `Send an inquiry to ${NAME} for a made-to-measure piece. Answers on timelines, fittings and clients outside Mumbai.`,
  crumbs: [["Home", "/"], ["Inquiries", "/inquiries/"]],
  schema: [{ "@context": "https://schema.org", "@type": "ContactPage", name: `Contact ${NAME}`, url: abs("/inquiries/") },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }],
  body: `<h1>Inquiries</h1>
<p class="lead">Tell us about the occasion and we will reply to arrange a consultation.</p>
<h2>What to include in your inquiry</h2>
<p>Please tell us the occasion and date, the type of piece, your city, and any inspiration you would like to share. We reply to arrange a consultation.</p>
<form action="${rel("/inquiries/", "/thank-you/")}" method="get">
  <div><label for="n">Your name</label><input id="n" name="name" required autocomplete="name"></div>
  <div><label for="e">Email</label><input id="e" name="email" type="email" required autocomplete="email"></div>
  <div><label for="c">City</label><input id="c" name="city" autocomplete="address-level2"></div>
  <div><label for="t">Type of piece</label><select id="t" name="piece"><option>Wedding guest outfit</option><option>Evening dress</option><option>Tailored jacket or coat</option><option>Other</option></select></div>
  <div><label for="m">Occasion, date and ideas</label><textarea id="m" name="message" rows="4"></textarea></div>
  <button class="btn" type="submit">Send inquiry</button>
</form>
<h2>Frequently asked questions</h2>
${faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}
<p>See our ${A("/inquiries/", "/lookbook/", "Lookbook Archive")} or the ${A("/inquiries/", "/atelier/", "atelier process")}. Back to ${A("/inquiries/", "/", "home")}.</p>`,
});

// Thank-you (noindex, not in sitemap)
page("/thank-you/", {
  title: `Thank you | ${NAME}`, description: `Thank you for your inquiry to ${NAME}. We will reply to arrange a consultation.`, noindex: true,
  body: `<h1>Thank you</h1><p class="lead">We have your inquiry and will reply to arrange a consultation.</p><p>${A("/thank-you/", "/lookbook/", "Browse the Lookbook Archive")} while you wait, or return ${A("/thank-you/", "/", "home")}.</p>`,
});

// 404 (root-relative links because it is served from any URL)
write("404.html", layout({ p: "/404.html", rootRelative: true, noindex: true, title: `Page not found | ${NAME}`, description: `The page you were looking for could not be found on ${NAME}. Use the links to reach the lookbook, atelier or inquiries.`,
  body: `<h1>Page not found</h1><p class="lead">That page does not exist. Try one of these:</p><p><a href="/lookbook/">Lookbook Archive</a> · <a href="/atelier/">Atelier</a> · <a href="/inquiries/">Inquiries</a> · <a href="/">Home</a></p>` }));

write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemap.map((p) => `  <url><loc>${abs(p)}</loc><lastmod>${TODAY}</lastmod></url>`).join("\n")}\n</urlset>\n`);
write("robots.txt", `User-agent: *\nAllow: /\nDisallow: /thank-you/\n\nSitemap: ${abs("/sitemap.xml")}\n`);
console.log(`Built ${sitemap.length} indexable pages + thank-you + 404, sitemap.xml, robots.txt -> dist/`);
