# AEO question map for an online learning platform (sample concept)

Fictional platform "Northlight Online Academy". Everything is generated from `data/learning.json`.

```
node build.js   # dist/ site + output/question-map.md + output/freshness-checklist.md
node audit.js   # exit 1 on errors
```

## The three components
1. **Learner question map** – `/questions/` groups questions by learning stage (Discover, Compare, Decide and enrol, Learn and get support). It mixes general questions with course-specific ones generated from five templates (format, prerequisites, support, weekly time, start) for every course, and links each question straight to its answer anchor. `output/question-map.md` lists all 24.
2. **Course answer templates** – every course page answers the same five questions in the same order, with the direct answer first. Each answer shows its last review date and owner. FAQPage JSON-LD repeats the same questions and answers that are visible.
3. **Content freshness checklist** – every answer has an owner and a review date. Past its review interval an answer is flagged on the page ("due for review") and in `output/freshness-checklist.md`; past twice the interval the audit fails. The sample deliberately contains two answers that are due for review.

## Audit highlights
Every question is on the map and its link and anchor resolve · all course pages use the same questions in the same order · page text equals data · schema equals visible content · owners present · stale answers flagged · no unverifiable wording ("best", "accredited", "guaranteed", "certified") · canonical, one H1, sitemap.

## Before publishing
All platform, course and answer text is fictional. Replace it with the course owners' current information; the value of this approach depends on the owners actually re-checking answers on schedule. No claim here guarantees that an AI assistant will cite these pages.
