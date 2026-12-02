# Launch validation plan

Rules: a redesign changes paths and templates, so verify before, during and after launch. No ranking or traffic outcome is promised by this plan; it only checks that the technical set-up is correct.

## Before launch (staging)
- [ ] `node audit.js` reports **0 errors** for the mapping.
- [ ] Staging is **blocked from search** (noindex or password) and that block is on the launch checklist for removal.
- [ ] Every new indexable page has a self-referencing canonical, a unique title and is in the new sitemap.
- [ ] Redirects deployed to staging from `output/redirects.nginx.conf` or `output/_redirects`.
- [ ] `node validate-live.js https://staging.example.com` reports **0 errors**.
- [ ] Baseline saved: Search Console performance export, top landing pages, crawl of the old site.

## Launch day
- [ ] Remove the staging block: no `noindex`, `robots.txt` does not contain `Disallow: /`.
- [ ] Deploy redirects and switch DNS or the release.
- [ ] Run `node validate-live.js https://www.example-reno.co.uk` against production: 0 errors.
- [ ] Spot-check 20 old URLs by hand in a browser (status 301, lands on the right page).
- [ ] Submit the new sitemap in Search Console. Use the address-change tool only if the domain changed.
- [ ] Check analytics and tag manager fire on the new site.

## After launch
| When | Check |
|---|---|
| Day 1 | Re-run the validator. Check server logs for 404s from old URLs. |
| Day 3 | Review Search Console crawl errors and the Page indexing report. |
| Week 1 | Compare impressions and clicks for top pages against the saved baseline, with the comparison period stated. |
| Week 2 | Fix any 404 with a new rule. Remove temporary redirects (302/307). |
| Week 4 | Review indexing of new URLs and any pages still shown with old URLs. |

Keep redirects in place long-term (at least a year is a common practice), and do not judge results on a single day.
