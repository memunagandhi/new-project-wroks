# Six fictional brand websites (static)

Built from one small toolkit (`lib/site.js`). Plain HTML, CSS and a little JavaScript: no framework, no external scripts, fonts or images.

```
node build.js        # writes dist/<site>/ for every site
node audit.js        # checks every built site, exit 1 on errors
npm i && npm test    # browser-behaviour tests in jsdom (60 checks)
```

| Site | Folder | What it shows |
|---|---|---|
| Hearthline Renovations | `dist/renovation/` | Quote-first single page: services, a three-step process, FAQ (with matching FAQ markup), a short request form |
| Saffron & Crumb Café, Surat | `dist/cafe/` | Menu-first information site (no online ordering): specials, filterable menu (category and vegetarian), hours, location, gallery |
| Mehta & Associates (chartered accountants) | `dist/accountant/` | Trust-first single page: services, firm facts, sample client feedback, consultation form, sticky in-page navigation |
| Atelier Sira | `dist/atelier/` | Quiet editorial site for a made-to-order label: collection hero, philosophy, three selected works, inquiry only (no shop) |
| Studio Ardra | `dist/lookbook/` | Editorial lookbook: full-screen menu with focus trap, accessible slide selector, archive filter by year, private-exhibition pop-up that never opens by itself |
| Pulse Collective, Surat | `dist/fitness/` | Premium fitness studio: programs, filterable weekly timetable, trainers, membership and pricing, join form, privacy and terms templates, staff portal page |

## Honest limits
- **Every brand, person, address, price and quote is fictional sample content**, and each page says so. The accountant's figures are `00` placeholders on purpose; real figures and testimonials must be ones the firm can prove.
- **No form sends anything.** They validate in the browser and open a confirmation page. A real site needs a form backend or email service.
- Pictures are generated placeholder artwork (with alt text). Replace them with real photographs.
- The fitness studio's CRM is a separate app: see the `studio` app in `business-apps`.
- Legal pages are templates to be written and reviewed for the real business.

## What the audit checks
Titles, descriptions and canonicals per page · one H1 · skip link and landmarks · labelled form fields · images with alt text · no external requests · working links and in-page anchors · sitemap and robots · FAQ and opening-hours markup matching the visible text · forms honestly marked as demos · no agency or placeholder text · no unprovable claims ("guaranteed", "award-winning") · visible focus and reduced-motion styles.

## Hosting
Static files: upload each `dist/<site>/` to any static host (Render Static Site, GitHub Pages, Netlify). Links are relative, so sub-path hosting works. Set the real domain in each `sites/*.js` and rebuild so canonicals and the sitemap use it.
