# Parts catalogue (Next.js full-stack)

Industrial parts catalogue with a real database, admin panel and quote requests.

- **Public:** search and filter (server-side), compare up to 4 products, product-aware quote form
- **Admin (`/admin`):** password login, add/edit/delete products, view quote requests and set status
- **Data:** SQLite file (`node:sqlite`, Node >= 22.3), seeded with 12 products on first run
- **Email:** quote requests email `QUOTE_TO`, and the customer gets a confirmation, via SMTP (nodemailer). Without `SMTP_HOST` emails are only logged; the quote is always saved first.

## Run locally
```
npm install
cp .env.example .env.local   # set ADMIN_PASSWORD and SESSION_SECRET
npm run dev                  # http://localhost:3000
```
In development the admin password defaults to `admin123`. In production (`npm start`) login is **refused** unless `ADMIN_PASSWORD` and `SESSION_SECRET` are set.

## Deploy on Render (Web Service)
- Root Directory: `parts-catalogue-app`
- Build Command: `npm install && npm run build`
- Start Command: `npm start`
- Environment: `ADMIN_PASSWORD`, `SESSION_SECRET`, `QUOTE_TO`, `SMTP_*`, `MAIL_FROM`, and `NODE_VERSION=22`
- **Important:** the SQLite file is wiped on every deploy/restart on Render's free tier. Attach a persistent disk (paid) and set `DB_PATH=/var/data/catalogue.db`, or move to Render Postgres.

## Next upgrades
Postgres, multiple admin users, product images, CSV import, quote PDF, rate limiting that survives restarts.
