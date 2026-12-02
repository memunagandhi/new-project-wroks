# Loom & Lane: fashion store with checkout and seller dashboard

A working Flask + SQLite online store for kurtas, kurtis and accessories. **The brand, products, prices and policies are fictional demo content.**

## What it does
- Catalogue with categories, art-style filter, search, sorting and "load more".
- Product pages with size-wise stock, a wishlist and a bag (both kept in the browser, no customer account).
- Checkout with **cash on delivery** or **online payment**. Prices, discounts, shipping (free from ₹999, else ₹79) and stock are recalculated on the server. The browser's numbers are never trusted.
- Stock is reserved in one atomic step, so two buyers cannot get the last piece.
- Seller dashboard (password): metrics, orders with filters, six-stage tracking, cancel before shipping (stock goes back), WhatsApp message link, CSV export, add products with a photo, remove products, customer messages.
- SEO: Product and Offer JSON-LD, category FAQ schema that matches the visible FAQ, breadcrumbs, style guides, sitemap, robots, llms.txt. There are **no star ratings** in the markup because the store has no real reviews.

## Run it
```
pip install -r requirements.txt
set ADMIN_PASSWORD=choose-a-long-password      (PowerShell: $env:ADMIN_PASSWORD="...")
set SECRET_KEY=at-least-24-random-characters
python app.py          # http://127.0.0.1:5000  , seller at /seller/login
```
The app refuses to start with a short password or secret. Other settings: `DATABASE_PATH`, `UPLOAD_DIR`, `SEED_DEMO=0` (start empty), `SITE_ORIGIN`, `SESSION_COOKIE_SECURE=1` (set on https). On Render use `gunicorn app:create_app() --workers 1`; free-tier disk is wiped on each deploy, so use a persistent disk for `data/`.

## Payments: what is and is not proven
- **Built-in test gateway** (default): works offline, signs with HMAC-SHA256 exactly like Razorpay documents it, and the verification, replay and forgery cases are tested. No real money moves.
- **Razorpay**: `payments.py` has a server adapter (create order, verify signature) that is unit-tested against a fake HTTP opener only. **It has not been run against Razorpay**, and Razorpay's browser checkout script is **not included**, so live online payments will not work until that is added and tried with Razorpay *test* keys.
- Unpaid online orders are cancelled after 30 minutes and their stock returned. A paid order that is cancelled is marked "refund due"; refunds are done by hand in the gateway.

## Safety
CSRF tokens, login rate limit, order and contact rate limits, honeypot on the contact form, uploads accepted only if the file's first bytes are PNG, JPEG or WebP (max 2 MB, random file name), CSV export protected against spreadsheet formulas, CSP and security headers, no secrets in the repo, order pages show no phone or address.

## Tests
`python -W ignore -m unittest discover -s tests` (49 tests) and, with jsdom installed, `node tests/ui.test.js` (14 checks on the cart and wishlist script).

## Not included
Customer accounts, reviews, coupons, GST invoices, courier integration, email or SMS sending, returns handling, and a returns policy (the demo pages say so).
