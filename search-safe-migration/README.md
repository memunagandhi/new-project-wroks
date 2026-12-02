# Search-safe migration plan for a website redesign (sample concept)

Fictional redesign of "Harbour Home Renovations". Inputs are three CSV files in `data/` (old URLs with clicks and links, the redirect map, the new site's URLs). **Clicks and backlinks are made-up sample numbers**; replace them with a Search Console and link export.

```
node build.js                        # output/: mapping sheet, review checklist, launch plan, nginx + Netlify redirects
node audit.js [--data data-fixed]    # checks the map; exit 1 on errors
node validate-live.js <base-url>     # checks redirects on a staging or live site over HTTP
node test/live.test.js               # self-test of the validator against local servers
```

## The three components
1. **URL mapping sheet** – `output/url-mapping-sheet.csv`: every old URL with type, clicks, links, whether it is high-value, the action (keep / redirect / remove / UNMAPPED), target, status and result.
2. **Redirect review checklist** – `output/redirect-review-checklist.md` plus `audit.js`: missing mappings (high-value pages that would 404), wrong status codes (302 instead of 301), targets that do not exist or are noindex or non-canonical, redirect chains and loops, homepage dumping, case-variant mismatches, duplicate rules, and a relevance hint. Redirect files (`redirects.nginx.conf`, `_redirects`) are generated **only from rules that passed**.
3. **Launch validation plan** – `output/launch-validation-plan.md` (before launch, launch day, days and weeks after) and a working `validate-live.js` that requests each old URL without following redirects and checks: 301 and the right `Location`, target answers 200 directly (no chain), self-canonical, no noindex, target listed in the sitemap, and `robots.txt` not blocking the site.

## Sample data has deliberate faults
`data/` contains six errors on purpose (one high-value page unmapped, a 302, a chain, a target that does not exist, a mistyped target, three pages dumped on the homepage), so `node audit.js` exits with errors. `data-fixed/` is the corrected version and passes with 0 errors.

## What is verified
`node test/live.test.js` starts local servers and confirms the validator passes a correct site and catches a wrong `Location`, a 302, a missing redirect, a chain, a noindex target, a wrong canonical, a 404 target and `Disallow: /`.

## Before using for real
The validator checks redirects, not content quality: a human must still confirm each old page maps to the closest new page. No ranking or traffic outcome is promised. Keep redirects long-term and judge results against a saved baseline over weeks, not one day.
