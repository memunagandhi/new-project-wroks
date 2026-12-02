# Redirect review checklist (generated 2026-12-02)

20 old URLs, 18 rules, 16 new URLs · **6 errors, 4 warnings** · 15 of 18 rules are safe to deploy now.

| Check | Rule | Result |
|---|---|---|
| missing mapping | Every old URL either keeps its address or has a redirect. High-value pages must never 404. | **1 error(s)** |
| status | Permanent moves use 301 (or 308); intentional removals use 410 with a reason. No 302/307 for permanent moves. | **1 error(s)** |
| target | Every target exists in the new site, is indexable and canonicalises to itself. | **2 error(s)** |
| chain | No redirect chains: each rule points straight at the final URL. | **1 error(s)** |
| loop | No rule redirects to itself. | ✓ pass |
| homepage dump | Not many old URLs sent to the homepage. Use the closest page or 410. | **1 error(s)** |
| case variant | Case or trailing-slash variants resolve to the same target. | ✓ pass |
| relevance | Old and new pages cover the same topic (hint only: needs a human check). | 1 warning(s) |
| duplicate rule | One rule per old URL. | ✓ pass |

## Problems to fix before launch
- **missing mapping** · `/services/loft-conversions.html`: No redirect and not in the new site (120 clicks, 6 links): high-value page would 404
- **status** · `/gallery.php?cat=kitchens`: Status 302: use 301 (or 308) for a permanent move, 410 for intentional removal
- **target** · `/blog/2022/budget-for-a-bathroom/`: Target /blog/budget-bathroom/ is not in the new site URL list
- **chain** · `/blog/2022/budget-for-a-bathroom/`: Target /blog/budget-bathroom/ is itself redirected to /guides/bathroom-budget/: point this rule at the final URL
- **target** · `/testimonials.html`: Target /review/ is not in the new site URL list
- **homepage dump** · `/blog/2021/old-news/, /category/news/, /tag/kitchen/`: 3 different old URLs redirect to the homepage (limit 2). Redirect to the closest page, or use 410 if nothing matches

## Warnings to review by hand
- **relevance** · `/testimonials.html`: Old and new URLs share no words (/review/). Check the page is the closest match
- **new page** · `/services/lofts/`: New URL with no old URL pointing to it (fine if it is genuinely new content)
- **new page** · `/projects/`: New URL with no old URL pointing to it (fine if it is genuinely new content)
- **new page** · `/reviews/`: New URL with no old URL pointing to it (fine if it is genuinely new content)

## Manual checks no script can do
- [ ] Open the 20 highest-value old URLs and confirm the new page really answers the same need.
- [ ] Check redirects keep useful query strings (campaign tags) only where intended.
- [ ] Confirm old image, PDF and feed URLs that earn links are covered.
- [ ] Confirm the old site's sitemap and robots.txt will be replaced by the new ones.
