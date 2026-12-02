# Visible-content schema plan

Rule: structured data describes only what a visitor can see on that page.

| Page | Schema | Source of truth |
|---|---|---|
| Home | AccountingService (name, url, email, telephone) | data/faq.json firm |
| Each /faq/<task>/ page | FAQPage with every visible question and answer, word for word | published answers for that task |
| Hub, contact | BreadcrumbList only | – |

Not used: FAQ schema for draft or held-back answers, review/rating markup, any claim about fees, savings or outcomes. Published schema is generated from the same answer objects as the page text, and `audit.js` compares them.

Held back right now: "How long do I need to keep my business records?" (draft); "When is the deadline to file my tax return?" (draft).
