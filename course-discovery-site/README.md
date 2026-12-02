# Course discovery site for a small training provider (sample concept)

Fictional provider "Brightpath Training". Data lives in `data/courses.json`; everything else is generated.

```
node build.js   # dist/: home, course listing, 6 course pages, enquiry flow, thank-you, 404, sitemap, robots
node audit.js   # structure/consistency audit, exit 1 on errors
npx serve dist  # preview
```

## The three page types
1. **Course listing** – every card shows the same five facts (format, schedule, duration, next start, price). Search, filters (format, schedule, level, subject), sorting, and compare of up to 3 courses side by side. Filters can be preset by URL (`/courses/?subject=Finance`). Works without JavaScript as a plain list.
2. **Course detail template** – the same table and the same six sections on every course: details (format, schedule, duration, time commitment, level, prerequisites, price, location), who it is for, what you will learn, prerequisites, upcoming start dates, how enrolment works. `Course` JSON-LD with real start dates.
3. **Enrolment enquiry flow** – three steps (details, course and start date, review and send) with validation, preselected from `?course=`. Without JavaScript all three steps show on one page.

## Audit highlights
Every course has the required fields; all cards and detail pages follow the shared template; schema price and dates match the page; start dates are in the future and fall on a Saturday (weekend courses) or Monday; no unverifiable wording ("accredited", "guaranteed", "best"); labelled form fields; sitemap, canonicals, no broken links.

## Also verified
The client JavaScript was run in jsdom: filtering, sorting, empty state, compare (min 2, max 3), URL presets, the three-step flow (blocked on invalid input, course change swaps the start dates), and that the thank-you summary does not inject HTML.

## Before publishing
Everything in `data/courses.json` is fictional (courses, prices, address). **The enquiry form does not send anything**: it only opens the thank-you page. Connect it to a form backend or email service. Start dates are generated from the build date, so rebuild regularly or replace them with real intake dates.
