# Business apps: nail art parlour, gym, logistics, school, SaaS admin

Five working internal apps on one small framework (`bizkit`): Flask, SQLite, server-rendered pages. All data in the demos is fictional.

| App | Path | What it manages | Business rules that are enforced (and tested) |
|---|---|---|---|
| Nail Art Parlour | `/nails` | Appointments, clients, services, technicians | No double booking per technician, opening hours, service defaults, status flow, daily/monthly revenue |
| Gym Manager | `/gym` | Members, plans, payments, check-ins, trainers | Payment renews membership by plan length, expired members cannot check in, one check-in a day, freeze and resume |
| Logistics Manager | `/logistics` | Shipments, hubs, vehicles, drivers, tracking events | Status can only move in order, vehicle capacity, pickup needs vehicle and driver, vehicle freed when all its shipments are done, exceptions, **public tracking page** with no personal data |
| School Manager | `/school` | Students, classes, attendance, exams, marks, fees | One attendance record per student per day, marks within the maximum and for the right class, fee payments update the balance, report cards, "mark all present" |
| SaaS Admin | `/saas` | Customers, plans, subscriptions, invoices | Seat limits, one live subscription per customer, trials, invoice generation that never double-bills, billing run, overdue and past-due handling, MRR, ARR and churn |

## Run it
```
pip install -r requirements.txt
python run.py            # all eight apps on http://127.0.0.1:5000 (demo data on)
python run.py gym        # just one app
python -m unittest discover -s tests      # 72 tests
```
Local sign-in: user `admin`, password `local-admin-password` (set by `run.py`; change it with `ADMIN_PASSWORD`).
Production needs `ADMIN_PASSWORD` (10+ characters) and `SECRET_KEY` (24+ characters); **the app refuses to start without them**. See `DEPLOY.md`.

## What every app has (from bizkit)
- **Sign-in with roles.** `admin` can do everything. `staff` can add and edit records and run actions, but cannot delete records, manage users or run the billing run. Admins add users at `/users` and see an activity log at `/audit`.
- **Security:** hashed passwords, CSRF token on every POST, login rate limit, 8-hour sessions, HttpOnly SameSite cookies, open-redirect protection, escaped output, spreadsheet-formula-safe CSV export, no-store caching, `noindex`, content security policy and frame protection.
- **Screens:** dashboard with live numbers, list pages with search, filters, sorting and paging, add/edit forms with validation, per-record actions, CSV download of any list (it respects the current filter).
- **Look:** every app has its own hand-drawn vector logo (nail bottle, dumbbell, truck, graduation cap, cloud, lotus, house, megaphone), its own colour palette in light and dark mode, a sticky navigation bar with an app switcher, and the logo as its browser-tab icon (`/logo.svg`). Logos are in `bizkit/logos.py`, palettes in `bizkit/static/style.css`; a test checks that every text and button colour pair keeps readable contrast.
- **Data:** one SQLite file per app, with foreign keys on. A record that other records depend on cannot be deleted (you change its status instead).

## Ads Analytics (`/ads`)
Campaign analysis for **Facebook, Instagram, Google and LinkedIn** ads: spend, impressions, clicks, CTR, cost per click, conversions, cost per conversion and ROAS (30 days), a platform comparison, this week vs last week, campaigns ranked by ROAS, and a "needs attention" list (active campaigns that spent 1000+ in 14 days with no conversions, or whose cost per conversion rose more than 50%).
- **Data comes in by CSV upload** (or typing daily rows). It is **not connected live** to the ad platforms: that needs each platform's API access and approval, which this project does not have. Re-importing an overlapping report replaces the same campaign-and-day rows, so nothing is counted twice, and a file with any bad row saves nothing.
- Column names in platform exports change over time. Common names are recognised, and the importer says which column it could not find. **This has been tested with sample files written to match typical exports, not with real downloads from your accounts**, so try one real file first.
- Conversions and revenue are whatever the platform recorded. The app does the arithmetic and cannot verify them. Charts are drawn on the server as plain SVG (no scripts): daily spend by platform, spend, click-through rate and cost per conversion by platform.

## One server or many
`wsgi.py` mounts all eight apps in one process under `/nails`, `/gym`, `/logistics`, `/school`, `/saas`, `/studio`, `/leads`, `/ads`. Each has its own cookie and database file, so signing in to one does not sign in to another. Use `ENABLED_APPS=gym,school` to serve only some.

## How the code is organised
- `bizkit/`: the framework. `core.py` (routes, auth, CRUD, export), `fields.py` (field types and validation), templates and CSS.
- `apps/*.py`: one file per app: a `SPEC` dict (entities, fields, dashboard SQL) plus that app's business rules and seed data.
- `tests/`: framework tests with a toy app, one test file per app, and tests for the combined server.

To add an app, copy a file in `apps/`, define entities and fields, add rules as `validate`, `after_save` and `actions` functions, and register it in `wsgi.py`.

## Security note on scripts
The content security policy blocks inline scripts and styles, so confirm dialogs (delete, billing run) and the report-card Print button use `data-confirm`, `data-print` and a small `static/app.js` instead. Earlier versions used inline handlers, which the browser silently blocked, so those confirmations never appeared.

## Known limits (be honest with yourself before using it for real)
- **SQLite and one server.** Fine for a small team. It is not built for many simultaneous writers, and on free hosting the file is erased on every deploy unless you attach a persistent disk. There is **no Postgres version yet**.
- **No payment taking, no email or WhatsApp reminders, no file uploads, no multi-branch or multi-tenant separation.** The SaaS Admin is the company's own back office; it is not a multi-tenant product.
- **No backups or password reset by email.** Back up the `.db` files yourself. An admin can add a new user, but there is no self-service reset.
- **School data is about children.** Use real data only with your school's data protection process, a small number of admin accounts and HTTPS.
- The SaaS numbers use the simple model described at the top of `apps/saas_admin.py` (price per seat; MRR counts active and past-due subscriptions). It is bookkeeping help, not accounting or tax advice.
- Currency is a display symbol only. Amounts are stored as plain numbers with two decimals.
