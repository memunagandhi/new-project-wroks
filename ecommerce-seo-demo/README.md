# SEO for ecommerce: one address per page (technical demo)

A small fictional fashion store ("Loom & Lane", en-IN) that implements the set-up described by the Mosaic Webs case study "Consolidating Link Equity and Avoiding Duplicate Content", plus a checker that verifies it over HTTP. The case study describes technical configuration only and claims no ranking or traffic result, and neither does this demo.

```
node server.js          # http://localhost:3000 (set PORT and SITE_ORIGIN in production)
node audit.js [url]     # crawls a running store (default: starts the demo and checks it); exit 1 on errors
node test/seo.test.js   # proves the checker: healthy store passes, each disabled protection is caught
```
No dependencies, Node 18 or newer.

## What the server does
**One address per page**
- Canonical form: lower case, no trailing slash. `/Products/Cotton-Kurta-101/`, `//products/…`, `/index.html` and trailing-slash variants answer **301** to the main address.
- Product addresses come from the product name. A repeated name gets the product number appended (`cotton-kurta-101`, `cotton-kurta-102`), so two products never share an address.
- Search, sort and filter run in the browser with plain JavaScript and create no URLs. Old links that carry `?sort=` or `?color=` get a 301 to the clean address.

**Signals to search engines**
- A self-referencing canonical and an `en-IN` hreflang on every indexable page; unique titles and descriptions.
- Unknown URLs return a real 404 and are `noindex`.

**Link equity**
- Category pages, related products and blog posts link only to main product addresses (no redirects, no parameters).
- Breadcrumb structured data on product, category and blog pages; a dynamic `sitemap.xml` lists only main addresses.

**Keeping pages out of search**
- The seller dashboard is `noindex, nofollow` (meta and header) and stays crawlable so the directive is seen. `robots.txt` blocks `/admin/` and `/api/`, and API responses send `X-Robots-Tag: noindex`.

## Measured by `audit.js` on the demo
19 indexable pages, each with exactly 1 canonical · 42 of 42 URL variants answer 301 to the main address · 0 URLs created by filter or sort · 2 areas blocked in `robots.txt`. These describe the configuration, not search results.

## Structured data
Product markup carries name, price, availability and the canonical offer URL. **It carries no ratings or reviews because this store has none**; add rating markup only when real, visible reviews exist.

## Before using for real
The data is fictional. Set `SITE_ORIGIN` so canonicals use your real domain. The checker looks at configuration; measuring SEO impact needs Search Console and a baseline over weeks. Needs a Node server to run, so it will not work on static hosting.
