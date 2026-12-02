# Care and materials content hub for a clothing shop (sample concept)

Fictional shop "Thread & Tide". Content lives in `data/hub.json`.

```
node build.js   # dist/ (home, materials pillar, 5 care guides, sitemap, robots) + output/crosslink-plan.md + output/outstanding-claims.md
node audit.js   # exit 1 on errors
```

## The three components
1. **Materials pillar** – one page covering cotton, linen, wool and lyocell: properties, washing, drying, ironing, links to the relevant care guides and shop categories.
2. **Care guide briefs** – five how-to guides with the same shape: summary, steps, common mistakes, the materials involved, related guides. `HowTo` JSON-LD repeats the visible steps. Every page tells readers to follow the garment's care label first.
3. **Category cross-link plan** – each guide links to 1–2 shop categories in a closing "Browse the range" box (never inside the steps) with descriptive anchors; every category must be linked from at least 2 hub pages. `output/crosslink-plan.md` is generated from the same data.

## Not overclaiming
Environmental statements (for example "biodegradable", "closed-loop", "uses less water") are published **only** when marked `sourced` with a source. The sample holds back three such claims; they are listed in `output/outstanding-claims.md`. The audit also fails on unsupported sustainability wording or absolute care claims ("will not shrink", "always", "guaranteed") anywhere on the site.

## Before publishing
All content is general guidance written as a starting point and must be checked by someone who knows textiles and your products. Replace the fictional shop, domain and category URLs. Add real, citable sources before publishing any environmental claim.
