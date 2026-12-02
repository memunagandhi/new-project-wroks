// Crawls a running store over HTTP (never following redirects) and verifies the "one address per page" set-up.
const get = (url) => fetch(url, { redirect: "manual", headers: { "user-agent": "seo-checker" } });
const isCanonicalPath = (p) => p === "/" || (p === p.toLowerCase() && !p.endsWith("/") && !p.includes("//") && !/index\.html$/.test(p));

async function runChecks(base, expect = {}) {
  base = base.replace(/\/$/, "");
  const results = [];
  const rec = (level, where, check, msg) => results.push({ level, where, check, msg });
  const m = { canonicalPages: 0, variantsTested: 0, variantsRedirected: 0, filterUrlsCreated: 0, areasBlocked: 0 };
  const text = async (u) => { const r = await get(base + u); return { r, html: r.status === 200 ? await r.text() : "" }; };

  // ---- robots.txt and sitemap
  const robots = await (await get(base + "/robots.txt")).text();
  if (/^\s*Disallow:\s*\/\s*$/mi.test(robots)) rec("ERROR", "/robots.txt", "robots", "Disallow: / blocks the whole site");
  for (const area of ["/admin/", "/api/"]) { if (new RegExp(`^Disallow:\\s*${area}\\s*$`, "mi").test(robots)) m.areasBlocked++; else rec("ERROR", "/robots.txt", "robots", `${area} is not blocked`); }
  if (!/^Sitemap:\s*\S+/mi.test(robots)) rec("ERROR", "/robots.txt", "robots", "No Sitemap line");
  const smRes = await get(base + "/sitemap.xml");
  const sm = smRes.status === 200 ? await smRes.text() : "";
  if (!sm) rec("ERROR", "/sitemap.xml", "sitemap", "Missing sitemap.xml");
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((x) => x[1]);
  const smPaths = locs.map((l) => { try { const u = new URL(l); return u.pathname + u.search; } catch { return l; } });
  if (new Set(smPaths).size !== smPaths.length) rec("ERROR", "/sitemap.xml", "sitemap", "Duplicate URLs in the sitemap");
  for (const p of smPaths) {
    if (p.includes("?")) { rec("ERROR", "/sitemap.xml", "sitemap", `Sitemap lists a URL with parameters: ${p}`); m.filterUrlsCreated++; }
    else if (!isCanonicalPath(p)) rec("ERROR", "/sitemap.xml", "sitemap", `Sitemap lists a non-canonical URL: ${p}`);
  }

  // ---- crawl from the home page; every internal link must be a canonical address that answers 200 directly
  const seen = new Map(), queue = ["/"], titles = new Map(), descs = new Map();
  while (queue.length) {
    const p = queue.shift(); if (seen.has(p)) continue;
    const { r, html } = await text(p); seen.set(p, r.status);
    if (r.status !== 200) { rec("ERROR", p, "link", `Internal link target returns ${r.status} (expected 200 with no redirect)`); continue; }
    const canon = [...html.matchAll(/<link[^>]+rel=["']canonical["'][^>]*>/gi)];
    const noindex = /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html);
    if (!noindex) {
      if (canon.length !== 1) rec("ERROR", p, "canonical", `Expected exactly 1 canonical tag, found ${canon.length}`);
      else { const href = (canon[0][0].match(/href=["']([^"']+)["']/) || [])[1]; if (href !== base + p) rec("ERROR", p, "canonical", `Canonical ${href} is not the page's own address ${base + p}`); }
      if (!new RegExp(`hreflang=["']en-IN["'][^>]*href=["']${(base + p).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["']`).test(html)) rec("ERROR", p, "hreflang", "Missing self-referencing hreflang en-IN");
      const t = (html.match(/<title>([^<]*)/) || [])[1], d = (html.match(/name="description" content="([^"]*)"/) || [])[1];
      if (!t) rec("ERROR", p, "title", "Missing title"); else { if (titles.has(t)) rec("ERROR", p, "title", `Duplicate title (also ${titles.get(t)})`); titles.set(t, p); }
      if (!d) rec("ERROR", p, "description", "Missing meta description"); else { if (descs.has(d)) rec("ERROR", p, "description", `Duplicate description (also ${descs.get(d)})`); descs.set(d, p); }
      if ((html.match(/<h1[\s>]/g) || []).length !== 1) rec("ERROR", p, "h1", "Needs exactly one H1");
      m.canonicalPages++;
    }
    for (const mm of html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["']/gi)) {
      const href = mm[1]; if (/^(https?:|mailto:|tel:)/.test(href) && !href.startsWith(base)) continue;
      const path = href.startsWith(base) ? href.slice(base.length) : href;
      if (path.includes("?")) { rec("ERROR", p, "filter-url", `Link creates a URL with parameters: ${path}`); m.filterUrlsCreated++; }
      if (!isCanonicalPath(path.split("?")[0])) rec("ERROR", p, "link", `Internal link is not in canonical form: ${path}`);
      queue.push(path.split("?")[0]);
    }
    // structured data
    for (const mm of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      let j; try { j = JSON.parse(mm[1]); } catch { rec("ERROR", p, "schema", "Invalid JSON-LD"); continue; }
      if (j["@type"] === "Product") {
        for (const bad of ["aggregateRating", "review"]) if (bad in j) rec("ERROR", p, "schema", `Product has "${bad}" but this store has no review data`);
        if (!j.offers || j.offers.url !== base + p) rec("ERROR", p, "schema", "Offer URL is not the page's canonical address");
      }
    }
    if (/^\/(products|category|blog)\//.test(p) && !/"@type":"BreadcrumbList"/.test(html)) rec("ERROR", p, "schema", "Missing breadcrumb structured data");
    if (/^\/category\//.test(p) && !/<script>[^<]*sort/.test(html)) rec("ERROR", p, "filter", "Category page has no in-browser sort/filter script");
  }
  // every sitemap URL must be a real canonical page that the crawl can reach
  for (const p of smPaths.filter((x) => !x.includes("?"))) {
    const r = await get(base + p);
    if (r.status !== 200) rec("ERROR", "/sitemap.xml", "sitemap", `${p} returns ${r.status} (sitemap URLs must answer 200 directly)`);
  }
  for (const p of seen.keys()) if (seen.get(p) === 200 && !smPaths.includes(p) && !/^\/seller/.test(p)) rec("ERROR", p, "sitemap", "Canonical page is missing from the sitemap");

  // ---- variants must 301 to the one address
  const canonPages = [...seen.entries()].filter(([, s]) => s === 200).map(([p]) => p).filter((p) => p !== "/");
  const variants = [];
  for (const p of canonPages.slice(0, 8)) variants.push([p.toUpperCase(), p], [p + "/", p], [p.replace(/^\//, "//"), p], [p + "?sort=price", p], [p + "?color=red&size=m", p]);
  variants.push(["/index.html", "/"], ["/?sort=price", "/"]);
  for (const [v, want] of variants) {
    m.variantsTested++;
    const r = await get(base + v), loc = r.headers.get("location");
    if (r.status === 301 && loc && new URL(loc, base).pathname + new URL(loc, base).search === want) m.variantsRedirected++;
    else rec("ERROR", v, "variant", `Expected 301 to ${want}, got ${r.status}${loc ? " to " + loc : ""}`);
  }

  // ---- 404, noindex areas
  const nf = await get(base + "/this-page-does-not-exist");
  if (nf.status !== 404) rec("ERROR", "/this-page-does-not-exist", "404", `Unknown URL returns ${nf.status}, expected 404`);
  else if (!/noindex/i.test(await nf.text())) rec("ERROR", "/this-page-does-not-exist", "404", "404 page is not marked noindex");
  const seller = await get(base + "/seller"), sHtml = await seller.text();
  if (!/noindex/i.test(seller.headers.get("x-robots-tag") || "") || !/<meta[^>]+robots[^>]+noindex, nofollow/i.test(sHtml)) rec("ERROR", "/seller", "noindex", "Seller dashboard must be noindex, nofollow (header and meta)");
  const api = await get(base + "/api/products");
  if (!/noindex/i.test(api.headers.get("x-robots-tag") || "")) rec("ERROR", "/api/products", "noindex", "API responses must send X-Robots-Tag: noindex");
  const adm = await get(base + "/admin/");
  if (adm.status === 200) rec("ERROR", "/admin/", "noindex", "Admin area is publicly readable");

  // ---- products that share a name must have different addresses
  if (expect.products) {
    const names = {}; expect.products.forEach((p) => { (names[p.name] ||= []).push(p); });
    for (const [n, list] of Object.entries(names)) if (list.length > 1) { const slugs = list.map((p) => "/products/" + p.slug); if (new Set(slugs).size !== list.length) rec("ERROR", n, "slug", "Products with the same name share an address"); for (const s of slugs) if (!seen.has(s) && !smPaths.includes(s)) rec("ERROR", s, "slug", "Duplicate-name product is not reachable at its own address"); }
  }
  return { results, measured: m, crawled: seen.size };
}
module.exports = { runChecks };
