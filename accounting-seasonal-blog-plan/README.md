# Seasonal blog plan for an accounting practice (sample concept)

Fictional firm "Marlow & Finch Accountants". Guides live in `data/blog.json`.

```
node build.js   # dist/ site + output/editorial-calendar.md, review-workflow.md, archive-rules.md, post-status.md
node audit.js   # exit 1 on errors
```

## The three components
1. **Seasonal editorial calendar** – four seasons, each with a theme tied to a client task (records, working with an accountant, reviewing finances, planning ahead), not to statutory dates. `/blog/` lists current guides by season; `output/editorial-calendar.md` lists every planned guide with author, reviewer, dates and status.
2. **Expert review workflow** – Idea, Brief, Draft, Technical review (qualified accountant), Partner approval, Published, Review due, Archived, each with an owner and an exit criterion (`output/review-workflow.md`). Guides about tax or legal rules need an official source and a qualified-accountant reviewer, or they stay unpublished (the sample holds one back).
3. **Update and archive rules** – general guides are reviewed every 180 days and archived after 360; regulatory guides every 90 and archived after 180; time-sensitive guides carry a "valid until" date and are archived on that date. The build applies the rules automatically: an overdue guide shows a "due for review" notice, an expired one is archived (URL stays live, notice and link to the current guide, `noindex`, removed from the sitemap and blog index, listed on the archive page). The sample shows one of each state.

## Dates and jurisdiction on every guide
Each guide shows jurisdiction, published date, last reviewed date, reviewer and next review due; `BlogPosting` schema carries the same dates. Archived guides drop the schema.

## Audit highlights
Every published guide has jurisdiction, valid dates and a named reviewer · regulatory guides have a source and the qualified reviewer · rule or deadline wording ("deadline", "penalty", "file by") is rejected in non-regulatory guides · claim wording ("save you tax", "guarantee", "best") is rejected · archived guides are noindex, out of the sitemap, carry a notice and link to a replacement · due notices appear exactly when overdue · schema dates equal visible dates.

## Before publishing
Everything is fictional and deliberately general. Real guides about tax or compliance must be written from current official sources and signed off by a qualified accountant, with the real jurisdiction stated. No claim here guarantees visibility in search or AI answers.
