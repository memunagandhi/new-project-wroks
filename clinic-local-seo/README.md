# Local SEO structure for a community clinic (sample concept)

One source of truth (`data/locations.json`) drives the branch pages and is the reference for auditing business profiles.

```
node build.js   # branch pages + locations hub + sitemap/robots -> dist/
node audit.js   # 3-part audit, exit 1 on errors
```

## The three parts
1. **Location data checklist** – required fields, international phone format, valid and non-overlapping hours, approved categories, plus a **claims linter** that rejects treatment promises and superlatives ("cure", "guaranteed", "best", "painless"…).
2. **Branch page recommendations** – each branch gets its own page with unique title/description, canonical, `MedicalClinic` structured data that must match the source of truth, visible address/phone/hours, access notes, a medical disclaimer and an emergency notice. Near-duplicate branch text is flagged.
3. **Business profile review plan** – `data/profiles.json` lists what Google, Apple and Bing currently show. The audit compares name, address, phone, category, hours and the website link (should point at the branch page, not the homepage) and lists platforms not yet reviewed.

`data/profiles.json` is **sample data with deliberate mismatches**, so the audit exits with errors until you replace it with the real profile contents.

## Before publishing
Replace the fictional clinic, addresses, phone numbers and domain. Have the clinic's clinical lead approve the service wording. Check local advertising rules for healthcare in your country. Profiles are still edited by hand in each platform, this tool only tells you what to fix.
