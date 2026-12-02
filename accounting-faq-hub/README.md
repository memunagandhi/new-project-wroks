# FAQ knowledge hub for an accounting practice (sample concept)

Fictional firm "Marlow & Finch Accountants". Answers live in `data/faq.json`.

```
node build.js   # dist/ site + output/faq-taxonomy.md, output/ownership-notes.md, output/schema-plan.md
node audit.js   # exit 1 on errors
```

## The three components
1. **Reviewed FAQ taxonomy** – answers grouped by client task (getting started, documents, timelines, fees, ongoing support), one page per task plus a hub. Only reviewed, published answers appear; each shows its last review date.
2. **Answer ownership notes** – every answer has an owner, a reviewer and a review interval. `output/ownership-notes.md` shows the next review due date for each answer; overdue answers are flagged on the page and in the audit (an error at twice the interval).
3. **Visible-content schema plan** – `FAQPage` JSON-LD is generated from the same answer objects as the page text and appears only on task pages, only for answers visible there, word for word. `output/schema-plan.md` documents the rule.

## Publishing gate
There are two answer types. **Firm-process** answers describe how the firm works. **Regulatory** answers (tax or legal rules) are published only with a cited source **and** review by a qualified accountant; otherwise they stay draft and appear nowhere, including schema. The sample holds back two (record keeping, filing deadline).

## Audit highlights
Held-back answers never appear on pages or in schema · schema equals visible text · owners and reviewers present · review dates valid and shown · stale answers flagged · wording like "save you tax", "guarantee", "maximise", "refund", "best" is rejected · every content page has the "not tax, legal or financial advice" notice · sitemap, canonicals, one H1.

## Before publishing
All firm details and answers are fictional. Real answers must be written and signed off by the firm; this tool enforces the process but cannot judge correctness. Tax and legal answers need current official sources and a qualified reviewer. No claim here guarantees visibility in AI answers.
