# Topic clusters (sample concepts)

Generator and audit for two content clusters:

- `clusters/inventory-software.json` – buyer topic cluster for inventory software (B2B software)
- `clusters/home-renovation.json` – planning topic cluster for home renovation (home improvement)

## Use
```
node build.js     # writes dist/  (hub + 5 articles + topic/link map per cluster)
node audit.js     # checks the link structure and rules; exit 1 on errors
npx serve dist    # preview locally (links are relative, works on any host/sub-path)
```
Add a new cluster by adding a JSON file to `clusters/`. Edit the articles in the JSON and rebuild.

## What each cluster contains
- **Hub (pillar) page:** intro, planning sections, numbered path through every article
- **Supporting articles:** each has a stage, reviewer line, a "Next step" block and related reading
- **Map page (`/map/`):** topic map and internal link map generated from the data

## What the audit enforces
Hub links to every article · every article links back to the hub · next-step link present · at least 2 sibling links · reviewer line present · one H1, unique titles, no thin pages · no article referencing an unknown article.
**Product link rules (inventory cluster):** max one product link per page, only in `comparison` and `migration` articles, and the product name must not appear in the body of educational articles.

## Before publishing
The article text is general guidance written as a starting point. Have a real subject-matter reviewer (an operations consultant, a licensed contractor) check and edit it, and replace the fictional "Stockwise" product and "Nookline" brand. Renovation costs, permits and licensing vary by location, so the text deliberately avoids specific prices.
