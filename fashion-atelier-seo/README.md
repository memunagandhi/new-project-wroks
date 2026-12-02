# Technical SEO and AI-search (GEO) set-up for a fashion atelier (sample build)

A small, image-led editorial site for a fictional atelier ("Atelier Noor", Mumbai), built so search engines and AI assistants can tell who it is, what it offers and which page answers which question.

```
node build.js   # dist/ : 4 core pages + thank-you + 404 + sitemap.xml + robots.txt
node audit.js   # checks + measured file sizes, exit 1 on errors
```
Preview with `npx serve dist`. Links are relative; the 404 page uses root-relative links because it is served from any URL.

## The three steps
1. **Titles, descriptions, canonicals, one H1** – unique per page; canonical on the 4 core pages; thank-you and 404 are `noindex` and not in the sitemap.
2. **Sitemap, robots.txt, internal link plan** – sitemap lists the 4 core pages with `lastmod`; robots allows crawling and blocks `/thank-you/`; Home, Lookbook Archive, Atelier and Inquiries all link to each other with descriptive anchor text ("View Lookbook Archive", "Atelier Philosophy").
3. **Speed and accessibility basics** – plain JavaScript (0.5 KB, deferred, no framework), hero image `fetchpriority="high"`, other images `loading="lazy"`, width/height on every image to prevent layout shift, skip link, labelled form fields, visible focus rings, mobile menu with `aria-expanded` and Esc to close, `prefers-reduced-motion` respected.

## GEO (AI-search) approach
Plain statement of who, where and what ("Atelier Noor is a small fashion atelier in Mumbai, India…") on Home and Atelier; section headings written as statements that can be quoted; a visible FAQ with the same text in FAQPage JSON-LD. No tactic here is a guarantee of being cited by any AI assistant.

## JSON-LD
The Mosaic Webs page describes structured data as a planned next step. This build includes it: Organization (Home), CollectionPage + ImageObject list (Lookbook), AboutPage (Atelier), ContactPage + FAQPage (Inquiries), BreadcrumbList on inner pages. The audit checks it parses and that FAQ answers are visible on the page.

## What is and is not verified
- `audit.js` checks structure and prints real file sizes.
- **Not measured:** Core Web Vitals, rankings, indexing, AI citations. Run Lighthouse/PageSpeed Insights on the deployed site, then submit `sitemap.xml` in Google Search Console and watch the Page indexing report.

## Before publishing
Replace the fictional atelier, domain (`DOMAIN` in `build.js`) and the SVG placeholder artwork with real photography (keep width/height and descriptive alt text). The inquiry form submits to the thank-you page with `GET` and **does not send anything**: connect it to a real form backend or email service.
