# Entity and source map for a B2B software brand (sample concept)

Fictional brand "Kestrel Ops" with product "Kestrel Planner". All data is in `data/entities.json`.

```
node build.js   # output/*.md reports + dist/index.html (one-page view) + dist/schema/software-application.jsonld
node audit.js   # prints all findings; exit 1 on errors
```

## The three components
1. **Brand and product entity map** – `output/entity-map.md`: the canonical name, category, description, audiences, use cases and integrations, plus the relationships between them. A **consistency report** (`output/consistency-report.md`) then compares five places where the product is described (homepage, features page, docs, LinkedIn, a review directory) with that map: brand name, product name, category, approved description, audience and claims used. The sample deliberately contains inconsistencies (for example "Kestrel Plan", "Kestrel Planner v1", a different category, an audience that is not in the map), so the audit exits with errors until they are fixed. After fixing them it passes.
2. **Source inventory** – `output/source-inventory.md`: each source has a type, owner and review date, and each claim must point to a source of the **right type**: product and integration claims need documentation, pricing claims a pricing page, security claims a certificate or audit report, customer claims an approved reference. Claims without a suitable source (Slack integration, security certification, single sign-on, customer usage, pricing) are held back and no page or profile may use them.
3. **Priority page briefs** – buyer questions are scored by importance × coverage gap (no page = 3, one page = 1, two or more = 0), ties broken by stage (compare, decide, understand, onboard). `output/priority-queue.md` shows the ranking and `output/priority-page-briefs/` has a brief for the top five: approved wording, facts that may be stated, a **"do not state"** list of unverified claims, page requirements and schema guidance.

## Schema
`dist/schema/software-application.jsonld` is generated from the entity map using verified feature claims only. It contains no ratings, reviews or offers.

## Audit highlights
Canonical entity complete · every surface matches brand/product/category/audience · no surface (including external profiles) uses an unverified claim · claims backed by the right source type and fresh · sources have owners and review dates · generated schema contains only verified facts · briefs name the product exactly and never tell writers to state a held-back claim.

## Before publishing
Everything is fictional. Replace the canonical entity, sources and surfaces with real ones and review every real profile by hand; this tool compares data you give it and cannot fetch or check live pages. Adding a certificate or audit report is what unlocks security claims. No claim here guarantees visibility in AI answers.
