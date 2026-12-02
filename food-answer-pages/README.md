# Useful product answers for a specialty food shop (sample concept)

Fictional shop "Larder & Lane". Product pages are built **only from verified facts** in `data/products.json`.

```
node build.js   # dist/ site + output/verification-checklist.md + output/schema-review.md
node audit.js   # exit 1 on errors
```

## The three components
1. **Product answer template** – every product page has the same fact sheet and the same questions in the same order, each with a direct answer first: ingredients, allergens, storage, serving ideas, shipping. FAQPage JSON-LD repeats the same answers word for word.
2. **Verified facts checklist** – each fact has a status, an approved source id and a verification date. A product is published only if all required facts (ingredients, allergens, storage, shipping) are `verified`; otherwise it is blocked (the sample has two blocked products). `output/verification-checklist.md` lists status, source and age per fact. Facts older than 365 days are flagged for re-checking.
3. **Product schema review plan** – Product schema uses only name, sku, description, brand and offers. The audit rejects `aggregateRating`, `review` and identifiers with no verified source, and checks price, availability and URL against the page. `output/schema-review.md` is the review plan and a generated schema summary.

## What the audit also enforces
Allergen answers never mention an allergen that is not in the verified data · restricted claims (organic, gluten-free, vegan, healthy, natural, superfood, best) need a recorded certification or are removed ("best before" is allowed) · page text equals data (ingredients, storage, shipping, price) · canonical, one H1, sitemap equals published products.

## Before publishing
All shop, supplier and product data is fictional. Replace it with real supplier specification sheets and record the real check dates. This tool cannot tell whether a supplier sheet is right: a person must compare the wording to the source, and allergen information in particular should be reviewed by someone responsible for food safety compliance. No claim here guarantees visibility in AI answers.
