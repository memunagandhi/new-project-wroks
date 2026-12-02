# Location page architecture for an equipment rental company (sample concept)

Decides which locations deserve their own page, builds those pages from unique local data, and audits the result.

```
node build.js   # dist/ site + output/page-map.md + output/briefs/<city>.md
node audit.js   # exit 1 on errors
```

## The three parts
1. **Coverage and page map** – `rules.js` decides per city from `data/coverage.json`: a depot always gets a page; a non-depot city gets one only with enough enquiries (`minMonthlyEnquiries`) **and** enough unique local facts (`minUniqueFacts`). Everything else is listed on its region hub. The decision and the reason are written to `output/page-map.md`.
2. **Reusable location brief** – `output/briefs/<city>.md` is a checklist per city showing which unique facts are filled and which are missing (supply point, availability and lead times, local note, typical jobs, access constraints, neighbours).
3. **Internal linking structure** – Home → Locations → Region hub → City page; city pages link back to the hub, to neighbouring city pages and to every equipment category; equipment pages link to every city page that exists.

## What the audit enforces
Pages exist exactly where the rules say (no missing, no extra) · unique titles/descriptions · canonical · one H1 · no broken links or orphans · region hub links to each city page · neighbour links · near-duplicate check between city pages (3-word shingle similarity, limit in `rules.nearDuplicateThreshold`) · non-depot pages never claim "in stock at depot" and name the supplying depot · every city without a page is still listed on its hub · sitemap coverage.

## Before publishing
Everything in `data/coverage.json` is fictional (company, depots, enquiry counts, local notes). Replace it with real data, especially availability and lead times. Do not publish a city page unless the local facts are true; the brief exists to stop copy-and-swap pages.
