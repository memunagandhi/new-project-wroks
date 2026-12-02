# Technical SEO foundation – regional service website

Sample concept: a static site generator plus an audit for a local service business.

## Use
1. Edit `site.config.json` (domain, business details, services, areas).
2. `node build.js` writes the site to `dist/`.
3. `node audit.js` checks `dist/` (exit code 1 if any error – usable in CI).
4. Deploy `dist/` to any static host, then submit `https://<domain>/sitemap.xml` in Google Search Console.

## What the build generates
- Clean URLs (`/services/<slug>/`, `/areas/<slug>/`), root-relative internal links with trailing slashes
- Unique title and meta description per page, self-referencing canonical, Open Graph tags, `lang="en-GB"`
- JSON-LD: `Plumber`/`LocalBusiness` (home), `Service` + `FAQPage` (service pages), `Plumber` per area, `BreadcrumbList`, `ContactPage`
- `sitemap.xml` (indexable pages only), `robots.txt` with Sitemap line, `404.html` set to `noindex`

## What the audit checks
Title and description presence, length and uniqueness · exactly one H1 · canonical matches URL · sitemap coverage both ways · noindex pages not in sitemap · valid JSON-LD · image alt text · broken internal links · orphan pages · robots.txt sanity.

## Before going live
- Replace the placeholder domain, phone, address and coordinates with real ones.
- Area pages must keep genuinely different local content (`note` in config) – near-identical pages are doorway pages and can hurt rankings.
- Not covered by this foundation: page speed/Core Web Vitals, Google Business Profile, reviews, backlinks.
