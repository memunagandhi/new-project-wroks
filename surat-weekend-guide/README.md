# Local weekend guide cluster for a Surat tour operator (sample concept)

Fictional operator "Tapi Trails". Content lives in `data/guide.json`.

```
node build.js   # dist/ (home, pillar, 4 itineraries, sitemap, robots) + output/ (pillar outline, itinerary briefs, fact-check checklist)
node audit.js   # exit 1 on errors
```

## The three components
1. **Local guide pillar** – `/surat-weekend-guide/` explains how to plan a weekend and links to every itinerary guide. Outline in `output/pillar-outline.md`.
2. **Itinerary article briefs** – four focused guides (old city and Tapi riverfront, Dumas Beach half day, family day, food). Each has an audience, stops with suggested times (labelled as estimates), a "next" guide and two related guides, and links back to the pillar. A brief per guide is generated in `output/itinerary-briefs/`.
3. **Fact-check and update checklist** – every fact is `stable` or `time-sensitive`. A fact is published only if verified, sourced and dated; time-sensitive facts (opening hours, fees, transport, swimming and tide conditions) must also be fresh (45 days). Everything else is left out, and the page tells readers what to confirm before travelling. `output/fact-check-checklist.md` lists each fact, its age and the next re-check date. Stable facts are re-checked every 180 days.

## Named reviewer and update dates
Every page shows "Reviewed by … · Last updated …" and carries the same values in schema (`reviewedBy`, `dateModified` / `lastReviewed`). The sitemap `lastmod` equals the update date.

## Audit highlights
Pillar and itineraries link to each other · reviewer and date visible and in schema · every published statement traces to a verified, sourced, dated fact · unverified time-sensitive facts are flagged "to confirm" and never stated · concrete times, prices or distances are rejected unless backed by a fact · wording such as "best", "must-see", "hidden gem", "safe" is rejected · stale facts flagged.

## Before publishing
The sample holds **six unverified time-sensitive facts** (shown as warnings). The place descriptions are general, written without live research, and their "sources" are sample placeholders. A real local editor must verify every fact with the venues or official sources, record real sources and dates, and replace the reviewer role with a named person. Never give safety assurances about beaches or water conditions: point to local signage and authorities.
