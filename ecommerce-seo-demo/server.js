// Demo store with a technical SEO set-up for ONE address per page. No dependencies.
// node server.js            -> http://localhost:3000   (set PORT and SITE_ORIGIN in production)
// Exported for tests: createServer({ bugs: [...] }) where bugs switch individual protections off.
const http = require("http");
const fs = require("fs");
const path = require("path");

const S = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "store.json"), "utf8"));
const NAME = S.store.name;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ld = (o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const FILTER_PARAMS = ["sort", "filter", "color", "size", "price", "fabric", "q", "view"];

/* ---- one address per product: slug from the name; a repeated name gets the product number appended ---- */
const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const nameCount = {};
S.products.forEach((p) => { nameCount[slugify(p.name)] = (nameCount[slugify(p.name)] || 0) + 1; });
S.products.forEach((p) => { const base = slugify(p.name); p.slug = nameCount[base] > 1 ? `${base}-${p.id}` : base; });
const catBy = Object.fromEntries(S.categories.map((c) => [c.slug, c]));
const prodBy = Object.fromEntries(S.products.map((p) => [p.slug, p]));
const postBy = Object.fromEntries(S.posts.map((p) => [p.slug, p]));
const byId = Object.fromEntries(S.products.map((p) => [p.id, p]));

// the canonical path of every real page (lowercase, no trailing slash except "/")
const URLS = ["/", ...S.categories.map((c) => `/category/${c.slug}`), ...S.products.map((p) => `/products/${p.slug}`), ...S.posts.map((p) => `/blog/${p.slug}`)];
const canonicalPaths = new Set(URLS);

function createServer({ bugs = [] } = {}) {
  const has = (b) => bugs.includes(b);
  return http.createServer((req, res) => {
    const origin = process.env.SITE_ORIGIN || `http://${req.headers.host}`;
    // Parse the path by hand: new URL("//a/b", origin) would treat "a" as a host and lose the real path.
    const qi = req.url.indexOf("?");
    const u = { pathname: qi === -1 ? req.url : req.url.slice(0, qi), searchParams: new URLSearchParams(qi === -1 ? "" : req.url.slice(qi + 1)) };
    const send = (status, body, headers = {}) => { res.writeHead(status, { "content-type": "text/html; charset=utf-8", ...headers }); res.end(body); };
    const redirect = (to) => { res.writeHead(301, { Location: to }); res.end(); };

    if (u.pathname === "/robots.txt") { res.writeHead(200, { "content-type": "text/plain" }); res.end(`User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`); return; }
    if (u.pathname === "/sitemap.xml") {
      const list = has("sitemap-variants") ? [...URLS, ...URLS.filter((x) => x !== "/").map((x) => x + "/"), "/category/kurtas?sort=price"] : URLS;
      res.writeHead(200, { "content-type": "application/xml" });
      res.end(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.map((p) => `  <url><loc>${origin}${p}</loc><lastmod>${(postBy[p.split("/").pop()] || {}).updated || "2026-11-30"}</lastmod></url>`).join("\n")}\n</urlset>\n`);
      return;
    }
    if (u.pathname.startsWith("/api/")) { res.writeHead(200, { "content-type": "application/json", "x-robots-tag": has("api-indexable") ? "all" : "noindex, nofollow" }); res.end(JSON.stringify(S.products.map(({ id, slug, name, price }) => ({ id, slug, name, price })))); return; }
    if (u.pathname.startsWith("/admin")) { send(403, "Forbidden", { "x-robots-tag": "noindex, nofollow" }); return; }
    if (u.pathname === "/seller") {
      send(200, page({ origin, path: "/seller", title: `Seller dashboard | ${NAME}`, desc: "Seller dashboard.", noindex: !has("seller-indexable"), body: "<h1>Seller dashboard</h1><p>Orders and stock for sellers.</p>", canonical: false }), has("seller-indexable") ? {} : { "x-robots-tag": "noindex, nofollow" });
      return;
    }

    // ---- normalise to ONE address: lowercase, no trailing slash, no index.html, filters/sort never make URLs ----
    let p = u.pathname;
    let target = p;
    if (!has("no-lowercase")) target = target.toLowerCase();
    if (!has("no-trailing-redirect") && target.length > 1) target = target.replace(/\/+$/, "");
    if (target === "/index.html" || target === "/index") target = "/";
    target = target.replace(/\/{2,}/g, "/");
    const dropped = FILTER_PARAMS.filter((k) => u.searchParams.has(k));
    if (!has("filter-urls") && dropped.length) dropped.forEach((k) => u.searchParams.delete(k));
    const keep = u.searchParams.toString();   // e.g. utm_* are kept (the page still carries its clean canonical)
    if (target !== p || (!has("filter-urls") && dropped.length)) { redirect(target + (keep ? "?" + keep : "")); return; }

    // ---- routes ----
    if (target === "/") { send(200, page({ origin, path: "/", title: `${NAME} | Kurtas, sarees and accessories`, desc: `Shop kurtas, sarees and accessories from ${NAME}, with fabric and care details on every product.`, body: `<h1>${esc(NAME)}</h1><p>Kurtas, sarees and accessories.</p><ul>${S.categories.map((c) => `<li><a href="/category/${c.slug}">${esc(c.name)}</a></li>`).join("")}</ul><h2>Guides</h2><ul>${S.posts.map((x) => `<li><a href="/blog/${x.slug}">${esc(x.title)}</a></li>`).join("")}</ul>` })); return; }
    const mc = target.match(/^\/category\/([a-z0-9-]+)$/);
    if (mc && catBy[mc[1]]) {
      const c = catBy[mc[1]], items = S.products.filter((x) => x.category === c.slug);
      // filters and sort are done in the browser with plain JavaScript: they change the list, never the URL
      const links = has("filter-links") ? `<p><a href="/category/${c.slug}?sort=price">Sort by price</a> <a href="/category/${c.slug}?color=white">White</a></p>` : "";
      send(200, page({ origin, path: target, title: `${c.name} | ${NAME}`, desc: cut(`${c.blurb} ${items.length} products with fabric and price details.`, 158), crumbs: [["Home", "/"], [c.name, target]],
        body: `<h1>${esc(c.name)}</h1><p>${esc(c.blurb)}</p>${links}<label>Sort <select id="sort"><option value="">Featured</option><option value="price">Price</option></select></label><ul id="list">${items.map((x) => `<li data-price="${x.price}"><a href="/products/${x.slug}">${esc(x.name)} (${esc(x.color)})</a> ₹${x.price}</li>`).join("")}</ul>
<script>var l=document.getElementById("list"),s=document.getElementById("sort");s.onchange=function(){var a=[].slice.call(l.children);if(s.value==="price")a.sort(function(x,y){return x.dataset.price-y.dataset.price});a.forEach(function(n){l.appendChild(n)})};</script>` }));
      return;
    }
    const mp = target.match(/^\/products\/([a-z0-9-]+)$/);
    if (mp && prodBy[mp[1]]) {
      const x = prodBy[mp[1]], c = catBy[x.category], rel = S.products.filter((y) => y.category === x.category && y.id !== x.id).slice(0, 3);
      const mentions = S.posts.filter((po) => po.products.includes(x.id));
      const schema = { "@context": "https://schema.org", "@type": "Product", name: `${x.name} (${x.color})`, sku: String(x.id), description: x.blurb, category: c.name, offers: { "@type": "Offer", url: origin + target, price: String(x.price), priceCurrency: S.store.currency, availability: x.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" } };
      send(200, page({ origin, path: target, title: `${x.name} in ${x.color} (${x.fabric}) | ${c.name} | ${NAME}`, desc: cut(`${x.blurb} ${x.fabric}, ₹${x.price}.`, 158), crumbs: [["Home", "/"], [c.name, `/category/${c.slug}`], [`${x.name} (${x.color})`, target]], schema: [schema],
        body: `<h1>${esc(x.name)} (${esc(x.color)})</h1><p>${esc(x.blurb)}</p><p>Fabric: ${esc(x.fabric)}. Price: ₹${x.price}.</p><h2>More ${esc(c.name.toLowerCase())}</h2><ul>${rel.map((y) => `<li><a href="/products/${y.slug}">${esc(y.name)} (${esc(y.color)})</a></li>`).join("")}</ul>${mentions.length ? `<h2>Guides</h2><ul>${mentions.map((po) => `<li><a href="/blog/${po.slug}">${esc(po.title)}</a></li>`).join("")}</ul>` : ""}` }));
      return;
    }
    const mb = target.match(/^\/blog\/([a-z0-9-]+)$/);
    if (mb && postBy[mb[1]]) {
      const po = postBy[mb[1]];
      send(200, page({ origin, path: target, title: `${po.title} | ${NAME}`, desc: cut(po.blurb, 158), crumbs: [["Home", "/"], [po.title, target]],
        schema: [{ "@context": "https://schema.org", "@type": "BlogPosting", headline: po.title, dateModified: po.updated, mainEntityOfPage: origin + target }],
        body: `<h1>${esc(po.title)}</h1><p>${esc(po.blurb)}</p><h2>Products mentioned</h2><ul>${po.products.map((id) => `<li><a href="/products/${byId[id].slug}">${esc(byId[id].name)} (${esc(byId[id].color)})</a></li>`).join("")}</ul>` }));
      return;
    }
    // 404: real status, and told not to be indexed
    send(404, page({ origin, path: target, title: `Page not found | ${NAME}`, desc: "That page does not exist.", noindex: true, canonical: false, body: `<h1>Page not found</h1><p><a href="/">Back to the shop</a></p>` }));
  });
}

function cut(s, n) { return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…"; }
function page({ origin, path: p, title, desc, body, schema = [], crumbs = [], noindex = false, canonical = true }) {
  const bc = crumbs.length ? [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, to], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: origin + to })) }] : [];
  const url = origin + p;
  return `<!doctype html>
<html lang="en-IN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
${noindex ? '<meta name="robots" content="noindex, nofollow">' : ""}${canonical ? `<link rel="canonical" href="${url}">\n<link rel="alternate" hreflang="en-IN" href="${url}">` : ""}
${[...schema, ...bc].map(ld).join("\n")}
</head>
<body>
<nav><a href="/">${esc(NAME)}</a> ${S.categories.map((c) => `<a href="/category/${c.slug}">${esc(c.name)}</a>`).join(" ")}</nav>
<main>${body}</main>
</body>
</html>`;
}

module.exports = { createServer, S, URLS, slugify };
if (require.main === module) {
  const port = process.env.PORT || 3000;
  createServer().listen(port, () => console.log(`Store running on http://localhost:${port} (${URLS.length} canonical pages)`));
}
