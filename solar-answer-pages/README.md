# Answer-ready service pages for a solar installer (sample concept)

Fictional installer "Sunrise Home Solar". Every statement on the pages is an atomic **claim** in `data/solar.json`.

```
node build.js   # dist/ site + output/question-page-map.md + output/source-review-checklist.md
node audit.js   # exit 1 on errors
```

## The three components
1. **Question-to-page map** – 17 homeowner questions grouped by stage (Understand, Assess, Decide, Install, Live with it). Each question has exactly one page and anchor; `/questions/` and `output/question-page-map.md` list them.
2. **Service answer blocks** – every answer has the same shape: question heading, direct answer, and a "Based on: source · Reviewed by: role · Checked date" line. Five service pages: site assessment, roof suitability, installation steps, costs and savings, maintenance and warranty. FAQPage JSON-LD repeats the visible answers word for word, and only for answers that are published.
3. **Source and review checklist** – every claim has a type (technical, process, financial), a source, a date and a reviewer role. Technical and process claims are re-checked every 180 days. **Financial claims (prices, savings, payback, incentives, warranties) need an approved source, finance-manager review and a check every 90 days.** `output/source-review-checklist.md` lists status and age.

## What happens to unverified claims
They are **not published**. The page shows a plain note instead ("We do not publish prices here because they depend on your home… you receive a written quote after a site assessment"). The sample holds back six claims, five of them financial, because no approved figures exist.

## Audit highlights
Unverified or stale claims are never published · financial claims cannot rest on an unapproved source · money wording (cost, saving, payback, grant, warranty, £, %) is allowed only inside sourced claims, never in intros or free text · absolute wording ("best", "guaranteed", "always", "will save") is rejected · schema equals visible answers · each question appears once on the map and its link and anchor resolve · every page ends with a site-assessment call to action and a "not a quote" note.

## Before publishing
All company and claim text is fictional and general. Technical statements (for example roof direction and shade) must be checked by a qualified installer against your own survey method, and any price, saving, payback, incentive or warranty statement must come from an approved, dated source reviewed by a person responsible for finance and consumer-law compliance. Rules and support schemes differ by country. No claim here guarantees visibility in AI answers.
