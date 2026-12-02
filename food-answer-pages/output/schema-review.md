# Product schema review plan

Schema must describe only what is visible on the page and what the approved data supports.

| Check | Rule |
|---|---|
| Fields used | name, sku, description, brand, offers (price, priceCurrency, availability, url, seller) |
| Not used | aggregateRating, review, gtin/mpn (no verified source yet), nutrition, "organic"/"vegan" properties |
| Price and availability | Must equal the visible price and stock status |
| FAQ | Each FAQ answer must appear on the page word for word |
| Blocked products | No page and no schema until required facts are verified |

## Current schema (generated)
### Smoked Chilli Honey
```json
{
  "@type": "Product",
  "name": "Smoked Chilli Honey",
  "sku": "LL-HON-250",
  "brand": "Oak Hill Preserves",
  "offers": {
    "price": "8.50",
    "priceCurrency": "GBP",
    "availability": "InStock"
  }
}
```

### Black Garlic Paste
```json
{
  "@type": "Product",
  "name": "Black Garlic Paste",
  "sku": "LL-GAR-120",
  "brand": "Black Garlic Co.",
  "offers": {
    "price": "6.75",
    "priceCurrency": "GBP",
    "availability": "InStock"
  }
}
```

Review after every price or stock change, and test a sample page in Google's Rich Results Test.
